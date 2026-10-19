# penguin-harness 采集支持 · 实施方案

目标：把 [Prism-Shadow/penguin-harness](https://github.com/Prism-Shadow/penguin-harness)
（CLI 命令名 `penguin`）纳入 Mini Token Monitor 的用量采集。

---

## 1. 结论：这是一条 **parse-local** 集成，不是 tokscale 客户端

```
$ tokscale clients   →  48 个客户端，没有 penguin
```

采集管线是 `tokscale --json --client <csv>`，tokscale 不认识这个工具，所以：

- 只加一条 catalog 条目 → **采不到任何数据**；
- 更糟：id 不在 tokscale 的过滤器里，定向扫描会退化成全客户端扫描
  （`AGENTS.md` 记的 `synthetic` 陷阱），每客户端 CSV 也拼不出来。

**必须走 `locallyParsed` 这条既有路径** —— 与 `qodercn`、`proma` 同类，
从 tokscale 的 `--client` 里排除，由我们自己的适配器读它的数据库，
再用 `mergePeriods()` 并回统计。

### 1.1 已有先例（本项目内）

| 客户端 | 实现 | 默认 | 说明 |
|---|---|---|---|
| `qodercn` | `src/shared/providers/qodercn/usage.js`（526 行） | **opt-in** | 读本地 SQLite |
| `proma` | `src/shared/providers/proma/usage.js` | 默认追踪 | 读本地 JSONL |

`clientCatalog.js` 的原文规则：

```
`locallyParsed: true` means the client is excluded from the tokscale client
filter and read by a local adapter instead (collector.js). This is an axis
of its own, not a collection "mode".
```

---

## 2. 数据源

| 项 | 值 |
|---|---|
| 文件 | `web.db`（SQLite，由 Node `node:sqlite` 打开） |
| 默认路径 | **`~/.penguin/data/web.db`** |
| 覆盖顺序 | `PENGUIN_WEB_DB`（整文件） → `--root` / `PENGUIN_HOME`（数据根，取 `<root>/web.db`） → 默认 |
| 表 | `usage_records` |

来源（上游代码）：`packages/cli/src/commands/server-status.ts`
`const dbPath = process.env.PENGUIN_WEB_DB ?? path.join(root, "web.db")`，
root 见 `packages/cli/src/root-option.ts`（`--root` → `PENGUIN_HOME` → `~/.penguin/data`）。

### 2.1 schema（上游 `packages/server/src/db/schema.ts`）

```sql
CREATE TABLE IF NOT EXISTS usage_records (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  ts                TEXT NOT NULL,
  date              TEXT NOT NULL,   -- 本地日期 yyyy-mm-dd（聚合键）
  project_id        TEXT NOT NULL,
  agent_id          TEXT NOT NULL,
  session_id        TEXT NOT NULL,   -- 顶层 Session（子会话用量归到主会话）
  origin_session_id TEXT,            -- 直接来源子会话；NULL = 主会话
  provider          TEXT NOT NULL,   -- 与 model_id 配对作为归属键
  model_id          TEXT NOT NULL,
  cache_read        INTEGER NOT NULL,
  cache_write       INTEGER NOT NULL,
  output            INTEGER NOT NULL,
  total             INTEGER NOT NULL,  -- 一请求一行
  status            TEXT NOT NULL DEFAULT 'completed'
);
CREATE INDEX idx_usage_project_date ON usage_records(project_id, date);
CREATE INDEX idx_usage_session_ts   ON usage_records(session_id, ts);
```

- `status = 'completed'` 才带 token；失败请求以 0 token + status 入库（用于成功率）。
- **成本不存库**，查询时按当前价目表实时计算 —— 与我们的口径一致，用我们自己的 pricing。

---

## 3. 映射口径（**本节有一个必须小心的地方**）

上游 `packages/core/src/llm/generative-model.ts` 的 `usageToTokenCounts()` 原文：

```
cache_read  = cached_tokens                        (命中缓存的输入)
cache_write = prompt_tokens                        (未命中缓存的输入)
output      = thoughts_tokens + response_tokens
total       = cache_read + cache_write + output
即 input = cache_read + cache_write，total = input + output
```

⚠️ **命名陷阱**：上游的 `cache_write` 列**不是**我们的 `cacheWrite`（缓存创建），
而是**未命中缓存的输入**。照字面复制列名会把「缓存命中」和「未命中输入」对调。

映射到我们的行形状（与 `qodercn` 的 `normalizeQoderCnDbRow` 完全同构）：

| 我们的字段 | 来源 |
|---|---|
| `input` | `cache_write`（未命中输入） |
| `output` | `output` |
| `cacheRead` | `cache_read` |
| `cacheWrite` | **0**（上游没有缓存创建概念） |
| `createdAt` | `ts` |
| `sessionId` | `penguin:<session_id>` |
| `projectLabel` | `project_id` |
| `model` | `model_id`（按 `provider` + `model_id` 配对归属） |
| `messages` | 1 行 = 1 次请求 |

---

## 4. 参照实现（照抄结构，不照抄语义）

| 环节 | qodercn 位置 | penguin 要做的 |
|---|---|---|
| 路径解析 | `qoderCnDataPaths()` | `penguinDataPaths()`：`PENGUIN_WEB_DB` → `PENGUIN_HOME` → `~/.penguin/data/web.db` |
| 读库 | `readQoderCnDbRows()`：`sqlite3 -readonly -json -cmd '.timeout 3000'` 优先，失败回退 `node:sqlite` 的 `DatabaseSync` | 同构；penguin 的表有索引，查询按 `date` 范围过滤 |
| 规范化 | `normalizeQoderCnDbRow()` | `normalizePenguinDbRow()`，按 §3 的映射 |
| 组装 | `buildQoderCnPeriods()` → `{today, month, allTime}`，内部 `buildTokscaleJson()` 产出**与 tokscale 相同的 JSON 形状** | 同构；`client`/`provider` 填 `penguin` |
| 成本 | `estimatedQoderCnRowCost(row, pricingByModel)` + pricing revision 缓存 | 用我们的 pricing，按 `model_id` 查 |
| 失败回退 | 解析失败保留上次快照，不清零 | 同（锚点 `todayPartitions.penguin`） |

**目标形状**（`mergePeriods()` 消费的就是它）：

```js
{
  groupBy: 'client,session,model',
  entries: [{ client, mergedClients, sessionId, model, provider,
              input, output, cacheRead, cacheWrite, reasoning,
              messageCount, cost, startedAt, lastUsedAt, projectLabel, performance }],
  totalInput, totalOutput, totalCacheRead, totalCacheWrite,
  totalMessages, totalCost, processingTimeMs
}
```

---

## 5. 改动清单（`AGENTS.md` 的客户端清单）

| # | 位置 | 内容 |
|---|---|---|
| 1 | `src/shared/clientCatalog.js` | `{ id: 'penguin', label: 'Penguin Harness', defaultTracked: false, locallyParsed: true }` |
| 2 | `src/shared/providers/penguin/paths.js` | 路径解析（§2） |
| 3 | `src/shared/providers/penguin/usage.js` | 读库 + 规范化 + 组装 periods |
| 4 | `src/shared/collector.js` | 排除出 `--client` CSV；解析并 `mergePeriods`；失败保留快照 |
| 5 | `src/shared/collector.js` `clientSourceRoots()` | `add('penguin', ['penguin-db', dirname(dbPath), dbPath])` —— 盯单个文件 |
| 6 | `src/shared/collector.js` | **`-shm` 自触发防护**（照抄 `isQoderCnSelfWatchEvent` 的理由：我们自己只读打开也会重建 wal-index） |
| 7 | `src/shared/clientHealth.js` | `CLIENT_SOURCE_CHECK_IDS` 加 `penguin-db` |
| 8 | `src/shared/usage.js` | `normalizeClientName()` 分支（id 必须是它自身的固定点） |
| 9 | renderer | `clientsWithIcon`、`themePresets.js` 的 `VENDOR_ORDER`/`VENDOR_LABELS`、`usageCharts.js` 的 `clientColors` |
| 10 | `src/electron/discordRpc.js` | `KNOWN_CLIENT_ASSETS` / `CLIENT_LABELS` |
| 11 | `src/electron/renderer/styles.css` | `.row-icon-penguin` |
| 12 | 资源 | `assets/icons/penguin.svg` + `.github/assets/tools-icon/penguin.png` |
| 13 | `src/shared/wslUsage.js` | `WSL_DATA_MARKERS` + `MARKER_CLIENTS`（penguin 的数据根是 `~/.penguin/data`） |
| 14 | `.env.example` | 客户端 CSV 里加 `penguin` |
| 15 | README × 5 语言 | 支持工具表新增一行 + **各自的语言计数**（`readmeConsistency.test.js` 会失败在计数上） |
| 16 | 守卫测试 | `clientTracking.test.js` 期望列表、`clientCatalog.test.js` 的 pinned CSV、`clientPartitionInvariants.test.js` |

---

## 6. 风险

1. **上游 `web.db` schema 会变** —— 这正是 catalog 里 `qodercn` 选择 opt-in 的理由原文
   （“a local adapter that may break when … changes its DB schema”）。因此
   **`defaultTracked: false`**，与其他默认客户端区分。
2. **读 SQLite 的依赖**：优先 `sqlite3` CLI（`-readonly`），回退 `node:sqlite`
   （Node ≥ 22.5；本仓库 floor 22.15，Electron 主进程可能需要 CLI）。同 qodercn 的既有注意事项。
3. **命名陷阱**（§3）：`cache_write` ≠ 我们的 `cacheWrite`。必须单测钉住。
4. **自触发**：读 `web.db` 会重建 `web.db-shm`，不剪会无限重扫（qodercn 实测过 142 事件/5 分钟）。
5. **只读**：一律 `-readonly` / 不写入，避免与正在运行的 penguin 争锁。

---

## 7. 验收

1. `npm run verify` 全绿（基线 4254 通过 / 0 失败 / 2 跳过）。
2. 新增单测：映射口径（尤其 `cache_write → input`）、`-shm` 剪枝、路径覆盖顺序、
   空库/缺库/坏库时**保留上次快照而非清零**。
3. 实机：本机装了 penguin-harness 的话，确认 Home 出现 `Penguin Harness`，
   且数字与其 Web UI 的用量页一致。

---

## 8. 实施进度

### 已完成

| 项 | 文件 | 状态 |
|---|---|---|
| 路径解析 | `src/shared/providers/penguin/paths.js` | ✅ 覆盖顺序已测 |
| 读库 / 规范化 / 组装 | `src/shared/providers/penguin/usage.js` | ✅ 双路径读（CLI → `node:sqlite`）、只读、只取 `status='completed'`、SQL 边界**放宽一天**（窗口是本地午夜而 `ts` 是 UTC） |
| 客户端登记 | `clientCatalog.js`（`defaultTracked: false`, `locallyParsed: true`） | ✅ 自动排除出 tokscale 的 `--client` CSV |
| 采集接线 | `collector.js`：解析 → `mergePeriods` → 锚点分区保留（读失败不清零）→ 监控注册（盯单个 `web.db`） | ✅ |
| `-shm` 自触发防护 | `collector.js`：`isLocalDbSelfWatchEvent()` 覆盖 qodercn + penguin | ✅ |
| 健康检查 id | `clientHealth.js`：`penguin-db` | ✅ |
| 名称归一 | `usage.js`：`normalizeClientName()` 分支（且已是自身固定点） | ✅ |
| 呈现 | `clientColors`、`VENDOR_ORDER`/`VENDOR_LABELS`、`clientsWithIcon`、`.row-icon-penguin`、Discord RPC | ✅ |
| 图标资源 | `assets/icons/penguin.svg`、`.github/assets/tools-icon/penguin.png`（640×640，与既有约定一致） | ✅ |
| README × 5 | 支持工具表新增 `Penguin Harness` 行 + 计数（36→37 tools、29→30 usage） | ✅ |
| 守卫测试 | `clientTracking` / `clientCatalog` / `readmeConsistency`（含两组 pinned 顺序） | ✅ 已更新 |
| Hub build registry | `npm run update:hub-build` | ✅ |

`npm run verify` → **4269 通过 / 0 失败 / 2 跳过**（基线 4254）。

### 两处**有意不添加**（清单里的项，但 opt-in 客户端的正确做法是不加）

1. **WSL 标记**：`wslUsage.js` 的 `MARKER_CLIENTS` 注释写明「Ids must match DEFAULT_CLIENTS」。
   penguin 是 opt-in，因此与 `micode`、`qodercn` 一样**不入表**。
2. **`.env.example` 的客户端 CSV**：该值会被用户复制后**直接生效**（设置 `TOKEN_MONITOR_CLIENTS`
   即覆盖默认集合），把一个 opt-in 适配器写进去等于替用户打开它。
   同类的 `qodercn` 本来就不在表里，保持一致。

### 待办

- ~~5 个 README 的 `<details>` 里加一段「Penguin Harness（本地适配器）」说明~~ → **已加**（5 种语言，
  写明 opt-in、读 `web.db`、需要 `sqlite3` CLI 或 `node:sqlite`、`PENGUIN_HOME` /
  `TOKEN_MONITOR_PENGUIN_DB_PATH` 覆盖、以及 schema 变更风险）。

### 实机验证（本机确实装了 penguin-harness）

`~/.penguin/data/web.db` 存在（294 KB），`penguin` CLI 在 `/usr/local/bin/penguin`。

| 验证项 | 结果 |
|---|---|
| 表结构 | 本机 `pragma_table_info('usage_records')` 返回的 13 个列与我实现的 **9 个选取列全部对上** |
| 真实文件读取 | `collectPenguinRows()` 对真实 `web.db` 端到端跑通、不抛异常 |
| `status` 过滤 | 本机 6 行**全是 `retryable`**（失败请求、0 token）→ 适配器返回 **0 行**。这正是过滤该生效的地方：不过滤的话会凭空多出 6 次「0 token 的请求」 |
| 正向映射 | 本机没有成功的请求记录，所以用**真实 schema 的副本**插入一行合成 completed 行做端到端验证：`cache_read=100 / cache_write=900 / output=50 / total=1050` → 归一化为 `input=900, cacheRead=100, cacheWrite=0, output=50`，**重算合计 1050 == 库里的 `total`**；pricing 解析命中 `glm-5.3-flash`，成本 0.00101 = 900e-6 + 100e-6 + 10e-6 ✓ |

**诚实的边界**：正向路径是用「真实 schema + 合成数据」验证的，不是真实成功请求。
本机要验证真实 token 数字，得先用 `penguin` 跑通一次带 API key 的会话。

### 实现中单测抓到的两个问题（都已修）

1. **`requireFn` 没有透传**到 `node:sqlite` 回退分支 —— 回退路径无法被桩替换，等于从未被测过。
2. 草稿里遗留的 `penguinSchemaCache` / `tableExists` 等未使用符号（penguin 的表是固定的，
   不需要像 Qoder CN 那样探测 schema）。



