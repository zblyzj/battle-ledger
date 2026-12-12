import {
  S, api, esc, fmtNum, fmtSigned, ICONS,
  todayStr, addDays, startOfWeek, startOfMonth, endOfMonth, parseDate, monthDayCN, weekdayShort,
  ensureRange, rangeDays, rangeLabel, rangeQuery, rangeBarHTML, bindRangeBar,
} from "./core.js";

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

function kpiHTML(stats, apps, days) {
  const s = stats.summary;
  const avg = s.entryCount ? round1(s.scoreTotal / s.entryCount) : 0;
  const active = (apps.statusCounts["面试"] || 0) + (apps.statusCounts["沟通中"] || 0) + (apps.statusCounts["已查看"] || 0);
  return `<div class="kpis">
    <div class="kpi accent"><div class="k">本期热力值</div><div class="v">${fmtSigned(avg)}<small>/天</small></div><div class="s">累计 <b>${fmtSigned(s.scoreTotal)}</b> · 最高 <b>${fmtSigned(s.scoreBest)}</b></div></div>
    <div class="kpi"><div class="k">连续记录</div><div class="v">${s.streak}<small>天</small></div><div class="s">截至今天 · 最佳 <b>${s.bestStreak} 天</b></div></div>
    <div class="kpi"><div class="k">本期记录</div><div class="v">${s.entryCount}<small>天</small></div><div class="s">范围 ${days} 天 · 覆盖 <b>${Math.round(s.entryCount / Math.max(1, days) * 100)}%</b></div></div>
    <div class="kpi"><div class="k">本期投递</div><div class="v">${apps.total}<small>份</small></div><div class="s">有回应 <b>${apps.responded}</b> · 面试 <b>${apps.interviews}</b></div></div>
    <div class="kpi"><div class="k">本期有回应</div><div class="v">${apps.responseRate}<small>%</small></div><div class="s">回应 <b>${apps.responded}</b> / 共 <b>${apps.total}</b> 份</div></div>
    <div class="kpi"><div class="k">本期 Offer</div><div class="v">${apps.offers}<small>个</small></div><div class="s">进行中 <b>${active}</b></div></div>
  </div>`;
}

const round2 = n => Math.round((Number(n) || 0) * 100) / 100;

function goalsHTML(stats, days) {
  const byId = new Map((stats.fields || []).map(f => [String(f.id), f]));
  const list = (S.fields || []).filter(f => f.overview !== false && f.period && f.period !== "none" && f.target !== null && f.target !== undefined);
  if (!list.length) {
    return `<div class="empty"><div class="icon">${ICONS.chart}</div><b>还没有设置目标</b>在「设置 → 字段」里给字段加一个目标值。</div>`;
  }
  const items = list.map(f => {
    const st = byId.get(String(f.id)) || {};
    const additive = f.agg === "sum" || f.agg === "count";
    const per = f.period === "day" ? 1 : f.period === "week" ? 7 : 30;
    const factor = additive ? Math.max(1, days / per) : 1;
    const target = round2(Number(f.target) * factor);
    const excellent = f.excellent === null || f.excellent === undefined ? null : round2(Number(f.excellent) * factor);
    const value = st.value === undefined ? null : st.value;
    let state = "none", pct = null;
    if (value !== null && value !== undefined && f.direction && f.direction !== "none") {
      const v = Number(value);
      if (f.direction === "down") {
        state = v <= target ? "pass" : "over";
        if (excellent !== null && v <= excellent) state = "excellent";
        pct = target === 0 ? (v === 0 ? 100 : 0) : Math.min(120, (target / Math.max(v, 0.0001)) * 100);
      } else {
        state = v >= target ? "pass" : "below";
        if (excellent !== null && v >= excellent) state = "excellent";
        pct = target === 0 ? 100 : Math.min(160, (v / target) * 100);
      }
    }
    const unit = f.unit || "";
    const baseName = f.period === "day" ? "每日" : f.period === "week" ? "每周" : "每月";
    const scale = factor > 1.001 ? ` ×${days}天` : "";
    const stateText = { excellent: "优秀", pass: "达标", below: "未达标", over: "超标", none: "" }[state] || "";
    const p = pct === null ? 0 : Math.max(0, Math.min(100, pct));
    const html = `<div class="goal">
      <div class="goal-top">
        <div><span class="goal-name">${esc(f.name)}</span> <span class="goal-meta">${baseName} ${fmtNum(f.target)}${esc(unit)}${scale} → 本期 ${fmtNum(target)}${esc(unit)}</span></div>
        <span class="goal-value ${state}">${value === null || value === undefined ? "未记录" : fmtNum(value) + esc(unit)}${stateText ? " · " + stateText : ""}</span>
      </div>
      <div class="bar"><i class="${state}" style="width:${p}%"></i></div>
    </div>`;
    return { html, state };
  });
  const hit = items.filter(x => x.state === "pass" || x.state === "excellent").length;
  return `<div style="display:flex;justify-content:space-between;align-items:baseline;padding:2px 0 4px">
      <span class="hint">本期达标 <b style="color:var(--accent)">${hit}</b> / ${items.length} 项 · 目标已按 ${days} 天折算</span>
      <span class="hint">阈值可在设置里改</span>
    </div><div class="goals">${items.map(x => x.html).join("")}</div>`;
}
function fieldName(stats, id) {
  return stats.fields.find(f => String(f.id) === String(id))?.name || "字段";
}

function resolveHeatMode(stats) {
  const pref = S.heatRange || "auto";
  if (pref !== "auto") return pref;
  const today = stats.today || todayStr();
  const recorded = (stats.heatmap || []).filter(d => d.score !== null).map(d => d.date);
  if (!recorded.length) return "week";
  if (recorded.some(d => d >= startOfWeek(today) && d <= today)) return "week";
  if (recorded.some(d => d >= startOfMonth(today) && d <= today)) return "month";
  return "year";
}

function heatYearOf(stats, today) {
  const years = (stats.heatmap || []).filter(d => d.score !== null).map(d => d.date.slice(0, 4));
  if (years.includes(today.slice(0, 4))) return today.slice(0, 4);
  return years.length ? years[years.length - 1] : today.slice(0, 4);
}

function heatDatesOf(mode, today) {
  if (mode === "week") {
    const ws = startOfWeek(today);
    return Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  }
  if (mode === "month") {
    const ms = startOfMonth(today);
    const total = Number(endOfMonth(today).slice(8, 10));
    return Array.from({ length: total }, (_, i) => `${ms.slice(0, 8)}${String(i + 1).padStart(2, "0")}`);
  }
  return null;
}

function heatLim(list) {
  return Math.max(5, Math.ceil(Math.max(0, ...list.map(d => Math.abs(d.score ?? 0)))));
}

function heatColor(score, lim) {
  if (score === null || score === undefined) return ["#f4f4ef", "#8b8a81"];
  if (Math.abs(score) < 0.05) return ["#eceae4", "#57564f"];
  const t = Math.min(1, Math.abs(score) / lim);
  const from = score > 0 ? [214, 231, 223] : [235, 211, 207];
  const to = score > 0 ? [47, 107, 88] : [184, 86, 78];
  const rgb = from.map((v, i) => Math.round(v + (to[i] - v) * t));
  const fg = t > 0.55 ? "#fff" : (score > 0 ? "#1f5545" : "#7d2f29");
  return [`rgb(${rgb.join(",")})`, fg];
}

function heatTitle(date, d, future) {
  if (d) return `${monthDayCN(date)} ${weekdayShort(date)} · 热力 ${fmtSigned(d.score)} · 填了 ${d.filled} 项`;
  return `${monthDayCN(date)} ${weekdayShort(date)} · ${future ? "未到" : "没有记录"}`;
}

function heatEmptyHTML() {
  return `<div class="heat-empty">
    <div class="he-icon">${ICONS.chart}</div>
    <div class="he-text"><b>这段时间还没有记录</b><span>写一句今天做了什么，热力就会出现在这里。</span></div>
    <a class="btn primary sm" href="#journal">去记录</a>
  </div>`;
}

function heatComposeHTML(stats, today) {
  const d = (stats.daily || []).find(x => x.date === today);
  if (!d || d.score === null) {
    return `<div class="heat-compose"><div class="hc-title">今日构成</div><div class="hint">今天还没记录，<a class="hint-link" href="#journal">去写一句</a></div></div>`;
  }
  const shown = new Set(stats.fields.filter(f => f.overview !== false).map(f => String(f.id)));
  const parts = Object.entries(d.scores || {})
    .filter(([fid]) => shown.has(String(fid)))
    .map(([fid, score]) => ({ name: fieldName(stats, fid), score }))
    .sort((x, y) => Math.abs(y.score) - Math.abs(x.score)).slice(0, 5);
  if (!parts.length) {
    return `<div class="heat-compose"><div class="hc-title">今日构成 <b>0</b></div><div class="hint">今天记录的字段都设为不在概览显示了。</div></div>`;
  }
  const max = Math.max(...parts.map(x => Math.abs(x.score)), 1);
  return `<div class="heat-compose">
    <div class="hc-title">今日构成 <b>${fmtSigned(d.score)}</b></div>
    ${parts.map(x => `<div class="hc-row"><span>${esc(x.name)}</span><b class="${x.score > 0 ? "pos" : "neg"}">${fmtSigned(x.score)}</b>
      <div class="hc-bar"><i style="width:${Math.max(6, Math.abs(x.score) / max * 100)}%;background:${x.score > 0 ? "#2f6b58" : "#b8564e"}"></i></div></div>`).join("")}
  </div>`;
}

function heatYearOption(stats, year) {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const heat = (stats.heatmap || []).filter(d => d.score !== null && d.date >= from && d.date <= to);
  const lim = heatLim(heat);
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
      range: [from, to],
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

function paintHeat(stats) {
  const body = document.getElementById("heatBody");
  if (!body) return;
  const today = stats.today || todayStr();
  const mode = resolveHeatMode(stats);
  const map = new Map((stats.heatmap || []).filter(d => d.score !== null).map(d => [d.date, d]));
  const sub = document.getElementById("heatSub");
  const stat = document.getElementById("heatStat");

  const setStat = list => {
    if (!stat) return;
    if (!list.length) { stat.innerHTML = "暂无记录"; return; }
    const total = list.reduce((n, d) => n + d.score, 0);
    const avg = total / list.length;
    const best = Math.max(...list.map(d => d.score));
    stat.innerHTML = `已记 <b>${list.length}</b> 天 · 平均 <b>${fmtSigned(avg)}</b> · 最高 <b>${fmtSigned(best)}</b>`;
  };

  if (mode === "year") {
    const year = (S.heatRange || "auto") === "auto" ? heatYearOf(stats, today) : today.slice(0, 4);
    const list = [...map.values()].filter(d => d.date.startsWith(year));
    setStat(list);
    if (sub) sub.textContent = `${year === today.slice(0, 4) ? "本年" : year + " 年"} · 红=消耗，灰=无记录，越绿越充实`;
    if (!list.length) { body.innerHTML = heatEmptyHTML(); return; }
    body.innerHTML = `<div class="chart tall" id="chHeat"></div>`;
    chart("chHeat", heatYearOption(stats, year));
    return;
  }

  const dates = heatDatesOf(mode, today);
  const list = dates.map(d => map.get(d)).filter(Boolean);
  setStat(list);
  if (sub) sub.textContent = mode === "week" ? "本周 · 红=消耗，灰=无记录" : "本月 · 红=消耗，灰=无记录";
  if (!list.length) { body.innerHTML = heatEmptyHTML(); return; }
  const lim = heatLim(list);

  if (mode === "week") {
    body.innerHTML = `<div class="heat-week-wrap">
      <div class="heat-week">${dates.map(date => {
        const d = map.get(date) || null;
        const future = date > today;
        const [bg, fg] = heatColor(d ? d.score : null, lim);
        const cls = ["hw-cell", d ? "has" : "empty", future ? "future" : "", date === today ? "today" : ""].filter(Boolean).join(" ");
        return `<div class="${cls}" ${future ? "" : `style="background:${bg};color:${fg}"`} title="${esc(heatTitle(date, d, future))}">
          <div class="hw-top"><span>${weekdayShort(date)}</span><span>${+date.slice(8, 10)}</span></div>
          <div class="hw-score">${d ? fmtSigned(d.score) : future ? "" : "—"}</div>
          <div class="hw-meta">${d ? `${d.filled} 项` : future ? "未到" : "无记录"}</div>
        </div>`;
      }).join("")}</div>
      ${heatComposeHTML(stats, today)}
    </div>`;
    return;
  }

  const lead = (parseDate(dates[0]).getDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(`<div class="hm-cell blank"></div>`);
  for (const date of dates) {
    const d = map.get(date) || null;
    const future = date > today;
    const [bg, fg] = heatColor(d ? d.score : null, lim);
    const cls = ["hm-cell", d ? "has" : "empty", future ? "future" : "", date === today ? "today" : ""].filter(Boolean).join(" ");
    cells.push(`<div class="${cls}" ${future ? "" : `style="background:${bg};color:${fg}"`} title="${esc(heatTitle(date, d, future))}">
      <span class="hm-day">${+date.slice(8, 10)}</span>
      <span class="hm-score">${d ? fmtSigned(d.score) : ""}</span>
    </div>`);
  }
  body.innerHTML = `<div class="heat-month">
    ${["一", "二", "三", "四", "五", "六", "日"].map(w => `<div class="hm-head">${w}</div>`).join("")}
    ${cells.join("")}
  </div>`;
}

function coverageHTML(stats) {
  const total = Math.max(0, stats.summary.entryCount);
  const fields = (stats.fields || []).filter(f => f.overview !== false);
  if (!total) return `<div class="empty" style="padding:30px 0"><b>本期没有记录</b>换个范围，或去「记录」页写一笔。</div>`;
  const rows = fields.map(f => {
    const pct = Math.round((f.filled / total) * 100);
    return `<div class="cov-row"><span class="cov-name" title="${esc(f.name)}">${esc(f.name)}</span><div class="cov-bar"><i style="width:${pct}%"></i></div><span class="cov-val">${f.filled}/${total} 天 · ${pct}%</span></div>`;
  }).join("");
  return `<div class="cov-list">${rows}</div>`;
}

function trendOption(daily, entries, key, highlight) {
  const byDate = new Map(entries.map(e => [e.date, e]));
  const isScore = key === "score";
  const field = isScore ? null : (S.fields || []).find(f => String(f.id) === String(key)) || null;
  const name = isScore ? "热力值" : (field ? field.name : "指标");
  const unit = isScore ? "" : (field ? field.unit || "" : "");
  const color = isScore ? "#2f6b58" : "#6b8fb8";
  const data = daily.map(d => {
    if (isScore) return d.score;
    const v = field ? byDate.get(d.date)?.values?.[field.id] : null;
    return v === undefined || v === null || v === "" ? null : Number(v);
  });
  const idx = [];
  if (highlight) daily.forEach((d, i) => { if (d.date >= highlight.from && d.date <= highlight.to) idx.push(i); });
  const area = idx.length ? [[{ xAxis: daily[idx[0]].date.slice(5) }, { xAxis: daily[idx[idx.length - 1]].date.slice(5) }]] : [];
  const firstData = data.findIndex(v => v !== null && v !== undefined);
  const zoomStart = daily.length > 60 && firstData > 0 ? Math.max(0, Math.min(100, ((firstData - 7) / daily.length) * 100)) : 0;
  return {
    animationDuration: 300,
    grid: { left: 6, right: 14, top: 24, bottom: 4, containLabel: true },
    tooltip: {
      ...tooltipBase(), trigger: "axis",
      formatter: p => {
        const i = p[0].dataIndex;
        const v = data[i];
        const mark = highlight && daily[i] && daily[i].date >= highlight.from && daily[i].date <= highlight.to ? " · 筛选内" : "";
        return `<b>${daily[i].date}</b>${mark}<br/>${esc(name)} <b>${v === null || v === undefined ? "未记录" : fmtNum(v)}</b>${unit ? esc(unit) : ""}`;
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
    dataZoom: daily.length > 60 ? [{ type: "inside", start: zoomStart, end: 100 }] : [],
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
      markArea: area.length ? {
        silent: true,
        itemStyle: { color: "rgba(47,107,88,.07)" },
        label: { show: true, position: "insideTop", color: "#2f6b58", fontSize: 10, formatter: "当前筛选" },
        data: area,
      } : undefined,
    }],
  };
}

function paint(stats, apps, entries, gstats, gentries) {
  ensureTheme();
  const days = rangeDays();
  const numericFields = (stats.fields || []).filter(f => f.type === "number" && f.overview !== false);
  let trendKey = S.trendField ?? "score";
  if (trendKey !== "score" && !numericFields.some(f => String(f.id) === String(trendKey))) trendKey = "score";
  S.trendField = trendKey;

  const host = document.getElementById("page-dashboard");
  host.innerHTML = `
    <div class="page-head">
      <div><h1>概览</h1><p class="sub">记录折算成热力值：好行为加分，消耗型行为扣分。</p></div>
      <div class="head-side"><a class="btn sm" href="#journal">${ICONS.edit}去记录</a></div>
    </div>
    ${rangeBarHTML()}
    ${kpiHTML(stats, apps, days)}
    <div class="chart-grid">
      <div class="chart-card">
        <div class="chart-head"><div><h3>目标进度</h3><p>目标按当前范围折算（每日目标 × 天数）</p></div></div>
        <div class="goals-wrap">${goalsHTML(stats, days)}</div>
      </div>
      <div class="chart-card">
        <div class="chart-head"><div><h3>字段覆盖</h3><p>每天各字段填了没有</p></div></div>
        <div class="cov-wrap">${coverageHTML(stats)}</div>
      </div>
      <div class="chart-card">
        <div class="chart-head"><div><h3>投递漏斗</h3><p>投递 → 有回应 → 面试 → Offer</p></div></div>
        <div class="chart short" id="chFunnel"></div>
      </div>
      <div class="chart-card">
        <div class="chart-head"><div><h3>平台分布</h3></div></div>
        <div class="chart short" id="chPlatform"></div>
      </div>
    </div>

    <div class="section-split"><span>历史与趋势</span></div>

    <div class="chart-grid">
      <div class="chart-card wide">
        <div class="chart-head">
          <div><h3>状态热力</h3><p id="heatSub">红=消耗，灰=无记录，越绿越充实</p></div>
          <div class="heat-tools">
            <span class="heat-stat" id="heatStat"></span>
            <div class="seg heat-seg">
              ${[["auto", "自动", "按数据量自动选择范围"], ["week", "本周", "本周 7 天"], ["month", "本月", "本月日历"], ["year", "本年", "全年热力图"]].map(([k, label, tip]) => `<button data-heat="${k}" title="${tip}" class="${(S.heatRange || "auto") === k ? "on" : ""}">${label}</button>`).join("")}
            </div>
            <div class="heat-legend"><i class="lg neg"></i>消耗<i class="lg zero"></i>0<i class="lg pos"></i>加分</div>
          </div>
        </div>
        <div id="heatBody" class="heat-body"></div>
      </div>
      <div class="chart-card wide">
        <div class="chart-head">
          <div><h3>指标趋势</h3><p>近 12 个月 · 灰带 = 当前范围 · 滚轮缩放</p></div>
          <div class="trend-fields">${`<button data-trend="score" class="${trendKey === "score" ? "on" : ""}">热力值</button>`}${numericFields.slice(0, 8).map(f => `<button data-trend="${f.id}" class="${String(trendKey) === String(f.id) ? "on" : ""}">${esc(f.name)}</button>`).join("")}</div>
        </div>
        <div class="chart" id="chTrend"></div>
      </div>
    </div>`;
  bindRangeBar(host, () => renderDashboard());
  host.querySelectorAll("[data-trend]").forEach(b => {
    b.onclick = () => {
      S.trendField = b.dataset.trend === "score" ? "score" : Number(b.dataset.trend);
      paint(stats, apps, entries, gstats, gentries);
    };
  });
  host.querySelectorAll("[data-heat]").forEach(b => {
    b.onclick = () => {
      S.heatRange = b.dataset.heat;
      paint(stats, apps, entries, gstats, gentries);
    };
  });

  paintHeat(gstats);

  const trendField = trendKey === "score" ? null : numericFields.find(f => String(f.id) === String(trendKey));
  if (trendKey === "score" || trendField) {
    chart("chTrend", trendOption(gstats.daily || [], gentries, trendKey, { from: S.range.from, to: S.range.to }));
  } else {
    document.getElementById("chTrend").innerHTML = `<div class="empty" style="padding-top:60px"><b>没有可画的指标</b>添加一个数字字段后这里会有趋势线。</div>`;
  }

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
    document.getElementById("chPlatform").innerHTML = `<div class="empty" style="padding-top:44px"><b>本期还没有投递</b>换个范围，或去「投递」页新增。</div>`;
  }
}

export async function renderDashboard() {
  const host = document.getElementById("page-dashboard");
  ensureRange();
  host.innerHTML = `<div class="empty">加载中…</div>`;
  try {
    const today = todayStr();
    const gFrom = addDays(today, -364);
    const q = rangeQuery();
    const [stats, apps, entries, gstats, gentries] = await Promise.all([
      api(`/api/stats?${q}`),
      api(`/api/applications/stats?${q}`),
      api(`/api/entries?${q}&limit=5000`),
      api(`/api/stats?from=${gFrom}&to=${today}&heatDays=740`),
      api(`/api/entries?from=${gFrom}&to=${today}&limit=5000`),
    ]);
    S.stats = stats;
    S.appStats = apps;
    // 趋势用连续日期轴：没有记录的日子留空，不要把两个记录日硬连成一条线
    const gMap = new Map((gstats.daily || []).map(d => [d.date, d]));
    const gDaily = [];
    for (let d = gFrom; d <= today; d = addDays(d, 1)) {
      gDaily.push(gMap.get(d) || { date: d, score: null, scores: {}, filled: 0 });
    }
    gstats.daily = gDaily;
    paint(stats, apps, entries, gstats, gentries);
  } catch (e) {
    host.innerHTML = `<div class="empty"><b>加载失败</b>${esc(e.message)}</div>`;
  }
}