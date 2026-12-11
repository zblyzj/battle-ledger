import {
  listFields, listEntries, todayStr, startOfWeek, endOfWeek,
  startOfMonth, endOfMonth, addDays, diffDays,
} from "./db.js";
import { fieldScore, round1 } from "./score.js";

function valuesOf(entries, field) {
  const nums = [];
  let filled = 0;
  for (const e of entries) {
    const v = e.values[field.id];
    if (v === undefined || v === null || v === "") continue;
    filled++;
    if (field.type === "number" && Number.isFinite(Number(v))) nums.push(Number(v));
  }
  return { nums, filled };
}

export function aggValue(field, entries) {
  const { nums, filled } = valuesOf(entries, field);
  if (field.agg === "count") return filled ? filled : null;
  if (!nums.length) return null;
  if (field.agg === "avg") return nums.reduce((a, b) => a + b, 0) / nums.length;
  if (field.agg === "max") return Math.max(...nums);
  if (field.agg === "min") return Math.min(...nums);
  if (field.agg === "last") return nums[nums.length - 1];
  return nums.reduce((a, b) => a + b, 0);
}

export function goalState(field, value) {
  if (value === null || value === undefined || field.target === null || field.target === undefined) {
    return { state: "none", pct: null };
  }
  const v = Number(value);
  const t = Number(field.target);
  const ex = field.excellent === null || field.excellent === undefined ? null : Number(field.excellent);
  if (field.direction === "down") {
    let state = v <= t ? "pass" : "over";
    if (ex !== null && v <= ex) state = "excellent";
    const pct = t === 0 ? (v === 0 ? 100 : 0) : Math.min(120, (t / Math.max(v, 0.0001)) * 100);
    return { state, pct };
  }
  if (field.direction === "none") return { state: "none", pct: null };
  let state = v >= t ? "pass" : "below";
  if (ex !== null && v >= ex) state = "excellent";
  const pct = t === 0 ? 100 : Math.min(160, (v / t) * 100);
  return { state, pct };
}

function round(v, digits = 1) {
  if (v === null || v === undefined) return null;
  const p = Math.pow(10, digits);
  return Math.round(v * p) / p;
}

function periodRange(period, today) {
  if (period === "day") return { from: today, to: today };
  if (period === "month") return { from: startOfMonth(today), to: endOfMonth(today) };
  return { from: startOfWeek(today), to: endOfWeek(today) };
}

function periodLabel(period) {
  return period === "day" ? "今日" : period === "month" ? "本月" : "本周";
}

function dayScores(entry, fields) {
  const scores = {};
  let total = 0;
  for (const f of fields) {
    const s = fieldScore(f, entry.values[f.id]);
    if (s) { scores[f.id] = s; total += s; }
  }
  return { score: round1(total), scores };
}

export function buildStats(db, { from, to, heatDays = 364 } = {}) {
  const today = todayStr();
  const fields = listFields(db);
  const entries = listEntries(db, { from, to: to || today, limit: 5000 });
  const asc = entries.slice().reverse();

  const fieldStats = fields.map(f => {
    const { nums, filled } = valuesOf(entries, f);
    const value = aggValue(f, entries);
    return {
      id: f.id, name: f.name, group: f.group, unit: f.unit, type: f.type,
      agg: f.agg, weight: f.weight, overview: f.overview, filled, value: round(value, 2),
      sum: round(nums.reduce((a, b) => a + b, 0), 2),
      avg: nums.length ? round(nums.reduce((a, b) => a + b, 0) / nums.length, 2) : null,
      max: nums.length ? round(Math.max(...nums), 2) : null,
      min: nums.length ? round(Math.min(...nums), 2) : null,
    };
  });

  const goals = fields
    .filter(f => f.overview !== false && f.period !== "none" && f.target !== null && f.target !== undefined)
    .map(f => {
      const r = periodRange(f.period, today);
      const scoped = listEntries(db, { from: r.from, to: r.to, limit: 400 });
      const value = aggValue(f, scoped);
      const g = goalState(f, value);
      return {
        id: f.id, name: f.name, group: f.group, unit: f.unit, period: f.period,
        periodLabel: periodLabel(f.period), from: r.from, to: r.to,
        value: round(value, 2), target: f.target, excellent: f.excellent,
        direction: f.direction, agg: f.agg, weight: f.weight, state: g.state, pct: round(g.pct, 0),
      };
    });

  // current streak
  const dateSet = new Set(db.prepare("SELECT date FROM entry").all().map(r => r.date));
  let cursor = dateSet.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (dateSet.has(cursor)) { streak++; cursor = addDays(cursor, -1); }
  let best = 0, run = 0, prev = null;
  [...dateSet].sort().forEach(d => {
    run = prev && diffDays(prev, d) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  });

  const chars = entries.reduce((n, e) => n + (e.summary || "").length + (e.note || "").length, 0);
  const weekStart = startOfWeek(today);
  const weekDays = asc.filter(e => e.date >= weekStart && e.date <= today).length;
  const monthDays = asc.filter(e => e.date >= startOfMonth(today) && e.date <= today).length;

  // 每日热力值（本期）
  const daily = asc.map(e => {
    const { score, scores } = dayScores(e, fields);
    return {
      date: e.date,
      score,
      scores,
      filled: Object.keys(e.values).length,
      chars: (e.summary || "").length + (e.note || "").length,
    };
  });

  // 热力图：固定窗口，保证即使只有一天记录也能铺满日历
  const heatTo = today;
  const heatFrom = addDays(today, -(Math.max(7, heatDays) - 1));
  const heatEntries = listEntries(db, { from: heatFrom, to: heatTo, limit: 5000 });
  const heatByDate = new Map(heatEntries.map(e => [e.date, e]));
  const heatmap = [];
  for (let d = heatFrom; d <= heatTo; d = addDays(d, 1)) {
    const e = heatByDate.get(d);
    heatmap.push({ date: d, score: e ? dayScores(e, fields).score : null, filled: e ? Object.keys(e.values).length : 0 });
  }

  const scoreTotal = round1(daily.reduce((n, d) => n + d.score, 0));
  const scoreBest = daily.length ? Math.max(...daily.map(d => d.score)) : 0;
  const scoreWorst = daily.length ? Math.min(...daily.map(d => d.score)) : 0;
  const scoreAvg = daily.length ? round1(scoreTotal / daily.length) : 0;

  return {
    range: { from, to },
    today,
    heatFrom,
    heatTo,
    heatDays,
    summary: {
      entryCount: entries.length,
      recordedDays: dateSet.size,
      streak,
      bestStreak: best,
      weekDays,
      monthDays,
      chars,
      fieldCount: fields.length,
      scoreTotal,
      scoreAvg,
      scoreBest,
      scoreWorst,
    },
    fields: fieldStats,
    goals,
    daily,
    heatmap,
  };
}