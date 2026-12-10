import {
  S, api, esc, fmtNum, ICONS, toast, openDialog, closeDialog, confirmAction,
  refreshMeta, groupFields, typeLabel, aggLabel, directionLabel, periodLabel,
  todayStr, diffDays,
} from "./core.js";

function thresholdText(f) {
  if (f.target === null || f.target === undefined) return "—";
  const op = f.direction === "down" ? "≤" : f.direction === "none" ? "=" : "≥";
  const per = { day: "日", week: "周", month: "月", none: "" }[f.period] || "";
  return `${op} ${fmtNum(f.target)}${esc(f.unit || "")}${per ? "/" + per : ""}${f.excellent !== null && f.excellent !== undefined ? ` · 优秀 ${fmtNum(f.excellent)}` : ""}`;
}

function groupOrder() {
  const order = [];
  S.fields.forEach(f => { if (!order.includes(f.group)) order.push(f.group); });
  return order;
}

function fieldRows() {
  return groupOrder().map(g => {
    const list = S.fields.filter(f => f.group === g);
    return `<tr><td colspan="6" style="padding-top:16px;padding-bottom:6px;font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-3);background:var(--bg-soft)">${esc(g)}</td></tr>
      ${list.map((f, i) => `<tr data-fid="${f.id}">
        <td><span class="fname">${esc(f.name)}</span><span class="mini-tag">${typeLabel(f.type)}</span>${f.quick ? '<span class="mini-tag on">快捷</span>' : ""}</td>
        <td class="muted">${esc(aggLabel(f.agg))}${f.unit ? " · " + esc(f.unit) : ""}</td>
        <td class="muted">${f.target === null || f.target === undefined ? "—" : thresholdText(f)}</td>
        <td class="muted">${directionLabel(f.direction)}</td>
        <td class="muted">${f.options?.length ? esc(f.options.join(" / ")).slice(0, 40) : "—"}</td>
        <td class="ops">
          <button data-move="-1" title="上移" ${i === 0 ? "disabled style=opacity:.25" : ""}>${ICONS.up}</button>
          <button data-move="1" title="下移" ${i === list.length - 1 ? "disabled style=opacity:.25" : ""}>${ICONS.down}</button>
          <button data-edit-field="${f.id}" title="编辑">${ICONS.edit}</button>
          <button class="del" data-del-field="${f.id}" title="停用/删除">${ICONS.trash}</button>
        </td>
      </tr>`).join("")}`;
  }).join("");
}

export async function renderSettings() {
  const host = document.getElementById("page-settings");
  host.innerHTML = `<div class="empty">加载中…</div>`;
  const all = await api("/api/fields?archived=1");
  S.allFields = all;
  S.fields = all.filter(f => f.active);
  const archived = all.filter(f => !f.active);
  const start = S.settings.start_date || todayStr();
  const dayNo = Math.max(1, diffDays(start, todayStr()) + 1);

  host.innerHTML = `
    <div class="page-head">
      <div><h1>设置</h1><p class="sub">字段就是你想记录的东西。随时加、改、停，历史数据都保留。</p></div>
      <div class="head-side"><button class="btn primary" id="addField">${ICONS.plus}新增字段</button></div>
    </div>

    <div class="settings-grid">
      <div class="panel">
        <h2>空窗期</h2>
        <p class="desc">设置起点后，顶部会显示「空窗期第 N 天」。只影响展示，不影响记录。</p>
        <div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">
          <div class="field" style="width:190px"><label>起始日期</label><input class="input" type="date" id="startDate" value="${esc(start)}"></div>
          <button class="btn" id="saveStart">保存</button>
          <span class="pill">今天是第 <b>${dayNo}</b> 天</span>
        </div>
      </div>

      <div class="panel">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:12px">
          <div><h2>字段</h2><p class="desc" style="margin-bottom:0">填什么、怎么统计、要不要设阈值，都在这里定义。阈值达到 / 未达会以不同颜色展示。</p></div>
        </div>
        <div class="table-wrap" style="box-shadow:none;border-radius:10px">
          <table class="field-table">
            <thead><tr><th>字段</th><th>统计</th><th>阈值</th><th>方向</th><th>选项</th><th></th></tr></thead>
            <tbody>${fieldRows()}</tbody>
          </table>
        </div>
        ${archived.length ? `<details class="archived"><summary>已停用字段（${archived.length}）</summary>
          <div style="margin-top:10px">${archived.map(f => `<div style="display:flex;align-items:center;gap:10px;padding:7px 2px;border-bottom:1px dashed var(--line)">
            <span style="font-size:12.5px">${esc(f.name)}</span><span class="mini-tag">${typeLabel(f.type)}</span>
            <span class="spacer" style="flex:1"></span>
            <button class="btn ghost sm" data-restore="${f.id}">恢复</button>
            <button class="btn ghost sm" data-purge="${f.id}" style="color:var(--danger)">彻底删除</button>
          </div>`).join("")}</div>
        </details>` : ""}
      </div>

      <div class="panel">
        <h2>数据</h2>
        <p class="desc">数据只存在本机。建议偶尔导出一份 JSON 备份。</p>
        <div class="data-actions">
          <a class="btn" href="/api/export.json" download>${ICONS.download}导出全部数据</a>
          <a class="btn" href="/api/export.csv" download>${ICONS.download}导出投递 CSV</a>
        </div>
        <div class="kv">数据文件 <code>data/ledger.db</code></div>
        <div class="kv">备份目录 <code>data/backup/</code></div>
      </div>

      <div class="panel">
        <h2>怎么用</h2>
        <p class="desc" style="margin-bottom:10px">这个台账不设「必须完成」。它只做三件事：</p>
        <div style="display:grid;gap:8px;font-size:12.5px;color:var(--ink-2);line-height:1.7">
          <div><b style="color:var(--ink)">1. 记录</b> — 每天写一句做了什么，顺手填几个想跟踪的数字。没有记录的日子不会扣分。</div>
          <div><b style="color:var(--ink)">2. 看趋势</b> — 概览页把记录变成热力、趋势和目标进度，帮你看清时间花在哪。</div>
          <div><b style="color:var(--ink)">3. 管投递</b> — 截图交给 AI 整理成 JSON，导入投递页，自动统计回应率、面试和 Offer。</div>
        </div>
      </div>
    </div>`;

  document.getElementById("addField").onclick = () => openFieldDialog(null);
  document.getElementById("saveStart").onclick = async () => {
    try {
      await api("/api/settings", { method: "PUT", body: { start_date: document.getElementById("startDate").value } });
      await refreshMeta();
      toast("已保存", "ok");
      await renderSettings();
    } catch (e) { toast(e.message, "err"); }
  };

  host.querySelectorAll("[data-edit-field]").forEach(b => {
    b.onclick = () => openFieldDialog(S.allFields.find(f => f.id === Number(b.dataset.editField)));
  });
  host.querySelectorAll("[data-del-field]").forEach(b => {
    b.onclick = () => archiveFlow(S.allFields.find(f => f.id === Number(b.dataset.delField)));
  });
  host.querySelectorAll("[data-restore]").forEach(b => {
    b.onclick = async () => {
      await api(`/api/fields/${b.dataset.restore}/restore`, { method: "POST" });
      toast("已恢复", "ok");
      await refreshMeta(); await renderSettings();
    };
  });
  host.querySelectorAll("[data-purge]").forEach(b => {
    b.onclick = () => purgeFlow(S.allFields.find(f => f.id === Number(b.dataset.purge)));
  });
  host.querySelectorAll("[data-move]").forEach(b => {
    b.onclick = async () => {
      const tr = b.closest("tr");
      const id = Number(tr.dataset.fid);
      const dir = Number(b.dataset.move);
      const list = S.fields.slice();
      const idx = list.findIndex(f => f.id === id);
      // 同组内移动
      const group = list[idx].group;
      const groupList = list.filter(f => f.group === group);
      const gi = groupList.findIndex(f => f.id === id);
      const swapWith = groupList[gi + dir];
      if (!swapWith) return;
      const j = list.findIndex(f => f.id === swapWith.id);
      [list[idx], list[j]] = [list[j], list[idx]];
      try {
        await api("/api/fields/reorder", { method: "POST", body: { ids: list.map(f => f.id) } });
        await refreshMeta();
        await renderSettings();
      } catch (e) { toast(e.message, "err"); }
    };
  });
}

async function archiveFlow(field) {
  const r = await confirmAction({
    title: "停用这个字段？",
    message: `${field.name}：停用后不再显示，历史数据保留；选「彻底删除」会连历史值一起删掉。`,
    confirmText: "停用", secondaryText: "彻底删除",
  });
  if (!r) return;
  if (r === "secondary") return purgeFlow(field);
  try {
    await api(`/api/fields/${field.id}`, { method: "DELETE" });
    toast("已停用", "ok");
    await refreshMeta(); await renderSettings();
  } catch (e) { toast(e.message, "err"); }
}

async function purgeFlow(field) {
  const ok = await confirmAction({
    title: "彻底删除字段？",
    message: `${field.name} 的所有历史记录值都会被删除，不能恢复。`,
    confirmText: "彻底删除", danger: true,
  });
  if (!ok) return;
  try {
    await api(`/api/fields/${field.id}?mode=purge`, { method: "DELETE" });
    toast("已删除", "ok");
    await refreshMeta(); await renderSettings();
  } catch (e) { toast(e.message, "err"); }
}

/* ---------- 字段编辑 ---------- */
export function openFieldDialog(field) {
  const isEdit = !!field;
  const f = field || {
    name: "", group: "记录", type: "number", unit: "", options: [], agg: "sum",
    direction: "up", period: "week", target: null, excellent: null, quick: true,
  };
  const dlg = document.getElementById("fieldDialog");
  const groups = [...new Set([...groupOrder(), "记录", "求职", "收入", "创作", "身体", "状态"])];

  dlg.innerHTML = `<div class="dialog-panel">
    <div class="dialog-head">
      <div><h3>${isEdit ? "编辑字段" : "新增字段"}</h3><p>字段可以随时改，历史值不会丢</p></div>
      <button class="x" data-x>${ICONS.close}</button>
    </div>
    <div class="dialog-body">
      <div class="form-grid">
        <div class="field"><label>字段名 *</label><input class="input" id="fdName" value="${esc(f.name)}" placeholder="例如：投递数 / 运动 / 阅读"></div>
        <div class="field"><label>分组</label><input class="input" id="fdGroup" list="groupList" value="${esc(f.group)}" placeholder="求职 / 身体 / 创作…">
          <datalist id="groupList">${groups.map(g => `<option value="${esc(g)}">`).join("")}</datalist>
        </div>
        <div class="field"><label>类型</label><select class="select" id="fdType">
          ${["number", "text", "select", "boolean"].map(t => `<option value="${t}" ${f.type === t ? "selected" : ""}>${typeLabel(t)}</option>`).join("")}
        </select></div>
        <div class="field"><label>单位</label><input class="input" id="fdUnit" value="${esc(f.unit || "")}" placeholder="条 / 分钟 / 元，可留空"></div>
        <div class="field"><label>统计方式</label><select class="select" id="fdAgg">
          ${["sum", "avg", "max", "min", "count", "last"].map(a => `<option value="${a}" ${f.agg === a ? "selected" : ""}>${aggLabel(a)}</option>`).join("")}
        </select></div>
        <div class="field"><label>阈值方向</label><select class="select" id="fdDirection">
          ${["up", "down", "none"].map(d => `<option value="${d}" ${f.direction === d ? "selected" : ""}>${directionLabel(d)}</option>`).join("")}
        </select></div>
        <div class="field"><label>阈值周期</label><select class="select" id="fdPeriod">
          ${["day", "week", "month", "none"].map(p => `<option value="${p}" ${f.period === p ? "selected" : ""}>${periodLabel(p)}</option>`).join("")}
        </select></div>
        <div class="field"><label>达标值</label><input class="input" id="fdTarget" type="number" step="any" value="${f.target ?? ""}" placeholder="留空则不设阈值"></div>
        <div class="field"><label>优秀值（可选）</label><input class="input" id="fdExcellent" type="number" step="any" value="${f.excellent ?? ""}" placeholder="留空则只有达标 / 未达标"></div>
        <div class="field"><label>快捷录入</label>
          <label class="switch" style="height:38px"><input type="checkbox" id="fdQuick" ${f.quick ? "checked" : ""}><i></i><span>显示在记录页顶部</span></label>
        </div>
        <div class="field full" id="fdOptionsWrap" style="${f.type === "select" ? "" : "display:none"}">
          <label>下拉选项（用逗号分隔）</label>
          <input class="input" id="fdOptions" value="${esc((f.options || []).join("，"))}" placeholder="精力充沛，正常，有点累，低落">
        </div>
        <div class="full"><div class="threshold-preview" id="fdPreview"></div></div>
      </div>
    </div>
    <div class="dialog-foot">
      ${isEdit ? `<button class="btn danger sm" data-del>${ICONS.trash}停用 / 删除</button>` : ""}
      <span class="spacer"></span>
      <button class="btn" data-cancel>取消</button>
      <button class="btn primary" data-save>${isEdit ? "保存" : "创建"}</button>
    </div>
  </div>`;

  const $ = id => dlg.querySelector(id);
  const close = () => closeDialog("fieldDialog");
  dlg.querySelector("[data-x]").onclick = close;
  dlg.querySelector("[data-cancel]").onclick = close;

  const updatePreview = () => {
    const type = $("#fdType").value;
    const dir = $("#fdDirection").value;
    const period = $("#fdPeriod").value;
    const target = $("#fdTarget").value;
    const excellent = $("#fdExcellent").value;
    const unit = $("#fdUnit").value;
    const name = $("#fdName").value || "这个字段";
    if (!target) { $("#fdPreview").innerHTML = `${esc(name)}：不设阈值，只做记录与统计。`; return; }
    if (dir === "none") { $("#fdPreview").innerHTML = `<b>${esc(name)}</b>：只记录和统计，不做达标判定。`; return; }
    const op = dir === "down" ? "≤" : "≥";
    const per = { day: "每天", week: "每周", month: "每月", none: "本期" }[period] || "本期";
    const sample = dir === "down"
      ? `<span class="pill over">超出 ${esc(target)}${esc(unit)}</span><span class="pill pass">达标</span>${excellent ? `<span class="pill excellent">优秀 ${esc(excellent)}${esc(unit)}</span>` : ""}`
      : `<span class="pill below">未达标</span><span class="pill pass">达标 ${esc(target)}${esc(unit)}</span>${excellent ? `<span class="pill excellent">优秀 ${esc(excellent)}${esc(unit)}</span>` : ""}`;
    $("#fdPreview").innerHTML = `<b>${esc(name)}</b>：${per} ${op} <b>${esc(target)}${esc(unit)}</b> 视为达标${excellent ? `，${dir === "down" ? "≤" : "≥"} <b>${esc(excellent)}${esc(unit)}</b> 视为优秀` : ""}。<div class="threshold-demo">${sample}</div>`;
  };
  dlg.querySelectorAll("input,select").forEach(el => el.addEventListener("input", updatePreview));
  $("#fdType").onchange = () => {
    $("#fdOptionsWrap").style.display = $("#fdType").value === "select" ? "" : "none";
    updatePreview();
  };
  $("#fdDirection").onchange = () => {
    if ($("#fdDirection").value === "none") $("#fdPeriod").value = "none";
    updatePreview();
  };
  updatePreview();

  dlg.querySelector("[data-save]").onclick = async () => {
    const body = {
      name: $("#fdName").value.trim(),
      group: $("#fdGroup").value.trim() || "记录",
      type: $("#fdType").value,
      unit: $("#fdUnit").value.trim(),
      agg: $("#fdAgg").value,
      direction: $("#fdDirection").value,
      period: $("#fdPeriod").value,
      target: $("#fdTarget").value === "" ? null : Number($("#fdTarget").value),
      excellent: $("#fdExcellent").value === "" ? null : Number($("#fdExcellent").value),
      quick: $("#fdQuick").checked,
      options: $("#fdOptions").value.split(/[,，]/).map(s => s.trim()).filter(Boolean),
    };
    if (!body.name) { toast("字段名不能为空", "err"); $("#fdName").focus(); return; }
    try {
      if (isEdit) await api(`/api/fields/${field.id}`, { method: "PUT", body });
      else await api("/api/fields", { method: "POST", body });
      toast(isEdit ? "已保存" : "字段已创建", "ok");
      close();
      await refreshMeta();
      await renderSettings();
    } catch (e) { toast(e.message, "err"); }
  };

  if (isEdit) {
    dlg.querySelector("[data-del]").onclick = async () => { close(); await archiveFlow(field); };
  }
  openDialog("fieldDialog");
  setTimeout(() => $("#fdName")?.focus(), 60);
}

