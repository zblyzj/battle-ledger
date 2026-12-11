import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { entryScore } from "./score.js";

const ROOT = path.resolve(import.meta.dirname, "..");
export const DB_PATH = process.env.LEDGER_DB || path.join(ROOT, "data", "ledger.db");

export const TZ = "Asia/Shanghai";
const DATE_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

export function todayStr(d = new Date()) { return DATE_FMT.format(d); }
export function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return null;
  const y = +m[1], mo = +m[2], day = +m[3];
  if (mo < 1 || mo > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(y, mo - 1, day));
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() !== y || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== day) return null;
  return d;
}
export function fmtDate(d) { return d.toISOString().slice(0, 10); }
export function addDays(s, n) { const d = parseDate(s); d.setUTCDate(d.getUTCDate() + n); return fmtDate(d); }
export function startOfWeek(s) { const d = parseDate(s); const wd = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - wd); return fmtDate(d); }
export function endOfWeek(s) { return addDays(startOfWeek(s), 6); }
export function startOfMonth(s) { return s.slice(0, 8) + "01"; }
export function endOfMonth(s) { const d = parseDate(s); d.setUTCMonth(d.getUTCMonth() + 1, 0); return fmtDate(d); }
export function weekdayIndex(s) { return (parseDate(s).getUTCDay() + 6) % 7; }
export function diffDays(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000); }

const FIELD_TYPES = new Set(["number", "text", "select", "boolean"]);
const AGGS = new Set(["sum", "avg", "max", "min", "count", "last"]);
const DIRECTIONS = new Set(["up", "down", "none"]);
const PERIODS = new Set(["day", "week", "month", "none"]);

const SEED_FIELDS = [
  { name: "现金收入", group: "收入", type: "number", unit: "元", agg: "sum", direction: "up", target: 2000, excellent: 3000, quick: 1, weight: 10 },
  { name: "闪送时长", group: "收入", type: "number", unit: "小时", agg: "sum", direction: "down", target: 12, excellent: 8, quick: 0, weight: 0 },
  { name: "AI 学习", group: "创作", type: "number", unit: "分钟", agg: "sum", direction: "up", target: 315, excellent: 400, quick: 1, weight: 8 },
  { name: "内容产出", group: "创作", type: "number", unit: "条", agg: "sum", direction: "up", target: 7, excellent: 10, quick: 1, weight: 6 },
  { name: "自媒体发布", group: "创作", type: "number", unit: "条", agg: "sum", direction: "up", target: 3, excellent: 5, quick: 0, weight: 5 },
  { name: "Token 消耗", group: "创作", type: "number", unit: "元", agg: "sum", direction: "up", period: "day", target: 5, excellent: null, quick: 0, weight: 3 },
  { name: "运动", group: "身体", type: "number", unit: "分钟", agg: "sum", direction: "up", target: 315, excellent: 400, quick: 1, weight: 6 },
  { name: "睡眠", group: "身体", type: "number", unit: "小时", agg: "avg", direction: "up", target: 7, excellent: 7.5, quick: 1, weight: 6 },
  { name: "体重", group: "身体", type: "number", unit: "kg", agg: "avg", direction: "none", target: null, excellent: null, quick: 0, weight: 0 },
  { name: "今日状态", group: "状态", type: "select", unit: "", options: [
      { label: "精力充沛", score: 6 }, { label: "正常", score: 3 },
      { label: "有点累", score: -1 }, { label: "低落", score: -5 },
    ], agg: "count", direction: "none", target: null, excellent: null, quick: 1, period: "day", weight: 0 },
  { name: "产出物", group: "状态", type: "text", unit: "", agg: "count", direction: "none", target: 7, excellent: 7, quick: 0, weight: 4 },
];

const DEFAULT_OPTION_SCORES = {
  "今日状态": { "精力充沛": 6, "正常": 3, "有点累": -1, "低落": -5 },
};
const DEFAULT_WEIGHTS = {
  "现金收入": 10, "闪送时长": 0, "AI 学习": 8, "内容产出": 6, "自媒体发布": 5,
  "Token 消耗": 3, "运动": 6, "睡眠": 6, "体重": 0, "今日状态": 0, "产出物": 4,
};

const SCHEMA_VERSION = 7;

/**
 * 旧版台账的 field 表字段完全不同。直接复用会启动失败，
 * 所以检测到旧结构时先完整归档，再创建一个干净的新库。
 */
function archiveIncompatibleDb(dbPath) {
  const resolved = path.resolve(dbPath);
  if (!fs.existsSync(resolved)) return null;

  let legacy = false;
  let probe = null;
  try {
    probe = new DatabaseSync(resolved, { readOnly: true });
    const hasField = probe.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name='field'").get();
    if (hasField) {
      const cols = new Set(probe.prepare("PRAGMA table_info(field)").all().map(c => c.name));
      const required = ["group_name", "data_type", "options_json", "agg", "direction", "period", "target", "excellent", "show_quick", "active", "sort_order"];
      legacy = required.some(name => !cols.has(name));
    }
  } catch {
    legacy = false;
  } finally {
    try { probe?.close(); } catch {}
  }
  if (!legacy) return null;

  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const target = path.join(path.dirname(resolved), "backup", `ledger-v1-${stamp}.db`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  try {
    for (const suffix of ["", "-wal", "-shm"]) {
      const from = resolved + suffix;
      if (fs.existsSync(from)) fs.renameSync(from, target + suffix);
    }
  } catch (e) {
    if (e.code === "EPERM" || e.code === "EBUSY") {
      throw new Error("旧版数据库正在被旧服务占用。请先关闭旧版台账窗口后再启动。");
    }
    throw e;
  }
  return target;
}

export function openDb(dbPath = DB_PATH) {
  fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  const archived = archiveIncompatibleDb(dbPath);
  if (archived) console.warn(`[ledger] 检测到旧版数据库，已归档到 ${archived}`);
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;");
  const fromVersion = Number(db.prepare("PRAGMA user_version").get().user_version) || 0;
  migrate(db, fromVersion);
  seed(db);
  db.exec(`PRAGMA user_version=${SCHEMA_VERSION};`);
  return db;
}

function migrate(db, fromVersion = 0) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS field (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    group_name TEXT NOT NULL DEFAULT '记录',
    data_type TEXT NOT NULL CHECK (data_type IN ('number','text','select','boolean')),
    unit TEXT DEFAULT '',
    options_json TEXT DEFAULT '[]',
    agg TEXT NOT NULL DEFAULT 'sum' CHECK (agg IN ('sum','avg','max','min','count','last')),
    direction TEXT NOT NULL DEFAULT 'up' CHECK (direction IN ('up','down','none')),
    period TEXT NOT NULL DEFAULT 'week' CHECK (period IN ('day','week','month','none')),
    target REAL,
    excellent REAL,
    show_quick INTEGER NOT NULL DEFAULT 1,
    weight REAL DEFAULT 0,
    show_in_journal INTEGER NOT NULL DEFAULT 1,
    show_in_overview INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS entry (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL UNIQUE,
    summary TEXT DEFAULT '',
    note TEXT DEFAULT '',
    created_at TEXT,
    updated_at TEXT
  );
  CREATE TABLE IF NOT EXISTS entry_value (
    entry_id INTEGER NOT NULL REFERENCES entry(id) ON DELETE CASCADE,
    field_id INTEGER NOT NULL REFERENCES field(id) ON DELETE CASCADE,
    value_text TEXT,
    value_num REAL,
    is_null INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (entry_id, field_id)
  );
  CREATE TABLE IF NOT EXISTS application (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company TEXT NOT NULL,
    position TEXT DEFAULT '',
    platform TEXT DEFAULT '',
    applied_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT '已投递',
    result TEXT DEFAULT '',
    link TEXT DEFAULT '',
    note TEXT DEFAULT '',
    fingerprint TEXT UNIQUE,
    created_at TEXT,
    updated_at TEXT
  );
  CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, value TEXT);
  CREATE INDEX IF NOT EXISTS idx_entry_date ON entry(date);
  CREATE INDEX IF NOT EXISTS idx_applied_at ON application(applied_at);
  `);
  const cols = new Set(db.prepare("PRAGMA table_info(field)").all().map(c => c.name));
  if (!cols.has("weight")) db.exec("ALTER TABLE field ADD COLUMN weight REAL");
  if (!cols.has("show_in_journal")) db.exec("ALTER TABLE field ADD COLUMN show_in_journal INTEGER NOT NULL DEFAULT 1");
  if (!cols.has("show_in_overview")) db.exec("ALTER TABLE field ADD COLUMN show_in_overview INTEGER NOT NULL DEFAULT 1");
  if (fromVersion > 0 && fromVersion < 5) backfillScoreFields(db);
  if (fromVersion > 0 && fromVersion < 4) ensureTokenField(db);
  if (fromVersion > 0 && fromVersion < 6) fixTokenSignal(db);
}

function fixTokenSignal(db) {
  const f = db.prepare("SELECT id, weight, direction FROM field WHERE name='Token 消耗'").get();
  if (!f) return;
  // Token 消耗代表在干活，是正向信号：越高越好。
  if (Number(f.weight) < 0 || f.direction === "down") {
    db.prepare("UPDATE field SET weight=3, direction='up', period='day', target=COALESCE(target, 5) WHERE id=?").run(f.id);
  }
}

function parseOptionJson(json) {
  let raw = [];
  try { raw = JSON.parse(json || "[]"); } catch {}
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const o of raw) {
    const label = String(o && typeof o === "object" ? (o.label ?? o.name ?? "") : o ?? "").trim();
    if (!label || seen.has(label)) continue;
    seen.add(label);
    out.push({ label, score: o && typeof o === "object" ? Number(o.score) || 0 : 0 });
  }
  return out;
}

function backfillScoreFields(db) {
  const rows = db.prepare("SELECT id, name, options_json, direction, weight FROM field").all();
  const updW = db.prepare("UPDATE field SET weight=? WHERE id=?");
  const updO = db.prepare("UPDATE field SET options_json=? WHERE id=?");
  for (const r of rows) {
    const known = Object.prototype.hasOwnProperty.call(DEFAULT_WEIGHTS, r.name);
    if (known) {
      updW.run(DEFAULT_WEIGHTS[r.name], r.id);
    } else if (r.weight === null || r.weight === undefined) {
      updW.run(r.direction === "none" ? 0 : 5, r.id);
    }
    const scoreMap = DEFAULT_OPTION_SCORES[r.name];
    if (scoreMap) {
      const opts = parseOptionJson(r.options_json).map(o => ({ label: o.label, score: Object.prototype.hasOwnProperty.call(scoreMap, o.label) ? scoreMap[o.label] : o.score }));
      updO.run(JSON.stringify(opts), r.id);
    }
  }
}

function ensureTokenField(db) {
  if (db.prepare("SELECT id FROM field WHERE name=?").get("Token 消耗")) return;
  const maxSort = db.prepare("SELECT COALESCE(MAX(sort_order),0) AS m FROM field").get().m;
  db.prepare(`INSERT INTO field
    (name, group_name, data_type, unit, options_json, agg, direction, period, target, excellent, show_quick, weight, show_in_journal, sort_order, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    "Token 消耗", "创作", "number", "元", "[]", "sum", "up", "day", 5, null, 0, 3, 1, maxSort + 10, new Date().toISOString()
  );
}

function seed(db) {
  const count = db.prepare("SELECT COUNT(*) AS c FROM field").get().c;
  if (count === 0) {
    const ins = db.prepare(`INSERT INTO field
      (name, group_name, data_type, unit, options_json, agg, direction, period, target, excellent, show_quick, weight, show_in_journal, sort_order, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    const now = new Date().toISOString();
    SEED_FIELDS.forEach((f, i) => ins.run(
      f.name, f.group, f.type, f.unit || "", JSON.stringify(f.options || []),
      f.agg, f.direction, f.period || "week",
      f.target ?? null, f.excellent ?? null, f.quick ?? 1, f.weight ?? 0, 1, i, now
    ));
  }
  const settings = {
    start_date: todayStr(),
    owner_note: "",
  };
  const insS = db.prepare("INSERT OR IGNORE INTO setting (key, value) VALUES (?,?)");
  Object.entries(settings).forEach(([k, v]) => insS.run(k, v));
}

export function getSettings(db) {
  const out = {};
  db.prepare("SELECT key, value FROM setting").all().forEach(r => out[r.key] = r.value);
  return out;
}

export function setSetting(db, key, value) {
  db.prepare("INSERT INTO setting (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(key, String(value ?? ""));
}

export function mapField(f) {
  const detail = parseOptionJson(f.options_json);
  return {
    id: f.id, name: f.name, group: f.group_name, type: f.data_type,
    unit: f.unit || "", options: detail.map(o => o.label),
    optionsDetail: detail, optionScores: Object.fromEntries(detail.map(o => [o.label, o.score])),
    agg: f.agg, direction: f.direction,
    period: f.period, target: f.target, excellent: f.excellent,
    weight: f.weight === null || f.weight === undefined ? 0 : Number(f.weight),
    quick: !!f.show_quick, journal: f.show_in_journal === undefined || f.show_in_journal === null ? true : !!f.show_in_journal,
    overview: f.show_in_overview === undefined || f.show_in_overview === null ? true : !!f.show_in_overview,
    active: !!f.active, sort: f.sort_order,
  };
}

export function listFields(db, { includeArchived = false } = {}) {
  const rows = db.prepare(`SELECT * FROM field ${includeArchived ? "" : "WHERE active=1"} ORDER BY sort_order, id`).all();
  return rows.map(mapField);
}

export function listGroups(db) {
  const rows = db.prepare("SELECT group_name, MIN(sort_order) AS s, COUNT(*) AS n FROM field WHERE active=1 GROUP BY group_name ORDER BY s").all();
  return rows.map(r => ({ name: r.group_name, count: r.n }));
}

export function getField(db, id) {
  const f = db.prepare("SELECT * FROM field WHERE id=?").get(Number(id));
  return f ? mapField(f) : null;
}

function cleanOptions(options) {
  if (!Array.isArray(options)) return [];
  const out = [];
  const seen = new Set();
  for (const o of options) {
    let label = "";
    let score = 0;
    if (o && typeof o === "object") {
      label = String(o.label ?? o.name ?? "").trim();
      score = Number(o.score);
      if (!Number.isFinite(score)) score = 0;
    } else {
      const raw = String(o).trim();
      const m = /^(.*?)[\s:：,，=]+(-?\d+(?:\.\d+)?)$/.exec(raw);
      if (m && m[1].trim()) { label = m[1].trim(); score = Number(m[2]); }
      else label = raw;
    }
    if (!label || seen.has(label)) continue;
    seen.add(label);
    out.push({ label, score: Math.max(-100, Math.min(100, score)) });
    if (out.length >= 60) break;
  }
  return out;
}

export function createField(db, input) {
  const name = String(input.name || "").trim();
  if (!name) throw new HttpError(400, "字段名不能为空");
  if (db.prepare("SELECT id FROM field WHERE name=?").get(name)) throw new HttpError(409, "已有同名字段");
  const type = FIELD_TYPES.has(input.type) ? input.type : "number";
  const options = cleanOptions(input.options);
  if (type === "select" && options.length === 0) throw new HttpError(400, "下拉字段至少需要一个选项");
  const maxSort = db.prepare("SELECT COALESCE(MAX(sort_order),0) AS m FROM field").get().m;
  const direction = DIRECTIONS.has(input.direction) ? input.direction : "up";
  const weight = clampWeight(input.weight, direction === "none" ? 0 : 5);
  const r = db.prepare(`INSERT INTO field
    (name, group_name, data_type, unit, options_json, agg, direction, period, target, excellent, show_quick, weight, show_in_journal, show_in_overview, sort_order, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    name,
    String(input.group || "记录").trim() || "记录",
    type,
    String(input.unit || "").trim(),
    JSON.stringify(options),
    AGGS.has(input.agg) ? input.agg : (type === "number" ? "sum" : "count"),
    direction,
    PERIODS.has(input.period) ? input.period : "week",
    input.target === null || input.target === undefined || input.target === "" ? null : Number(input.target),
    input.excellent === null || input.excellent === undefined || input.excellent === "" ? null : Number(input.excellent),
    input.quick === false || input.quick === 0 ? 0 : 1,
    weight,
    input.journal === false || input.journal === 0 ? 0 : 1,
    input.overview === false || input.overview === 0 ? 0 : 1,
    maxSort + 10,
    new Date().toISOString()
  );
  return getField(db, Number(r.lastInsertRowid));
}

export function updateField(db, id, patch) {
  const row = db.prepare("SELECT * FROM field WHERE id=?").get(Number(id));
  if (!row) throw new HttpError(404, "字段不存在");
  const cur = mapField(row);
  const name = patch.name !== undefined ? String(patch.name).trim() : cur.name;
  if (!name) throw new HttpError(400, "字段名不能为空");
  const dup = db.prepare("SELECT id FROM field WHERE name=? AND id<>?").get(name, cur.id);
  if (dup) throw new HttpError(409, "已有同名字段");
  const type = patch.type && FIELD_TYPES.has(patch.type) ? patch.type : cur.type;
  const options = patch.options !== undefined ? cleanOptions(patch.options) : cur.options;
  if (type === "select" && options.length === 0) throw new HttpError(400, "下拉字段至少需要一个选项");
  const num = v => (v === null || v === undefined || v === "" ? null : Number(v));
  const target = patch.target !== undefined ? num(patch.target) : cur.target;
  const excellent = patch.excellent !== undefined ? num(patch.excellent) : cur.excellent;
  if (target !== null && !Number.isFinite(target)) throw new HttpError(400, "阈值必须是数字");
  if (excellent !== null && !Number.isFinite(excellent)) throw new HttpError(400, "优秀值必须是数字");
  db.prepare(`UPDATE field SET name=?, group_name=?, data_type=?, unit=?, options_json=?, agg=?, direction=?, period=?, target=?, excellent=?, show_quick=?, weight=?, show_in_journal=?, show_in_overview=?, active=? WHERE id=?`).run(
    name,
    patch.group !== undefined ? (String(patch.group).trim() || "记录") : cur.group,
    type,
    patch.unit !== undefined ? String(patch.unit).trim() : cur.unit,
    JSON.stringify(options),
    patch.agg && AGGS.has(patch.agg) ? patch.agg : (cur.agg || "sum"),
    patch.direction && DIRECTIONS.has(patch.direction) ? patch.direction : cur.direction,
    patch.period && PERIODS.has(patch.period) ? patch.period : cur.period,
    target, excellent,
    patch.quick !== undefined ? (patch.quick ? 1 : 0) : (cur.quick ? 1 : 0),
    patch.weight !== undefined ? clampWeight(patch.weight, cur.weight) : cur.weight,
    patch.journal !== undefined ? (patch.journal ? 1 : 0) : (cur.journal ? 1 : 0),
    patch.overview !== undefined ? (patch.overview ? 1 : 0) : (cur.overview ? 1 : 0),
    patch.active !== undefined ? (patch.active ? 1 : 0) : (cur.active ? 1 : 0),
    cur.id
  );
  return getField(db, cur.id);
}

function clampWeight(value, fallback = 0) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(-100, Math.min(100, n));
}

export function archiveField(db, id, purge = false) {
  const f = db.prepare("SELECT * FROM field WHERE id=?").get(Number(id));
  if (!f) throw new HttpError(404, "字段不存在");
  if (purge) {
    db.exec("BEGIN");
    try {
      db.prepare("DELETE FROM entry_value WHERE field_id=?").run(f.id);
      db.prepare("DELETE FROM field WHERE id=?").run(f.id);
      db.exec("COMMIT");
    } catch (e) { db.exec("ROLLBACK"); throw e; }
    return { deleted: true };
  }
  db.prepare("UPDATE field SET active=0 WHERE id=?").run(f.id);
  return { archived: true };
}

export function restoreField(db, id) {
  db.prepare("UPDATE field SET active=1 WHERE id=?").run(Number(id));
  return getField(db, id);
}

export function reorderFields(db, ids) {
  const stmt = db.prepare("UPDATE field SET sort_order=? WHERE id=?");
  ids.forEach((id, i) => stmt.run(i * 10, Number(id)));
}

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// ---------- entries ----------

export function normalizeValue(field, raw) {
  if (raw === null || raw === undefined) return { value_text: null, value_num: null, is_null: 1 };
  if (typeof raw === "string" && raw.trim() === "") return { value_text: null, value_num: null, is_null: 1 };
  if (field.type === "number") {
    const n = typeof raw === "number" ? raw : Number(String(raw).replace(/,/g, "").trim());
    if (!Number.isFinite(n)) throw new HttpError(400, `${field.name} 必须是数字`);
    return { value_text: String(n), value_num: n, is_null: 0 };
  }
  if (field.type === "boolean") {
    const truthy = raw === true || raw === 1 || raw === "1" || raw === "true" || raw === "是";
    return { value_text: truthy ? "1" : "0", value_num: truthy ? 1 : 0, is_null: 0 };
  }
  if (field.type === "select") {
    const v = String(raw).trim();
    if (field.options.length && !field.options.includes(v)) throw new HttpError(400, `${field.name} 只能选择：${field.options.join(" / ")}`);
    return { value_text: v, value_num: null, is_null: 0 };
  }
  const v = String(raw).trim();
  return { value_text: v, value_num: null, is_null: 0 };
}

export function getEntry(db, id) {
  const e = db.prepare("SELECT * FROM entry WHERE id=?").get(Number(id));
  if (!e) return null;
  const entry = shapeEntry(db, e);
  entry.score = entryScore(entry, listFields(db));
  return entry;
}

export function getEntryByDate(db, date) {
  const e = db.prepare("SELECT * FROM entry WHERE date=?").get(date);
  return e ? shapeEntry(db, e) : null;
}

function shapeEntry(db, e, valueRows) {
  const rows = valueRows || db.prepare("SELECT field_id, value_text, value_num, is_null FROM entry_value WHERE entry_id=?").all(e.id);
  const values = {};
  rows.forEach(r => { if (!r.is_null) values[r.field_id] = r.value_num !== null ? r.value_num : r.value_text; });
  return { id: e.id, date: e.date, summary: e.summary || "", note: e.note || "", values, createdAt: e.created_at, updatedAt: e.updated_at };
}

export function listEntries(db, { from, to, q, limit = 500 } = {}) {
  const where = [];
  const args = [];
  if (from) { where.push("e.date >= ?"); args.push(from); }
  if (to) { where.push("e.date <= ?"); args.push(to); }
  const entries = db.prepare(`SELECT * FROM entry e ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY e.date DESC LIMIT ?`).all(...args, Number(limit));
  if (!entries.length) return [];
  const ids = entries.map(e => e.id);
  const vals = db.prepare(`SELECT * FROM entry_value WHERE entry_id IN (${ids.map(() => "?").join(",")})`).all(...ids);
  const byId = {};
  vals.forEach(v => { (byId[v.entry_id] ||= []).push(v); });
  let out = entries.map(e => shapeEntry(db, e, byId[e.id] || []));
  const term = String(q || "").trim().toLowerCase();
  if (term) {
    out = out.filter(e => {
      const hay = [e.date, e.summary, e.note, ...Object.values(e.values)].join(" ").toLowerCase();
      return hay.includes(term);
    });
  }
  const scoreFields = listFields(db);
  out.forEach(e => { e.score = entryScore(e, scoreFields); });
  return out;
}

export function saveEntry(db, input) {
  const date = String(input.date || "").trim();
  if (!parseDate(date)) throw new HttpError(400, "日期格式必须是 YYYY-MM-DD");
  const now = new Date().toISOString();
  const fields = {};
  db.prepare("SELECT * FROM field").all().forEach(f => { fields[f.id] = mapField(f); });
  let existing = db.prepare("SELECT * FROM entry WHERE date=?").get(date);
  let created = false;
  db.exec("BEGIN");
  try {
    if (!existing) {
      const r = db.prepare("INSERT INTO entry (date, summary, note, created_at, updated_at) VALUES (?,?,?,?,?)").run(
        date, String(input.summary || ""), String(input.note || ""), now, now);
      existing = { id: Number(r.lastInsertRowid) };
      created = true;
    } else {
      db.prepare("UPDATE entry SET summary=?, note=?, updated_at=? WHERE id=?").run(
        input.summary !== undefined ? String(input.summary || "") : existing.summary || "",
        input.note !== undefined ? String(input.note || "") : existing.note || "",
        now, existing.id);
    }
    if (input.values && typeof input.values === "object") {
      for (const [fid, raw] of Object.entries(input.values)) {
        const field = fields[fid];
        if (!field) continue;
        const v = normalizeValue(field, raw);
        db.prepare(`INSERT INTO entry_value (entry_id, field_id, value_text, value_num, is_null) VALUES (?,?,?,?,?)
          ON CONFLICT(entry_id, field_id) DO UPDATE SET value_text=excluded.value_text, value_num=excluded.value_num, is_null=excluded.is_null`)
          .run(existing.id, field.id, v.value_text, v.value_num, v.is_null);
      }
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return { created, entry: getEntry(db, existing.id) };
}

export function deleteEntry(db, id) {
  const r = db.prepare("DELETE FROM entry WHERE id=?").run(Number(id));
  return { deleted: r.changes > 0 };
}

export function updateEntry(db, id, input) {
  const cur = getEntry(db, id);
  if (!cur) throw new HttpError(404, "记录不存在");
  const date = String(input.date || cur.date).trim();
  if (!parseDate(date)) throw new HttpError(400, "日期格式必须是 YYYY-MM-DD");
  if (date !== cur.date) {
    const dup = db.prepare("SELECT id FROM entry WHERE date=?").get(date);
    if (dup) throw new HttpError(409, "这一天已经有记录了");
  }
  const fields = {};
  db.prepare("SELECT * FROM field").all().forEach(f => { fields[f.id] = mapField(f); });
  const now = new Date().toISOString();
  db.exec("BEGIN");
  try {
    db.prepare("UPDATE entry SET date=?, summary=?, note=?, updated_at=? WHERE id=?").run(
      date,
      input.summary !== undefined ? String(input.summary || "") : cur.summary || "",
      input.note !== undefined ? String(input.note || "") : cur.note || "",
      now, cur.id);
    if (input.values && typeof input.values === "object") {
      for (const [fid, raw] of Object.entries(input.values)) {
        const field = fields[fid];
        if (!field) continue;
        const v = normalizeValue(field, raw);
        db.prepare(`INSERT INTO entry_value (entry_id, field_id, value_text, value_num, is_null) VALUES (?,?,?,?,?)
          ON CONFLICT(entry_id, field_id) DO UPDATE SET value_text=excluded.value_text, value_num=excluded.value_num, is_null=excluded.is_null`)
          .run(cur.id, field.id, v.value_text, v.value_num, v.is_null);
      }
    }
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  return getEntry(db, cur.id);
}

