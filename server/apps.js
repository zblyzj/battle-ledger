import { HttpError, todayStr, startOfWeek, endOfWeek, startOfMonth, endOfMonth, addDays, parseDate } from "./db.js";

export const APP_STATUSES = ["已投递", "已查看", "沟通中", "面试", "Offer", "已拒绝", "无回应"];
const RESPONDED = new Set(["沟通中", "面试", "Offer", "已拒绝"]);
const INTERVIEW = new Set(["面试", "Offer"]);

export function normalizeDate(input, fallback = todayStr()) {
  const s = String(input || "").trim();
  if (!s) return fallback;
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const md = /^(\d{1,2})[-/月](\d{1,2})日?$/.exec(s);
  if (md) {
    const y = todayStr().slice(0, 4);
    return `${y}-${md[1].padStart(2, "0")}-${md[2].padStart(2, "0")}`;
  }
  if (/^\d{10,13}$/.test(s)) {
    const d = new Date(Number(s) * (s.length === 10 ? 1000 : 1));
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(d);
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(d);
  return fallback;
}

export function normalizeStatus(input) {
  const s = String(input || "").trim();
  if (!s) return "已投递";
  if (APP_STATUSES.includes(s)) return s;
  if (/offer|录用|入职/i.test(s)) return "Offer";
  if (/约面|面试|邀面|初面|复面|终面/i.test(s)) return "面试";
  if (/无回应|未回复|没回复|已结束|沉底/i.test(s)) return "无回应";
  if (/拒|不合适|未通过|淘汰|关闭|停止招聘/i.test(s)) return "已拒绝";
  if (/回复|已回|回应|聊过|面谈/i.test(s)) return "沟通中";
  if (/查看|已读|感兴趣/i.test(s)) return "已查看";
  // 「已沟通 / 聊过」在招聘 App 里通常只是点过「沟通」按钮，不等于对方回复，按已投递处理
  if (/已沟通|沟通|已聊|聊天|打招呼/i.test(s)) return "已投递";
  if (/投递|已投|申请/i.test(s)) return "已投递";
  return "已投递";
}

export function cleanNote(raw) {
  let s = String(raw ?? "").trim();
  if (!s) return "";
  s = s.replace(/^(?:原|更新|补充)?\s*截图\s*\d+(?:\s*[-–—~～至到]\s*\d+)?\s*[；;，,、:：]?\s*/g, "");
  s = s.replace(/(?:[；;，,、]\s*)?(?:岗位名|公司名|职位名|标题)?\s*截图截断/g, "");
  s = s.replace(/(?:[；;，,、]\s*)?(?:原)?(?:岗位名|公司名|职位名|标题)(?:原文)?\s*(?:为|含|是)?\s*[“"「][^”"」]*[”"」]?/g, "");
  s = s.replace(/^[；;，,、\s]+/, "").replace(/[；;，,、\s]+$/, "");
  s = s.replace(/[；;]\s*[；;]+/g, "；").replace(/[，,]\s*[，,]+/g, "，");
  return s.trim();
}

function fingerprint(company, position, date) {
  const norm = s => String(s || "").toLowerCase().replace(/\s+/g, "").replace(/[（）()【】\[\]]/g, "");
  return `${norm(company)}|${norm(position)}|${date}`;
}

function shape(r) {
  return {
    id: r.id, company: r.company, position: r.position || "", platform: r.platform || "",
    appliedAt: r.applied_at, status: r.status, result: r.result || "",
    link: r.link || "", note: r.note || "", createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

export function listApplications(db, { from, to, status, platform, q, limit = 2000 } = {}) {
  const where = [];
  const args = [];
  if (from) { where.push("applied_at >= ?"); args.push(from); }
  if (to) { where.push("applied_at <= ?"); args.push(to); }
  if (status && status !== "all") { where.push("status = ?"); args.push(status); }
  if (platform && platform !== "all") { where.push("platform = ?"); args.push(platform); }
  if (q) {
    where.push("(company LIKE ? OR position LIKE ? OR result LIKE ? OR note LIKE ? OR platform LIKE ?)");
    const t = `%${q}%`;
    args.push(t, t, t, t, t);
  }
  const rows = db.prepare(`SELECT * FROM application ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY applied_at DESC, id DESC LIMIT ?`).all(...args, Number(limit));
  return rows.map(shape);
}

export function getApplication(db, id) {
  const r = db.prepare("SELECT * FROM application WHERE id=?").get(Number(id));
  return r ? shape(r) : null;
}

export function createApplication(db, input, { dedupe = true } = {}) {
  const company = String(input.company || input["公司"] || "").trim();
  if (!company) throw new HttpError(400, "公司名称不能为空");
  const position = String(input.position || input["职位"] || input["岗位"] || "").trim();
  const appliedAt = normalizeDate(input.appliedAt || input.applied_at || input["投递时间"] || input["日期"]);
  const status = normalizeStatus(input.status || input["状态"]);
  const platform = String(input.platform || input["平台"] || "").trim();
  const result = String(input.result || input["结果"] || "").trim();
  const link = String(input.link || input["链接"] || "").trim();
  const note = cleanNote(input.note || input["备注"] || "");
  const fp = fingerprint(company, position, appliedAt);
  if (dedupe) {
    const dup = db.prepare("SELECT id FROM application WHERE fingerprint=?").get(fp);
    if (dup) return { duplicate: true, id: dup.id };
  }
  const now = new Date().toISOString();
  try {
    const r = db.prepare(`INSERT INTO application (company, position, platform, applied_at, status, result, link, note, fingerprint, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(company, position, platform, appliedAt, status, result, link, note, fp, now, now);
    return { created: true, record: getApplication(db, Number(r.lastInsertRowid)) };
  } catch (e) {
    if (String(e.message).includes("UNIQUE")) return { duplicate: true };
    throw e;
  }
}

export function updateApplication(db, id, patch) {
  const cur = db.prepare("SELECT * FROM application WHERE id=?").get(Number(id));
  if (!cur) throw new HttpError(404, "投递记录不存在");
  const company = patch.company !== undefined ? String(patch.company).trim() : cur.company;
  if (!company) throw new HttpError(400, "公司名称不能为空");
  const position = patch.position !== undefined ? String(patch.position).trim() : cur.position;
  const appliedAt = patch.appliedAt !== undefined ? normalizeDate(patch.appliedAt) : cur.applied_at;
  const fp = fingerprint(company, position, appliedAt);
  const dup = db.prepare("SELECT id FROM application WHERE fingerprint=? AND id<>?").get(fp, cur.id);
  if (dup) throw new HttpError(409, "已有相同的投递记录（公司 + 职位 + 日期）");
  db.prepare(`UPDATE application SET company=?, position=?, platform=?, applied_at=?, status=?, result=?, link=?, note=?, fingerprint=?, updated_at=? WHERE id=?`).run(
    company, position,
    patch.platform !== undefined ? String(patch.platform).trim() : cur.platform,
    appliedAt,
    patch.status !== undefined ? normalizeStatus(patch.status) : cur.status,
    patch.result !== undefined ? String(patch.result).trim() : cur.result,
    patch.link !== undefined ? String(patch.link).trim() : cur.link,
    patch.note !== undefined ? cleanNote(patch.note) : cur.note,
    fp, new Date().toISOString(), cur.id
  );
  return getApplication(db, cur.id);
}

export function deleteApplication(db, id) {
  const r = db.prepare("DELETE FROM application WHERE id=?").run(Number(id));
  return { deleted: r.changes > 0 };
}

function hasKey(input, names) {
  return names.some(n => Object.prototype.hasOwnProperty.call(input, n) && input[n] !== undefined && input[n] !== null);
}

function normalizeRecord(input) {
  const src = input || {};
  const rawStatus = src.status ?? src["状态"];
  return {
    company: String(src.company ?? src["公司"] ?? "").trim(),
    position: String(src.position ?? src["职位"] ?? src["岗位"] ?? "").trim(),
    appliedAt: normalizeDate(src.appliedAt ?? src.applied_at ?? src["投递时间"] ?? src["日期"]),
    status: normalizeStatus(rawStatus),
    statusRaw: String(rawStatus ?? "").trim(),
    platform: String(src.platform ?? src["平台"] ?? "").trim(),
    result: String(src.result ?? src["结果"] ?? "").trim(),
    link: String(src.link ?? src["链接"] ?? "").trim(),
    note: cleanNote(src.note ?? src["备注"] ?? ""),
    has: {
      status: hasKey(src, ["status", "状态"]),
      platform: hasKey(src, ["platform", "平台"]),
      result: hasKey(src, ["result", "结果"]),
      link: hasKey(src, ["link", "链接"]),
      note: hasKey(src, ["note", "备注"]),
    },
  };
}

const SAME_COLUMNS = [
  ["company", "company"], ["position", "position"], ["platform", "platform"],
  ["applied_at", "appliedAt"], ["status", "status"], ["result", "result"],
  ["link", "link"], ["note", "note"],
];

/**
 * 导入投递记录。
 * mode = "merge"（默认，增量）：只更新有变化的字段，空值不覆盖，完全相同的跳过。
 * mode = "overwrite"（覆盖）：同一公司 + 职位 + 日期的记录整体替换。
 */
export function importApplications(db, records, { mode = "merge" } = {}) {
  const list = Array.isArray(records) ? records : [];
  const overwrite = mode === "overwrite";
  const result = { inserted: 0, updated: 0, unchanged: 0, skipped: 0, errors: [], mode: overwrite ? "overwrite" : "merge" };
  db.exec("BEGIN");
  try {
    for (let i = 0; i < list.length; i++) {
      const rec = list[i] || {};
      try {
        const norm = normalizeRecord(rec);
        if (!norm.company) throw new HttpError(400, "公司名称不能为空");
        const fp = fingerprint(norm.company, norm.position, norm.appliedAt);
        const cur = db.prepare("SELECT * FROM application WHERE fingerprint=?").get(fp);

        if (!cur) {
          const r = createApplication(db, rec, { dedupe: true });
          if (r.created) result.inserted++;
          else { result.unchanged++; result.skipped++; }
          continue;
        }

        if (overwrite) {
          const same = SAME_COLUMNS.every(([col, key]) => String(cur[col] ?? "") === String(norm[key] ?? ""));
          if (same) { result.unchanged++; result.skipped++; continue; }
          db.prepare(`UPDATE application SET company=?, position=?, platform=?, applied_at=?, status=?, result=?, link=?, note=?, fingerprint=?, updated_at=? WHERE id=?`).run(
            norm.company, norm.position, norm.platform, norm.appliedAt, norm.status,
            norm.result, norm.link, norm.note, fp, new Date().toISOString(), cur.id
          );
          result.updated++;
          continue;
        }

        const patch = {};
        if (norm.has.platform && norm.platform && norm.platform !== (cur.platform || "")) patch.platform = norm.platform;
        if (norm.has.result && norm.result && norm.result !== (cur.result || "")) patch.result = norm.result;
        if (norm.has.link && norm.link && norm.link !== (cur.link || "")) patch.link = norm.link;
        if (norm.has.note && norm.note && norm.note !== (cur.note || "")) patch.note = norm.note;
        if (norm.has.status && norm.statusRaw && norm.status !== cur.status) patch.status = norm.status;
        const keys = Object.keys(patch);
        if (!keys.length) { result.unchanged++; result.skipped++; continue; }
        db.prepare(`UPDATE application SET ${keys.map(k => k + "=?").join(", ")}, updated_at=? WHERE id=?`).run(
          ...keys.map(k => patch[k]), new Date().toISOString(), cur.id
        );
        result.updated++;
      } catch (e) {
        result.errors.push({ index: i, company: rec && (rec.company || rec["公司"]) || "", message: e.message });
        result.skipped++;
      }
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return result;
}

export function deleteApplications(db, ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter(n => Number.isFinite(n) && n > 0))];
  if (!list.length) return { deleted: 0 };
  const r = db.prepare(`DELETE FROM application WHERE id IN (${list.map(() => "?").join(",")})`).run(...list);
  return { deleted: r.changes };
}

export function applicationStats(db, { from, to } = {}) {
  const where = [];
  const args = [];
  if (from) { where.push("applied_at >= ?"); args.push(from); }
  if (to) { where.push("applied_at <= ?"); args.push(to); }
  const rows = db.prepare(`SELECT * FROM application ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY applied_at`).all(...args);
  const today = todayStr();
  const weekStart = startOfWeek(today), weekEnd = endOfWeek(today);
  const monthStart = startOfMonth(today), monthEnd = endOfMonth(today);

  const statusCounts = {};
  APP_STATUSES.forEach(s => statusCounts[s] = 0);
  const platformCounts = {};
  rows.forEach(r => {
    statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
    platformCounts[r.platform || "未填写"] = (platformCounts[r.platform || "未填写"] || 0) + 1;
  });

  const responded = rows.filter(r => RESPONDED.has(r.status)).length;
  const interviews = rows.filter(r => INTERVIEW.has(r.status)).length;
  const offers = rows.filter(r => r.status === "Offer").length;

  const funnel = [
    { name: "投递", value: rows.length },
    { name: "有回应", value: Math.max(responded, interviews, offers) },
    { name: "面试", value: Math.max(interviews, offers) },
    { name: "Offer", value: offers },
  ];

  const weeks = [];
  for (let i = 7; i >= 0; i--) {
    const ws = addDays(weekStart, -7 * i);
    const we = addDays(weekEnd, -7 * i);
    const n = rows.filter(r => r.applied_at >= ws && r.applied_at <= we).length;
    weeks.push({ label: ws.slice(5), from: ws, to: we, count: n });
  }

  return {
    total: rows.length,
    thisWeek: rows.filter(r => r.applied_at >= weekStart && r.applied_at <= weekEnd).length,
    thisMonth: rows.filter(r => r.applied_at >= monthStart && r.applied_at <= monthEnd).length,
    responded, interviews, offers,
    responseRate: rows.length ? Math.round(responded / rows.length * 1000) / 10 : 0,
    interviewRate: rows.length ? Math.round(interviews / rows.length * 1000) / 10 : 0,
    statusCounts,
    platformCounts: Object.entries(platformCounts).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
    funnel,
    weeks,
  };
}

export function applicationsCsv(db, { from, to } = {}) {
  const rows = listApplications(db, { from, to, limit: 100000 });
  const head = ["公司", "职位", "平台", "投递时间", "状态", "结果", "链接", "备注"];
  const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [head.map(esc).join(","), ...rows.map(r => [r.company, r.position, r.platform, r.appliedAt, r.status, r.result, r.link, r.note].map(esc).join(","))].join("\r\n");
}
