import {
  S, api, esc, fmtNum, ICONS, toast, openDialog, closeDialog, confirmAction,
  todayStr, monthDayCN, weekdayShort, statusClass, debounce,
  ensureRange, rangeBarHTML, bindRangeBar, rangeQuery,
} from "./core.js";

const COMMON_PLATFORMS = ["BOSS直聘", "猎聘", "前程无忧", "智联招聘", "拉勾", "脉脉", "领英", "公司官网", "内推"];

function appFiltered() {
  const f = S.appFilter || {};
  const q = (f.q || "").trim().toLowerCase();
  return S.apps.filter(a => {
    if (f.status && f.status !== "all" && a.status !== f.status) return false;
    if (f.platform && f.platform !== "all" && a.platform !== f.platform) return false;
    if (q) {
      const hay = [a.company, a.position, a.platform, a.result, a.note, a.appliedAt].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function statCards(st) {
  return `<div class="app-stats">
    <div class="app-stat"><div class="k">本期投递</div><div class="v">${st.total}<small>份</small></div></div>
    <div class="app-stat"><div class="k">有回应</div><div class="v">${st.responded}<small>份</small></div></div>
    <div class="app-stat"><div class="k">本期有回应率</div><div class="v">${st.responseRate}<small>%</small></div></div>
    <div class="app-stat"><div class="k">面试</div><div class="v">${st.interviews}<small>场</small></div></div>
    <div class="app-stat"><div class="k">Offer</div><div class="v">${st.offers}<small>个</small></div></div>
  </div>`;
}

function statusSelect(a) {
  return `<select class="status-select ${statusClass(a.status)}" data-status="${a.id}">
    ${S.statuses.map(s => `<option ${s === a.status ? "selected" : ""}>${esc(s)}</option>`).join("")}
  </select>`;
}

function tableHTML(rows) {
  if (!rows.length) {
    return `<div class="table-wrap"><div class="empty"><div class="icon">${ICONS.send}</div><b>还没有投递记录</b>点「导入」把截图整理出的记录贴进来，或手动新增一条。<br><button class="btn primary sm" data-new-app>新增投递</button></div></div>`;
  }
  return `<div class="table-wrap apps-table-wrap"><table class="apps">
    <thead><tr><th class="sel"><input type="checkbox" id="appSelectAll" aria-label="全选当前列表"></th><th>公司</th><th>职位</th><th>平台</th><th>投递时间</th><th>状态</th><th>结果 / 备注</th><th></th></tr></thead>
    <tbody>${rows.map(a => `<tr>
      <td class="sel"><input type="checkbox" data-sel="${a.id}" ${S.appSelected.has(a.id) ? "checked" : ""} aria-label="选择 ${esc(a.company)}"></td>
      <td class="company">${esc(a.company)}</td>
      <td class="position" title="${esc(a.position)}">${esc(a.position || "—")}</td>
      <td class="muted">${esc(a.platform || "—")}</td>
      <td class="date">${esc(a.appliedAt)}</td>
      <td>${statusSelect(a)}</td>
      <td class="result" title="${esc([a.result, a.note].filter(Boolean).join(" · "))}">${esc([a.result, a.note].filter(Boolean).join(" · ") || "—")}</td>
      <td class="ops">
        ${a.link ? `<a class="btn icon" href="${esc(a.link)}" target="_blank" rel="noreferrer" title="打开链接" style="width:28px;height:28px;border:0;background:transparent;vertical-align:middle"><svg viewBox="0 0 24 24" style="width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:1.7"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg></a>` : ""}
        <button data-edit-app="${a.id}" title="编辑">${ICONS.edit}</button>
        <button class="del" data-del-app="${a.id}" title="删除">${ICONS.trash}</button>
      </td>
    </tr>`).join("")}</tbody>
  </table></div>
  <div class="app-cards">${rows.map(a => `<div class="app-card">
    <div class="row1"><label class="app-check"><input type="checkbox" data-sel="${a.id}" ${S.appSelected.has(a.id) ? "checked" : ""} aria-label="选择 ${esc(a.company)}"></label><div><div class="co">${esc(a.company)}</div><div class="pos">${esc(a.position || "—")}</div></div>${statusSelect(a)}</div>
    <div class="meta"><span>${esc(a.appliedAt)}</span><span>·</span><span>${esc(a.platform || "未填平台")}</span></div>
    ${a.result || a.note ? `<div class="res">${esc([a.result, a.note].filter(Boolean).join(" · "))}</div>` : ""}
    <div style="display:flex;justify-content:flex-end;gap:4px;margin-top:8px">
      <button class="btn ghost sm" data-edit-app="${a.id}">编辑</button>
      <button class="btn ghost sm" data-del-app="${a.id}" style="color:var(--danger)">删除</button>
    </div>
  </div>`).join("")}</div>`;
}

export async function renderApplications() {
  const host = document.getElementById("page-applications");
  ensureRange();
  host.innerHTML = `<div class="empty">加载中…</div>`;
  const q = rangeQuery();
  const [apps, st] = await Promise.all([api(`/api/applications?${q}&limit=3000`), api(`/api/applications/stats?${q}`)]);
  S.apps = apps;
  S.appStats = st;
  S.appFilter = S.appFilter || { q: "", status: "all", platform: "all" };
  S.appSelected = new Set([...(S.appSelected || new Set())].filter(id => apps.some(a => a.id === id)));

  const platforms = [...new Set(apps.map(a => a.platform).filter(Boolean))].sort();
  const rows = appFiltered();

  host.innerHTML = `
    <div class="page-head">
      <div><h1>投递</h1><p class="sub">截图交给 AI，生成记录后贴进来。这里只做统计和跟进。</p></div>
      <div class="head-side">
        <button class="btn" id="importApps">${ICONS.upload}导入</button>
        <a class="btn" href="/api/export.csv?${q}" download>${ICONS.download}CSV</a>
        <button class="btn primary" id="newApp">${ICONS.plus}新增</button>
      </div>
    </div>
    ${rangeBarHTML()}
    ${statCards(st)}
    <div class="toolbar">
      <span class="toolbar-label">列表内筛选</span>
      <div class="search">${ICONS.search}<input id="appSearch" placeholder="搜公司、职位、结果…" value="${esc(S.appFilter.q)}"></div>
      <select class="select sm" id="appStatus" style="width:auto">
        <option value="all">全部状态</option>
        ${S.statuses.map(s => `<option ${S.appFilter.status === s ? "selected" : ""}>${esc(s)}</option>`).join("")}
      </select>
      <select class="select sm" id="appPlatform" style="width:auto">
        <option value="all">全部平台</option>
        ${platforms.map(p => `<option ${S.appFilter.platform === p ? "selected" : ""}>${esc(p)}</option>`).join("")}
      </select>
      <span class="spacer"></span>
      <div id="selBar" class="sel-bar"></div>
      <span class="hint">筛后 ${rows.length} 条 / 本期 ${apps.length} 条</span>
    </div>
    <div id="appList">${tableHTML(rows)}</div>`;

  bindRangeBar(host, () => renderApplications());
  document.getElementById("newApp").onclick = () => openAppDialog(null);
  document.getElementById("importApps").onclick = openImportDialog;
  document.getElementById("appSearch").oninput = debounce(e => {
    S.appFilter.q = e.target.value;
    refreshAppList();
  }, 180);
  document.getElementById("appStatus").onchange = e => {
    S.appFilter.status = e.target.value;
    refreshAppList();
  };
  document.getElementById("appPlatform").onchange = e => {
    S.appFilter.platform = e.target.value;
    refreshAppList();
  };
  bindAppRows();
}

function visibleIds() {
  return appFiltered().map(a => a.id);
}

function syncSelectionUI() {
  const host = document.getElementById("page-applications");
  if (!host) return;
  const ids = visibleIds();
  const all = document.getElementById("appSelectAll");
  if (all) {
    const picked = ids.filter(id => S.appSelected.has(id)).length;
    all.checked = ids.length > 0 && picked === ids.length;
    all.indeterminate = picked > 0 && picked < ids.length;
  }
  const bar = document.getElementById("selBar");
  if (!bar) return;
  const n = S.appSelected.size;
  bar.classList.toggle("on", n > 0);
  bar.innerHTML = n ? `已选 <b>${n}</b> 条<button class="btn sm danger" id="batchDel">${ICONS.trash}删除</button><button class="btn ghost sm" id="clearSel">取消</button>` : "";
  if (n) {
    bar.querySelector("#batchDel").onclick = batchDeleteSelected;
    bar.querySelector("#clearSel").onclick = () => { S.appSelected.clear(); refreshAppList(); };
  }
}

function refreshAppList() {
  const list = document.getElementById("appList");
  if (!list) return;
  list.innerHTML = tableHTML(appFiltered());
  bindAppRows();
}

async function batchDeleteSelected() {
  const ids = [...S.appSelected];
  if (!ids.length) return;
  const ok = await confirmAction({
    title: `删除选中的 ${ids.length} 条投递？`,
    message: "删除后不能恢复。",
    confirmText: "删除", danger: true,
  });
  if (!ok) return;
  try {
    const res = await api("/api/applications/batch-delete", { method: "POST", body: { ids } });
    toast(`已删除 ${res.deleted} 条`, "ok");
    S.appSelected.clear();
    await renderApplications();
  } catch (e) { toast(e.message, "err"); }
}

function bindAppRows() {
  const host = document.getElementById("page-applications");
  host.querySelectorAll("[data-sel]").forEach(cb => {
    cb.onchange = () => {
      const id = Number(cb.dataset.sel);
      if (cb.checked) S.appSelected.add(id); else S.appSelected.delete(id);
      host.querySelectorAll(`[data-sel="${id}"]`).forEach(el => { el.checked = cb.checked; });
      syncSelectionUI();
    };
  });
  const selectAll = host.querySelector("#appSelectAll");
  if (selectAll) {
    selectAll.onchange = () => {
      const ids = visibleIds();
      ids.forEach(id => { if (selectAll.checked) S.appSelected.add(id); else S.appSelected.delete(id); });
      refreshAppList();
    };
  }
  syncSelectionUI();
  host.querySelectorAll("[data-new-app]").forEach(b => b.onclick = () => openAppDialog(null));
  host.querySelectorAll("[data-edit-app]").forEach(b => {
    b.onclick = () => openAppDialog(S.apps.find(a => a.id === Number(b.dataset.editApp)));
  });
  host.querySelectorAll("[data-del-app]").forEach(b => {
    b.onclick = async () => {
      const app = S.apps.find(a => a.id === Number(b.dataset.delApp));
      const ok = await confirmAction({
        title: "删除这条投递？", message: `${app.company} · ${app.position || "—"}`, confirmText: "删除", danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/applications/${app.id}`, { method: "DELETE" });
        toast("已删除", "ok");
        await renderApplications();
      } catch (e) { toast(e.message, "err"); }
    };
  });
  host.querySelectorAll("[data-status]").forEach(sel => {
    sel.onchange = async () => {
      const id = Number(sel.dataset.status);
      sel.disabled = true;
      try {
        await api(`/api/applications/${id}`, { method: "PUT", body: { status: sel.value } });
        const st = await api("/api/applications/stats");
        S.appStats = st;
        toast("状态已更新", "ok");
        // 更新统计卡片而不打断列表
        const cards = host.querySelector(".app-stats");
        if (cards) cards.outerHTML = statCards(st);
        sel.className = "status-select " + statusClass(sel.value);
        const app = S.apps.find(a => a.id === id); if (app) app.status = sel.value;
      } catch (e) { toast(e.message, "err"); }
      finally { sel.disabled = false; }
    };
  });
}

/* ---------- 新增 / 编辑 ---------- */
export function openAppDialog(app) {
  const dlg = document.getElementById("appDialog");
  const isEdit = !!app;
  const platforms = [...new Set([...(S.apps || []).map(a => a.platform).filter(Boolean), ...COMMON_PLATFORMS])];
  dlg.innerHTML = `<div class="dialog-panel">
    <div class="dialog-head">
      <div><h3>${isEdit ? "编辑投递" : "新增投递"}</h3><p>至少填公司，其他都能后补</p></div>
      <button class="x" data-x>${ICONS.close}</button>
    </div>
    <div class="dialog-body">
      <div class="form-grid">
        <div class="field"><label>公司 *</label><input class="input" id="apCompany" value="${esc(app?.company || "")}" placeholder="公司名称"></div>
        <div class="field"><label>职位</label><input class="input" id="apPosition" value="${esc(app?.position || "")}" placeholder="岗位名称"></div>
        <div class="field"><label>平台 / 渠道</label><input class="input" id="apPlatform" list="platformList" value="${esc(app?.platform || "")}" placeholder="BOSS直聘 / 内推…">
          <datalist id="platformList">${platforms.map(p => `<option value="${esc(p)}">`).join("")}</datalist>
        </div>
        <div class="field"><label>投递时间</label><input class="input" type="date" id="apDate" value="${esc(app?.appliedAt || todayStr())}"></div>
        <div class="field"><label>状态</label><select class="select" id="apStatus">${S.statuses.map(s => `<option ${(app?.status || "已投递") === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></div>
        <div class="field"><label>链接</label><input class="input" id="apLink" value="${esc(app?.link || "")}" placeholder="https://…"></div>
        <div class="field full"><label>结果</label><input class="input" id="apResult" value="${esc(app?.result || "")}" placeholder="已约面 / 不合适 / 待回复…"></div>
        <div class="field full"><label>备注</label><textarea class="textarea" id="apNote" rows="2" placeholder="面试时间、HR 反馈、注意事项…">${esc(app?.note || "")}</textarea></div>
      </div>
    </div>
    <div class="dialog-foot">
      ${isEdit ? `<button class="btn danger sm" data-del>${ICONS.trash}删除</button>` : ""}
      <span class="spacer"></span>
      <button class="btn" data-cancel>取消</button>
      <button class="btn primary" data-save>${isEdit ? "保存" : "添加"}</button>
    </div>
  </div>`;

  const close = () => closeDialog("appDialog");
  dlg.querySelector("[data-x]").onclick = close;
  dlg.querySelector("[data-cancel]").onclick = close;

  const gather = () => ({
    company: dlg.querySelector("#apCompany").value.trim(),
    position: dlg.querySelector("#apPosition").value.trim(),
    platform: dlg.querySelector("#apPlatform").value.trim(),
    appliedAt: dlg.querySelector("#apDate").value,
    status: dlg.querySelector("#apStatus").value,
    link: dlg.querySelector("#apLink").value.trim(),
    result: dlg.querySelector("#apResult").value.trim(),
    note: dlg.querySelector("#apNote").value.trim(),
  });

  dlg.querySelector("[data-save]").onclick = async () => {
    const data = gather();
    if (!data.company) { toast("公司名称不能为空", "err"); dlg.querySelector("#apCompany").focus(); return; }
    try {
      const res = isEdit
        ? await api(`/api/applications/${app.id}`, { method: "PUT", body: data })
        : await api("/api/applications", { method: "POST", body: data });
      if (res && res.duplicate) { toast("已有相同的投递记录", "err"); return; }
      toast(isEdit ? "已保存" : "已添加", "ok");
      close();
      await renderApplications();
    } catch (e) { toast(e.message, "err"); }
  };

  if (isEdit) {
    dlg.querySelector("[data-del]").onclick = async () => {
      const ok = await confirmAction({ title: "删除这条投递？", message: `${app.company} · ${app.position || "—"}`, confirmText: "删除", danger: true });
      if (!ok) return;
      await api(`/api/applications/${app.id}`, { method: "DELETE" });
      toast("已删除", "ok");
      close();
      await renderApplications();
    };
  }
  openDialog("appDialog");
  setTimeout(() => dlg.querySelector("#apCompany")?.focus(), 60);
}

/* ---------- 导入 ---------- */
function parseDelimited(line, delim) {
  const out = [];
  let cur = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else {
      if (c === '"') quoted = true;
      else if (c === delim) { out.push(cur); cur = ""; }
      else cur += c;
    }
  }
  out.push(cur);
  return out;
}

export function parseImportText(text) {
  let t = String(text || "").replace(/^\uFEFF/, "").trim();
  if (!t) return { records: [], error: "" };
  // 兼容从聊天窗口复制的 ```json ... ``` 代码块，以及前后带说明文字的情况。
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  if (t[0] !== "[" && t[0] !== "{") {
    const first = t.search(/[\[{]/);
    if (first >= 0) {
      const last = Math.max(t.lastIndexOf("]"), t.lastIndexOf("}"));
      if (last > first) t = t.slice(first, last + 1);
    }
  }
  if (t[0] === "[" || t[0] === "{") {
    try {
      const j = JSON.parse(t);
      if (Array.isArray(j)) return { records: j, error: "" };
      if (Array.isArray(j.records)) return { records: j.records, error: "" };
      if (Array.isArray(j.applications)) return { records: j.applications, error: "" };
      return { records: [j], error: "" };
    } catch (e) {
      return { records: [], error: "JSON 解析失败：" + e.message };
    }
  }
  const lines = t.split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return { records: [], error: "" };
  const delim = (lines[0].match(/\t/g) || []).length >= (lines[0].match(/,/g) || []).length ? "\t" : ",";
  const rows = lines.map(l => parseDelimited(l, delim));
  const header = rows[0];
  const hasHeader = header.some(h => /公司|company|职位|岗位|position|平台|platform|状态|status|日期|时间|date|结果|result/i.test(h));
  const keys = hasHeader ? header.map(h => h.trim()) : null;
  const body = hasHeader ? rows.slice(1) : rows;
  const records = body.filter(cols => cols.some(c => String(c).trim())).map(cols => {
    if (!keys) return { company: cols[0], position: cols[1], platform: cols[2], appliedAt: cols[3], status: cols[4], result: cols[5], link: cols[6], note: cols[7] };
    const o = {};
    keys.forEach((k, i) => { if (k) o[k] = (cols[i] || "").trim(); });
    return o;
  });
  return { records, error: "" };
}

export function openImportDialog() {
  const dlg = document.getElementById("importDialog");
  dlg.innerHTML = `<div class="dialog-panel" style="max-width:720px">
    <div class="dialog-head">
      <div><h3>导入投递记录</h3><p>支持 JSON / CSV / TSV。可选择增量合并或整体覆盖。</p></div>
      <button class="x" data-x>${ICONS.close}</button>
    </div>
    <div class="dialog-body">
      <div class="field">
        <label>粘贴 AI 整理好的记录</label>
        <textarea class="textarea" id="importText" rows="9" style="font-family:ui-monospace,Consolas,monospace;font-size:12px" placeholder='[
  {"company":"某某科技","position":"产品经理","platform":"BOSS直聘","appliedAt":"2026-12-10","status":"已投递","result":"待回复","link":"","note":""}
]'></textarea>
      </div>
      <div style="display:flex;align-items:center;gap:10px;margin-top:10px;flex-wrap:wrap">
        <label class="btn sm" style="cursor:pointer">${ICONS.upload}选择文件<input type="file" id="importFile" accept=".json,.csv,.tsv,.txt" style="display:none"></label>
        <span class="hint" id="importStatus">等待粘贴或选择文件</span>
      </div>
      <div class="field" style="margin-top:14px">
        <label>导入方式</label>
        <div class="seg" id="importMode">
          <button type="button" data-mode="merge" class="on">增量合并</button>
          <button type="button" data-mode="overwrite">覆盖</button>
        </div>
        <span class="hint" id="importModeHint">增量：同一公司 + 职位 + 日期，只更新有变化的字段；完全相同的跳过，新记录新增。</span>
      </div>
      <div id="importPreview" style="margin-top:12px"></div>
      <div class="threshold-preview" style="margin-top:14px;line-height:1.7">
        <b>配套 Skill：</b>把招聘平台的截图发给 Codex，说「整理投递记录」，
        AI 会按固定字段输出 JSON（公司 / 职位 / 平台 / 投递时间 / 状态 / 结果 / 链接 / 备注），
        再粘贴到这里即可。
      </div>
    </div>
    <div class="dialog-foot">
      <span class="hint" id="importCount"></span>
      <span class="spacer"></span>
      <button class="btn" data-cancel>取消</button>
      <button class="btn primary" data-do disabled>导入</button>
    </div>
  </div>`;

  let parsed = { records: [], error: "" };
  let mode = "merge";
  const modeHint = dlg.querySelector("#importModeHint");
  dlg.querySelectorAll("#importMode [data-mode]").forEach(b => {
    b.onclick = () => {
      mode = b.dataset.mode;
      dlg.querySelectorAll("#importMode [data-mode]").forEach(x => x.classList.toggle("on", x === b));
      modeHint.textContent = mode === "overwrite"
        ? "覆盖：同一公司 + 职位 + 日期的记录整体替换，空字段也会被清空。"
        : "增量：同一公司 + 职位 + 日期，只更新有变化的字段；完全相同的跳过，新记录新增。";
    };
  });
  const close = () => closeDialog("importDialog");
  dlg.querySelector("[data-x]").onclick = close;
  dlg.querySelector("[data-cancel]").onclick = close;

  const refresh = () => {
    const status = dlg.querySelector("#importStatus");
    const preview = dlg.querySelector("#importPreview");
    const btn = dlg.querySelector("[data-do]");
    if (parsed.error) {
      status.textContent = parsed.error;
      status.style.color = "var(--danger)";
      preview.innerHTML = "";
      btn.disabled = true;
      dlg.querySelector("#importCount").textContent = "";
      return;
    }
    status.style.color = "";
    status.textContent = parsed.records.length ? `识别到 ${parsed.records.length} 条` : "等待粘贴或选择文件";
    btn.disabled = parsed.records.length === 0;
    dlg.querySelector("#importCount").textContent = parsed.records.length ? `共 ${parsed.records.length} 条待导入` : "";
    preview.innerHTML = parsed.records.length ? `<div class="table-wrap" style="box-shadow:none"><table class="apps">
      <thead><tr><th>公司</th><th>职位</th><th>平台</th><th>时间</th><th>状态</th></tr></thead>
      <tbody>${parsed.records.slice(0, 4).map(r => `<tr>
        <td class="company">${esc(r.company || r["公司"] || r["公司名称"] || "—")}</td>
        <td>${esc(r.position || r["职位"] || r["岗位"] || "—")}</td>
        <td>${esc(r.platform || r["平台"] || "—")}</td>
        <td class="date">${esc(r.appliedAt || r["投递时间"] || r["投递日期"] || r["日期"] || "—")}</td>
        <td>${esc(r.status || r["状态"] || "已投递")}</td>
      </tr>`).join("")}</tbody></table></div>
      ${parsed.records.length > 4 ? `<div class="hint" style="margin-top:6px">仅预览前 4 条…</div>` : ""}` : "";
  };

  const textarea = dlg.querySelector("#importText");
  textarea.oninput = () => { parsed = parseImportText(textarea.value); refresh(); };

  dlg.querySelector("#importFile").onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    textarea.value = text;
    parsed = parseImportText(text);
    refresh();
  };

  dlg.querySelector("[data-do]").onclick = async () => {
    const btn = dlg.querySelector("[data-do]");
    btn.disabled = true;
    try {
      const res = await api("/api/applications/import", { method: "POST", body: { records: parsed.records, mode } });
      const parts = [`新增 ${res.inserted} 条`];
      if (res.updated) parts.push(`${mode === "overwrite" ? "覆盖" : "更新"} ${res.updated} 条`);
      if (res.skipped) parts.push(`跳过 ${res.skipped} 条`);
      toast(parts.join("，"), "ok");
      if (res.errors?.length) console.warn("导入错误", res.errors);
      close();
      await renderApplications();
    } catch (e) {
      toast(e.message, "err");
      btn.disabled = false;
    }
  };

  openDialog("importDialog");
  setTimeout(() => textarea.focus(), 60);
  refresh();
}

