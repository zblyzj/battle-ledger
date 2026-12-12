/* 公共状态、请求、工具、确认框、图标 */
export const S = {
  meta: null, fields: [], groups: [], settings: {}, statuses: [],
  entries: [], stats: null, apps: [], appStats: null, appSelected: new Set(),
  page: "journal",
  composerDate: null,
  trendField: "score",
  heatRange: "auto",
  range: { key: "week", from: null, to: null },
  chartInstances: [],
};

export const pad = n => String(n).padStart(2, "0");
export const fmtDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => fmtDate(new Date());
export const parseDate = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return fmtDate(d); };
export const startOfWeek = s => { const d = parseDate(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return fmtDate(d); };
export const endOfWeek = s => addDays(startOfWeek(s), 6);
export const startOfMonth = s => s.slice(0, 8) + "01";
export const endOfMonth = s => { const d = parseDate(s); d.setMonth(d.getMonth() + 1, 0); return fmtDate(d); };
export const weekdayCN = s => "日一二三四五六"[parseDate(s).getDay()];
export const weekdayShort = s => "周" + weekdayCN(s);
export const monthDayCN = s => `${+s.slice(5, 7)}月${+s.slice(8, 10)}日`;
export const diffDays = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);

export function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
export function fmtNum(v, digits = 1) {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v);
  if (!Number.isFinite(n)) return esc(v);
  if (Number.isInteger(n)) return n.toLocaleString("zh-CN");
  const p = Math.pow(10, digits);
  return (Math.round(n * p) / p).toLocaleString("zh-CN");
}
export function fmtCompact(v) {
  const n = Number(v) || 0;
  if (n >= 10000) return (Math.round(n / 1000) / 10) + "万";
  return fmtNum(n);
}

export function fmtSigned(v) {
  const n = Number(v) || 0;
  if (Math.abs(n) < 0.05) return "0";
  return (n > 0 ? "+" : "") + fmtNum(n);
}

export const ICONS = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
  chart: '<svg viewBox="0 0 24 24"><path d="M3 3v18h18"/><path d="m7 14 4-4 4 3 5-6"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></svg>',
  upload: '<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/></svg>',
};

export async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...opts,
    body: opts.body && typeof opts.body !== "string" ? JSON.stringify(opts.body) : opts.body,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new Error((data && data.error) || `请求失败 (${res.status})`);
  return data;
}

let toastTimer = null;
export function toast(msg, type = "") {
  const box = document.getElementById("toast");
  const el = document.createElement("div");
  el.className = "toast " + type;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

export function openDialog(id) {
  const d = document.getElementById(id);
  if (typeof d.showModal === "function") d.showModal();
  else d.setAttribute("open", "");
}

export function closeDialog(id) {
  const d = document.getElementById(id);
  if (d.open) d.close();
  else d.removeAttribute("open");
}

export function confirmAction({ title, message = "", confirmText = "确定", cancelText = "取消", danger = false, secondaryText = "" }) {
  return new Promise(resolve => {
    const d = document.getElementById("confirmDialog");
    d.innerHTML = `<div class="dialog-panel" style="max-width:420px">
      <div class="dialog-head"><div><h3>${esc(title)}</h3>${message ? `<p>${esc(message)}</p>` : ""}</div>
        <button class="x" data-x>${ICONS.close}</button></div>
      <div class="dialog-foot" style="border-top:0;background:transparent;padding-top:6px">
        ${secondaryText ? `<button class="btn danger" data-secondary>${esc(secondaryText)}</button>` : ""}
        <span class="spacer"></span>
        <button class="btn" data-cancel>${esc(cancelText)}</button>
        <button class="btn ${danger ? "danger" : "primary"}" data-ok>${esc(confirmText)}</button>
      </div></div>`;
    const done = v => { d.close(); resolve(v); };
    d.querySelector("[data-x]").onclick = () => done(false);
    d.querySelector("[data-cancel]").onclick = () => done(false);
    d.querySelector("[data-ok]").onclick = () => done(true);
    if (secondaryText) d.querySelector("[data-secondary]").onclick = () => done("secondary");
    d.oncancel = e => { e.preventDefault(); done(false); };
    d.showModal();
  });
}

export async function refreshMeta() {
  const meta = await api("/api/meta");
  S.meta = meta;
  S.fields = meta.fields;
  S.groups = meta.groups;
  S.settings = meta.settings;
  S.statuses = meta.statuses;
  const badge = document.getElementById("dayBadge");
  if (badge) badge.textContent = `空窗期第 ${meta.dayNumber} 天`;
  const label = document.getElementById("todayLabel");
  if (label) {
    const t = meta.today;
    label.textContent = `${monthDayCN(t)} ${weekdayShort(t)}`;
  }
  return meta;
}

export function fieldById(id) {
  return S.fields.find(f => String(f.id) === String(id)) || null;
}

export function fieldState(field, value) {
  if (value === null || value === undefined || field.target === null || field.target === undefined) return "none";
  const v = Number(value), t = Number(field.target);
  const ex = field.excellent === null || field.excellent === undefined ? null : Number(field.excellent);
  if (field.direction === "none") return "none";
  if (field.direction === "down") {
    if (ex !== null && v <= ex) return "excellent";
    return v <= t ? "pass" : "over";
  }
  if (ex !== null && v >= ex) return "excellent";
  return v >= t ? "pass" : "below";
}

export function groupFields(fields = S.fields) {
  const map = new Map();
  fields.forEach(f => {
    if (!map.has(f.group)) map.set(f.group, []);
    map.get(f.group).push(f);
  });
  return [...map.entries()];
}

export function typeLabel(t) {
  return { number: "数字", text: "文本", select: "下拉", boolean: "是/否" }[t] || t;
}
export function aggLabel(a) {
  return { sum: "求和", avg: "平均", max: "最大", min: "最小", count: "计数", last: "取最后" }[a] || a;
}
export function directionLabel(d) {
  return { up: "越高越好", down: "越低越好", none: "只看记录" }[d] || d;
}
export function periodLabel(p) {
  return { day: "每日", week: "每周", month: "每月", none: "不设" }[p] || p;
}

export function statusClass(s) {
  const safe = ["已投递", "已查看", "沟通中", "面试", "Offer", "已拒绝", "无回应"];
  return "st-" + (safe.includes(s) ? s : "已投递");
}

export function debounce(fn, ms = 220) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export function disposeCharts() {
  S.chartInstances.forEach(c => { try { c.dispose(); } catch {} });
  S.chartInstances = [];
}

/* ---------- 统一的日期范围筛选（概览 / 投递共用） ---------- */
export const RANGES = [
  { key: "today", label: "今天" },
  { key: "week", label: "本周" },
  { key: "month", label: "本月" },
  { key: "30d", label: "近 30 天" },
  { key: "90d", label: "近 90 天" },
  { key: "all", label: "全部" },
];

export function rangeOf(key) {
  const today = todayStr();
  if (key === "today") return { from: today, to: today };
  if (key === "week") return { from: startOfWeek(today), to: today };
  if (key === "month") return { from: startOfMonth(today), to: today };
  if (key === "30d") return { from: addDays(today, -29), to: today };
  if (key === "90d") return { from: addDays(today, -89), to: today };
  const start = S.settings && S.settings.start_date;
  return { from: start && start < today ? start : addDays(today, -729), to: today };
}

export function ensureRange() {
  if (!S.range.from || !S.range.to) {
    const r = rangeOf(S.range.key || "week");
    S.range.from = r.from;
    S.range.to = r.to;
  }
  if (S.range.from > S.range.to) S.range.from = S.range.to;
  return S.range;
}

export function rangeDays() {
  ensureRange();
  return Math.max(1, diffDays(S.range.from, S.range.to) + 1);
}

export function rangeLabel() {
  ensureRange();
  if (S.range.from === S.range.to) return monthDayCN(S.range.from);
  return `${monthDayCN(S.range.from)} – ${monthDayCN(S.range.to)}`;
}

export function rangeQuery() {
  ensureRange();
  return `from=${S.range.from}&to=${S.range.to}`;
}

export function rangeBarHTML() {
  ensureRange();
  const isCustom = S.range.key === "custom";
  return `<div class="range-bar" data-range-bar>
    <div class="seg">${RANGES.map(r => `<button data-range="${r.key}" class="${!isCustom && S.range.key === r.key ? "on" : ""}">${r.label}</button>`).join("")}<button data-range="custom" class="${isCustom ? "on" : ""}">自定义</button></div>
    ${isCustom ? `<span class="range-custom">
      <input type="date" data-range-from value="${esc(S.range.from)}">
      <span>–</span>
      <input type="date" data-range-to value="${esc(S.range.to)}">
    </span>` : ""}
    <span class="range-dates">${rangeLabel()} · 共 ${rangeDays()} 天</span>
  </div>`;
}

export function bindRangeBar(host, onChange) {
  const bar = host.querySelector("[data-range-bar]");
  if (!bar) return;
  bar.querySelectorAll("[data-range]").forEach(btn => {
    btn.onclick = () => {
      const key = btn.dataset.range;
      if (key === "custom") { S.range.key = "custom"; onChange(); return; }
      S.range.key = key;
      const r = rangeOf(key);
      S.range.from = r.from; S.range.to = r.to;
      onChange();
    };
  });
  const f = bar.querySelector("[data-range-from]");
  const t = bar.querySelector("[data-range-to]");
  if (!f || !t) return;
  const apply = () => {
    if (!f.value || !t.value) return;
    let from = f.value, to = t.value;
    if (from > to) { const tmp = from; from = to; to = tmp; }
    S.range.from = from; S.range.to = to; S.range.key = "custom";
    onChange();
  };
  f.onchange = apply;
  t.onchange = apply;
}