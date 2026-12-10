import {
  S, api, esc, fmtNum, fmtSigned, ICONS,
  todayStr, addDays, startOfWeek, startOfMonth, monthDayCN,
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
  if (!el || typeof echarts === "undefined") return null;
  let inst = echarts.getInstanceByDom(el);
  if (!inst) {
    inst = echarts.init(el, "ledger", { renderer: "canvas" });
    S.chartInstances.push(inst);
  }
  inst.setOption(option, true);
  inst.resize();
  return inst;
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

const round1 = n => Math.round((Number(n) || 0) * 10) / 10;

function kpiHTML(stats, apps) {
  const s = stats.summary;
  const avg = s.entryCount ? round1(s.scoreTotal / s.entryCount) : 0;
  const active = (apps.statusCounts["面试"] || 0) + (apps.statusCounts["沟通中"] || 0) + (apps.statusCounts["已查看"] || 0);
  return `<div class="kpis">
    <div class="kpi accent"><div class="k">本期热力值</div><div class="v">${fmtSigned(avg)}<small>/天</small></div><div class="s">累计 <b>${fmtSigned(s.scoreTotal)}</b> · 最高 <b>${fmtSigned(s.scoreBest)}</b></div></div>
    <div class="kpi"><div class="k">连续记录</div><div class="v">${s.streak}<small>天</small></div><div class="s">最佳 <b>${s.bestStreak} 天</b></div></div>
    <div class="kpi"><div class="k">本期记录</div><div class="v">${s.entryCount}<small>天</small></div><div class="s">本周 <b>${s.weekDays}</b>/7 · 本月 <b>${s.monthDays}</b></div></div>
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
    const weight = g.weight ? ` · 分值 ${fmtSigned(g.weight)}` : "";
    return `<div class="goal">
      <div class="goal-top">
        <div><span class="goal-name">${esc(g.name)}</span> <span class="goal-meta">${esc(g.periodLabel)} · 目标 ${target}${esc(g.unit || "")}${weight}</span></div>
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

function heatOption(stats) {
  const heatFrom = stats.heatFrom || addDays(todayStr(), -365);
  const heatTo = stats.heatTo || todayStr();
  const heat = (stats.heatmap || []).filter(d => d.score !== null);
  const maxAbs = Math.max(5, ...heat.map(d => Math.abs(d.score)), 0);
  const lim = Math.ceil(maxAbs);
  const byDate = new Map(heat.map(d => [d.date, d]));
  return {
    animationDuration: 300,
    tooltip: {
      ...tooltipBase(),
      formatter: p => {
        const d = byDate.get(p.value[0]);
        if (!d) return `<b>${p.value[0]}</b><br/>没有记录`;
        return `<b>${d.date}</b><br/>热力 <b>${fmtSigned(d.score)}</b> · 填了 ${d.filled} 项`;
      },
    },
    visualMap: {
      min: -lim, max: lim, show: false,
      inRange: { color: ["#b8564e", "#dfc7c3", "#f2f1ec", "#cfe0d8", "#2f6b58"] },
    },
    calendar: {
      top: 28, left: 36, right: 12, bottom: 4,
      range: [heatFrom, heatTo],
      cellSize: ["auto", 14],
      splitLine: { show: false },
      itemStyle: { color: "#f6f6f2", borderWidth: 2, borderColor: "#fff" },
      dayLabel: { firstDay: 1, nameMap: "一二三四五六日", color: "#8b8a81", fontSize: 10, margin: 6 },
      monthLabel: { color: "#57564f", fontSize: 10.5 },
      yearLabel: { show: false },
    },
    series: [{
      type: "heatmap", coordinateSystem: "calendar",
      data: heat.map(d => [d.date, d.score]),
      itemStyle: { borderRadius: 2 },
      emphasis: { itemStyle: { borderColor: "#1b1b18", borderWidth: 1 } },
    }],
  };
}

function dailyOption(stats) {
  const daily = stats.daily || [];
  const fieldName = id => (stats.fields.find(f => String(f.id) === String(id))?.name) || "字段";
  return {
    animationDuration: 300,
    grid: { left: 12, right: 16, top: 18, bottom: 6, containLabel: true },
    tooltip: {
      ...tooltipBase(), trigger: "axis",
      axisPointer: { type: "shadow", shadowStyle: { color: "rgba(47,107,88,.06)" } },
      formatter: p => {
        const d = daily[p[0].dataIndex];
        if (!d) return "";
        const parts = Object.entries(d.scores || {})
          .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 6)
          .map(([fid, sc]) => `${esc(fieldName(fid))} <b>${fmtSigned(sc)}</b>`).join("<br/>");
        return `<b>${d.date}</b> · 热力 <b>${fmtSigned(d.score)}</b>${parts ? `<br/>${parts}` : ""}`;
      },
    },
    xAxis: {
      type: "category", data: daily.map(d => d.date.slice(5)),
      axisLine: { lineStyle: { color: "#e7e6e0" } }, axisTick: { show: false },
      axisLabel: { color: "#8b8a81", fontSize: 10, hideOverlap: true, interval: "auto" },
    },
    yAxis: {
      type: "value",
      axisLabel: { color: "#8b8a81", fontSize: 10 },
      splitLine: { lineStyle: { color: "#f0efeb" } },
    },
    dataZoom: daily.length > 45 ? [{ type: "inside", start: 60, end: 100 }] : [],
    series: [{
      name: "热力值", type: "bar", data: daily.map(d => ({
        value: d.score,
        itemStyle: {
          color: d.score > 0 ? "#2f6b58" : d.score < 0 ? "#b8564e" : "#d7d6ce",
          borderRadius: d.score >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4],
        },
      })),
      barMaxWidth: 22,
    }],
  };
}

function trendOption(daily, entries, key) {
  const byDate = new Map(entries.map(e => [e.date, e]));
  const isScore = key === "score";
  const field = isScore ? null : (S.fields || []).find(f => String(f.id) === String(key)) || null;
  const name = isScore ? "热力值" : field?.name || "指标";
  const unit = isScore ? "" : field?.unit || "";
  const color = isScore ? "#2f6b58" : "#6b8fb8";
  const data = daily.map(d => {
    if (isScore) return d.score;
    const v = byDate.get(d.date)?.values?.[field?.id];
    return v === undefined || v === "" ? null : Number(v);
  });
  return {
    animationDuration: 300,
    grid: { left: 6, right: 14, top: 20, bottom: 4, containLabel: true },
    tooltip: {
      ...tooltipBase(), trigger: "axis",
      formatter: p => {
        const i = p[0].dataIndex;
        const v = data[i];
        return `<b>${daily[i].date}</b><br/>${esc(name)} <b>${v === null || v === undefined ? "未记录" : fmtNum(v)}</b>${unit ? esc(unit) : ""}`;
      },
    },
    xAxis: {
      type: "category", data: daily.map(d => d.date.slice(5)), boundaryGap: false,
      axisLine: { lineStyle: { color: "#e7e6e0" } }, axisTick: { show: false },
      axisLabel: { color: "#8b8a81", fontSize: 10, hideOverlap: true },
    },
    yAxis: {
      type: "value", scale: !isScore,
      axisLabel: { color: "#8b8a81", fontSize: 10 },
      splitLine: { lineStyle: { color: "#f0efeb" } },
    },
    series: [{
      name, type: "line", data, smooth: true, connectNulls: false,
      showSymbol: false, symbolSize: 5,
      lineStyle: { width: 2, color },
      itemStyle: { color },
      areaStyle: {
        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
          { offset: 0, color: color + "33" }, { offset: 1, color: color + "00" },
        ]),
      },
      markLine: isScore ? {
        silent: true, symbol: "none",
        data: [{ yAxis: 0 }],
        lineStyle: { color: "#cfcec7", type: "dashed" },
        label: { show: false },
      } : undefined,
    }],
  };
}

function paint(stats, apps, entries) {
  ensureTheme();
  const range = { from: S.range.from, to: S.range.to };
  const rangeLabel = range.from === range.to ? monthDayCN(range.from) : `${monthDayCN(range.from)} – ${monthDayCN(range.to)}`;
  const numericFields = (stats.fields || []).filter(f => f.type === "number");
  const trendKey = S.trendField ?? "score";

  const host = document.getElementById("page-dashboard");
  host.innerHTML = `
    <div class="page-head">
      <div><h1>概览</h1><p class="sub">记录会自动折算成热力值：好行为加分，消耗型行为扣分。数据不催你，只如实呈现。</p></div>
      <div class="head-side"><a class="btn sm" href="#journal">${ICONS.edit}去记录</a></div>
    </div>
    <div class="range-bar">
      <div class="seg">${RANGES.map(r => `<button data-range="${r.key}" class="${S.range.key === r.key ? "on" : ""}">${r.label}</button>`).join("")}</div>
      <span class="range-dates">${rangeLabel}</span>
    </div>
    ${kpiHTML(stats, apps)}
    <div class="chart-grid">
      <div class="chart-card wide">
        <div class="chart-head">
          <div><h3>状态热力</h3><p>过去一年每天的行为分 · 红=消耗，灰=无记录，越绿越充实</p></div>
          <div class="heat-legend"><i class="lg neg"></i>消耗<i class="lg zero"></i>0<i class="lg pos"></i>加分</div>
        </div>
        <div class="chart tall" id="chHeat"></div>
      </div>
      <div class="chart-card">
        <div class="chart-head"><div><h3>每日热力</h3><p>本期每天的得分，鼠标悬停看明细</p></div></div>
        <div class="chart" id="chDensity"></div>
      </div>
      <div class="chart-card">
        <div class="chart-head"><div><h3>目标进度</h3><p>按每个字段自己的周期计算</p></div></div>
        <div class="goals-wrap">${goalsHTML(stats)}</div>
      </div>
      <div class="chart-card wide">
        <div class="chart-head">
          <div><h3>指标趋势</h3><p>选一个指标看每天的变化</p></div>
          <div class="trend-fields">${`<button data-trend="score" class="${trendKey === "score" ? "on" : ""}">热力值</button>`}${numericFields.slice(0, 8).map(f => `<button data-trend="${f.id}" class="${String(trendKey) === String(f.id) ? "on" : ""}">${esc(f.name)}</button>`).join("")}</div>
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
    b.onclick = () => {
      S.trendField = b.dataset.trend === "score" ? "score" : Number(b.dataset.trend);
      paint(stats, apps, entries);
    };
  });

  chart("chHeat", heatOption(stats));

  if ((stats.daily || []).length) chart("chDensity", dailyOption(stats));
  else document.getElementById("chDensity").innerHTML = `<div class="empty" style="padding-top:70px"><b>本期还没有记录</b>去「记录」页写一句就会有热力。</div>`;

  const trendField = trendKey === "score" ? null : numericFields.find(f => String(f.id) === String(trendKey));
  if (trendKey === "score" || trendField) chart("chTrend", trendOption(stats.daily || [], entries, trendKey));
  else document.getElementById("chTrend").innerHTML = `<div class="empty" style="padding-top:60px"><b>没有可画的指标</b>添加一个数字字段后这里会有趋势线。</div>`;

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