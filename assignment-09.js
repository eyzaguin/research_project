(() => {
  "use strict";

  const RESULTS_URL = "assignment-09-results.json";
  const status = document.getElementById("results-status");
  const chart = document.getElementById("rmse-chart");
  const tableBody = document.querySelector("#model-results-table tbody");
  const accessible = document.getElementById("results-accessible");

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  fetch(RESULTS_URL)
    .then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(resultsData => {
      const ordered = [...resultsData.results].sort((a, b) => a.rmse - b.rmse);
      const maxRmse = Math.max(...ordered.map(item => item.rmse));

      chart.innerHTML = ordered.map((item, index) => `
        <div class="rmse-bar-row">
          <span class="rmse-rank">${String(index + 1).padStart(2, "0")}</span>
          <span class="rmse-model">${escapeHtml(item.model)}</span>
          <div class="rmse-bar-track" aria-hidden="true">
            <span class="rmse-bar ${item.category}" style="width:${(item.rmse / maxRmse * 100).toFixed(2)}%"></span>
          </div>
          <strong class="rmse-value">${item.rmse.toFixed(4)}</strong>
        </div>
      `).join("");

      tableBody.innerHTML = ordered.map((item, index) => `
        <tr class="${item.category}">
          <td>${index + 1}</td>
          <th scope="row">${escapeHtml(item.model)}</th>
          <td>${item.mae.toFixed(4)}</td>
          <td>${item.rmse.toFixed(4)}</td>
          <td>${item.r2.toFixed(4)}</td>
          <td>${item.training_time.toFixed(4)}</td>
        </tr>
      `).join("");

      const proposed = ordered.find(item => item.category === "proposed");
      const genreBaseline = ordered.find(item => item.model === "Genre Mean Baseline");
      const ridge = ordered.find(item => item.model === "Ridge Regression");

      status.textContent =
        `Loaded ${resultsData.training_rows.toLocaleString()} training records and ` +
        `${resultsData.test_rows.toLocaleString()} test records.`;

      accessible.textContent =
        `${proposed.model} achieved MAE ${proposed.mae.toFixed(4)}, RMSE ${proposed.rmse.toFixed(4)}, ` +
        `and R² ${proposed.r2.toFixed(4)}. The genre-mean baseline achieved RMSE ` +
        `${genreBaseline.rmse.toFixed(4)}. Ridge regression achieved RMSE ${ridge.rmse.toFixed(4)}. ` +
        "Lower MAE and RMSE are better; higher R² is better.";
    })
    .catch(error => {
      status.textContent = `Could not load model results: ${error.message}`;
      status.className = "results-error";
      chart.innerHTML = "<p class=\"results-error\">The experimental results table is unavailable until assignment-09-results.json loads successfully.</p>";
    });
})();
