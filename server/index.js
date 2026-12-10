import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  openDb, HttpError, listFields, listGroups, getSettings, setSetting, getField,
  createField, updateField, archiveField, restoreField, reorderFields,
  listEntries, getEntry, saveEntry, updateEntry, deleteEntry, todayStr, startOfWeek, endOfWeek, diffDays, parseDate,
} from "./db.js";
import { buildStats } from "./stats.js";
import {
  APP_STATUSES, listApplications, getApplication, createApplication,
  updateApplication, deleteApplication, deleteApplications, importApplications, applicationStats, applicationsCsv,
} from "./apps.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.join(ROOT, "web");
const PORT = Number(process.env.PORT || 8790);
const db = openDb(process.env.LEDGER_DB || path.join(ROOT, "data", "ledger.db"));

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".map": "application/json",
};

function sendJson(res, code, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(body), "Cache-Control": "no-store" });
  res.end(body);
}
function sendText(res, code, text, type = "text/plain; charset=utf-8") {
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(text);
}
function intParam(query, key, fallback, max) {
  const n = Number(query.get(key));
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), max) : fallback;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", c => {
      size += c.length;
      if (size > 8 * 1024 * 1024) { reject(new HttpError(413, "请求体太大")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch { reject(new HttpError(400, "JSON 格式不正确")); }
    });
    req.on("error", reject);
  });
}

function serveStatic(req, res, pathname) {
  let rel = pathname === "/" ? "/index.html" : pathname;
  const target = path.resolve(WEB, "." + rel);
  if (!target.startsWith(WEB + path.sep) && target !== WEB) return sendText(res, 403, "Forbidden");
  let stat;
  try { stat = fs.statSync(target); } catch { return sendText(res, 404, "Not found"); }
  if (!stat.isFile()) return sendText(res, 404, "Not found");
  const ext = path.extname(target).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Content-Length": stat.size,
    "Cache-Control": "no-cache",
  });
  fs.createReadStream(target).pipe(res);
}

function meta() {
  const settings = getSettings(db);
  const today = todayStr();
  const start = settings.start_date || today;
  return {
    fields: listFields(db),
    groups: listGroups(db),
    settings,
    today,
    dayNumber: Math.max(1, diffDays(start, today) + 1),
    statuses: APP_STATUSES,
  };
}

const routes = [
  ["GET", /^\/api\/health$/, () => ({ ok: true, time: new Date().toISOString() })],
  ["GET", /^\/api\/meta$/, () => meta()],
  ["GET", /^\/api\/settings$/, () => getSettings(db)],
  ["PUT", /^\/api\/settings$/, async ({ body }) => {
    if (!body || typeof body !== "object") throw new HttpError(400, "参数错误");
    if (body.start_date !== undefined && !parseDate(body.start_date)) throw new HttpError(400, "起始日期格式必须是 YYYY-MM-DD");
    for (const [k, v] of Object.entries(body)) setSetting(db, k, v);
    return getSettings(db);
  }],

  ["GET", /^\/api\/entries$/, ({ query }) => listEntries(db, {
    from: query.get("from") || undefined,
    to: query.get("to") || undefined,
    q: query.get("q") || undefined,
    limit: intParam(query, "limit", 800, 5000),
  })],
  ["POST", /^\/api\/entries$/, async ({ body }) => saveEntry(db, body)],
  ["GET", /^\/api\/entries\/(\d+)$/, ({ params }) => {
    const e = getEntry(db, params[0]);
    if (!e) throw new HttpError(404, "记录不存在");
    return e;
  }],
  ["PUT", /^\/api\/entries\/(\d+)$/, async ({ params, body }) => {
    const cur = getEntry(db, params[0]);
    if (!cur) throw new HttpError(404, "记录不存在");
    return updateEntry(db, params[0], body);
  }],
  ["DELETE", /^\/api\/entries\/(\d+)$/, ({ params }) => deleteEntry(db, params[0])],

  ["GET", /^\/api\/stats$/, ({ query }) => {
    const today = todayStr();
    const from = query.get("from") || startOfWeek(today);
    const to = query.get("to") || today;
    return buildStats(db, { from, to, heatDays: intParam(query, "heatDays", 364, 3650) });
  }],

  ["GET", /^\/api\/fields$/, ({ query }) => listFields(db, { includeArchived: query.get("archived") === "1" })],
  ["POST", /^\/api\/fields$/, async ({ body }) => createField(db, body)],
  ["PUT", /^\/api\/fields\/(\d+)$/, async ({ params, body }) => updateField(db, params[0], body)],
  ["DELETE", /^\/api\/fields\/(\d+)$/, ({ params, query }) => archiveField(db, params[0], query.get("mode") === "purge")],
  ["POST", /^\/api\/fields\/(\d+)\/restore$/, ({ params }) => restoreField(db, params[0])],
  ["POST", /^\/api\/fields\/reorder$/, async ({ body }) => { reorderFields(db, body.ids || []); return { ok: true }; }],

  ["GET", /^\/api\/applications$/, ({ query }) => listApplications(db, {
    from: query.get("from") || undefined,
    to: query.get("to") || undefined,
    status: query.get("status") || undefined,
    platform: query.get("platform") || undefined,
    q: query.get("q") || undefined,
  })],
  ["GET", /^\/api\/applications\/stats$/, ({ query }) => applicationStats(db, {
    from: query.get("from") || undefined, to: query.get("to") || undefined,
  })],
  ["POST", /^\/api\/applications\/import$/, async ({ body }) => {
    const records = Array.isArray(body) ? body : (Array.isArray(body?.records) ? body.records : []);
    if (!records.length) throw new HttpError(400, "没有可导入的记录");
    return importApplications(db, records, { mode: body?.mode === "overwrite" ? "overwrite" : "merge" });
  }],
  ["POST", /^\/api\/applications\/batch-delete$/, async ({ body }) => {
    const ids = Array.isArray(body?.ids) ? body.ids : [];
    const out = deleteApplications(db, ids);
    if (!out.deleted) throw new HttpError(400, "没有可删除的记录");
    return out;
  }],
  ["POST", /^\/api\/applications$/, async ({ body }) => {
    const mode = body?.mode === "overwrite" ? "overwrite" : "merge";
    if (Array.isArray(body)) return importApplications(db, body, { mode });
    if (Array.isArray(body?.records)) return importApplications(db, body.records, { mode });
    return createApplication(db, body);
  }],
  ["PUT", /^\/api\/applications\/(\d+)$/, async ({ params, body }) => updateApplication(db, params[0], body)],
  ["DELETE", /^\/api\/applications\/(\d+)$/, ({ params }) => deleteApplication(db, params[0])],

  ["GET", /^\/api\/export\.json$/, () => ({
    exportedAt: new Date().toISOString(),
    version: 3,
    settings: getSettings(db),
    fields: listFields(db, { includeArchived: true }),
    entries: listEntries(db, { limit: 100000 }),
    applications: listApplications(db, { limit: 100000 }),
  })],
];

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === "/api/export.csv") {
    const rows = applicationsCsv(db, { from: url.searchParams.get("from") || undefined, to: url.searchParams.get("to") || undefined });
    res.writeHead(200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="applications-${todayStr()}.csv"`,
      "Cache-Control": "no-store",
    });
    return res.end("\uFEFF" + rows);
  }

  if (pathname.startsWith("/api/")) {
    const route = routes.find(r => r[0] === req.method && r[1].test(pathname));
    if (!route) return sendJson(res, 404, { error: "接口不存在" });
    try {
      const match = route[1].exec(pathname);
      const body = req.method === "GET" || req.method === "DELETE" ? {} : await readBody(req);
      const out = await route[2]({ params: match ? match.slice(1) : [], query: url.searchParams, body });
      if (out && out.__csv) return sendText(res, 200, out.__csv, "text/csv; charset=utf-8");
      return sendJson(res, 200, out);
    } catch (e) {
      const code = e instanceof HttpError ? e.status : 500;
      if (code === 500) console.error("[api]", req.method, pathname, e);
      return sendJson(res, code, { error: e.message || "服务器错误" });
    }
  }

  if (req.method !== "GET" && req.method !== "HEAD") return sendText(res, 405, "Method not allowed");
  return serveStatic(req, res, pathname);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`作战台账 running at http://127.0.0.1:${PORT}`);
});
server.on("error", (e) => {
  console.error("启动失败:", e.message);
  process.exit(1);
});

