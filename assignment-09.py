import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import (
    ExtraTreesRegressor,
    GradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import ElasticNet, Lasso, LinearRegression, Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, PolynomialFeatures, StandardScaler
from sklearn.tree import DecisionTreeRegressor
from xgboost import XGBRegressor


ROOT = Path(__file__).resolve().parent
DATA_PATH = ROOT / "assignment-03-data" / "spotify-tracks-prepared.csv"
OUTPUT_PATH = ROOT / "assignment-09-results.json"

TARGET = "popularity"
NUMERIC_FEATURES = [
    "danceability",
    "energy",
    "tempo",
    "duration_min",
    "valence",
    "acousticness",
    "loudness",
    "speechiness",
    "instrumentalness",
    "liveness",
]
FEATURES = NUMERIC_FEATURES + ["explicit", "track_genre"]


def metrics(y_true, y_pred):
    return {
        "mae": float(mean_absolute_error(y_true, y_pred)),
        "rmse": float(np.sqrt(mean_squared_error(y_true, y_pred))),
        "r2": float(r2_score(y_true, y_pred)),
    }


def main():
    frame = pd.read_csv(DATA_PATH)
    frame = frame.dropna(subset=[TARGET] + FEATURES).copy()
    frame["explicit"] = frame["explicit"].astype(str).str.lower().map(
        {"true": 1, "false": 0}
    )
    frame = frame.dropna(subset=["explicit"])

    split = GroupShuffleSplit(n_splits=1, test_size=0.20, random_state=42)
    train_index, test_index = next(
        split.split(frame, frame[TARGET], groups=frame["track_id"])
    )
    train = frame.iloc[train_index].copy()
    test = frame.iloc[test_index].copy()

    numeric_transformer = Pipeline([
        ("imputer", SimpleImputer(strategy="median")),
        ("scaler", StandardScaler()),
    ])
    preprocessing = ColumnTransformer([
        ("numeric", numeric_transformer, NUMERIC_FEATURES + ["explicit"]),
        ("genre", OneHotEncoder(handle_unknown="ignore"), ["track_genre"]),
    ])
    audio_preprocessing = numeric_transformer
    polynomial_preprocessing = Pipeline([
        ("preprocessor", ColumnTransformer([
            ("numeric", Pipeline([
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", StandardScaler()),
            ]), NUMERIC_FEATURES + ["explicit"]),
        ])),
        ("polynomial", PolynomialFeatures(degree=2, include_bias=False)),
    ])

    training_mean = float(train[TARGET].mean())
    genre_means = train.groupby("track_genre")[TARGET].mean()
    baseline_predictions = {
        "Training Mean Baseline": np.full(len(test), training_mean),
        "Genre Mean Baseline": test["track_genre"].map(genre_means).fillna(training_mean).to_numpy(),
    }

    models = {
        "Linear Regression": Pipeline([
            ("preprocessing", preprocessing),
            ("model", LinearRegression()),
        ]),
        "Ridge Regression": Pipeline([
            ("preprocessing", preprocessing),
            ("model", Ridge(alpha=1.0)),
        ]),
        "Lasso Regression": Pipeline([
            ("preprocessing", preprocessing),
            ("model", Lasso(alpha=0.01, max_iter=3000)),
        ]),
        "Elastic Net": Pipeline([
            ("preprocessing", preprocessing),
            ("model", ElasticNet(alpha=0.01, l1_ratio=0.5, max_iter=3000)),
        ]),
        "Polynomial Regression": Pipeline([
            ("preprocessing", polynomial_preprocessing),
            ("model", Ridge(alpha=10.0)),
        ]),
        "Decision Tree": Pipeline([
            ("preprocessing", preprocessing),
            ("model", DecisionTreeRegressor(max_depth=8, min_samples_leaf=100, random_state=42)),
        ]),
        "Random Forest": Pipeline([
            ("preprocessing", preprocessing),
            ("model", RandomForestRegressor(
                n_estimators=80,
                max_depth=10,
                min_samples_leaf=50,
                n_jobs=-1,
                random_state=42,
            )),
        ]),
        "Extra Trees": Pipeline([
            ("preprocessing", preprocessing),
            ("model", ExtraTreesRegressor(
                n_estimators=80,
                max_depth=10,
                min_samples_leaf=50,
                n_jobs=-1,
                random_state=42,
            )),
        ]),
        "Gradient Boosting": Pipeline([
            ("preprocessing", preprocessing),
            ("model", GradientBoostingRegressor(
                n_estimators=100,
                learning_rate=0.05,
                max_depth=3,
                random_state=42,
            )),
        ]),
        "XGBoost": Pipeline([
            ("preprocessing", preprocessing),
            ("model", XGBRegressor(
                n_estimators=100,
                learning_rate=0.05,
                max_depth=6,
                subsample=0.8,
                colsample_bytree=0.8,
                objective="reg:squarederror",
                random_state=42,
                n_jobs=-1,
            )),
        ]),
    }

    results = []
    y_train = train[TARGET].to_numpy()
    y_test = test[TARGET].to_numpy()

    for name, prediction in baseline_predictions.items():
        values = metrics(y_test, prediction)
        results.append({"model": name, "category": "baseline", "training_time": 0.0, **values})

    for name, model in models.items():
        started = time.perf_counter()
        model.fit(train[FEATURES], y_train)
        prediction = model.predict(test[FEATURES])
        elapsed = time.perf_counter() - started
        values = metrics(y_test, prediction)
        results.append({"model": name, "category": "model", "training_time": elapsed, **values})

    # Proposed hybrid: genre mean anchor plus a decision-tree correction for audio residuals.
    genre_train_prediction = train["track_genre"].map(genre_means).fillna(training_mean).to_numpy()
    residual_train = y_train - genre_train_prediction
    residual_model = Pipeline([
        ("preprocessing", audio_preprocessing),
        ("model", DecisionTreeRegressor(max_depth=8, min_samples_leaf=100, random_state=42)),
    ])
    started = time.perf_counter()
    residual_model.fit(train[NUMERIC_FEATURES + ["explicit"]], residual_train)
    genre_test_prediction = test["track_genre"].map(genre_means).fillna(training_mean).to_numpy()
    residual_test = residual_model.predict(test[NUMERIC_FEATURES + ["explicit"]])
    hybrid_prediction = genre_test_prediction + residual_test
    hybrid_prediction = np.clip(hybrid_prediction, 0, 100)
    hybrid_elapsed = time.perf_counter() - started
    hybrid_values = metrics(y_test, hybrid_prediction)
    results.append({
        "model": "Genre-Mean + Residual Decision Tree",
        "category": "proposed",
        "training_time": hybrid_elapsed,
        **hybrid_values,
    })

    results.sort(key=lambda item: item["rmse"])

    output = {
        "task": "Spotify popularity regression",
        "source": str(DATA_PATH),
        "source_rows": int(len(frame)),
        "usable_rows": int(len(frame)),
        "training_rows": int(len(train)),
        "test_rows": int(len(test)),
        "features": FEATURES,
        "numeric_features": NUMERIC_FEATURES,
        "categorical_feature": "track_genre",
        "split": "GroupShuffleSplit by track_id, 80 percent training / 20 percent test, random_state=42",
        "proposed_algorithm": "Genre-Mean + Residual Decision Tree",
        "results": results,
    }
    OUTPUT_PATH.write_text(json.dumps(output, indent=2), encoding="utf-8")

    for row in results:
        print(
            f"{row['model']}: MAE={row['mae']:.4f}, "
            f"RMSE={row['rmse']:.4f}, R2={row['r2']:.4f}"
        )


if __name__ == "__main__":
    main()
