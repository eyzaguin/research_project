(() => {
  "use strict";

  const CSV_URL = "assignment-03-data/spotify-tracks-prepared.csv";
  const SCATTER_SAMPLE_LIMIT = 12000;
  const ACCENT = "#777f70";
  const INK = "#303633";
  const PAPER = "#f8f7f3";
  const GRID = "#d2d4cc";

  const state = {
    rows: [],
    genres: [],
    scatterFeature: "danceability",
    scatterGenre: "__all",
    histogramGenre: "__all",
    heatmapGenre: "__all",
    histogramMin: 0,
    histogramMax: 100
  };

  const elements = {};
  let resizeTimer;

  const featureConfig = {
    danceability: { label: "Danceability", format: value => value.toFixed(3) },
    energy: { label: "Energy", format: value => value.toFixed(3) },
    tempo: { label: "Tempo (BPM)", format: value => value.toFixed(1) },
    duration_min: { label: "Duration (minutes)", format: value => value.toFixed(2) },
    valence: { label: "Valence", format: value => value.toFixed(3) },
    acousticness: { label: "Acousticness", format: value => value.toFixed(3) },
    loudness: { label: "Loudness (dB)", format: value => value.toFixed(2) },
    speechiness: { label: "Speechiness", format: value => value.toFixed(3) },
    instrumentalness: { label: "Instrumentalness", format: value => value.toFixed(4) }
  };

  function cacheElements() {
    [
      "data-status", "reset-filters", "scatter-feature", "scatter-genre",
      "scatter-chart", "scatter-summary", "scatter-accessible",
      "genre-mode", "genre-count", "genre-chart", "genre-summary", "genre-table",
      "histogram-genre", "popularity-min", "popularity-max",
      "popularity-min-output", "popularity-max-output",
      "histogram-chart", "histogram-summary", "histogram-accessible",
      "heatmap-genre", "heatmap-chart", "heatmap-summary", "heatmap-table"
    ].forEach(id => {
      elements[id] = document.getElementById(id);
    });
  }

  function setStatus(message, isError = false) {
    elements["data-status"].textContent = message;
    elements["data-status"].classList.toggle("error", isError);
  }

  function numeric(value) {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function normalizeRow(row) {
    return {
      track_id: row.track_id || "",
      track_name: row.track_name || "Unknown track",
      artists: row.artists || "Unknown artist",
      track_genre: row.track_genre || "Unknown",
      popularity: numeric(row.popularity),
      danceability: numeric(row.danceability),
      energy: numeric(row.energy),
      tempo: numeric(row.tempo),
      duration_min: numeric(row.duration_min),
      valence: numeric(row.valence),
      acousticness: numeric(row.acousticness),
      loudness: numeric(row.loudness),
      speechiness: numeric(row.speechiness),
      instrumentalness: numeric(row.instrumentalness)
    };
  }

  function fnvHash(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function populateGenreSelects() {
    ["scatter-genre", "histogram-genre", "heatmap-genre"].forEach(id => {
      const select = elements[id];
      state.genres.forEach(genre => {
        const option = document.createElement("option");
        option.value = genre;
        option.textContent = genre;
        select.appendChild(option);
      });
    });
  }

  function median(values) {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return null;
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  function mean(values) {
    const valid = values.filter(Number.isFinite);
    if (!valid.length) return null;
    return valid.reduce((sum, value) => sum + value, 0) / valid.length;
  }

  function pearson(a, b) {
    const pairs = [];
    for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
      if (Number.isFinite(a[i]) && Number.isFinite(b[i])) pairs.push([a[i], b[i]]);
    }
    if (pairs.length < 2) return null;
    const aValues = pairs.map(pair => pair[0]);
    const bValues = pairs.map(pair => pair[1]);
    const aMean = mean(aValues);
    const bMean = mean(bValues);
    let numerator = 0;
    let aSquared = 0;
    let bSquared = 0;
    pairs.forEach(pair => {
      const aDiff = pair[0] - aMean;
      const bDiff = pair[1] - bMean;
      numerator += aDiff * bDiff;
      aSquared += aDiff * aDiff;
      bSquared += bDiff * bDiff;
    });
    const denominator = Math.sqrt(aSquared * bSquared);
    return denominator === 0 ? null : numerator / denominator;
  }

  function filterByGenre(rows, genre) {
    return genre === "__all" ? rows : rows.filter(row => row.track_genre === genre);
  }

  function reproducibleScatterSample(rows) {
    const ranked = rows
      .filter(row => row.popularity !== null)
      .map(row => ({
        row,
        rank: fnvHash(`${row.track_id}|${row.track_name}|${row.artists}`)
      }))
      .sort((a, b) => a.rank - b.rank);
    return ranked.slice(0, SCATTER_SAMPLE_LIMIT).map(item => item.row);
  }

  function chartLayout(title, xTitle, yTitle) {
    return {
      title: { text: title, font: { family: "Manrope, sans-serif", size: 18, color: INK } },
      paper_bgcolor: PAPER,
      plot_bgcolor: "#ffffff",
      font: { family: "Manrope, sans-serif", color: INK, size: 12 },
      xaxis: { title: xTitle, gridcolor: GRID, zerolinecolor: GRID },
      yaxis: { title: yTitle, gridcolor: GRID, zerolinecolor: GRID },
      margin: { l: 70, r: 30, t: 65, b: 65 },
      hoverlabel: { bgcolor: INK, font: { color: "#ffffff", family: "Manrope, sans-serif" } }
    };
  }

  function scatterPlot() {
    const feature = state.scatterFeature;
    const filtered = filterByGenre(state.rows, state.scatterGenre).filter(
      row => row.popularity !== null && Number.isFinite(row[feature])
    );
    const sample = reproducibleScatterSample(filtered);

    const trace = {
      type: "scattergl",
      mode: "markers",
      x: sample.map(row => row[feature]),
      y: sample.map(row => row.popularity),
      customdata: sample.map(row => [
        row.track_name,
        row.artists,
        row.track_genre,
        row.popularity,
        row[feature]
      ]),
      hovertemplate:
        "<b>%{customdata[0]}</b><br>" +
        "Artist: %{customdata[1]}<br>" +
        "Genre: %{customdata[2]}<br>" +
        "Popularity: %{customdata[3]}<br>" +
        `${featureConfig[feature].label}: %{customdata[4]:.3f}` +
        "<extra></extra>",
      marker: {
        color: sample.map(row => row.popularity),
        colorscale: [[0, "#b6beb0"], [0.5, "#777f70"], [1, "#303633"]],
        cmin: 0,
        cmax: 100,
        size: 5,
        opacity: 0.52,
        colorbar: { title: "Popularity", thickness: 12, len: 0.75 }
      }
    };

    const layout = chartLayout(
      `Popularity vs. ${featureConfig[feature].label}`,
      featureConfig[feature].label,
      "Spotify popularity (0–100)"
    );
    layout.yaxis.range = [0, 100];
    layout.dragmode = "select";

    if (typeof Plotly === "undefined") {
      setStatus("Plotly could not load. Check the network connection.", true);
      return;
    }

    Plotly.react(elements["scatter-chart"], [trace], layout, {
      responsive: true,
      displaylogo: false,
      modeBarButtonsToRemove: ["lasso2d", "autoScale2d"],
      toImageButtonOptions: { format: "png", filename: "spotify-popularity-scatter" }
    });

    const displayed = sample.length;
    const available = filtered.length;
    const genreText = state.scatterGenre === "__all" ? "all 114 genres" : state.scatterGenre;
    elements["scatter-summary"].textContent =
      `Showing ${displayed.toLocaleString()} of ${available.toLocaleString()} matching records for ${genreText}. ` +
      `The chart uses a reproducible sample of up to ${SCATTER_SAMPLE_LIMIT.toLocaleString()} records.`;

    const featureValues = sample.map(row => row[feature]).filter(Number.isFinite);
    const featureMean = mean(featureValues);
    const popularityValues = sample.map(row => row.popularity).filter(Number.isFinite);
    elements["scatter-accessible"].textContent =
      `The scatterplot contains ${displayed.toLocaleString()} displayed records. ` +
      `The sample mean ${featureConfig[feature].label.toLowerCase()} is ${featureMean === null ? "not available" : featureMean.toFixed(3)}, ` +
      `and the sample mean popularity is ${mean(popularityValues)?.toFixed(2) || "not available"} (median ${median(popularityValues)?.toFixed(0) || "not available"}). ` +
      "The full data contains no fabricated observations.";
  }

  function genreStats(rows) {
    const grouped = new Map();
    rows.forEach(row => {
      if (row.popularity === null) return;
      if (!grouped.has(row.track_genre)) grouped.set(row.track_genre, []);
      grouped.get(row.track_genre).push(row.popularity);
    });
    return Array.from(grouped.entries()).map(([genre, values]) => ({
      genre,
      count: values.length,
      mean: mean(values),
      median: median(values)
    })).filter(item => item.mean !== null);
  }

  function genrePlot() {
    const mode = elements["genre-mode"].value;
    const count = Number(elements["genre-count"].value);
    const stats = genreStats(state.rows).sort((a, b) =>
      mode === "highest" ? b.mean - a.mean : a.mean - b.mean
    ).slice(0, count).reverse();

    const trace = {
      type: "bar",
      orientation: "h",
      x: stats.map(item => item.mean),
      y: stats.map(item => item.genre),
      customdata: stats.map(item => [item.mean, item.median, item.count]),
      hovertemplate:
        "<b>%{y}</b><br>" +
        "Mean popularity: %{customdata[0]:.2f}<br>" +
        "Median popularity: %{customdata[1]:.2f}<br>" +
        "Record count: %{customdata[2]:,}" +
        "<extra></extra>",
      marker: { color: stats.map(item => item.mean >= 50 ? "#303633" : ACCENT) }
    };

    const layout = chartLayout(
      `${mode === "highest" ? "Highest" : "Lowest"} mean popularity genres`,
      "Mean popularity (0–100)",
      ""
    );
    layout.xaxis.range = [0, 100];
    layout.margin = { l: 145, r: 30, t: 65, b: 65 };
    Plotly.react(elements["genre-chart"], [trace], layout, {
      responsive: true,
      displaylogo: false,
      toImageButtonOptions: { format: "png", filename: "spotify-genre-popularity" }
    });

    const countText = stats.length;
    elements["genre-summary"].textContent =
      `Showing ${countText} of 114 genres, ordered as ${mode} mean popularity. ` +
      `The first listed genre is ${stats.at(-1)?.genre || "not available"} in the sorted display.`;

    const tableRows = [...stats].reverse();
    elements["genre-table"].innerHTML =
      '<table><caption>Mean, median, and record count for selected genres</caption><thead><tr>' +
      "<th scope=\"col\">Genre</th><th scope=\"col\">Mean</th><th scope=\"col\">Median</th><th scope=\"col\">Records</th>" +
      "</tr></thead><tbody>" +
      tableRows.map(item =>
        `<tr><th scope="row">${escapeHtml(item.genre)}</th><td>${item.mean.toFixed(2)}</td><td>${item.median.toFixed(2)}</td><td>${item.count.toLocaleString()}</td></tr>`
      ).join("") +
      "</tbody></table>";
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function histogramPlot() {
    const filtered = filterByGenre(state.rows, state.histogramGenre).filter(row =>
      row.popularity !== null &&
      row.popularity >= state.histogramMin &&
      row.popularity <= state.histogramMax
    );

    const bins = [
      { label: "0", min: 0, max: 0 },
      { label: "1–9", min: 1, max: 9 },
      { label: "10–19", min: 10, max: 19 },
      { label: "20–29", min: 20, max: 29 },
      { label: "30–39", min: 30, max: 39 },
      { label: "40–49", min: 40, max: 49 },
      { label: "50–59", min: 50, max: 59 },
      { label: "60–69", min: 60, max: 69 },
      { label: "70–79", min: 70, max: 79 },
      { label: "80–89", min: 80, max: 89 },
      { label: "90–100", min: 90, max: 100 }
    ];

    const activeBins = bins.map(bin => ({
      ...bin,
      count: filtered.filter(row =>
        row.popularity >= bin.min &&
        row.popularity <= bin.max
      ).length
    })).filter(bin =>
      bin.max >= state.histogramMin &&
      bin.min <= state.histogramMax &&
      bin.count >= 0
    );

    const trace = {
      type: "bar",
      x: activeBins.map(bin => bin.label),
      y: activeBins.map(bin => bin.count),
      customdata: activeBins.map(bin => [bin.count]),
      hovertemplate: "<b>Popularity %{x}</b><br>Records: %{customdata[0]:,}<extra></extra>",
      marker: {
        color: activeBins.map(bin => bin.label === "0" ? INK : ACCENT),
        line: { color: "#ffffff", width: 1 }
      }
    };

    const layout = chartLayout("Spotify popularity distribution", "Popularity score", "Record count");
    layout.yaxis.rangemode = "tozero";
    layout.bargap = 0.08;

    Plotly.react(elements["histogram-chart"], [trace], layout, {
      responsive: true,
      displaylogo: false,
      toImageButtonOptions: { format: "png", filename: "spotify-popularity-histogram" }
    });

    const popularityValues = filtered.map(row => row.popularity);
    const zeroCount = popularityValues.filter(value => value === 0).length;
    const genreText = state.histogramGenre === "__all" ? "all genres" : state.histogramGenre;
    elements["histogram-summary"].textContent =
      `${filtered.length.toLocaleString()} records selected for ${genreText}, ` +
      `popularity ${state.histogramMin}–${state.histogramMax}. ` +
      `Mean: ${mean(popularityValues)?.toFixed(2) || "not available"}; median: ${median(popularityValues)?.toFixed(0) || "not available"}; ` +
      `zero-score records: ${zeroCount.toLocaleString()}.`;
    elements["histogram-accessible"].textContent =
      activeBins.map(bin => `${bin.label}: ${bin.count.toLocaleString()} records`).join("; ") + ".";
  }

  function heatmapPlot() {
    const features = [
      { key: "popularity", label: "Popularity" },
      { key: "danceability", label: "Danceability" },
      { key: "energy", label: "Energy" },
      { key: "tempo", label: "Tempo" },
      { key: "duration_min", label: "Duration" },
      { key: "valence", label: "Valence" },
      { key: "acousticness", label: "Acousticness" },
      { key: "loudness", label: "Loudness" },
      { key: "speechiness", label: "Speechiness" },
      { key: "instrumentalness", label: "Instrumentalness" }
    ];
    const rows = filterByGenre(state.rows, state.heatmapGenre).filter(row =>
      features.every(feature => row[feature.key] !== null)
    );

    const z = features.map(a =>
      features.map(b => pearson(
        rows.map(row => row[a.key]),
        rows.map(row => row[b.key])
      ) ?? 0
      )
    );

    const text = z.map(row => row.map(value => value.toFixed(3)));
    const trace = {
      type: "heatmap",
      z,
      x: features.map(feature => feature.label),
      y: features.map(feature => feature.label),
      text,
      texttemplate: "%{text}",
      textfont: { size: 10, family: "Manrope, sans-serif" },
      zmin: -1,
      zmax: 1,
      colorscale: [
        [0, "#b56b61"],
        [0.5, "#f8f7f3"],
        [1, "#4f7257"]
      ],
      colorbar: { title: "Pearson r", thickness: 12, len: 0.8, tickvals: [-1, -0.5, 0, 0.5, 1] },
      hovertemplate: "<b>%{y} × %{x}</b><br>r = %{z:.3f}<extra></extra>"
    };

    const layout = chartLayout(
      "Pearson correlation matrix",
      "",
      ""
    );
    layout.height = 620;
    layout.xaxis.side = "bottom";
    layout.xaxis.tickangle = -45;
    layout.margin = { l: 130, r: 30, t: 65, b: 150 };

    Plotly.react(elements["heatmap-chart"], [trace], layout, {
      responsive: true,
      displaylogo: false,
      toImageButtonOptions: { format: "png", filename: "spotify-correlation-heatmap" }
    });

    const genreText = state.heatmapGenre === "__all" ? "the full dataset" : state.heatmapGenre;
    elements["heatmap-summary"].textContent =
      `Correlations for ${genreText} use ${rows.length.toLocaleString()} complete numerical records. ` +
      "The scale is fixed from −1 to +1.";

    const popularityIndex = 0;
    const correlationRows = features.slice(1).map((feature, offset) => ({
      feature: feature.label,
      correlation: z[popularityIndex][offset + 1]
    })).sort((a, b) => Math.abs(b.correlation) - Math.abs(a.correlation));

    elements["heatmap-table"].innerHTML =
      '<table><caption>Pearson correlations with popularity</caption><thead><tr>' +
      "<th scope=\"col\">Feature</th><th scope=\"col\">Correlation (r)</th>" +
      "</tr></thead><tbody>" +
      correlationRows.map(item =>
        `<tr><th scope="row">${escapeHtml(item.feature)}</th><td>${item.correlation.toFixed(3)}</td></tr>`
      ).join("") +
      "</tbody></table>";
  }

  function bindControls() {
    elements["scatter-feature"].addEventListener("change", event => {
      state.scatterFeature = event.target.value;
      scatterPlot();
    });
    elements["scatter-genre"].addEventListener("change", event => {
      state.scatterGenre = event.target.value;
      scatterPlot();
    });
    elements["genre-mode"].addEventListener("change", genrePlot);
    elements["genre-count"].addEventListener("change", genrePlot);
    elements["histogram-genre"].addEventListener("change", event => {
      state.histogramGenre = event.target.value;
      histogramPlot();
    });
    elements["popularity-min"].addEventListener("input", event => {
      state.histogramMin = Number(event.target.value);
      if (state.histogramMin > state.histogramMax) {
        state.histogramMax = state.histogramMin;
        elements["popularity-max"].value = String(state.histogramMax);
        elements["popularity-max-output"].value = String(state.histogramMax);
      }
      elements["popularity-min-output"].value = String(state.histogramMin);
      histogramPlot();
    });
    elements["popularity-max"].addEventListener("input", event => {
      state.histogramMax = Number(event.target.value);
      if (state.histogramMax < state.histogramMin) {
        state.histogramMin = state.histogramMax;
        elements["popularity-min"].value = String(state.histogramMin);
        elements["popularity-min-output"].value = String(state.histogramMin);
      }
      elements["popularity-max-output"].value = String(state.histogramMax);
      histogramPlot();
    });
    elements["heatmap-genre"].addEventListener("change", event => {
      state.heatmapGenre = event.target.value;
      heatmapPlot();
    });
    elements["reset-filters"].addEventListener("click", resetFilters);

    window.addEventListener("resize", () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        ["scatter-chart", "genre-chart", "histogram-chart", "heatmap-chart"].forEach(id => {
          if (document.getElementById(id) && typeof Plotly !== "undefined") {
            Plotly.Plots.resize(document.getElementById(id));
          }
        });
      }, 180);
    });
  }

  function resetFilters() {
    state.scatterFeature = "danceability";
    state.scatterGenre = "__all";
    state.histogramGenre = "__all";
    state.heatmapGenre = "__all";
    state.histogramMin = 0;
    state.histogramMax = 100;

    elements["scatter-feature"].value = "danceability";
    elements["scatter-genre"].value = "__all";
    elements["histogram-genre"].value = "__all";
    elements["heatmap-genre"].value = "__all";
    elements["popularity-min"].value = "0";
    elements["popularity-max"].value = "100";
    elements["popularity-min-output"].value = "0";
    elements["popularity-max-output"].value = "100";
    elements["genre-mode"].value = "highest";
    elements["genre-count"].value = "20";

    scatterPlot();
    genrePlot();
    histogramPlot();
    heatmapPlot();
  }

  function loadData() {
    if (typeof Papa === "undefined") {
      setStatus("Papa Parse could not load. The prepared CSV cannot be displayed.", true);
      return;
    }

    Papa.parse(CSV_URL, {
      download: true,
      header: true,
      skipEmptyLines: true,
      dynamicTyping: false,
      complete(results) {
        if (results.errors.length) {
          const fatal = results.errors.find(error => error.type === "Quotes" || error.code === "TooFewFields");
          if (fatal) {
            setStatus(`CSV parsing warning: ${fatal.message}`, true);
          }
        }

        state.rows = results.data.map(normalizeRow).filter(row => row.popularity !== null);
        state.genres = Array.from(new Set(state.rows.map(row => row.track_genre))).filter(Boolean).sort();

        if (!state.rows.length) {
          setStatus("The prepared CSV loaded but contained no usable popularity records.", true);
          return;
        }

        populateGenreSelects();
        setStatus(`Loaded ${state.rows.length.toLocaleString()} prepared records across ${state.genres.length} genres.`);
        scatterPlot();
        genrePlot();
        histogramPlot();
        heatmapPlot();
      },
      error(error) {
        setStatus(`CSV loading error: ${error.message || "The prepared dataset could not be loaded."}`, true);
        ["scatter-chart", "genre-chart", "histogram-chart", "heatmap-chart"].forEach(id => {
          document.getElementById(id).innerHTML =
            '<p class="chart-error">No chart can be displayed until the prepared CSV loads successfully.</p>';
        });
      }
    });
  }

  cacheElements();
  bindControls();
  loadData();
})();
