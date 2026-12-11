import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseImportText } from "../web/js/applications.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.SMOKE_PORT || 8799);
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "ledger-smoke-"));
const DB = path.join(TMP, "smoke.db");

let passed = 0;
const failures = [];
function ok(name, cond, detail) {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failures.push(name); console.log(`FAIL  ${name}${detail ? `  \u2192 ${detail}` : ""}`); }
}
function eq(name, actual, expected) {
  ok(name, JSON.stringify(actual) === JSON.stringify(expected), `got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`);
}

async function api(method, url, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data };
}

async function waitForHealth(timeoutMs = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const r = await api("GET", "/api/health");
      if (r.status === 200 && r.data?.ok) return true;
    } catch {}
    await new Promise(r => setTimeout(r, 120));
  }
  return false;
}

const child = spawn(process.execPath, ["server/index.js"], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), LEDGER_DB: DB },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
child.stdout.on("data", d => { serverLog += d.toString(); });
child.stderr.on("data", d => { serverLog += d.toString(); });

function cleanup() {
  try { child.kill(); } catch {}
  try {
    for (const suffix of ["", "-wal", "-shm"]) {
      const f = DB + suffix;
      if (fs.existsSync(f)) fs.rmSync(f, { force: true });
    }
    fs.rmSync(TMP, { recursive: true, force: true });
  } catch {}
}

try {
  console.log("smoke: 作战台账 API");
  if (!await waitForHealth()) throw new Error("服务没有在 8 秒内就绪\n" + serverLog);

  // ---- health / meta ----
  const health = await api("GET", "/api/health");
  eq("GET /api/health", health.status, 200);
  const meta = await api("GET", "/api/meta");
  eq("GET /api/meta", meta.status, 200);
  ok("meta 有字段", Array.isArray(meta.data.fields) && meta.data.fields.length >= 10, `fields=${meta.data.fields?.length}`);
  ok("meta 有分组", Array.isArray(meta.data.groups) && meta.data.groups.length >= 3);
  ok("meta 有投递状态", Array.isArray(meta.data.statuses) && meta.data.statuses.includes("Offer"));

  // ---- settings ----
  const settings = await api("PUT", "/api/settings", { start_date: "2026-01-01", owner: "smoke" });
  eq("PUT /api/settings", settings.status, 200);
  eq("settings 写入后读回", settings.data.owner, "smoke");
  const badSettings = await api("PUT", "/api/settings", { start_date: "2026-13-01" });
  eq("非法起始日期被拒绝", badSettings.status, 400);

  // ---- fields CRUD ----
  const created = await api("POST", "/api/fields", {
    name: "阅读", group: "创作", type: "number", unit: "页", agg: "sum",
    direction: "up", period: "week", target: 50, excellent: 100, quick: false,
  });
  eq("POST /api/fields", created.status, 200);
  const fid = created.data.id;
  ok("新字段带 id 和阈值", !!fid && created.data.target === 50 && created.data.quick === false);

  const dupField = await api("POST", "/api/fields", { name: "阅读", type: "number" });
  eq("同名字段被拒绝", dupField.status, 409);

  const badField = await api("POST", "/api/fields", { name: "空下拉", type: "select", options: [] });
  eq("空选项下拉被拒绝", badField.status, 400);

  const edited = await api("PUT", `/api/fields/${fid}`, { name: "阅读量", target: 60, excellent: 120 });
  eq("PUT /api/fields/:id", edited.status, 200);
  eq("字段修改生效", [edited.data.name, edited.data.target, edited.data.excellent], ["阅读量", 60, 120]);

  const archived = await api("DELETE", `/api/fields/${fid}`);
  eq("DELETE /api/fields/:id 归档", archived.status, 200);
  const activeFields = await api("GET", "/api/fields");
  ok("归档字段不在默认列表", !activeFields.data.some(f => f.id === fid));
  const archivedFields = await api("GET", "/api/fields?archived=1");
  ok("归档字段可查", archivedFields.data.some(f => f.id === fid));

  const restored = await api("POST", `/api/fields/${fid}/restore`);
  eq("POST /api/fields/:id/restore", restored.status, 200);
  ok("字段恢复成功", restored.data.active === true);

  // ---- 概览页显示开关 ----
  const ovField = await api("POST", "/api/fields", { name: "概览隐藏", type: "number", target: 10, direction: "up" });
  eq("默认在概览显示", ovField.data.overview, true);
  const ovOff = await api("PUT", `/api/fields/${ovField.data.id}`, { overview: false });
  eq("概览隐藏开关", ovOff.data.overview, false);
  const ovStats = await api("GET", "/api/stats?from=2026-12-01&to=2026-12-31");
  ok("隐藏字段不出现在目标进度", !ovStats.data.goals.some(g => g.name === "概览隐藏"));
  await api("DELETE", `/api/fields/${ovField.data.id}?mode=purge`);

  // ---- entries CRUD ----
  const values = {};
  values[meta.data.fields[0].id] = 0; // 0 必须算有效值
  values[fid] = 30;
  const entryRes = await api("POST", "/api/entries", {
    date: "2026-12-10", summary: "整理账单", note: "只做了这一件事", values,
  });
  eq("POST /api/entries", entryRes.status, 200);
  ok("首次写入 created=true", entryRes.data.created === true);
  const eid = entryRes.data.entry.id;
  eq("0 被保存而不是空", entryRes.data.entry.values[meta.data.fields[0].id], 0);
  eq("文本与数字字段保存", entryRes.data.entry.summary, "整理账单");

  const sameDay = await api("POST", "/api/entries", { date: "2026-12-10" });
  eq("同一天再次保存走更新", sameDay.data.created, false);
  eq("同日更新保留字段值", sameDay.data.entry.values[fid], 30);
  eq("同日部分更新不清空摘要", sameDay.data.entry.summary, "整理账单");
  eq("同日部分更新不清空备注", sameDay.data.entry.note, "只做了这一件事");

  const list = await api("GET", "/api/entries?from=2026-12-01&to=2026-12-31");
  eq("GET /api/entries 区间", list.data.length, 1);
  const search = await api("GET", "/api/entries?q=账单");
  eq("搜索命中 summary", search.data.length, 1);
  const noSearch = await api("GET", "/api/entries?q=不存在");
  eq("搜索未命中", noSearch.data.length, 0);
  const badLimit = await api("GET", "/api/entries?limit=abc");
  eq("非法 limit 回退默认", badLimit.status, 200);

  const patched = await api("PUT", `/api/entries/${eid}`, { summary: "整理账单（改）", values: { [fid]: 30 } });
  eq("PUT /api/entries/:id", patched.status, 200);
  eq("编辑生效", patched.data.summary, "整理账单（改）");
  eq("编辑字段值生效", patched.data.values[fid], 30);

  const badDate = await api("POST", "/api/entries", { date: "2026-13-01" });
  eq("非法月份被拒绝", badDate.status, 400);
  const badDate2 = await api("POST", "/api/entries", { date: "2026-02-30" });
  eq("不存在的日期被拒绝", badDate2.status, 400);
  const badNumber = await api("PUT", `/api/entries/${eid}`, { values: { [fid]: "不是数字" } });
  eq("数字字段校验", badNumber.status, 400);

  // ---- stats ----
  const stats = await api("GET", "/api/stats?from=2026-12-01&to=2026-12-31");
  eq("GET /api/stats", stats.status, 200);
  ok("统计包含当日记录", stats.data.summary.entryCount === 1);
  ok("流程含目标状态", Array.isArray(stats.data.goals) && stats.data.goals.some(g => g.name === "阅读量"));
  const readingGoal = stats.data.goals.find(g => g.name === "阅读量");
  eq("阈值未达标状态", readingGoal?.state, "below");
  ok("统计含热力图", Array.isArray(stats.data.heatmap));

  // 达标 / 优秀判定
  await api("PUT", `/api/entries/${eid}`, { values: { [fid]: 65 } });
  const statsPass = await api("GET", "/api/stats?from=2026-12-01&to=2026-12-31");
  eq("阈值达标状态", statsPass.data.goals.find(g => g.name === "阅读量")?.state, "pass");
  await api("PUT", `/api/entries/${eid}`, { values: { [fid]: 130 } });
  const statsEx = await api("GET", "/api/stats?from=2026-12-01&to=2026-12-31");
  eq("阈值优秀状态", statsEx.data.goals.find(g => g.name === "阅读量")?.state, "excellent");

  // ---- 热力值 / 记录页字段 ----
  const tokenField = meta.data.fields.find(f => f.name === "Token 消耗");
  ok("默认含 Token 消耗字段", !!tokenField && tokenField.unit === "元" && tokenField.weight > 0 && tokenField.direction === "up", JSON.stringify(tokenField));
  await api("PUT", `/api/entries/${eid}`, { values: { [tokenField.id]: 5 } });
  const tokenStats = await api("GET", "/api/stats?from=2026-12-10&to=2026-12-10");
  eq("Token 消耗按正向给分", tokenStats.data.daily[0].scores[tokenField.id], 3);
  const burn = await api("POST", "/api/fields", { name: "熬夜", type: "number", unit: "小时", weight: -6, target: 1, direction: "up", period: "day" });
  eq("创建消耗型字段", burn.status, 200);
  eq("消耗型字段分值", burn.data.weight, -6);
  const mood = await api("POST", "/api/fields", { name: "心情", type: "select", weight: 0, direction: "none", period: "none", options: [{ label: "不错", score: 4 }, { label: "糟糕", score: -4 }] });
  eq("选项分值保存", mood.data.optionsDetail.find(o => o.label === "不错")?.score, 4);
  await api("PUT", `/api/entries/${eid}`, { values: { [burn.data.id]: 2, [mood.data.id]: "糟糕" } });
  const scored = await api("GET", "/api/stats?from=2026-12-01&to=2026-12-31");
  ok("每日热力有得分", typeof scored.data.daily[0]?.score === "number");
  ok("消耗型字段扣分", scored.data.daily[0].scores[burn.data.id] < 0, JSON.stringify(scored.data.daily[0].scores));
  eq("选项负分生效", scored.data.daily[0].scores[mood.data.id], -4);
  ok("热力图固定窗口", scored.data.heatmap.length >= 300 && scored.data.heatmap.at(-1).date === scored.data.today, `len=${scored.data.heatmap.length}`);
  ok("热力图空白日留空", scored.data.heatmap.some(d => d.score === null));
  const hidden = await api("PUT", `/api/fields/${burn.data.id}`, { journal: false });
  eq("记录页隐藏字段", hidden.data.journal, false);

  // ---- 导入文本解析（Skill 输出 → 平台）----
  const fenced = parseImportText("已整理：\n```json\n[{\"company\":\"代码块公司\"}]\n```");
  eq("导入解析：markdown 代码块", fenced.records.length, 1);
  eq("导入解析：代码块内容", fenced.records[0].company, "代码块公司");
  const bomJson = parseImportText("\uFEFF[{\"company\":\"BOM 公司\"}]");
  eq("导入解析：BOM", bomJson.records[0].company, "BOM 公司");
  const wrapped = parseImportText("结果如下：\n{\"records\":[{\"company\":\"说明文字公司\"}]}\n请核对");
  eq("导入解析：前后说明文字", wrapped.records[0].company, "说明文字公司");
  const csvText = parseImportText("公司,职位,平台,投递时间,状态,结果,链接,备注\nCSV公司,前端,BOSS直聘,2026-12-10,已投递,待回复,,");
  eq("导入解析：CSV", csvText.records[0].公司, "CSV公司");
  const badJson = parseImportText("[{\"company\":}]");
  ok("导入解析：坏 JSON 有错误提示", !!badJson.error && badJson.records.length === 0);

  // ---- applications ----
  const batch = [
    { company: "示例科技", position: "前端工程师", platform: "BOSS直聘", appliedAt: "2026-12-01", status: "已投递", result: "待回复" },
    { company: "远山网络", position: "全栈开发", platform: "猎聘", appliedAt: "2026/12/3", status: "已查看", result: "已读" },
    { company: "示例科技", position: "前端工程师", platform: "BOSS直聘", appliedAt: "2026-12-01", status: "已投递" },
  ];
  const imported = await api("POST", "/api/applications/import", { records: batch });
  eq("POST /api/applications/import", imported.status, 200);
  eq("导入去重：2 条入库", [imported.data.inserted, imported.data.skipped], [2, 1]);

  const appList = await api("GET", "/api/applications");
  eq("GET /api/applications", appList.data.length, 2);
  eq("日期归一化", appList.data.find(a => a.company === "远山网络")?.appliedAt, "2026-12-03");
  eq("状态归一化", appList.data.find(a => a.company === "远山网络")?.status, "已查看");

  const appStats = await api("GET", "/api/applications/stats");
  eq("GET /api/applications/stats", appStats.status, 200);
  eq("投递总数", appStats.data.total, 2);
  ok("漏斗有 4 档", appStats.data.funnel.length === 4);
  ok("平台分布", appStats.data.platformCounts.length === 2);

  const appEdit = await api("PUT", `/api/applications/${appList.data.find(a => a.company === "示例科技").id}`, { status: "面试", result: "约面" });
  eq("PUT /api/applications/:id", appEdit.status, 200);
  eq("投递状态更新", appEdit.data.status, "面试");
  const appDup = await api("POST", "/api/applications", { company: "示例科技", position: "前端工程师", appliedAt: "2026-12-01" });
  eq("单条重复投递被跳过", appDup.data.duplicate, true);

  const csvBytes = new Uint8Array(await fetch(BASE + "/api/export.csv").then(r => r.arrayBuffer()));
  const csv = new TextDecoder("utf-8").decode(csvBytes);
  ok("CSV 导出带 BOM 和表头", csvBytes[0] === 0xEF && csvBytes[1] === 0xBB && csvBytes[2] === 0xBF && csv.includes("公司") && csv.includes("示例科技"));
  const json = await api("GET", "/api/export.json");
  eq("JSON 导出", json.status, 200);
  ok("JSON 导出含记录与投递", json.data.entries.length === 1 && json.data.applications.length === 2);

  // ---- 导入模式：增量 / 覆盖 ----
  const baseRec = (await api("GET", "/api/applications")).data.find(a => a.company === "示例科技");
  const merge1 = await api("POST", "/api/applications/import", { mode: "merge", records: [{ company: baseRec.company, position: baseRec.position, appliedAt: baseRec.appliedAt, status: "Offer", note: "终面通过" }] });
  eq("增量导入更新 1 条", merge1.data.updated, 1);
  const afterMerge = (await api("GET", "/api/applications")).data.find(a => a.id === baseRec.id);
  eq("增量保留原平台", afterMerge.platform, baseRec.platform);
  eq("增量保留原结果", afterMerge.result, baseRec.result);
  eq("增量写入新状态", afterMerge.status, "Offer");
  eq("增量写入新备注", afterMerge.note, "终面通过");
  const sameRec = await api("POST", "/api/applications/import", { mode: "merge", records: [{ ...afterMerge }] });
  eq("完全相同的记录不写库", sameRec.data.updated, 0);
  eq("完全相同的记录计入跳过", sameRec.data.skipped, 1);
  const owRec = await api("POST", "/api/applications/import", { mode: "overwrite", records: [{ company: baseRec.company, position: baseRec.position, platform: "内推", appliedAt: baseRec.appliedAt, status: "已投递" }] });
  eq("覆盖导入更新 1 条", owRec.data.updated, 1);
  const afterOw = (await api("GET", "/api/applications")).data.find(a => a.id === baseRec.id);
  eq("覆盖写入平台", afterOw.platform, "内推");
  eq("覆盖清空结果", afterOw.result, "");
  eq("覆盖清空备注", afterOw.note, "");

  // ---- 批量删除 ----
  const b1 = await api("POST", "/api/applications", { company: "批量删除A", position: "测试", appliedAt: "2026-12-05" });
  const b2 = await api("POST", "/api/applications", { company: "批量删除B", position: "测试", appliedAt: "2026-12-05" });
  const batchDel = await api("POST", "/api/applications/batch-delete", { ids: [b1.data.record.id, b2.data.record.id] });
  eq("批量删除 2 条", batchDel.data.deleted, 2);
  const remain = (await api("GET", "/api/applications")).data;
  ok("批量删除后列表不含临时记录", !remain.some(a => a.company.startsWith("批量删除")));

  // ---- 备注清理 ----
  const noteRec = await api("POST", "/api/applications", { company: "备注清理测试", position: "测试", appliedAt: "2026-12-06", note: "原截图3；15-25K；合肥 蜀山区；岗位名截图截断" });
  eq("备注去掉截图编号", noteRec.data.record.note, "15-25K；合肥 蜀山区");
  const noteUpd = await api("PUT", `/api/applications/${noteRec.data.record.id}`, { note: "更新截图2；HR 已读/证书已送达" });
  eq("编辑备注同样清理", noteUpd.data.note, "HR 已读/证书已送达");
  await api("DELETE", `/api/applications/${noteRec.data.record.id}`);

  // ---- purge ----
  const purge = await api("DELETE", `/api/fields/${fid}?mode=purge`);
  eq("彻底删除字段", purge.status, 200);
  const afterPurge = await api("GET", "/api/stats?from=2026-12-01&to=2026-12-31");
  ok("彻底删除后值不参与统计", !afterPurge.data.fields.some(f => f.id === fid));

  const delEntry = await api("DELETE", `/api/entries/${eid}`);
  eq("DELETE /api/entries/:id", delEntry.status, 200);
  const emptyList = await api("GET", "/api/entries");
  eq("删除后记录为空", emptyList.data.length, 0);

  // ---- static ----
  const page = await fetch(BASE + "/");
  const html = await page.text();
  ok("首页可访问", page.status === 200 && html.includes("作战台账"));
  const js = await fetch(BASE + "/app.js");
  eq("静态 JS 可访问", js.status, 200);
  const blocked = await fetch(BASE + "/../package.json");
  ok("静态目录穿越被阻止", blocked.status === 403 || blocked.status === 404);
} catch (e) {
  failures.push("异常中断");
  console.error("\n" + (e?.stack || e));
} finally {
  cleanup();
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log("失败项：" + failures.join(" / "));
  process.exit(1);
}



