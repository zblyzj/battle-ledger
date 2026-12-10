/* 行为分值：把每日字段值折算成可累加的热力值 */

export function round1(n) {
  if (!Number.isFinite(Number(n))) return 0;
  return Math.round(Number(n) * 10) / 10;
}

/**
 * 单个字段在某一天的得分。
 *  weight > 0：正向行为，达到阈值按比例给分，达到优秀值额外加成 25%。
 *  weight < 0：消耗型行为，值越大扣得越多，阈值（或 1）为满扣基准，最多按 1.5 倍扣。
 *  select：优先使用每个选项自己的分值（optionScores）。
 *  text / boolean：填写（或选“是”）即得权重分。
 *  未填写：0 分，不倒扣。
 */
export function fieldScore(field, raw) {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === "string" && raw.trim() === "") return 0;

  if (field.type === "select") {
    const label = String(raw).trim();
    const scores = field.optionScores || {};
    if (Object.prototype.hasOwnProperty.call(scores, label)) return Number(scores[label]) || 0;
  }

  const w = Number(field.weight ?? 0) || 0;
  if (!w) return 0;
  if (field.type === "select") return w;
  if (field.type === "boolean") {
    const on = raw === true || raw === 1 || raw === "1" || raw === "true" || raw === "是";
    return on ? w : 0;
  }
  if (field.type === "text") return w;

  const v = Number(raw);
  if (!Number.isFinite(v)) return 0;

  const target = field.target === null || field.target === undefined ? null : Number(field.target);
  const excellent = field.excellent === null || field.excellent === undefined ? null : Number(field.excellent);

  if (w > 0) {
    if (target === null) {
      if (field.direction === "down") return 0;
      return v > 0 ? w : 0;
    }
    if (field.direction === "none") return v > 0 ? w : 0;
    if (field.direction === "down") {
      if (target <= 0) return v <= 0 ? w : 0;
      return round1(v <= target ? w : w * Math.max(0, 1 - (v - target) / target));
    }
    if (target === 0) return v > 0 ? round1(w * 1.25) : w;
    const ratio = Math.min(1.25, Math.max(0, v / target));
    let score = w * ratio;
    if (excellent !== null && v >= excellent) score = Math.max(score, w * 1.25);
    return round1(score);
  }

  // 消耗型：0 = 没发生，不扣；达到阈值扣满，超过继续按比例扣，封顶 1.5 倍。
  const cap = target !== null && target > 0 ? target : 1;
  return round1(w * Math.min(1.5, Math.max(0, v / cap)));
}


export function entryScore(entry, fields) {
  if (!entry) return 0;
  const map = Array.isArray(fields)
    ? Object.fromEntries(fields.map(f => [String(f.id), f]))
    : fields || {};
  let total = 0;
  for (const [fid, value] of Object.entries(entry.values || {})) {
    const field = map[String(fid)];
    if (field) total += fieldScore(field, value);
  }
  return round1(total);
}

export function scoreParts(entry, fields) {
  const map = Array.isArray(fields)
    ? Object.fromEntries(fields.map(f => [String(f.id), f]))
    : fields || {};
  const parts = [];
  for (const [fid, value] of Object.entries(entry?.values || {})) {
    const field = map[String(fid)];
    if (!field) continue;
    const score = fieldScore(field, value);
    if (score) parts.push({ id: field.id, name: field.name, score });
  }
  return parts.sort((a, b) => Math.abs(b.score) - Math.abs(a.score));
}