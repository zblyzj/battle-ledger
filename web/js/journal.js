import {
  S, api, esc, fmtNum, fmtSigned, ICONS, toast, openDialog, closeDialog, confirmAction,
  todayStr, addDays, startOfWeek, weekdayCN, weekdayShort, monthDayCN as md,
  fieldState, groupFields,
} from "./core.js";

const WEEK_LABELS = ["一", "二", "三", "四", "五", "六", "日"];

function entryFor(date) {
  return S.entries.find(e => e.date === date) || null;
}

function valuesOfEntry(e) {
  return e ? e.values || {} : {};
}

function fieldInput(f, value) {
  const v = value === undefined || value === null ? "" : value;
  const common = `data-field="${f.id}"`;
  if (f.type === "number") {
    return `<div class="inline-unit"><input class="input" ${common} type="number" step="any" inputmode="decimal" value="${esc(v)}" placeholder="—">${f.unit ? `<span>${esc(f.unit)}</span>` : ""}</div>`;
  }
  if (f.type === "select") {
    return `<select class="select" ${common}><option value="">未选</option>${(f.options || []).map(o => `<option ${String(o) === String(v) ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
  }
  if (f.type === "boolean") {
    return `<select class="select" ${common}><option value="">未选</option><option value="1" ${v === 1 || v === "1" ? "selected" : ""}>是</option><option value="0" ${v === 0 || v === "0" ? "selected" : ""}>否</option></select>`;
  }
  return `<input class="input" ${common} value="${esc(v)}" placeholder="—">`;
}

const WEEK_ICON = {
  prev: '<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
};

function weekStrip() {
  const today = todayStr();
  const anchor = S.composerDate || today;
  const ws = startOfWeek(anchor);
  const we = addDays(ws, 6);
  const curWs = startOfWeek(today);
  const canNext = ws < curWs;
  const y1 = ws.slice(0, 4);
  const y2 = we.slice(0, 4);
  const range = y1 !== y2
    ? `${y1}年${md(ws)} – ${y2}年${md(we)}`
    : `${y1 === today.slice(0, 4) ? "" : y1 + "年"}${md(ws)} – ${md(we)}`;
  return `<div class="weeknav">
    <div class="weeknav-main">
      <button class="wnav" data-week="-7" title="上一周" aria-label="上一周">${WEEK_ICON.prev}</button>
      <span class="weeknav-label">${range}</span>
      <button class="wnav" data-week="7" title="下一周" aria-label="下一周" ${canNext ? "" : "disabled"}>${WEEK_ICON.next}</button>
    </div>
    ${ws === curWs ? `<span class="hint">本周</span>` : `<button class="btn ghost sm" data-week-now>回到本周</button>`}
  </div>
  <div class="weekstrip">${Array.from({ length: 7 }, (_, i) => {
    const d = addDays(ws, i);
    const rec = entryFor(d);
    const dotCls = Number(rec?.score || 0) < 0 ? " neg" : "";
    const cls = ["day-cell", rec ? "has" : "", d === today ? "today" : "", d === anchor ? "selected" : "", d > today ? "future" : ""].filter(Boolean).join(" ");
    return `<button class="${cls}" data-day="${d}" title="${md(d)} ${weekdayShort(d)}" ${d > today ? "disabled" : ""}>
      <span class="wd">${WEEK_LABELS[i]}</span><b>${+d.slice(8, 10)}</b><span class="dot${dotCls}"></span>
    </button>`;
  }).join("")}</div>`;
}

let composerBaseline = null;

function composerSnapshot() {
  const data = collectComposer();
  const values = {};
  Object.keys(data.values).sort((a, b) => Number(a) - Number(b)).forEach(k => {
    const v = String(data.values[k] ?? "").trim();
    if (v !== "") values[k] = v;
  });
  return JSON.stringify({ date: data.date, summary: data.summary, note: data.note, values });
}

function composerDirty() {
  return composerBaseline !== null && composerSnapshot() !== composerBaseline;
}

async function canLeaveComposer() {
  if (!composerDirty()) return true;
  return await confirmAction({
    title: "当前内容还没保存",
    message: "切换日期会丢掉已经输入的内容。要继续吗？",
    confirmText: "继续切换",
    cancelText: "留在这里",
  });
}

function chipField(f, v) {
  const id = `c-${f.id}`;
  const control = f.type === "select"
    ? `<select id="${id}" data-field="${f.id}"><option value="">—</option>${(f.options || []).map(o => `<option ${String(o) === String(v ?? "") ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`
    : f.type === "boolean"
      ? `<select id="${id}" data-field="${f.id}"><option value="">—</option><option value="1" ${String(v) === "1" ? "selected" : ""}>是</option><option value="0" ${String(v) === "0" ? "selected" : ""}>否</option></select>`
      : `<input id="${id}" data-field="${f.id}" type="${f.type === "number" ? "number" : "text"}" step="any" inputmode="decimal" value="${esc(v ?? "")}" placeholder="—">`;
  const tip = [f.weight ? `分值 ${fmtSigned(f.weight)}` : "不计分", f.target != null ? `目标 ${fmtNum(f.target)}${f.unit || ""}` : ""].filter(Boolean).join(" · ");
  return `<div class="chip-field ${f.type === "select" || f.type === "boolean" ? "wide" : ""}" title="${esc(f.name)}${tip ? " · " + esc(tip) : ""}">
    <label for="${id}">${esc(f.name)}</label>
    ${control}
    ${f.unit && f.type === "number" ? `<span class="unit">${esc(f.unit)}</span>` : ""}
  </div>`;
}

function composerHTML() {
  const date = S.composerDate || todayStr();
  const e = entryFor(date);
  const vals = valuesOfEntry(e);
  const journal = S.fields.filter(f => f.journal !== false);
  const quick = journal.filter(f => f.quick).slice(0, 8);
  const quickIds = new Set(quick.map(f => f.id));
  const rest = journal.filter(f => !quickIds.has(f.id));
  const isToday = date === todayStr();

  return `<div class="card composer" id="composer">
    <div class="composer-head">
      <div class="composer-date">
        <span class="badge">${isToday ? "今天" : "补录"}</span>
        <input class="input sm" type="date" id="composerDate" value="${date}" style="width:auto;height:30px;padding:0 8px;border-color:var(--line)">
        <span>${weekdayShort(date)}</span>
        ${e ? `<span class="hint" style="margin-left:2px">已有记录 · 保存即更新</span>` : ""}
      </div>
      <div style="display:flex;align-items:center;gap:12px">
        ${e ? `<span class="hint">上次更新 ${new Date(e.updatedAt || Date.now()).toLocaleString("zh-CN", { hour12: false }).slice(5)}</span>` : ""}
        <a class="hint-link" href="#settings">字段设置</a>
      </div>
    </div>
    <textarea class="main" id="composerSummary" rows="2" placeholder="今天做了什么？一两句话就行——投了几份简历、做了什么、学到什么…">${esc(e ? e.summary || "" : "")}</textarea>
    ${quick.length ? `<div class="quick"><div class="chip-fields">${quick.map(f => chipField(f, vals[f.id])).join("")}</div></div>` : ""}
    ${rest.length ? `<div class="composer-fields">
      ${groupFields(rest).map(([g, list]) =>
        `<div class="group-head">${esc(g)}</div>` + list.map(f => `<div class="field"><label>${esc(f.name)}${f.unit ? ` · ${esc(f.unit)}` : ""}${f.weight ? `<span class="w-tag ${f.weight < 0 ? "neg" : "pos"}">${fmtSigned(f.weight)}</span>` : ""}</label>${fieldInput(f, vals[f.id])}</div>`).join("")
      ).join("")}
    </div>` : ""}
    <div class="composer-note">
      <label>补充 / 复盘（可选）</label>
      <textarea class="textarea" id="composerNote" rows="2" placeholder="更细的记录、想法、卡点…">${esc(e ? e.note || "" : "")}</textarea>
    </div>
    <div class="composer-foot">
      <span class="hint">没填的字段算 0 分，不会倒扣</span>
      <span class="spacer"></span>
      <span class="unsaved" id="unsavedHint">未保存</span>
      <span class="kbd-hint"><kbd>Ctrl</kbd> + <kbd>Enter</kbd> 保存</span>
      <button class="btn primary" id="saveEntry">${e ? "保存修改" : "保存记录"}</button>
    </div>
  </div>`;
}

function pillFor(f, v) {
  const st = f.period === "day" ? fieldState(f, v) : "none";
  const cls = st !== "none" ? " " + st : "";
  return `<span class="pill${cls}" title="${esc(f.name)}${f.target != null ? ` · 目标 ${fmtNum(f.target)}${esc(f.unit || "")}` : ""}">
    ${esc(f.name)} <b>${esc(typeof v === "number" ? fmtNum(v) : v)}</b>${f.unit ? `<span style="opacity:.6">${esc(f.unit)}</span>` : ""}
  </span>`;
}

function entryHTML(e) {
  const d = e.date;
  const fields = S.fields;
  const vals = e.values || {};
  const items = fields.filter(f => {
    const v = vals[f.id];
    if (v === undefined || v === null || v === "") return false;
    return !(typeof v === "number" && v === 0);
  }).map(f => pillFor(f, vals[f.id]));
  const shown = items.slice(0, 8);
  const more = items.length - shown.length;
  const score = Number(e.score || 0);
  const summary = (e.summary || "").trim();
  const note = (e.note || "").trim();
  const lines = summary || note.split("\n")[0] || "（只记了指标）";
  const extraNote = summary ? note : note.split("\n").slice(1).join("\n").trim();
  const longNote = extraNote.length > 120;
  return `<article class="entry" data-entry="${e.id}">
    <div class="entry-date">
      <b>${+d.slice(8, 10)}</b>
      <span>${+d.slice(5, 7)}月</span>
      <span class="wd">${weekdayShort(d)}</span>
    </div>
    <div class="entry-body">
      <div class="entry-summary ${summary ? "" : "empty"}">${esc(lines)}</div>
      ${extraNote ? `<div class="entry-note" id="note-${e.id}">${esc(extraNote)}</div>${longNote ? `<button class="link-btn" data-expand="${e.id}">展开全文</button>` : ""}` : ""}
      ${(items.length || score) ? `<div class="entry-pills">${score ? `<span class="score-badge ${score > 0 ? "pos" : "neg"}">热力 ${fmtSigned(score)}</span>` : ""}${shown.join("")}${more > 0 ? `<span class="pill">+${more}</span>` : ""}</div>` : ""}
    </div>
    <div class="entry-actions">
      <button data-edit="${e.id}" title="编辑">${ICONS.edit}</button>
      <button class="del" data-del="${e.id}" title="删除">${ICONS.trash}</button>
    </div>
  </article>`;
}

function timelineHTML() {
  const q = (S.timelineQuery || "").trim().toLowerCase();
  let list = S.entries;
  if (q) {
    list = list.filter(e => [e.date, e.summary, e.note, ...Object.values(e.values || {})].join(" ").toLowerCase().includes(q));
  }
  if (!list.length) {
    if (!S.entries.length) {
      return `<div class="card empty"><div class="icon">${ICONS.book}</div><b>还没有记录</b>写下今天做了什么，哪怕只有一句。<br><button class="btn primary sm" data-empty-add>记下第一笔</button></div>`;
    }
    return `<div class="empty"><b>没有匹配的记录</b>换个关键词试试。</div>`;
  }
  const groups = new Map();
  list.forEach(e => {
    const key = e.date.slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  });
  return [...groups.entries()].map(([ym, rows]) => {
    const [y, m] = ym.split("-");
    return `<div class="month-label">${y} 年 ${+m} 月</div>${rows.map(entryHTML).join("")}`;
  }).join("");
}

function statsLine() {
  const st = S.stats;
  if (!st) return "";
  const s = st.summary;
  return `<div class="head-side">
    <span class="pill">本周热力 <b>${fmtSigned(s.scoreTotal)}</b></span>
    <span class="pill">连续 <b>${s.streak}</b> 天</span>
    <span class="pill">本周 <b>${s.weekDays}</b>/7</span>
    <span class="pill">累计 <b>${s.recordedDays}</b> 天</span>
  </div>`;
}

export async function renderJournal() {
  const host = document.getElementById("page-journal");
  host.innerHTML = `<div class="empty">加载中…</div>`;
  const today = todayStr();
  const from = addDays(today, -400);
  const [entries, stats] = await Promise.all([
    api(`/api/entries?from=${from}&to=${today}&limit=900`),
    api(`/api/stats?from=${startOfWeek(today)}&to=${today}`),
  ]);
  S.entries = entries;
  S.stats = stats;
  if (!S.composerDate) S.composerDate = today;

  host.innerHTML = `
    <div class="page-head">
      <div>
        <h1>记录</h1>
        <p class="sub">没有必做项。做了什么就记什么，平台只负责把你的记录整理清楚。</p>
      </div>
      ${statsLine()}
    </div>
    <div id="weekNav">${weekStrip()}</div>
    ${composerHTML()}
    <div class="timeline-tools">
      <h2>时间线</h2>
      <div class="search">${ICONS.search}<input id="timelineSearch" placeholder="搜索记录…" value="${esc(S.timelineQuery || "")}"></div>
    </div>
    <div id="timeline">${timelineHTML()}</div>`;

  bindComposer();
  bindWeekNav();
  bindTimeline();
}

function bindWeekNav() {
  const nav = document.getElementById("weekNav");
  if (!nav) return;
  nav.querySelectorAll("[data-week]").forEach(btn => {
    btn.onclick = async () => {
      const base = S.composerDate || todayStr();
      let next = addDays(base, Number(btn.dataset.week));
      const today = todayStr();
      if (next > today) next = today;
      if (!(await canLeaveComposer())) return;
      S.composerDate = next;
      renderComposerOnly();
      nav.querySelector(".weekstrip .selected")?.focus();
    };
  });
  nav.querySelectorAll(".weekstrip [data-day]").forEach(btn => {
    btn.onclick = async () => {
      const day = btn.dataset.day;
      if (day === S.composerDate) { document.getElementById("composerSummary")?.focus(); return; }
      if (!(await canLeaveComposer())) return;
      S.composerDate = day;
      renderComposerOnly();
      document.querySelector(".composer")?.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => document.getElementById("composerSummary")?.focus(), 260);
    };
  });
  const now = nav.querySelector("[data-week-now]");
  if (now) now.onclick = async () => {
    if (!(await canLeaveComposer())) return;
    S.composerDate = todayStr();
    renderComposerOnly();
  };
}

function renderWeekNav() {
  const el = document.getElementById("weekNav");
  if (!el) return;
  el.innerHTML = weekStrip();
  bindWeekNav();
}

function bindComposer() {
  const host = document.getElementById("page-journal");
  const dateInput = document.getElementById("composerDate");
  dateInput.onchange = async () => {
    const next = dateInput.value;
    if (!next || next === S.composerDate) { dateInput.value = S.composerDate || todayStr(); return; }
    if (next > todayStr()) { toast("记录日期不能晚于今天", "err"); dateInput.value = S.composerDate || todayStr(); return; }
    if (!(await canLeaveComposer())) { dateInput.value = S.composerDate || todayStr(); return; }
    S.composerDate = next;
    renderComposerOnly();
    document.getElementById("composerSummary")?.focus();
  };

  document.getElementById("saveEntry").onclick = saveComposer;
  const summary = document.getElementById("composerSummary");
  summary.oninput = () => { summary.style.height = "auto"; summary.style.height = Math.max(64, summary.scrollHeight) + "px"; };
  summary.style.height = "auto"; summary.style.height = Math.max(64, summary.scrollHeight) + "px";
  summary.onkeydown = e => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); saveComposer(); } };

  composerBaseline = composerSnapshot();
  const markDirty = () => {
    const hint = document.getElementById("unsavedHint");
    if (hint) hint.classList.toggle("on", composerDirty());
  };
  host.querySelectorAll(".composer input, .composer select, .composer textarea").forEach(el => {
    el.addEventListener("input", markDirty);
    el.addEventListener("change", markDirty);
  });
}

function renderComposerOnly() {
  const old = document.querySelector(".composer");
  if (!old) return;
  old.outerHTML = composerHTML();
  bindComposer();
  renderWeekNav();
}

function collectComposer() {
  const values = {};
  document.querySelectorAll(".composer [data-field]").forEach(el => {
    const id = Number(el.dataset.field);
    values[id] = el.value;
  });
  return {
    date: document.getElementById("composerDate").value || todayStr(),
    summary: document.getElementById("composerSummary").value.trim(),
    note: (document.getElementById("composerNote")?.value || "").trim(),
    values,
  };
}

async function saveComposer() {
  const data = collectComposer();
  const hasAny = data.summary || data.note || Object.values(data.values).some(v => String(v).trim() !== "");
  if (!hasAny) { toast("先写点什么再保存", "err"); return; }
  const btn = document.getElementById("saveEntry");
  btn.disabled = true;
  try {
    const res = await api("/api/entries", { method: "POST", body: data });
    toast(res.created ? "已记下" : "已更新", "ok");
    S.composerDate = data.date;
    await renderJournal();
    document.getElementById("composerSummary")?.focus();
  } catch (e) {
    toast(e.message, "err");
  } finally {
    if (btn) btn.disabled = false;
  }
}

function bindTimeline() {
  const host = document.getElementById("page-journal");
  const search = document.getElementById("timelineSearch");
  search.oninput = () => {
    S.timelineQuery = search.value;
    document.getElementById("timeline").innerHTML = timelineHTML();
    bindTimelineActions();
  };
  bindTimelineActions();
}

function bindTimelineActions() {
  const host = document.getElementById("page-journal");
  host.querySelectorAll("[data-edit]").forEach(b => {
    b.onclick = () => openEntryDialog(Number(b.dataset.edit));
  });
  host.querySelectorAll("[data-del]").forEach(b => {
    b.onclick = async () => {
      const id = Number(b.dataset.del);
      const entry = S.entries.find(e => e.id === id);
      const ok = await confirmAction({
        title: "删除这天的记录？",
        message: `${entry ? md(entry.date) : ""} 的记录和字段值会一起删除，不能恢复。`,
        confirmText: "删除", danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/entries/${id}`, { method: "DELETE" });
        toast("已删除", "ok");
        await renderJournal();
      } catch (e) { toast(e.message, "err"); }
    };
  });
  host.querySelectorAll("[data-expand]").forEach(b => {
    b.onclick = () => {
      const n = document.getElementById("note-" + b.dataset.expand);
      const open = n.classList.toggle("open");
      b.textContent = open ? "收起" : "展开全文";
    };
  });
  host.querySelectorAll("[data-empty-add]").forEach(b => {
    b.onclick = () => { document.getElementById("composerSummary")?.focus(); };
  });
}

/* ---------- 完整编辑弹窗 ---------- */
export async function openEntryDialog(arg) {
  let entry = null;
  let date;
  if (typeof arg === "number") {
    entry = S.entries.find(e => e.id === arg) || await api(`/api/entries/${arg}`);
    date = entry?.date || todayStr();
  } else {
    date = typeof arg === "string" && arg ? arg : (S.composerDate || todayStr());
    entry = S.entries.find(e => e.date === date) || null;
    if (!entry) {
      const rows = await api(`/api/entries?from=${date}&to=${date}&limit=1`);
      entry = rows[0] || null;
    }
    if (entry) date = entry.date;
  }
  const vals = entry ? entry.values || {} : {};
  const dlg = document.getElementById("entryDialog");

  dlg.innerHTML = `<div class="dialog-panel">
    <div class="dialog-head">
      <div><h3>${entry ? "编辑记录" : "新增记录"}</h3><p>${md(date)} ${weekdayShort(date)} · 空着也没关系，想记什么记什么</p></div>
      <button class="x" data-x>${ICONS.close}</button>
    </div>
    <div class="dialog-body">
      <div class="form-grid">
        <div class="field"><label>日期</label><input class="input" type="date" id="edDate" value="${date}"></div>
      </div>
      <div class="field" style="margin-top:14px"><label>今天做了什么</label>
        <textarea class="textarea" id="edSummary" rows="3" placeholder="写下今天完成的事…">${esc(entry ? entry.summary || "" : "")}</textarea>
      </div>
      ${groupFields(S.fields).map(([g, list]) => `<div class="field-group"><h4>${esc(g)}</h4><div class="group-grid">
        ${list.map(f => `<div class="field"><label>${esc(f.name)}${f.unit ? ` · ${esc(f.unit)}` : ""}</label>${fieldInput(f, vals[f.id])}</div>`).join("")}
      </div></div>`).join("")}
      <div class="field-group"><h4>补充 / 复盘</h4>
        <textarea class="textarea" id="edNote" rows="3" placeholder="更细的记录、想法、卡点…">${esc(entry ? entry.note || "" : "")}</textarea>
      </div>
    </div>
    <div class="dialog-foot">
      ${entry ? `<button class="btn danger sm" data-del-entry>${ICONS.trash}删除</button>` : ""}
      <span class="spacer"></span>
      <button class="btn" data-cancel>取消</button>
      <button class="btn primary" data-save>${entry ? "保存修改" : "保存记录"}</button>
    </div>
  </div>`;

  const close = () => closeDialog("entryDialog");
  dlg.querySelector("[data-x]").onclick = close;
  dlg.querySelector("[data-cancel]").onclick = close;

  const gather = () => {
    const values = {};
    dlg.querySelectorAll(".dialog-body [data-field]").forEach(el => { values[Number(el.dataset.field)] = el.value; });
    return {
      date: dlg.querySelector("#edDate").value,
      summary: dlg.querySelector("#edSummary").value.trim(),
      note: dlg.querySelector("#edNote").value.trim(),
      values,
    };
  };

  dlg.querySelector("[data-save]").onclick = async () => {
    const data = gather();
    if (!data.date) { toast("请选择日期", "err"); return; }
    try {
      if (entry) await api(`/api/entries/${entry.id}`, { method: "PUT", body: data });
      else await api("/api/entries", { method: "POST", body: data });
      toast(entry ? "已保存" : "已记下", "ok");
      close();
      await renderJournal();
    } catch (e) { toast(e.message, "err"); }
  };

  if (entry) {
    dlg.querySelector("[data-del-entry]").onclick = async () => {
      const ok = await confirmAction({ title: "删除这天的记录？", message: "记录和字段值会一起删除，不能恢复。", confirmText: "删除", danger: true });
      if (!ok) return;
      await api(`/api/entries/${entry.id}`, { method: "DELETE" });
      toast("已删除", "ok");
      close();
      await renderJournal();
    };
  }

  openDialog("entryDialog");
  setTimeout(() => dlg.querySelector("#edSummary")?.focus(), 60);
}
