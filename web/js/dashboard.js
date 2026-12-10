import {
  S, api, esc, fmtNum, fmtCompact, ICONS, toast, disposeCharts,
  todayStr, addDays, startOfWeek, startOfMonth, monthDayCN, weekdayShort,
} from "./core.js";

const RANGES = [
  { key: "today", label: "今天" },
  { key: "week", label: "本周" },
  { key: "month", label: "本月" },
  { key: "30d", label: "近 30 天" },
  { key: "90d", label: "近 90 天" },
  { key: "all", label: "全部" },
];

function rangeOf(key) {
  const today = todayStr();
  if (key === "today") return { from: today, to: today };
  if (key === "week") return { from: startOfWeek(today), to: today };
  if (key === "month") return { from: startOfMonth(today), to: today };
  if (key === "30d") return { from: addDays(today, -29), to: today };
  if (key === "90d") return { from: addDays(today, -89), to: today };
  return { from: addDays(today, -730), to: today };
}

const PALETTE = ["#2f6b58", "#6b8fb8", "#c98a4b", "#9a7bb0", "#7a9a6d", "#b8788a", "#8b8a81"];
let themeReady = false;
function ensureTheme() {
  if (themeReady || typeof echarts === "undefined") return;
  echarts.registerTheme("ledger", {
    color: PALETTE,
    textStyle: { fontFamily: getComputedStyle(document.body).fontFamily, color: "#57564f" },
    axisLine: { lineStyle: { color: "#e7e6e0" } },
    splitLine: { lineStyle: { color: "#f0efeb" } },
  });
  themeReady = true;
}

function chart(id, option) {
  const el = document.getElementById(id);
  if (!el || typeof echarts === "undefined") return;
  const inst = echarts.init(el, "ledger", { renderer: "canvas" });
  inst.setOption(option, true);
  S.chartInstances.push(inst);
}

function tooltipBase() {
  return {
    backgroundColor: "rgba(27,27,24,.92)",
    borderWidth: 0,
    padding: [8, 11],
    textStyle: { color: "#fff", fontSize: 11.5 },
    extraCssText: "border-radius:9px;box-shadow:0 8px 24px -10px rgba(0,0,0,.4);",
  };
}

function kpiHTML(stats, apps) {
  const s = stats.summary;
  const avgChars = s.entryCount ? Math.round(s.chars / s.entryCount) : 0;
  const active = (apps.statusCounts["面试"] || 0) + (apps.statusCounts["沟通中"] || 0) + (apps.statusCounts["已查看"] || 0);
  return `<div class="kpis">
    <div class="kpi accent"><div class="k">连续记录</div><div class="v">${s.streak}<small>天</small></div><div class="s">最佳 <b>${s.bestStreak} 天</b></div></div>
    <div class="kpi"><div class="k">本期记录</div><div class="v">${s.entryCount}<small>天</small></div><div class="s">本周 <b>${s.weekDays}</b>/7 · 本月 <b>${s.monthDays}</b></div></div>
    <div class="kpi"><div class="k">记录字数</div><div class="v">${fmtCompact(s.chars)}</div><div class="s">平均 <b>${avgChars}</b> 字/天</div></div>
    <div class="kpi"><div class="k">投递</div><div class="v">${apps.total}<small>份</small></div><div class="s">本周 <b>+${apps.thisWeek}</b> · 本月 <b>${apps.thisMonth}</b></div></div>
    <div class="kpi"><div class="k">有回应</div><div class="v">${apps.responseRate}<small>%</small></div><div class="s">面试 <b>${apps.interviews}</b> 场</div></div>
    <div class="kpi"><div class="k">Offer</div><div class="v">${apps.offers}<small>个</small></div><div class="s">进行中 <b>${active}</b></div></div>
  </div>`;
}

function goalsHTML(stats) {
  const goals = stats.goals || [];
  if (!goals.length) {
    return `<div class="empty"><div class="icon">${ICONS.chart}</div><b>还没有设置阈值</b>在「设置 → 字段」里给字段加一个目标值，这里就会显示进度。</div>`;
  }
  const hit = goals.filter(g => g.state === "pass" || g.state === "excellent").length;
  const rows = goals.map(g => {
    const val = g.value === null ? "未记录" : fmtNum(g.value);
    const target = fmtNum(g.target);
    const stateText = { excellent: "优秀", pass: "达标", below: "未达标", over: "超标", none: "" }[g.state] || "";
    const pct = g.pct === null ? 0 : Math.max(0, Math.min(100, g.pct));
    return `<div class="goal">
      <div class="goal-top">
        <div><span class="goal-name">${esc(g.name)}</span> <span class="goal-meta">${esc(g.periodLabel)} · 目标 ${target}${esc(g.unit || "")}</span></div>
        <span class="goal-value ${g.state}">${val}${g.value !== null ? esc(g.unit || "") : ""}${stateText ? ` · ${stateText}` : ""}</span>
      </div>
      <div class="bar"><i class="${g.state}" style="width:${pct}%"></i></div>
    </div>`;
  }).join("");
  return `<div style="display:flex;justify-content:space-between;align-items:baseline;padding:2px 0 4px">
      <span class="hint">本期达标 <b style="color:var(--accent)">${hit}</b> / ${goals.length} 项</span>
      <span class="hint">阈值可在设置里改</span>
    </div><div class="goals">${rows}</div>`;
}

function trendOptions(entries, field) {
  const daily = entries.slice().reverse().map(e => {
    const v = e.values[field.id];
    return { date: e.date, v: v === undefined || v === "" ? null : Number(v) };
  });
  // 只保留有值的点，中间断点用 null
  const labels = daily.map(d => d.date.slice(5));
  const data = daily.map(d => d.v);
  const sum = data.filter(v => v !== null).reduce((a, b) => a + b, 0);
  const filled = data.filter(v => v !== null).length;
  return {
    title: { text: "", show: false },
    grid: { left: 10, right: 14, top: 18, bottom: 6, containLabel: true },
    tooltip: {
      ...tooltipBase(), trigger: "axis",
      formatter: p => {
        const d = daily[p[0].dataIndex];
        return `<b>${d.date}</b><br/>${esc(field.name)}：${d.v === null ? "未记录" : fmtNum(d.v) + (field.unit || "")}`;
      },
    },
    xAxis: {
      type: "category", data: labels, boundaryGap: false,
      axisLine: { lineStyle: { color: "#e7e6e0" } }, axisTick: { show: false },
      axisLabel: { color: "#8b8a81", fontSize: 10, interval: Math.max(0, Math.floor(labels.length / 8) - 1) },
    },
    yAxis: {
      type: "value", axisLabel: { color: "#8b8a81", fontSize: 10 }, splitLine: { lineStyle: { color: "#f0efeb" } },
    },
    series: [{
      type: "line", data, smooth: 0.28, symbol: "circle", symbolSize: 5, showSymbol: labels.length < 45,
      connectNulls: false,
      lineStyle: { width: 2, color: "#2f6b58" },
      itemStyle: { color: "#2f6b58", borderColor: "#fff", borderWidth: 1.5 },
      areaStyle: {
        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
          { offset: 0, color: "rgba(47,107,88,.22)" },
          { offset: 1, color: "rgba(47,107,88,0)" },
        ]),
      },
    }],
    graphic: [{
      type: "text", left: 12, top: 2,
      style: { text: `合计 ${fmtNum(sum)}${field.unit || ""} · 记录 ${filled} 天`, fill: "#8b8a81", fontSize: 11 },
    }],
  };
}

function paint(stats, apps, entries) {
  disposeCharts();
  ensureTheme();
  const host = document.getElementById("page-dashboard");
  const range = S.range;
  const numericFields = S.fields.filter(f => f.type === "number" && entries.some(e => e.values[f.id] !== undefined));
  if (!S.trendField || !numericFields.find(f => f.id === S.trendField)) S.trendField = numericFields[0]?.id || null;
  const trendField = numericFields.find(f => f.id === S.trendField) || null;

  const rangeLabel = range.from === range.to ? monthDayCN(range.from) : `${monthDayCN(range.from)} – ${monthDayCN(range.to)}`;

  host.innerHTML = `
    <div class="page-head">
      <div><h1>概览</h1><p class="sub">你的记录会自动汇总成趋势、热力和目标进度。数据不会催你，只如实呈现。</p></div>
      <div class="head-side"><a class="btn sm" href="#journal">${ICONS.edit}去记录</a></div>
    </div>
    <div class="range-bar">
      <div class="seg">${RANGES.map(r => `<button data-range="${r.key}" class="${S.range.key === r.key ? "on" : ""}">${r.label}</button>`).join("")}</div>
      <span class="range-dates">${rangeLabel}</span>
    </div>
    ${kpiHTML(stats, apps)}
    <div class="chart-grid">
      <div class="chart-card wide">
        <div class="chart-head"><div><h3>记录热力</h3><p>最近半年每天记录了多少个字段，颜色越深越充实</p></div></div>
        <div class="chart tall" id="chHeat"></div>
      </div>
      <div class="chart-card">
        <div class="chart-head"><div><h3>记录密度</h3><p>本期每天填写的字段数与文字量</p></div></div>
        <div class="chart" id="chDensity"></div>
      </div>
      <div class="chart-card">
        <div class="chart-head"><div><h3>目标进度</h3><p>按每个字段自己的周期计算</p></div></div>
        <div style="max-height:290px;overflow:auto;padding-right:4px">${goalsHTML(stats)}</div>
      </div>
      <div class="chart-card wide">
        <div class="chart-head">
          <div><h3>指标趋势</h3><p>选一个指标看每天的记录</p></div>
          <div class="trend-fields">${numericFields.slice(0, 8).map(f => `<button data-trend="${f.id}" class="${f.id === S.trendField ? "on" : ""}">${esc(f.name)}</button>`).join("") || ""}</div>
        </div>
        <div class="chart" id="chTrend"></div>
      </div>
      <div class="chart-card">
        <div class="chart-head"><div><h3>投递漏斗</h3><p>从投递到 Offer 的转化</p></div></div>
        <div class="chart short" id="chFunnel"></div>
      </div>
      <div class="chart-card">
        <div class="chart-head"><div><h3>平台分布</h3><p>投递都发生在哪些平台</p></div></div>
        <div class="chart short" id="chPlatform"></div>
      </div>
    </div>`;

  host.querySelectorAll("[data-range]").forEach(b => {
    b.onclick = () => {
      S.range.key = b.dataset.range;
      const r = rangeOf(b.dataset.range);
      S.range.from = r.from; S.range.to = r.to;
      renderDashboard();
    };
  });
  host.querySelectorAll("[data-trend]").forEach(b => {
    b.onclick = () => { S.trendField = Number(b.dataset.trend); paint(stats, apps, entries); };
  });

  // 热力
  const heat = stats.heatmap || [];
  const heatFrom = heat[0]?.date || addDays(todayStr(), -180);
  const maxFill = Math.max(1, ...heat.map(h => h.filled));
  chart("chHeat", {
    tooltip: {
      ...tooltipBase(),
      formatter: p => `<b>${p.value[0]}</b><br/>记录 ${p.value[1]} 项 · ${heat.find(h => h.date === p.value[0])?.chars || 0} 字`,
    },
    visualMap: {
      min: 0, max: maxFill, show: false,
      inRange: { color: ["#f0f1ec", "#cfe0d8", "#8ab5a4", "#2f6b58"] },
    },
    calendar: {
      top: 34, left: 34, right: 18, bottom: 8,
      range: [heatFrom, todayStr()],
      cellSize: ["auto", 15],
      splitLine: { show: false },
      itemStyle: { color: "#f6f6f2", borderWidth: 2, borderColor: "#fff" },
      dayLabel: { firstDay: 1, nameMap: "一二三四五六日", color: "#8b8a81", fontSize: 10, margin: 6 },
      monthLabel: { color: "#57564f", fontSize: 10.5 },
      yearLabel: { show: false },
    },
    series: [{
      type: "heatmap", coordinateSystem: "calendar",
      data: heat.map(h => [h.date, h.filled]),
      itemStyle: { borderRadius: 3 },
      emphasis: { itemStyle: { borderColor: "#1b1b18", borderWidth: 1 } },
    }],
  });

  // 密度
  const daily = stats.daily || [];
  chart("chDensity", {
    grid: { left: 6, right: 12, top: 22, bottom: 4, containLabel: true },
    tooltip: {
      ...tooltipBase(), trigger: "axis",
      formatter: p => {
        const d = daily[p[0].dataIndex];
        return `<b>${d.date}</b><br/>字段 ${d.filled} 个 · ${d.chars} 字`;
      },
    },
    xAxis: {
      type: "category", data: daily.map(d => d.date.slice(5)),
      axisLine: { lineStyle: { color: "#e7e6e0" } }, axisTick: { show: false },
      axisLabel: { color: "#8b8a81", fontSize: 10, interval: Math.max(0, Math.floor(daily.length / 6) - 1) },
    },
    yAxis: [
      { type: "value", name: "字段", nameTextStyle: { color: "#8b8a81", fontSize: 10 }, axisLabel: { color: "#8b8a81", fontSize: 10 }, splitLine: { lineStyle: { color: "#f0efeb" } } },
      { type: "value", name: "字数", nameTextStyle: { color: "#8b8a81", fontSize: 10 }, axisLabel: { color: "#8b8a81", fontSize: 10 }, splitLine: { show: false } },
    ],
    series: [
      { name: "字段", type: "bar", data: daily.map(d => d.filled), barMaxWidth: 14, itemStyle: { color: "#2f6b58", borderRadius: [4, 4, 0, 0] } },
      { name: "字数", type: "line", yAxisIndex: 1, data: daily.map(d => d.chars), smooth: true, symbol: "none", lineStyle: { color: "#c98a4b", width: 1.6 }, itemStyle: { color: "#c98a4b" } },
    ],
  });

  // 趋势
  if (trendField) chart("chTrend", trendOptions(entries, trendField));
  else document.getElementById("chTrend").innerHTML = `<div class="empty" style="padding-top:60px"><b>本期还没有数字字段记录</b>在记录时填一个数字，这里会出现趋势线。</div>`;

  // 漏斗
  const funnel = apps.funnel || [];
  chart("chFunnel", {
    tooltip: { ...tooltipBase(), formatter: p => `<b>${p.name}</b><br/>${p.value} 份` },
    series: [{
      type: "funnel", left: "10%", width: "80%", top: 12, bottom: 12, minSize: "24%", maxSize: "100%",
      sort: "descending", gap: 3,
      label: { show: true, position: "inside", color: "#fff", fontSize: 11.5, formatter: p => `${p.name}  ${p.value}` },
      itemStyle: { borderWidth: 2, borderColor: "#fff" },
      data: funnel.map((f, i) => ({ ...f, itemStyle: { color: PALETTE[i] } })),
    }],
  });

  // 平台
  const platforms = (apps.platformCounts || []).slice(0, 8).reverse();
  if (platforms.length) {
    chart("chPlatform", {
      grid: { left: 8, right: 34, top: 10, bottom: 6, containLabel: true },
      tooltip: { ...tooltipBase(), formatter: p => `<b>${p.name}</b><br/>${p.value} 份` },
      xAxis: { type: "value", axisLabel: { color: "#8b8a81", fontSize: 10 }, splitLine: { lineStyle: { color: "#f0efeb" } } },
      yAxis: { type: "category", data: platforms.map(p => p.name), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: "#57564f", fontSize: 11.5 } },
      series: [{
        type: "bar", data: platforms.map(p => p.value), barMaxWidth: 16,
        itemStyle: { color: "#6b8fb8", borderRadius: [0, 5, 5, 0] },
        label: { show: true, position: "right", color: "#57564f", fontSize: 10.5 },
      }],
    });
  } else {
    document.getElementById("chPlatform").innerHTML = `<div class="empty" style="padding-top:44px"><b>还没有投递记录</b>去「投递」页导入或新增。</div>`;
  }
}

export async function renderDashboard() {
  const host = document.getElementById("page-dashboard");
  if (!S.range.from) {
    const r = rangeOf(S.range.key || "week");
    S.range.from = r.from; S.range.to = r.to;
  }
  host.innerHTML = `<div class="empty">加载中…</div>`;
  try {
    const [stats, apps, entries] = await Promise.all([
      api(`/api/stats?from=${S.range.from}&to=${S.range.to}`),
      api("/api/applications/stats"),
      api(`/api/entries?from=${S.range.from}&to=${S.range.to}&limit=3000`),
    ]);
    S.stats = stats;
    S.appStats = apps;
    paint(stats, apps, entries);
  } catch (e) {
    host.innerHTML = `<div class="empty"><b>加载失败</b>${esc(e.message)}</div>`;
  }
}
