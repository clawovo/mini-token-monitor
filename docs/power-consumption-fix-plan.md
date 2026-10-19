# Mini Token Monitor 耗电修复 · 最终完整方案

配套诊断见 [`power-consumption-analysis.md`](./power-consumption-analysis.md)。
本文件只讲**怎么改**：设计、文件、步骤、风险、验证、回滚。
当前状态：**尚未实施**（诊断阶段约定“先不改代码”）。

---

## 0. 目标与验收基线

**目标**：让 Mini Token Monitor 退出 macOS「使用大量能耗」榜单，且不牺牲任何现有能力
（3–5 秒实时刷新、跨平台、多客户端归属、剪枝语义）。

**基线（改动前，实测）**

| 指标 | 现状 |
|---|---|
| 主进程生命周期均值 | 8.1%（251 min / ~52 h） |
| 渲染进程生命周期均值 | 2.5%（77 min / ~52 h） |
| 主进程 fd | 2860（其中 1642 在客户端根上） |
| chokidar 4 单独对照 | 51~58% 单核 / ~25k fd |
| tokscale 扫描 | 9~30 s/次，CPU 仅 0.15 s，约每 30 s 一次 |
| `npm run verify` | 4242 通过 / 0 失败 / 2 跳过 |

**目标值**

| 指标 | 目标 |
|---|---|
| 主进程生命周期均值 | ≤ 1.5% |
| 渲染进程生命周期均值 | ≤ 0.8% |
| 主进程 fd | ≤ 200 |
| “数据未变”帧上的 renderer CPU | ≈ 0 |
| 扫描频率 | ≤ 1 次 / 5 min（期间无真实变更时） |
| 功能 | 改一个 session 文件后 Home 仍在 3–5 s 内更新 |

---

## 1. 变更总览

| # | 根因 | 修复 | 主要文件 | 风险 |
|---|---|---|---|---|
| 1 | chokidar 4 逐文件挂载 | 换 Node 内置递归 `fs.watch` + 自建 polling 兜底 | `src/shared/watcherHost.js`、`src/shared/collector.js` | **高**（watch 是实时刷新命脉） |
| 2 | render 无脏检查 | 按面板内容签名短路重建 | `src/electron/renderer/app.js`、`dashboard.js` | 中（签名漏项 → 陈旧 UI） |
| 3 | 扫描卡 I/O 后被反复拉起 | 合并同批变更 + 去重 + 限并发 | `src/shared/collector.js` | 中（合并过度 → 刷新变慢） |
| 4 | Hermes 噪音写入 | 收窄 Hermes 监控集合 | `src/shared/collector.js` | 低 |

**依赖关系**：#2 与 #1/#3/#4 完全独立，可先做、可单独发布。
#1 完成后 #4 的收益变小（挂载成本消失），但**仍需做**——它消除的是“无意义重扫”，不是挂载成本。

**建议顺序**：`#2 → #4 → #3 → #1`（由低风险到高风险，且每一步都可独立发布与回滚）。

---

## 2. Phase 1 — render 脏检查（#2）

### 2.1 问题回顾

`render()`（`src/electron/renderer/app.js:8332`）只看“当前可见面板是否是 main”和“有没有 stats”，
**没有任何内容判据**；随后以字符串拼接重建整棵 SVG/DOM 并整体赋给 `innerHTML`：

| 位置 | 重建内容 |
|---|---|
| `dashboard.js:363` / `379` | 图表 SVG（K 线 / 柱状） |
| `dashboard.js:497` | 热力图全部单元格 |
| `dashboard.js:337` | 图例 |
| `dashboard.js:509` | 统计卡片 |
| `dashboard.js:422` | 明细列 |

触发：`restartTimer()`（`app.js:8731`）默认 **15000 ms**（`main.js:468`）→ 每天约 5760 次全量重建。

### 2.2 设计：按面板内容签名短路

**不做**“整个 `render()` 一刀切跳过”（漏一个输入就是陈旧 UI）。
改为**每个面板各自持有一份内容签名**，签名不变就跳过该面板的重建：

```js
// dashboard.js —— 每个面板记住上次渲染用的签名
const panelSignatures = new Map();          // panelKey -> signature

function renderPanelOnce(panelKey, signature, build) {
  if (panelSignatures.get(panelKey) === signature) return false;   // 短路
  panelSignatures.set(panelKey, signature);
  build();                                                          // 真正重建
  return true;
}
```

签名必须**由该面板的全部渲染输入派生**，用廉价的稳定序列化（不是对象身份——
IPC 每 15 s 都会送来新对象）：

| 面板 | 签名输入 |
|---|---|
| 图表 | `state.period`、`state.breakdown`、图表类型、系列数值、`colorFor` 依赖的 vendor 配色、locale（影响日期/数字格式） |
| 热力图 | 单元格数值+日期键、`heatmapMetric`、locale |
| 图例 | 行标签 + 数值 + 总数 |
| 统计卡片 | 各卡片数值 + 货币 + locale |
| 明细列 | 行集合 + 各自数值 + 排序键 |

配套约束（**必须写进注释并在测试里锁住**）：

1. **新增渲染输入 = 必须加进对应签名**，否则出现陈旧 UI。
2. 交互路径（切周期/切视图/展开/切图表类型）**显式失效**相关面板签名，
   即使数值没变也要重画（例如排序变化、展开态）。
3. 主题/字体/缩放等外观变化**整表失效**（`panelSignatures.clear()`）。
4. 无签名变化时**不进入** SVG 字符串构建与 `innerHTML` 赋值。

### 2.3 顺带收敛的项

- rAF 入场动画（`state.motion = 'entry'`、热力图 motion、`app.js:1623/1631` 数字滚动）
  只在**面板确实重建**时启动，避免“没重建却跑了动画”。
- `tokenRatePresentation.js` 的 boost 循环只在 `showLiveTokenRate` 开启时运行
  （当前用户已关闭，属防御性收敛）。

### 2.4 风险与回归

| 风险 | 缓解 |
|---|---|
| 签名漏项 → 陈旧数值/陈旧图表 | 每面板一份“输入清单”单测：逐项改动输入，断言 `build` 被调用 |
| 交互后不刷新 | 交互用例：切换周期/视图/展开后断言面板被重建 |
| 首帧不渲染 | 签名初始化为 `null`，保证首次必渲染 |

---

## 3. Phase 2 — Hermes 监控收窄（#4）

### 3.1 问题回顾

`clientSourceRoots()`（`collector.js:1660`）为 Hermes 注册了
`~/.hermes` 与全部 `~/.hermes/profiles/*`；`watchPolicyEntries()` 的匹配器
（`collector.js:2225`）按 **basename** 只保留 `state.db` / `state.db-wal` / `state.db-shm`。

实测 Hermes 守护进程持续写入（148 事件/分钟，全与用量无关）：

```
change  profiles/claw-{3,one,two}/state.db-shm
rename  shared-state.db-wal
change  kanban.db-shm
change  cron/.tick.lock
```

### 3.2 设计

```js
// collector.js:2088
// 之前：三件套全留
const HERMES_DB_FILES = new Set(['state.db', 'state.db-wal', 'state.db-shm']);

// 之后：-shm 是 SQLite 共享内存/锁产物，连接与加锁即变更，不是写入信号；
// 对 Hermes 这类常驻守护进程是纯噪音。保留主库与 WAL 作为真实写入信号。
const HERMES_DB_FILES = new Set(['state.db', 'state.db-wal']);
```

并**新增**两条基于 basename 的前缀剪枝（防御未来新增的旁路文件）：

```js
const HERMES_IGNORED_PREFIXES = ['state.db.', 'kanban.db', 'shared-state.db'];
// 匹配器：basename 命中 HERMES_DB_FILES 才留；其余（含上面前缀与 cron/、logs/）一律剪掉
```

### 3.3 为什么与 opencode 的结论不冲突

`AGENTS.md` 说“WAL/SHM 是 live-write 信号、必须保留”，那是针对 **opencode** 的写入模式
（事务提交后可能长时间不 checkpoint）。Hermes 是**持续写入的常驻守护进程**，
WAL 本身每分钟都在动，`-shm` 更是纯锁产物——两者的写入模式不同，
**必须按客户端分别判断**，不能把 opencode 的结论套到 Hermes 上。

### 3.4 可见性代价（必须接受）

丢掉 `-shm` 后，Hermes 的“事务已提交但尚未 checkpoint”这一瞬间不再触发刷新，
最多等到下一次 WAL 变更或 5 分钟全量 tick 才可见。
对 Hermes 这种持续写入的客户端，这个延迟**用户不可感知**（它本来每分钟都在动）。

### 3.5 回归

- 断言 Hermes 的候选根与匹配器只保留 `state.db` / `state.db-wal`。
- 用 fixture 造一次 `state.db-wal` 变更，断言仍触发 Hermes 归属的扫描（不退化）。

---

## 4. Phase 3 — 扫描合并 / 去重 / 限并发（#3）

### 4.1 问题回顾

实测：`tokscale` 子进程存活 **9~30 s**、CPU 仅 **0.15 s**（状态在 `S`/`R`/`U` 间跳，
`U` = 不可中断 I/O），**约每 30 s** 被重新拉起。
抓到的命令行是**全 28 客户端**的 `--today` 扫描——变更路径无法归属时的回退分支。

### 4.2 设计

**a) 同批变更合并**
现有的防抖只合并“一个防抖窗内的直接事件”。要补的是：
**当一个 tick 正在进行时到达的事件，不再各自排队成新 tick**，而是并入“待办集合”，
在当前 tick 结束后**只跑一次**。实现上即在 `collector` 的 watch 分支维护
`pendingChangedClients: Set`，tick 收尾时一次性消费。

**b) 归属优先，回退降级**
现在“无法归属 → 全客户端扫描”。改为分层回退：

1. 能归属到客户端 → 只扫这些客户端（现状，保留）；
2. 无法归属但能归属到**根**（例如事件来自某个被监控根之下）→ 扫该根对应的客户端集合；
3. 二者都不行 → 全客户端，但**加最小间隔**（例如 60 s 内最多一次全量回退），
   避免在归属系统性失效时退化成“每 30 s 摸遍全机日志”。

**c) 扫描并发上限 = 1**
`AGENTS.md` 已说明完整 tick 的三次调用是**串行**的（避免三倍峰值 CPU/IO）。
要把这条约束扩展到**跨 tick**：同一时刻不得有两个 `tokscale` 在跑；
已在跑时新到的扫描请求并入下一轮，而不是并行拉起。

**d) 超时可观测**
`U` 状态长时间不返回时，记录一条可诊断的事件（客户端集合 + 耗时 + 状态），
便于以后区分“慢”与“卡”。

### 4.3 风险与回归

| 风险 | 缓解 |
|---|---|
| 合并过度 → 刷新变慢 | 断言“单批变更 → 单次扫描”，且延迟仍在 3–5 s 内 |
| 限并发 → 饿死某个客户端 | 待办集合按客户端合并，最终必被消费 |
| 全量回退限流 → 真变更被延后 | 仅对“无法归属”的回退限流；可归属路径不受影响 |

---

## 5. Phase 4 — 替换 watcher（#1）

> 这是唯一的高风险改动。**建议最后做，且单独一轮发布。**

### 5.1 目标

让 watcher 在每个平台都走**系统原生递归机制**，而不是 chokidar 4 的逐文件 `fs.watch`：

| 平台 | 后端 | 形态 |
|---|---|---|
| macOS | FSEvents | 原生整树单流，1 个 fd（实测 0.0% CPU / 13 fd） |
| Windows | ReadDirectoryChangesW | 原生递归，1 个句柄 |
| Linux / AIX / IBMi | JS 遍历 + **每目录一个 inotify watch** | Node v19.1 起支持（PR #45098）；fd 按目录计 |

本项目 `engines` 为 `>=22.15.0`，高于 Linux 递归所需的 v19.1，三平台都在范围内。

### 5.2 边界与分层

保留 `src/shared/watcherHost.js` 作为**唯一**与 watcher 实现耦合的地方
（它已经承担“watcher 是否跑在 worker 线程”的职责），换掉其内部实现：

```
watcherHost（不变：worker 宿主 / 进程内兜底 / 消息协议）
   └── watchBackend（新：本次要换的实现层）
         ├── nativeRecursiveBackend   ← fs.watch(root, { recursive: true })
         └── pollingBackend           ← 自建，供 ENOSPC/EMFILE 兜底
```

**为什么保留 worker 宿主**：`AGENTS.md` 记录它存在的原因是 chokidar `close()`
随目录数超线性变慢。换成原生递归后这个具体原因消失，但 worker 仍有两项价值——
隔离 `fs.watch` 的错误处理、以及避免 watcher 回调与采集主流程争抢主线程。
**本轮不改这层**，只换后端；若后续实测无收益再单独评估删除。

### 5.3 必须一起重做的四件事

1. **polling 兜底（不可省）**
   现在 `watcherOptions()` 的 `usePolling` 交给 chokidar。换掉后必须自建：
   `fs.inotify.max_user_watches` 耗尽（`ENOSPC`）时重建 watcher 并转为定期 stat/readdir 扫描。
   这是 `AGENTS.md` 已经承诺的行为，**不能因为换实现而丢掉**。
   建议：默认 2 s 轮询、对根做 mtime 兜底，仅在原生 watcher 报 `ENOSPC`/`EMFILE`/`ENFILE` 时启用，
   且**进程内粘滞**（与现行为一致）。

2. **剪枝语义：从 “OS 级 ignored” 改为 “事件级过滤”**
   chokidar 的 `ignored` 让我们**不下探**被剪枝的子树。原生递归是整树单流，
   无法在 OS 级剪枝，因此现有匹配器（`watchPolicyEntries()` 的 policy 函数）
   要改为**事件过滤器**：事件到达后判断该路径是否被剪枝，剪掉则丢弃。
   语义变化：剪枝不再省 OS 资源，但仍是“不要因无关写入触发扫描”的保证。
   **注意**：这会放大 §4 的合并/限流的重要性——被剪枝路径的事件仍会到达回调。

3. **路径归一化（跨平台关键）**
   - macOS 递归：`filename` 相对被监听根；
   - Linux 非原生实现：可能是更完整的路径；
   - `filename` 可能为 `null`（macOS 树级事件）→ 视为“整根失效”。
   归一化后再做“路径 → 客户端”归属，否则 Linux 上归属失败会退化成全量扫描
   （正是 §4.2b 要限流的那种）。

4. **错误处理与生命周期**
   `fs.watch` 的 `error` 事件（`EPERM` on Windows、`ENOSPC` on Linux、目录被删）
   要与现有的“重建 watcher / 转 polling”逻辑接上；
   `close()` 要幂等；替换 watcher 时的 descriptor 重叠要有界（沿用现有“旧线程退出后再起新线程”的约定）。

### 5.4 风险与回归

| 风险 | 缓解 |
|---|---|
| 实时刷新失效（最严重） | 专项回归：改 session 文件 → 断言 3–5 s 内 Home 更新（macOS/Windows/Linux 各一次） |
| Linux 归属失败 | 归一化单测：相对/绝对/`null` 三种 `filename` |
| 剪枝失效 → 噪音重扫 | 断言被剪枝路径的事件不进 tick |
| ENOSPC 兜底丢失 | 注入 `ENOSPC`，断言转为 polling 且仍能感知变更 |
| worker 生命周期 | 复用 `tests/shared/watcherHost.test.js` 的既有用例 |

---

## 6. 实施顺序与发布切分

### 6.1 实施状态

| 阶段 | 内容 | 状态 |
|---|---|---|
| P1 | render 脏检查（Home 面板内容签名 + 节点复用） | **已完成**（commit `b8b8251`） |
| P2 | Hermes 监控收窄（去掉 `state.db-shm`） | **已完成**（同 commit） |
| P4 | watcher 替换 | **已完成**（merge `cb43c78`，版本 `0.1.1`） |
| P3 | 扫描合并/去重/限并发 | **不需要做**（实测结论，见 6.3） |

### 6.1.1 实机验证（已安装 0.1.1 后实测）

| 指标 | 0.1.0（基线） | 0.1.1（实测） |
|---|---|---|
| 主进程打开 fd | 2860 | **126** |
| 其中挂在客户端根上 | 1642 | 39（多为系统/App 支持文件，非 watch 句柄） |
| 主进程 CPU（240s 空闲窗，无扫描） | 8.3% | **约 0.0~0.3%** |
| 渲染进程 CPU（同窗） | 2.2% | **约 0.0%** |
| 主进程 CPU（300s 窗，全程有扫描在跑） | 8.3% | **1.18%** |
| 渲染进程 CPU（同窗） | 2.2% | 0.64% |
| 生命周期均值（含启动，约 21 分钟） | 8.1% / 2.5%（52h） | 1.9% / 0.8% |

剩下的 9 个 KQUEUE fd 是 libuv 的事件循环本身（macOS 上 kqueue 就是事件循环后端），
不是逐文件 watch 句柄——生产路径已不再使用 chokidar。

功能侧同时确认仍然工作：`collector-anchor.json`、`session-usage-archive.json`、
`daily-history-archive.json` 都在启动后被写入，`tokscale` 仍按周期运行。

**仍未消除、也不在本方案范围内的开销**：周期性 `tokscale` 扫描本身。
它是 I/O 受限的（实测出现过一次跨越整整 300s 窗口的长扫描，期间 app 自身 CPU 仅 1.18%），
在 0.1.0 上同样存在。P1/P2/P4 都不针对它，P3 也不针对它（P3 处理的是扫描的**触发频率**，
而实测显示触发已经不是瓶颈）。


P4 实测（同样 12 个根、60 秒、生产代码路径）：

| | chokidar 4 | 新后端 |
|---|---|---|
| 单核 CPU | **51~58%** | **0.0%（24ms）** |
| 打开 fd | ~25,000 | **13** |
| 收到事件 | 1~4 | 150 |

事件反而更多，因为 **kqueue 看不见 SQLite 的 mmap 写入**，而 FSEvents 看得见。

### 6.2 P1 与 P4 的实际做法与方案的差异（有意为之）

**P1** 方案原写「按面板（图表/热力图/卡片各自）签名」。实际实现为**整个 Home 面板一份签名 + 整面板节点复用**，
原因：

1. 各模块的输入是**通过 helper 间接读取**的（`homeOverviewApi.*`、`homeToolRows()` 等），
   逐个枚举输入项极易漏项，而漏项就是陈旧 UI；
2. 面板级签名**不会比现状更差**——现状是每次推送全量重建，现在只是「没变就整体复用」；
3. 交互路径全部直接调 `render()`（不带 options），**永远重建**，所以签名漏项也不会让交互后残留陈旧内容。

**P4** 方案原写「自建 polling 兜底」。实际**保留了 chokidar 作为 polling 实现**：
它只在描述符耗尽时运行，是已被验证的实现，自建一套只会多一份需要维护的轮询器。
其余三件事（剪枝改事件过滤、路径归一化、错误与生命周期）都按方案做了，并补了第四件方案没写到的：

4. **附加失败必须异步上报**。两个宿主都是在工厂返回**之后**才挂 `error` 监听，
   所以构造期的错误如果内联 emit 就会**无人接收** —— 后果不是报错而是**静默失聪**：
   polling 兜底不会武装，watch 悄悄退化。现在构造期的失败收集起来在下一个 tick 上报，
   且**先于 `ready`**，宿主的「见到错误就不算 ready」逻辑因此成立。

另外两处实现决定：

- **事件名原样透传，不做映射**。实测 darwin 上「刚创建文件的后续修改」上报为 `rename` 而非 `change`，
  按存在性分类会把一次追加标成创建；而采集器只把事件名当**诊断标签**、按**路径**归属客户端，
  所以「直白但冗余」胜过「看着精确其实是错的」。
- **`ERR_FEATURE_UNAVAILABLE_ON_PLATFORM` 纳入兜底码**：平台不支持递归 watch 时降级到 polling。

### 6.3 P2 与 P4 的耦合（已在实现中兑现）

实现时发现一个反直觉事实：**chokidar 在 macOS 上走 kqueue，而 kqueue 看不见 mmap 写入。**

- 原生递归 `fs.watch`（FSEvents）实测 `~/.hermes` **148 事件/分钟**，含多次 `state.db-shm` 变更；
- chokidar 4 + 现有剪枝实测 **60 秒 0 个事件**。

两条结论都已落地：

1. **P2 的真正价值是为 P4 铺路**——换成 FSEvents 后 mmap 写入会变成事件，
   若不先剪掉 `-shm`，P4 会把 Hermes 的持续写入变成持续扫描。（P2 先于 P4 完成。）
2. **P3 的紧迫性已重测完毕——结论是不需要做。**

### 6.3.1 P3 的重测结果（P2+P4 之后）

用新后端 + **生产剪枝规则**，覆盖全部 18 个存活 watch 根，跑 300 秒：

| 指标 | 数值 |
|---|---|
| 平台**原始**上报事件 | **1200 / 300s = 240/min** |
| **剪枝后存活**事件 | **13 / 300s = 2.6/min**（上界） |

原始事件按根分布（正是 P2 要剪掉的噪音）：

```
   666  ~/.hermes/profiles        (state.db-shm 等)
   211  ~/.local/share            (opencode 快照等)
    73  ~/.hermes/kanban.db-shm
    69  ~/.hermes/cron
    56  ~/.hermes/shared-state.db-shm
    55  ~/.hermes/shared-state.db-wal
    27  ~/.hermes/state
    18  ~/.hermes/kanban.db-wal
     9  ~/.config/tokscale
     6  ~/.hermes/gateway_state.json
```

两点要注意，都让 2.6/min 成为**偏高的上界**：

1. 这次探测用了 `clientWatchCandidates()`，它**没有**排除 self-sync 缓存根；
   生产的 `watchPathsForClients()` 会把 cursor/antigravity 的内置缓存根过滤掉
   （见 `collector.js` 里 `SELF_SYNCED_CLIENTS` 那段）。因此上表里那 9 个
   `~/.config/tokscale` 事件在生产中不会出现。
2. 扣掉之后剩下的主要是 Claude transcript 的追加写——也就是**真实的数据变更**，
   本来就该触发扫描。

**结论**：watch 触发的扫描从「每 30 秒一次」降到**每分钟个位数**，5 分钟的全量 tick
已是主导。再加合并/限流属于在噪音上做优化，**P3 不做**——这也是 `AGENTS.md`
「watch tick 没有冷却期」那条产品语义不必被动的原因。

### 6.4 剩余工作

四个阶段都已收口（P3 经实测判定无需实施）。剩下的不是代码，是**验证**：

1. **实机验证**：以上所有数字都来自独立脚本或短窗口采样。要在真实使用中确认，
   需要装上 0.1.1 后测稳态主进程 CPU 与 fd（fd 应从 2860 降到几十）。
   未安装前，`/Applications` 里的 0.1.0 仍是旧行为。
2. **非 macOS 平台只有 CI 覆盖**：`watcherNativeEvents.test.js` 在
   ubuntu/windows/macos 三个 runner 上都跑，验证的是「事件确实到达」；
   但 Windows 的 `ReadDirectoryChangesW` 与 Linux 的 inotify 目录遍历
   没有实机耗电数据。Linux 上尤其要注意 `fs.inotify.max_user_watches`
   耗尽会走 polling 兜底（这属于设计内行为，不是故障）。
3. **`-shm` 的可见性代价**（见 §3.4）：Hermes 的「事务已提交但未 checkpoint」
   不再即时可见，最多等到下一次 WAL 变更或 5 分钟全量 tick。对持续写入的
   Hermes 不可感知，但这条取舍是有意做出的。

---

## 7. 验证方法（每阶段都跑）

1. **静态**：`npm run verify`（基线 4242 通过 / 0 失败 / 2 跳过）。
2. **watcher 开销**：`power-consumption-analysis.md` §3.1 / §3.2 的两个脚本，
   对比 CPU 与 fd。
3. **进程实测**：

```bash
PID=$(pgrep -f "Mini Token Monitor.app/Contents/MacOS/Mini Token Monitor")
lsof -p "$PID" | wc -l                                   # fd 总数
lsof -p "$PID" | awk '{print $9}' | grep "^$HOME" | awk -F/ '{print $2"/"$3}' | sort | uniq -c | sort -rn
```

4. **稳态 CPU**：以 1 s 分辨率记录 main/renderer 的 CPU 秒增量，取 10 分钟窗口，
   换算生命周期均值（不要用单次瞬时值——实测证明负载是脉冲式）。
5. **功能**：改一个 session 文件，确认 Home 在 3–5 s 内更新；
   切换周期/视图/展开/图表类型，确认无陈旧值。

---

## 8. 回滚策略

- 四个阶段**互相独立**，任一出问题只回滚该阶段。
- P1/P2/P3 都是可逆的局部改动，回滚即 `git revert` 对应提交。
- P4 风险最高，因此：
  - 先合并到分支，用**已安装包并行验证**（同时装旧版对照），达标再进 main；
  - `watchBackend` 保留“强制 chokidar”开关（env，仅供诊断/回滚，不写进文档化的 env 表面）。

---

## 9. 明确不做的（边界）

- **不引入新依赖**（方案 A 的卖点就是零新增依赖；不用 `fsevents` 原生模块）。
- **不动 Electron/Node 版本**，不动 `AGENTS.md` 记录的 tick 语义
  （“无冷却”“串行三扫描”是产品承诺，只在其之上加合并与限流）。
- **不改 wire shape / 设置键 / env 表面**——本次全部是内部实现。
- **不为省电牺牲功能**：3–5 s 刷新、多客户端归属、剪枝语义、polling 兜底都必须保留。

---

## 10. 一句话总结

先做**渲染层的内容签名短路**（低风险、直接干掉 renderer 那 2.5%），
再**收窄 Hermes 监控**、**合并去重扫描**，
最后把 **chokidar 4 换成 Node 内置递归 `fs.watch`**（三平台都走原生机制，
收益最大但必须连带重做 polling 兜底、剪枝改事件过滤、路径归一化）。
