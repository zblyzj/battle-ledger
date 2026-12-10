---
name: job-application-screenshot
description: Extract job-application records from recruiting-platform screenshots into ledger-ready JSON. Use when the user uploads BOSS直聘、猎聘、前程无忧、智联招聘、拉勾、脉脉、领英或公司招聘页截图 and asks to 整理投递记录、生成投递台账、导出投递 JSON/CSV, including multi-image batches.
metadata:
  short-description: 招聘平台截图转投递记录
---

# 招聘平台截图 → 投递记录

把用户上传的招聘平台截图整理成可直接导入「作战台账」的结构化记录。

## 固定输出字段

每条记录只输出这些字段：

```json
{
  "company": "公司名",
  "position": "职位名",
  "platform": "BOSS直聘",
  "appliedAt": "2026-12-10",
  "status": "已投递",
  "result": "待回复",
  "link": "",
  "note": ""
}
```

- `company`：公司名，去掉「热招」「急聘」「认证」等徽标和多余后缀。
- `position`：岗位名。截图里同时有岗位和薪资时，只保留岗位。
- `platform`：平台或渠道。优先使用截图里可见的平台名；看不到时留空，不要猜。
- `appliedAt`：截图可见的投递日期，统一为 `YYYY-MM-DD`。只有月日时补当前年份；日期不完整时在 `note` 里注明，不要编造具体日。
- `status`：只能是 `已投递 / 已查看 / 沟通中 / 面试 / Offer / 已拒绝 / 无回应` 之一。没有明确进展时用 `已投递`。
- `result`：一句简短结果，例如 `HR 已查看，待回复`、`约面 12 月 12 日 14:00`、`岗位不匹配`。没有信息时留空。
- `link`：只在截图出现可识别链接或岗位 URL 时填写；否则留空。
- `note`：截图文件名、面试时间、薪资/地点等对跟进有用但无法放入固定字段的信息。不要抄手机号、邮箱等个人联系方式。

## 状态映射

- 已投 / 已申请 / 简历已送达 → `已投递`
- 已查看 / 已读 / 感兴趣 → `已查看`
- 沟通中 / 已回复 / 聊一聊 → `沟通中`
- 面试 / 邀面 / 初面 / 复面 / 终面 → `面试`
- Offer / 录用 / 入职意向 → `Offer`
- 不合适 / 未通过 / 已拒绝 / 岗位关闭 → `已拒绝`
- 长时间无反馈 / 已结束 / 沉底 → `无回应`

截图中的状态文案不在上面时，按语义映射；无法判断就用 `已投递`，并在 `note` 保留原文。

## 工作方式

1. 逐张读取截图，识别每条独立投递；一张截图有多家公司时输出多条。
2. 只使用截图中能看到的信息。不要补公司、职位、日期、结果或链接。
3. 多张截图合并成一个数组；按 `company + position + appliedAt` 去重。
4. 默认只输出 JSON 数组，不加解释。用户要求 CSV 时输出逗号分隔文本，表头固定为：`company,position,platform,appliedAt,status,result,link,note`。
5. 日期或平台无法确认但用户要求直接导入时，在 `note` 标记 `截图信息不完整：...`，不要静默猜测。
6. 如果截图完全看不清公司或岗位，返回空数组并在 JSON 后附一行 `无法识别：<原因>`。

详细字段规范和示例见 `references/schema.md` 与 `examples/sample.json`。