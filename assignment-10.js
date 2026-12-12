(() => {
  "use strict";

  const RESULTS_URL = "assignment-10-results.json";
  const NS = "http://www.w3.org/2000/svg";

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  }

  function svgElement(name, attributes = {}) {
    const element = document.createElementNS(NS, name);
    Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));
    return element;
  }

  function addSvgText(svg, x, y, text, className = "") {
    const node = svgElement("text", { x, y, class: className });
    node.textContent = text;
    svg.appendChild(node);
    return node;
  }

  function quantile(sorted, percentile) {
    const position = (sorted.length - 1) * percentile;
    const lower = Math.floor(position);
    const upper = Math.ceil(position);
    if (lower === upper) return sorted[lower];
    return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
  }

  function drawBarChart(results) {
    const svg = svgElement("svg", { viewBox: "0 0 780 430", role: "img" });
    const ordered = [...results].sort((a, b) => a.rmse - b.rmse);
    const left = 210;
    const width = 480;
    const top = 24;
    const row = 27;
    const max = 8;
    const min = 3;
    const maxTick = 8;

    ordered.forEach((item, index) => {
      const y = top + index * row;
      addSvgText(svg, 0, y + 16, item.model, "a10-chart-label");
      svg.appendChild(svgElement("line", {
        x1: left,
        y1: y + 10,
        x2: left + width,
        y2: y + 10,
        class: "a10-grid-line"
      }));
      const scaled = ((item.rmse - min) / (max - min)) * width;
      const bar = svgElement("rect", {
        x: left,
        y: y,
        width: Math.max(2, scaled),
        height: 20,
        class: item.model === "Decision Tree" ? "a10-bar proposed" :
          item.category === "baseline" ? "a10-bar baseline" : "a10-bar"
      });
      svg.appendChild(bar);
      addSvgText(svg, left + Math.max(2, scaled) + 8, y + 15, item.rmse.toFixed(4), "a10-chart-value");
    });

    svg.appendChild(svgElement("line", { x1: left, y1: 414, x2: left + width, y2: 414, class: "a10-axis" }));
    [3, 4, 5, 6, 7, 8].forEach(tick => {
      if (tick > maxTick) return;
      const x = left + ((tick - min) / (maxTick - min)) * width;
      svg.appendChild(svgElement("line", { x1: x, y1: 414, x2: x, y2: 419, class: "a10-axis" }));
      addSvgText(svg, x, 428, String(tick), "a10-tick");
    });
    addSvgText(svg, left + width / 2, 442, "Test RMSE (lower is better)", "a10-axis-label");
    document.getElementById("rmse-bar-chart").replaceChildren(svg);
  }

  function drawScatter(results) {
    const svg = svgElement("svg", { viewBox: "0 0 760 390", role: "img" });
    const left = 62;
    const right = 730;
    const top = 24;
    const bottom = 330;
    const xMin = 3;
    const xMax = 7.5;
    const yMin = -2.8;
    const yMax = 0.35;
    const xScale = value => left + ((value - xMin) / (xMax - xMin)) * (right - left);
    const yScale = value => bottom - ((value - yMin) / (yMax - yMin)) * (bottom - top);

    [3, 4, 5, 6, 7].forEach(tick => {
      const x = xScale(tick);
      svg.appendChild(svgElement("line", { x1: x, y1: top, x2: x, y2: bottom, class: "a10-grid-line" }));
      addSvgText(svg, x, bottom + 22, String(tick), "a10-tick");
    });
    [-2.5, -1.5, -0.5, 0.0, 0.25].forEach(tick => {
      const y = yScale(tick);
      svg.appendChild(svgElement("line", { x1: left, y1: y, x2: right, y2: y, class: "a10-grid-line" }));
      addSvgText(svg, left - 12, y + 4, tick.toFixed(1), "a10-tick");
    });
    svg.appendChild(svgElement("line", { x1: left, y1: bottom, x2: right, y2: bottom, class: "a10-axis" }));
    svg.appendChild(svgElement("line", { x1: left, y1: top, x2: left, y2: bottom, class: "a10-axis" }));

    results.forEach(item => {
      const cx = xScale(item.rmse);
      const cy = yScale(item.r2);
      svg.appendChild(svgElement("circle", {
        cx,
        cy,
        r: item.model === "Decision Tree" ? 9 : 6,
        class: item.model === "Decision Tree" ? "a10-point proposed" :
          item.category === "baseline" ? "a10-point baseline" : "a10-point"
      }));
      if (item.model === "Ridge Regression") addSvgText(svg, cx + 10, cy + 14, "Ridge", "a10-point-label");
      if (item.model === "Decision Tree") addSvgText(svg, cx + 12, cy - 10, "Decision Tree", "a10-point-label");
    });

    addSvgText(svg, (left + right) / 2, 376, "Test RMSE (lower is better)", "a10-axis-label");
    addSvgText(svg, 16, (top + bottom) / 2, "Test R² (higher is better)", "a10-axis-label");
    document.getElementById("metric-scatter-chart").replaceChildren(svg);
  }

  function drawHeatmap(results) {
    const svg = svgElement("svg", { viewBox: "0 0 760 470", role: "img" });
    const left = 260;
    const top = 30;
    const cellWidth = 155;
    const cellHeight = 30;
    const rankedMae = [...results].sort((a, b) => a.mae - b.mae);
    const rankedRmse = [...results].sort((a, b) => a.rmse - b.rmse);
    const rankedR2 = [...results].sort((a, b) => b.r2 - a.r2);
    const rankOf = (ranked, model) => ranked.findIndex(item => item.model === model) + 1;

    ["MAE rank", "RMSE rank", "R² rank"].forEach((label, index) => {
      addSvgText(svg, left + index * cellWidth + cellWidth / 2, 18, label, "a10-heatmap-head");
    });

    results.forEach((item, rowIndex) => {
      const y = top + rowIndex * cellHeight;
      addSvgText(svg, 0, y + 21, item.model, "a10-chart-label");
      const ranks = [
        rankOf(rankedMae, item.model),
        rankOf(rankedRmse, item.model),
        rankOf(rankedR2, item.model)
      ];
      ranks.forEach((rank, columnIndex) => {
        const intensity = Math.round(92 - rank * 5);
        const cell = svgElement("rect", {
          x: left + columnIndex * cellWidth,
          y,
          width: cellWidth - 4,
          height: cellHeight - 4,
          fill: `hsl(88 12% ${intensity}% )`,
          class: "a10-heatmap-cell"
        });
        svg.appendChild(cell);
        addSvgText(svg, left + columnIndex * cellWidth + (cellWidth - 4) / 2, y + 20,
          String(rank), rank <= 3 ? "a10-heatmap-value strong" : "a10-heatmap-value");
      });
    });
    document.getElementById("metric-heatmap").replaceChildren(svg);
  }

  function drawCostLine(results) {
    const svg = svgElement("svg", { viewBox: "0 0 760 390", role: "img" });
    const ordered = [...results].sort((a, b) => a.training_time - b.training_time);
    const left = 62;
    const right = 730;
    const top = 24;
    const bottom = 330;
    const xMax = Math.max(...ordered.map(item => item.training_time));
    const yMin = 3;
    const yMax = 7.5;
    const xScale = value => left + (value / xMax) * (right - left);
    const yScale = value => bottom - ((value - yMin) / (yMax - yMin)) * (bottom - top);

    [3, 4, 5, 6, 7].forEach(tick => {
      const y = yScale(tick);
      svg.appendChild(svgElement("line", { x1: left, y1: y, x2: right, y2: y, class: "a10-grid-line" }));
      addSvgText(svg, left - 12, y + 4, String(tick), "a10-tick");
    });
    [0, 0.05, 0.10, 0.15, 0.20].forEach(tick => {
      if (tick > xMax) return;
      const x = xScale(tick);
      svg.appendChild(svgElement("line", { x1: x, y1: top, x2: x, y2: bottom, class: "a10-grid-line" }));
      addSvgText(svg, x, bottom + 22, String(tick), "a10-tick");
    });
    svg.appendChild(svgElement("line", { x1: left, y1: bottom, x2: right, y2: bottom, class: "a10-axis" }));
    svg.appendChild(svgElement("line", { x1: left, y1: top, x2: left, y2: bottom, class: "a10-axis" }));

    const points = ordered.map(item => `${xScale(item.training_time)},${yScale(item.rmse)}`).join(" ");
    svg.appendChild(svgElement("polyline", { points, class: "a10-line" }));
    ordered.forEach(item => {
      const cx = xScale(item.training_time);
      const cy = yScale(item.rmse);
      svg.appendChild(svgElement("circle", {
        cx,
        cy,
        r: item.model === "Decision Tree" ? 8 : 5,
        class: item.model === "Decision Tree" ? "a10-point proposed" :
          item.category === "baseline" ? "a10-point baseline" : "a10-point"
      }));
      if (item.model === "Decision Tree") addSvgText(svg, cx + 11, cy - 8, "Decision Tree", "a10-point-label");
    });

    addSvgText(svg, (left + right) / 2, 376, "Training time (seconds)", "a10-axis-label");
    addSvgText(svg, 16, (top + bottom) / 2, "Test RMSE", "a10-axis-label");
    document.getElementById("cost-line-chart").replaceChildren(svg);
  }

  function drawBoxplot(results) {
    const svg = svgElement("svg", { viewBox: "0 0 760 260", role: "img" });
    const values = results.map(item => item.rmse).sort((a, b) => a - b);
    const minimum = values[0];
    const q1 = quantile(values, 0.25);
    const median = quantile(values, 0.5);
    const q3 = quantile(values, 0.75);
    const maximum = values[values.length - 1];
    const left = 92;
    const right = 700;
    const y = 110;
    const scale = value => left + ((value - 3) / (7.5 - 3)) * (right - left);

    [3, 4, 5, 6, 7].forEach(tick => {
      const x = scale(tick);
      svg.appendChild(svgElement("line", { x1: x, y1: 42, x2: x, y2: 178, class: "a10-grid-line" }));
      addSvgText(svg, x, 200, String(tick), "a10-tick");
    });
    svg.appendChild(svgElement("line", { x1: scale(minimum), y1: y, x2: scale(q1), y2: y, class: "a10-box-whisker" }));
    svg.appendChild(svgElement("line", { x1: scale(q3), y1: y, x2: scale(maximum), y2: y, class: "a10-box-whisker" }));
    svg.appendChild(svgElement("rect", { x: scale(q1), y: y - 42, width: scale(q3) - scale(q1), height: 84, class: "a10-box" }));
    svg.appendChild(svgElement("line", { x1: scale(median), y1: y - 42, x2: scale(median), y2: y + 42, class: "a10-box-median" }));
    [minimum, maximum].forEach(value => {
      svg.appendChild(svgElement("line", { x1: scale(value), y1: y - 23, x2: scale(value), y2: y + 23, class: "a10-box-cap" }));
    });
    addSvgText(svg, scale(q1), y - 55, `Q1 ${q1.toFixed(2)}`, "a10-box-label");
    addSvgText(svg, scale(median), y + 68, `Median ${median.toFixed(2)}`, "a10-box-label");
    addSvgText(svg, scale(q3), y - 55, `Q3 ${q3.toFixed(2)}`, "a10-box-label");
    addSvgText(svg, scale(minimum), y + 68, `Min ${minimum.toFixed(2)}`, "a10-box-label");
    addSvgText(svg, scale(maximum), y + 68, `Max ${maximum.toFixed(2)}`, "a10-box-label");
    addSvgText(svg, (left + right) / 2, 238, "Test RMSE", "a10-axis-label");
    document.getElementById("rmse-boxplot").replaceChildren(svg);
  }

  function renderTable(results) {
    const ordered = [...results].sort((a, b) => a.rmse - b.rmse);
    const tbody = document.querySelector("#model-results-table tbody");
    tbody.innerHTML = ordered.map((item, index) => `
      <tr class="${item.category}">
        <td>${index + 1}</td>
        <th scope="row">${escapeHtml(item.model)}</th>
        <td>${item.mae.toFixed(4)}</td>
        <td>${item.rmse.toFixed(4)}</td>
        <td>${item.r2.toFixed(4)}</td>
        <td>${item.training_time.toFixed(4)}</td>
      </tr>
    `).join("");
  }

  fetch(RESULTS_URL)
    .then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(data => {
      const results = data.results;
      const lowestRmse = [...results].sort((a, b) => a.rmse - b.rmse)[0];
      const lowestMae = [...results].sort((a, b) => a.mae - b.mae)[0];
      const highestR2 = [...results].sort((a, b) => b.r2 - a.r2)[0];

      document.getElementById("best-rmse").textContent = lowestRmse.rmse.toFixed(4);
      document.getElementById("best-r2").textContent = highestR2.r2.toFixed(4);
      document.getElementById("best-mae").textContent = lowestMae.mae.toFixed(4);
      document.getElementById("model-count").textContent = String(results.length);
      document.getElementById("results-status").textContent =
        `Loaded ${data.training_rows.toLocaleString()} training records and ${data.test_rows.toLocaleString()} test records.`;

      renderTable(results);
      drawBarChart(results);
      drawScatter(results);
      drawHeatmap(results);
      drawCostLine(results);
      drawBoxplot(results);
    })
    .catch(error => {
      document.getElementById("results-status").textContent =
        `Could not load verified model results: ${error.message}`;
      document.querySelectorAll(".svg-chart").forEach(chart => {
        chart.innerHTML = `<p class="results-error">The chart is unavailable because ${escapeHtml(RESULTS_URL)} could not be loaded.</p>`;
      });
    });
})();
