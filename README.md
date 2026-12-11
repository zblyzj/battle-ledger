# 作战台账

失业空窗期用的每日记录本：**做了什么就记什么，不设必做项，平台只负责统计和展示。**

- 一天一条记录，写一句话 + 填几个数字即可。
- 每个字段有分值：好行为加分、消耗型行为扣分，自动折算成每日热力值。
- 字段、阈值、分值、分组、记录页显示都能自己改；达到 / 未达到 / 优秀会用不同颜色显示。
- 简历投递单独成页：截图交给 AI 生成 JSON，粘贴导入后自动统计。
- 本地运行，数据只存在本机 `data/ledger.db`，不联网、无账号。

版本历史与后续规划见 [CHANGELOG.md](CHANGELOG.md)。

## 启动与停止

需要 Node.js 22.5+，零第三方依赖。

```powershell
node server/index.js
# 或
npm start
```

然后打开 <http://127.0.0.1:8790/>。

Windows 本地也可以双击 **「作战台账.lnk」**（快捷方式不提交到仓库，可用 `scripts/make_shortcut.ps1` 重新生成），或运行：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\launch.ps1
```

停止服务：运行 `scripts/stop.ps1`，或双击 **「停止.bat」**。

- 换端口：`$env:PORT=8791; node server/index.js`。
- 日志：`logs/server.out.log`、`logs/server.err.log`。
- 数据：`data/ledger.db`；首次启动会自动创建，旧版库会自动归档到 `data/backup/`。
- 建议偶尔在「设置 → 数据」导出一次 JSON 备份。

`data/`、`logs/`、`*.lnk` 已加入 `.gitignore`，不会上传到 GitHub。
## 四个页面

### 记录

- 默认打开今天。周条上方可切「上一周 / 下一周 / 回到本周」，点任意一天补录；切换日期时若内容未保存会先确认。
- 中间是编辑器：一句话概括今天做了什么。
- 顶部是置顶字段（快捷录入），其余字段按分组直接铺开，不用再展开。
- 复盘备注始终可见；哪些字段出现在记录页，在「设置 → 字段」里控制。
- `Ctrl + Enter` 保存；同一天再保存就是更新，不会产生第二条。
- 下方时间线可以搜索、编辑、删除。
- 顶部「记一笔」随时打开当天记录弹窗。

**空值和 0 不是一回事**：空 = 没记，不参与统计；0 = 明确记了 0，参与求和与均值。

### 概览

- 连续记录、本期天数、本期热力值、投递、回应率、Offer。
- 状态热力支持「自动 / 本周 / 本月 / 本年」：默认自动，按已有数据选范围（本周有记录就显示本周），避免新用户看到一整年空白。本周视图右侧会列出今天各字段的得分构成。
- 热力卡片上方显示当前范围的已记天数、平均分和最高分。
- 阈值进度：按字段自己的周期（日 / 周 / 月）计算。
- 投递漏斗、平台分布。
- 时间范围可切 7 / 30 / 90 天。

热力值口径：

- 每天的热力值 = 当天所有字段得分之和；没填的字段算 0 分，不倒扣。
- 正向字段（分值 > 0）：得分 = 分值 × min(值 ÷ 阈值, 1)，达到优秀值再 ×1.25。
- 消耗型字段（分值 < 0）：0 不扣分，达到阈值扣满分值，超过最多按 1.5 倍扣。
- 下拉字段可以给每个选项单独设分（如 精力充沛 +6 / 低落 −5），选项分优先。
- 文字字段填写即得分；是/否字段选「是」得分。
- 默认字段分值：现金收入 +10、AI 学习 +8、内容产出 +6、自媒体发布 +5、
  运动 +6、睡眠 +6、产出物 +4、Token 消耗 +3（越高越好，≥5 元/日达标）；体重、闪送时长、今日状态按选项或 0 分。

颜色约定：

| 状态 | 含义 | 颜色 |
| --- | --- | --- |
| 未达标 | 正向字段低于目标 | 琥珀色 |
| 达标 | 达到目标值 | 绿色 |
| 优秀 | 达到优秀值 | 深绿 |
| 超出 | 反向字段高于目标（如闪送时长） | 红色 |

### 投递

- 固定状态：`已投递 / 已查看 / 沟通中 / 面试 / Offer / 已拒绝 / 无回应`。
- 表格里可以直接改状态；支持搜索、按状态 / 平台筛选。
- 列表支持多选：勾选行，或点表头复选框全选当前筛选结果；工具栏会出现「已选 N 条 → 删除」。
- 「导入」支持 JSON、CSV、TSV，记录按「公司 + 职位 + 日期」识别，可选择两种方式：
  - **增量合并（默认）**：只更新有变化的字段；完全相同的记录跳过；空值不会覆盖已有内容。
  - **覆盖**：同一公司 + 职位 + 日期的记录整体替换，导入里为空的字段也会被清空。
- 统计：总投递、本周新增、有回应率、面试、Offer。漏斗和平台分布在「概览」页。
- 「CSV」导出当前投递记录。

#### 截图 → AI → JSON → 导入

项目已带固定 Skill：`job-application-screenshot`。

1. 在 Codex 里上传招聘平台截图（BOSS 直聘、猎聘、前程无忧、智联、拉勾、脉脉、领英等）。
2. 说「整理投递记录」或「导出投递 JSON」。
3. AI 只按截图内容输出 JSON 数组，不编造公司、职位、日期。
4. 打开「投递 → 导入」，粘贴 JSON，确认预览后点「导入」。

单条记录字段：

```json
{
  "company": "某某科技",
  "position": "前端工程师",
  "platform": "BOSS直聘",
  "appliedAt": "2026-12-10",
  "status": "已投递",
  "result": "待回复",
  "link": "",
  "note": ""
}
```

- `appliedAt` 统一为 `YYYY-MM-DD`；只有月日时补当前年份。
- 截图里没有的信息留空，不要猜。
- 多张截图合并成一个数组，按「公司 + 职位 + 日期」去重。
- 不抄手机号、邮箱等个人联系方式。

Skill 位置：

- 用户级：`%USERPROFILE%\.codex\skills\job-application-screenshot\`
- 项目副本：`.codex/skills/job-application-screenshot/`

### 设置

- **起始日期**：只影响顶部「空窗期第 N 天」，不影响记录。
- **字段**：新增、编辑、停用、恢复、彻底删除。
- 字段属性：
  - 名称 / 分组 / 单位
  - 类型：数字、文本、下拉、是/否
  - 统计方式：求和、平均、最大、最小、计数、最后一条
  - 阈值方向：越高越好 / 越低越好 / 不判定
  - 阈值周期：每天 / 每周 / 每月 / 不判定
  - 达标值、优秀值
  - 分值：正数加分、负数扣分、0 只记录
  - 是否在记录页显示、是否置顶到快捷区、是否在概览页显示
- 下拉选项每行一个，可以带分值：`精力充沛 6`、`低落 -5`。
- 停用字段会保留历史数据；彻底删除会连同历史值一起删掉。
- 数据区可导出全部 JSON、投递 CSV。

## 数据口径

- 日期统一按 `Asia/Shanghai`。
- 一天一条记录；字段值存在长表里，空值不参与统计。
- 阈值按字段自己的周期计算：日 = 今天，周 = 本周一至周日，月 = 本月。
- 反向字段（如「闪送时长」）低于目标才算达标，高于目标显示「超出」。
- 热力值按字段分值实时重算；调整分值后历史记录会按新规则重新统计。
- 热力图固定展示过去 364 天，没有记录的日子留空，不伪造 0 分。
- 投递按「公司 + 职位 + 日期」去重；同一天同一公司同一职位只保留一条。

## 目录结构

```text
作战台账/
├─ 作战台账.lnk    本地生成，不入库
├─ 停止.bat        停止后台服务
├─ .gitignore       排除数据、日志和本地快捷方式
├─ server/
│  ├─ index.js       HTTP 服务 + 路由 + 静态文件
│  ├─ db.js          SQLite 表结构、字段/记录 CRUD、旧库迁移
│  ├─ score.js       行为分值（热力值）计算
│  ├─ stats.js       统计、目标判定、热力图
│  └─ apps.js        投递 CRUD、导入去重、统计、CSV
├─ web/
│  ├─ index.html
│  ├─ app.js         hash 路由、快捷记账、图表 resize
│  ├─ styles.css
│  ├─ js/            journal / dashboard / applications / settings / core
│  └─ vendor/        本地 ECharts
├─ scripts/
│  ├─ launch.ps1     启动器
│  ├─ stop.ps1       停止器
│  ├─ make_shortcut.ps1  重建启动快捷方式
│  └─ smoke.mjs      端到端 API 测试
├─ data/           本地数据，不入库
│  ├─ ledger.db      主库
│  └─ backup/        旧版归档
└─ .codex/skills/job-application-screenshot/   投递截图 Skill
```

## 开发与测试

需要 Node.js 22.5+（当前验证版本 22.23.1），零第三方依赖。

```powershell
node server/index.js            # 启动
node scripts/smoke.mjs          # 72 项端到端 API 测试
npm test                        # 等价于上一条
node --check server/index.js    # 语法检查
```

测试使用独立临时数据库，不会碰 `data/ledger.db`。

## 主要接口

```text
GET    /api/health
GET    /api/meta
GET    /api/entries?from&to&q&limit
POST   /api/entries
GET    /api/entries/:id
PUT    /api/entries/:id
DELETE /api/entries/:id
GET    /api/stats?from&to&heatDays
GET    /api/fields?archived=1
POST   /api/fields
PUT    /api/fields/:id
DELETE /api/fields/:id?mode=purge
POST   /api/fields/:id/restore
POST   /api/fields/reorder
GET    /api/applications?from&to&status&platform&q
POST   /api/applications
POST   /api/applications/import
PUT    /api/applications/:id
DELETE /api/applications/:id
GET    /api/applications/stats
GET    /api/export.json
GET    /api/export.csv
GET    /api/settings
PUT    /api/settings
```

## 设计原则

- **不设每日必做**，不生成计划，不做缺卡惩罚。
- **记录优先**：打开就能写，保存路径最短。
- **只呈现，不说教**：图表描述事实，不评价你。
- **本地优先**：单机 SQLite，数据可随时导出。




