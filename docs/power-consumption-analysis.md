# Mini Token Monitor 耗电诊断报告

诊断时间：2026-09-20
被测进程：`/Applications/Mini Token Monitor.app`（PID 14699，自 9/18 11AM 起运行）
触发场景：macOS「电池 → 使用大量能耗」列出 Mini Token Monitor

本报告只做诊断与方案论证，**未修改任何源码**。

---

## 1. 结论（TL;DR）

耗电由**四个相互独立的原因**叠加而成，其中两个在 Java Script 层、两个在系统调用层。
按影响排序：

**#1 主进程：`chokidar@^4.0.3` 在 macOS 上退化为「每个文件挂一个 `fs.watch` 句柄」**

- chokidar 4 移除了可选的 `fsevents` 依赖（v3 会自动使用），因此在 macOS 上不再走 FSEvents，
  而是为目录树里的**每一个文件**单独建立 kqueue 句柄。
- 该进程持有 **2860 个打开的文件描述符**，其中 **1642 个**挂在被监控的客户端目录上；
  仅 `~/.claude/projects` 就有 **1358 个 `.jsonl` 文件**（该目录只有 2 个子目录）。
- 对照实验证明：**光是把这些句柄挂上去**（60 秒内仅 1~4 个事件），就要烧掉
  **单核 51%~58% 的 CPU**。这与 `AGENTS.md` 中 issue #38 记载的
  “recursive watch 把 CPU 顶到 100%+” 是同一病根。

**#2 渲染进程：render 路径没有增量/脏检查，每次推送都全量重建 DOM/SVG**

- 渲染进程累计 **1 小时 16 分** CPU，约合生命周期均值 **2.5%**，瞬时可达 5%~8%。
- Activity Monitor 显示 **GPU 时间 = 0.00**，说明开销**不是绘制或合成，而是纯 JS + DOM/SVG 构建**。
- `render()` 只按“当前可见面板是否为 main”提前返回，**没有任何“数据没变就跳过”的判据**；
  每次调用都以字符串拼接重建图表 SVG、热力图、图例、统计卡片，再整体赋给 `innerHTML`。

**#3 主进程：卡死的扫描进程（新发现）**

- 观测到 `tokscale` 子进程以 **`U`（不可中断 I/O）/`S`（可中断睡眠）** 状态存活
  **10~30 秒，而 CPU 只用了 0.15 秒** —— 它没有在算，它在阻塞。
- 约**每 30 秒**就有一次这样的扫描被重新拉起。
- 触发源是 Hermes 的持续写入（第 2.7 节）；当变更路径无法归属到某个客户端时，
  采集器回退为**全部 28 个客户端的 `--today` 扫描**——代价最高的那一种。

**#4 触发源：Hermes 守护进程持续写入与 token 用量无关的文件**

（`state.db-shm`、`shared-state.wal`、`kanban.db-shm`、`cron/.tick.lock` 等，实测 148 次/分钟），
每次写入都会触发一次防抖后的重新扫描。

> 更正上一版报告的说法：扫描**并非**无关紧要——它不占多少 CPU，但它以每 30 秒一次的
> 频率唤醒进程、反复读取数百 MB 数据并阻塞在磁盘 I/O 上，这才是能耗计把该应用排在第一位的原因。

---

## 2. 实测数据

### 2.1 进程稳态开销（180 秒窗口）

| 进程 | CPU 秒 | 折算 |
|---|---|---|
| main（PID 14699） | 15 | **8.3% 单核持续** |
| renderer（14720） | 4 | 2.2% |
| GPU（14717） | 0 | ~0 |
| network（14718） | 0 | ~0 |

主进程自启动起累计 **239 分钟 CPU**。

### 2.2 打开的文件描述符

```
总 fd           2896
REG（普通文件）  2860
KQUEUE             9
DIR                7
```

按根目录归类（`lsof -p <pid>`，取路径前三级）：

| 路径 | fd 数 |
|---|---|
| `~/.claude/projects` | **1358** |
| `~/Library/Application Support/...` | 314 |
| `~/.kimi/sessions` | 307 |
| `~/.local/share/...` | 218 |
| `~/.workbuddy/projects` | 182 |
| `~/.gemini/antigravity*` | 108 / 89 / 89 |
| `~/.dsh/sessions` | 100 |

这些 fd 指向**单个 `.jsonl` 文件**，而不是目录——即 chokidar 在做逐文件监控。

### 2.3 目录规模对照

```
~/.claude/projects   目录 2 个 / 文件 1358 个
```

### 2.4 对照实验（同样 12 个根目录，各跑 60 秒）

| 方案 | CPU | fd 数 | 收到事件 |
|---|---|---|---|
| chokidar 4，完整选项 | 57.8% | 25083 | 4 |
| chokidar 4，去掉 `awaitWriteFinish` | 51.4% | 24863 | 1 |
| chokidar 4，`awaitWriteFinish: true` | 52.5% | 24947 | 0 |
| **Node 内置递归 `fs.watch`** | **0.0%（10ms）** | **13** | **148** |

结论：开销与 `awaitWriteFinish` 无关，**是 chokidar 4 在 macOS 上的挂载方式本身**。

### 2.5 chokidar 版本事实

```
node_modules/chokidar/package.json
  version      4.0.3
  dependencies { "readdirp": "^4.0.1" }
  optionalDependencies {}          <-- v3 这里是 { "fsevents": "~2.3.2" }
```

### 2.6 tokscale 扫描次数

180 秒内 `tokscale --json` 出现 2 次（每次极短）。扫描不是主要开销。

### 2.7 Hermes 的真实写入（原生 watch 抓到的事件样本）

```
change  ~/.hermes   filename="profiles/claw-3/state.db-shm"
change  ~/.hermes   filename="profiles/clawone/state.db-shm"
change  ~/.hermes   filename="profiles/clawtwo/state.db-shm"
rename  ~/.hermes   filename="shared-state.db-wal"
change  ~/.hermes   filename="kanban.db-shm"
rename  ~/.hermes   filename="shared-state.db-shm"
change  ~/.hermes   filename="cron/.tick.lock"
```

148 个事件/分钟，**全部与 token 用量无关**。

---

## 3. 复现脚本

### 3.1 chokidar 4 的开销（核心证据）

```js
// node watchcost.js   —— 需要项目根目录的 node_modules
const chokidar = require('<repo>/node_modules/chokidar');
const fs = require('node:fs');
const HOME = process.env.HOME;
const roots = [
  HOME + '/.claude/projects', HOME + '/.claude/transcripts', HOME + '/.kimi/sessions',
  HOME + '/.workbuddy/projects', HOME + '/.dsh/sessions', HOME + '/.gemini/antigravity',
  HOME + '/.gemini/antigravity-ide', HOME + '/.gemini/antigravity-backup',
  HOME + '/.local/share/opencode', HOME + '/.hermes', HOME + '/.codex/sessions', HOME + '/.zcode/cli/db'
].filter(p => fs.existsSync(p));

const w = chokidar.watch(roots, {
  ignoreInitial: true, persistent: true, usePolling: false,
  awaitWriteFinish: { stabilityThreshold: 500, pollInterval: 200 }   // 与 watcherOptions() 一致
});
w.on('error', () => {});
let events = 0;
for (const ev of ['add', 'change', 'unlink']) w.on(ev, () => events++);

const t0 = process.cpuUsage();
setTimeout(() => {
  const u = process.cpuUsage(t0);
  const cpu = (u.user + u.system) / 1000;                 // ms
  console.log(`events=${events} cpu=${cpu.toFixed(0)}ms/60s = ${(cpu / 60000 * 100).toFixed(1)}%`);
  console.log(`fds=${fs.readdirSync('/dev/fd').length}`);
  w.close().then(() => process.exit(0));
}, 60000);
```

预期：`cpu≈51000ms/60s = 51%~58%`，`fds≈25000`，`events≈1~4`。

### 3.2 原生递归 fs.watch 的对照

```js
// node nativewatch.js
const fs = require('node:fs');
const HOME = process.env.HOME;
const roots = [ /* 同 3.1 */ ].filter(p => fs.existsSync(p));
let events = 0;
const watchers = roots.map(r => fs.watch(r, { recursive: true, persistent: true }, () => { events++; }).on('error', () => {}));
const t0 = process.cpuUsage();
setTimeout(() => {
  const u = process.cpuUsage(t0);
  const cpu = (u.user + u.system) / 1000;
  console.log(`events=${events} cpu=${cpu.toFixed(0)}ms/60s = ${(cpu / 60000 * 100).toFixed(1)}%`);
  console.log(`fds=${fs.readdirSync('/dev/fd').length}`);
  for (const w of watchers) w.close();
  process.exit(0);
}, 60000);
```

预期：`cpu≈10ms/60s = 0.0%`，`fds=13`，`events≈148`。

### 3.3 进程侧测量（无需脚本）

```bash
PID=$(pgrep -f "/Applications/Mini Token Monitor.app/Contents/MacOS")
lsof -p "$PID" | awk 'NR>1{print $5}' | sort | uniq -c | sort -rn   # fd 分类
lsof -p "$PID" | awk '{print $9}' | grep "^$HOME" | awk -F/ '{print $1"/"$2"/"$3}' | sort | uniq -c | sort -rn
sample "$PID" 8 -file /tmp/sample.txt                                 # 调用栈
```

---

## 4. 修复方案

### 方案 A（推荐）：darwin 上改用 Node 内置递归 `fs.watch`

- 零新增依赖；实测 0.0% CPU / 13 fd。
- 已验证会返回 `(eventType, 相对路径)`，足以支撑现有的「路径 → 客户端」归属。
- 附带收益：`src/shared/watcherHost.js` 的 worker 线程宿主是为了绕开 chokidar
  `close()` 随监控目录数超线性变慢而存在的，换掉 chokidar 后这套复杂度可以一并删除。
- 代价：改动核心 watch 层，`ignored` 剪枝语义要重新映射；**watcher 是实时刷新的命脉，
  需要完整回归**（尤其 `tests/shared/watcherHost.test.js` 与 watch 行为测试）。

#### A.1 跨平台可用性（已核实）

`recursive: true` **三个平台都支持**，且各走各的系统原生机制——不是“为 macOS 开的后门”：

| 平台 | Node 底层后端 | 形态 | 与本方案的关系 |
|---|---|---|---|
| macOS | **FSEvents** | 原生整树单流，1 个 fd | 本次收益来源（实测 0.0% CPU / 13 fd） |
| Windows | **ReadDirectoryChangesW** | 原生递归，1 个句柄 | 原生支持，无退化 |
| Linux / AIX / IBMi | JS 层遍历目录树 + **每个目录一个 inotify watch** | Node **v19.1** 起支持（PR #45098） | 可用；fd 按**目录**计，不按文件计 |

对 Linux 的两点说明：

1. inotify 的天然粒度就是“每个目录一个 watch”，**无法按文件计**；但监听目录本身就会
   上报子项的 `IN_CREATE`/`IN_MODIFY`/`IN_DELETE`，所以文件追加事件照常收到。
   相对现状（chokidar 4 还要**逐文件**再挂一遍）仍然更省。
2. inotify 受 `fs.inotify.max_user_watches` 限制，目录极多时可能 `ENOSPC`。
   这正是 `AGENTS.md` 里已经处理过的那条路径——watch 描述符耗尽时**重建 watcher 并转为
   polling**，因此 Linux 的退化场景已有兜底，不需要新增机制。

本项目的 Node 基线是 `>= 22.15.0`（`package.json` 的 `engines`），远高于 Linux 递归支持
所需的 v19.1，所以三平台都在支持范围内。

#### A.2 实现时要注意的平台差异

- **`filename` 语义不同**：macOS 递归给出的是**相对被监听根**的路径；Linux 的非原生实现
  可能给出更完整的路径。现有的「路径 → 客户端」归属必须先归一化再匹配，否则 Linux 会
  归属失败并退化成全客户端扫描（正是 §6.3 里最贵的那种）。
- `encoding`、`persistent`、`signal` 三平台一致，可直接沿用。
- Windows 上被监听的目录被移动/删除时不上报事件并报 `EPERM`（Node 既有行为），
  与 chokidar 时期的行为差异需要在回归里确认。

### 方案 B：降级到 `chokidar@^3.6.0`

- 一行依赖改动，v3 在 macOS 自动使用 `fsevents`。
- 阻塞点：本机 `npm i fsevents@2.3.3 --build-from-source` **编译失败**
  （node-gyp 调用了 miniconda 的 Python 3.13）。原生模块构建会变成新的不稳定因素。
- 另外 chokidar 3 已停止维护。

### 方案 C：收窄监控集合（可与 A 叠加）

- Hermes 只保留真正的数据文件（`state.db`、`state.db-wal`），丢掉 `state.db-shm`
  与 `cron/`、`logs/`、`kanban.db*` 等噪音。
- `state.db-shm` 是 SQLite 锁/共享内存产物，**连接与加锁就会变更**，并非写入信号；
  对 Hermes 这种常驻守护进程，它带来的是纯噪音。
- 注意：`AGENTS.md` 记录 opencode 的 SHM/WAL 需要保留作为 live-write 信号——
  该结论对 Hermes 不成立，因为两者的写入模式不同，需按客户端区分处理。
- 只做 C 能消掉无意义重扫，**消不掉 2.4 节里那 51% 的挂载成本**。

---

## 5. 深挖：渲染进程为什么一直在耗电

### 5.1 先排除“死循环”

同一台机器上多次实测，结果**并不一致**：

| 时间窗 | main | renderer |
|---|---|---|
| 180s 采样（忙碌期） | 8.3% | 2.2% |
| 240s 采样（安静期） | 0% | 0% |
| 60s 采样，1s 分辨率 | 0% | 0% |
| 用户 Activity Monitor 截图 | 6.6% | 5.1% |

按累计量折算才是有意义的数字：

```
main     : 251 分钟 CPU / 约 52 小时 = 8.1% 生命周期均值
renderer :  77 分钟 CPU / 约 52 小时 = 2.5% 生命周期均值
```

**结论：不存在“一直在烧”的死循环**，而是一条**每次都被完整执行的高成本管线**在按事件/定时器反复触发。
这排除了 `while` / 微任务自旋一类的假设，指向“全量重画 + 全量扫描”。

### 5.2 `GPU 时间 = 0.00` 的架构含义

Activity Monitor 里渲染进程 **%GPU 0.0、GPU 时间 0.00**，同时 **%CPU 5.1%**。
这说明工作量**全部落在渲染进程主线程的 JS / Blink 侧**，不是动画被交给合成器去跑。
结合 `防止睡眠 = 否`、`App 小憩 = 否`，可以确定：**是主线程在反复构建 DOM/SVG**，不是绘制。

### 5.3 根因：render 路径没有脏检查，每次推送全量重建

`src/electron/renderer/app.js:8332`：

```js
function render() {
  const surface = visibleStatsSurface();
  if (surface !== 'main') { if (!surface) statsRenderScheduler.request(); return; }
  if (!state.stats) return;
  ...
```

**唯一的前置判断是“当前可见面板是不是 main”和“有没有数据”，没有任何
“这一帧和上一帧的内容是否相同”的判据。** 于是每次调用都会把每个面板重建一遍，
而且是**字符串拼接 + `innerHTML` 整体替换**：

| 位置 | 行为 |
|---|---|
| `dashboard.js:363` | `els.chart.innerHTML = charts.candleChartSvg(model, …)` |
| `dashboard.js:379` | `els.chart.innerHTML = charts.barsChartSvg(model, …)` |
| `dashboard.js:497` | `els.heatmap.innerHTML = heat.cells…`（逐格拼接热力图） |
| `dashboard.js:337` | `els.legend.innerHTML = rows.map(…)` |
| `dashboard.js:509` | `els.cards.innerHTML = charts.statsCardsHtml(…)` |
| `dashboard.js:422` | `elsBreakdown.innerHTML = colModel + colClient` |

代价有两层，都与“变化了多少”无关：

1. **字符串拼接 + HTML 解析**：每帧重新生成整段 SVG/表格文本，
   再让 Blink 把这段文本解析成节点树——纯 CPU，且分配量巨大。
2. **GC 压力**：被丢弃的旧节点树和中间字符串都要回收，进一步抬高 CPU。

触发频率：

- `app.js:8731 restartTimer()` → 非流式时使用 `state.settings.refreshMs`，
  默认 **15000ms**（`main.js:468`）→ **每 15 秒一次全量重建**；
- 每次交互（切周期 / 切视图 / 展开工具或模型）再走一遍；
- 图表切换（bar ↔ K 线）直接换 `innerHTML`。

也就是说：**统计值每 15 秒可能只变几个数字，代价却是整棵 DOM/SVG 子树推倒重来。**

### 5.4 叠加的 rAF 动画

同一主线程上还叠着入场与数字动画：

- `dashboard.js` 的热力图/图表入场动画（`state.motion = 'entry'`，含
  `is-motion-pending` 与 `heatmapMotionGeneration` 状态机）；
- `app.js:2049` 的 `requestAnimationFrame(step)` 递归步进；
- `app.js:1623 / 1631` 的数字滚动动画；
- `tokenRatePresentation.js` 的 token-rate boost 循环。

它们让“已经是全量重画”的那一帧更贵，也解释了为什么瞬时能冲到 5%~8%。

### 5.5 为什么这条管线特别容易被触发

`refreshMs` 默认 15 秒 + **窗口是常驻小部件**，意味着渲染进程一天要执行
`86400 / 15 ≈ 5760` 次全量重建；按累计 77 分钟算，**平均每次重建约 0.8 秒 CPU**。
这就是渲染进程那 1 小时 16 分的来源。

---

## 6. 深挖：主进程为什么耗电

### 6.1 监控句柄的挂载成本（见 §2.4，已证实）

chokidar 4 在 macOS 上为**每个文件**单独 `fs.watch`。实测：仅“挂上”这些句柄、
60 秒只有 1~4 个事件，就要 **51%~58% 单核**。app 因为做了剪枝，规模小一些（2860 fd），
折算约 8%，与实测一致。

### 6.2 子进程流水线：卡住 → 超时 → 重试

以 1 秒分辨率观测 60 秒的真实时间线：

```
t     main renderer   扫描进程数  新拉起  扫描进程状态
 1s     0      0           1        1      S,
 7s     0      0           1        0      R,
 8s     0      0           1        0      U,      <-- 不可中断 I/O
10s     0      0           0        0      ,       <-- 扫描结束
...（安静 30 秒，无扫描）...
39s     0      0           1        1      R,      <-- 又来一次
45s     0      0           1        1      S,
```

要点：

- 扫描进程存活 **9~30 秒**，而 **CPU 累计只有 0.15 秒** → 它几乎全程在阻塞，
  状态在 `S`（可中断睡眠）/ `R`（运行）/ `U`（不可中断 I/O）之间跳。
- 期间 app 自身的 CPU **≈ 0**。
- 所以这一项的能耗形态不是“烧 CPU”，而是：**反复唤醒进程、读遍磁盘、
  并阻止系统进入深度空闲**——这正是 macOS 能耗榜最重的权重项。

### 6.3 为什么扫描会这么重、这么频繁

- 触发链：客户端写文件 → chokidar 事件 → 防抖 1.5s（`watchDebounceMs`）→ 采集器 tick。
- **当变更路径无法归属到具体客户端时，回退为全客户端扫描**。实测抓到的命令行是：

```
tokscale --json --client claude,codex,opencode,hermes,openclaw,cursor,antigravity,
antigravity-cli,cline,droid,kimi,qwen,grok,copilot,pi,omp,zed,kilo,kilocode,
commandcode,zcode,kiro,codebuddy,workbuddy,reasonix,dsh,cherrystudio,lmstudio,unsloth
--group-by client,workspace,session,model --today
```

  一次扫描要摸遍本机 28 个 AI 工具的日志，其中包括 **98MB 的 `~/.hermes/state.db`**
  与 **1358 个 Claude transcript**。
- 而 `AGENTS.md` 明确写着：**watch tick 没有冷却期**（“产品承诺 3–5 秒更新，
  所以 tick 中途的新事件会重新武装防抖计时器，而不是合并”）。
  于是持续写入的客户端会让扫描**一个接一个地排下去**，而每个扫描又要跑 9~30 秒。

### 6.4 触发源是 Hermes 的噪音写入

原生 watch 抓到的样本（148 事件/分钟）：

```
change  ~/.hermes   profiles/claw-{3,one,two}/state.db-shm
rename  ~/.hermes   shared-state.db-wal
change  ~/.hermes   kanban.db-shm
change  ~/.hermes   cron/.tick.lock
```

这些全部与 token 用量无关。`state.db-shm` 尤其值得注意：
它是 SQLite 的共享内存/锁文件，**连接与加锁就会变更**，并非写入信号。
`AGENTS.md` 里“WAL/SHM 是 live-write 信号、必须保留监控”的结论来自 opencode 的写入模式，
**不适用于 Hermes 这种常驻守护进程**。

---

## 7. 真正的根因排序与对应修复

| # | 根因 | 关键证据 | 修复方向 |
|---|---|---|---|
| 1 | chokidar 4 逐文件挂载（macOS 失去 fsevents） | 51~58% 单核 / 2860 fd / 24863 fd@无剪枝 | 改用 Node 内置递归 `fs.watch`（§4 方案 A） |
| 2 | render 无脏检查，每 15s 全量重建 DOM/SVG | GPU=0 而 CPU=5%；`render()` 无内容判据；77 分钟累计 | 给 render 加“模型签名”短路；用节点复用/局部更新替代 `innerHTML` 重建 |
| 3 | 扫描卡在 I/O 后被反复拉起 | 9~30s/次、CPU 仅 0.15s、约每 30s 一次 | 扫描去重与合并；对同一批变更只跑一次；限制并发 |
| 4 | Hermes 噪音写入触发扫描 | 148 事件/分钟，全与用量无关 | 收窄 Hermes 监控集合（§4 方案 C） |

**修复 1 与 2 互不依赖**，可以分别验证：

- 修完 #1，主进程 fd 应从 2860 降到几十，稳态 CPU 应显著下降；
- 修完 #2，渲染进程的 `%CPU` 应在“数据未变”的帧上接近 0。

---

## 8. 验收方式

1. 落地后跑 `npm run verify`（当前基线：4242 通过 / 0 失败 / 2 跳过）。
2. 用 §3 的脚本对新方案复测 CPU 与 fd 数。
3. 实测运行中的 app：稳态主进程 CPU 应从 ~8% 降到 ~1% 以下，fd 应从 2860 降到几十。
4. 功能回归：改一个 session 文件，确认 Home 仍在 3~5 秒内更新（这是 watch 层的核心承诺）。
5. 渲染进程回归：数据未变化的帧上 `render()` 应短路，`%CPU` 接近 0，且视图不出现陈旧值。

---

## 9. 备注

- 当前运行的是**已安装的 app**（`/Applications/Mini Token Monitor.app`），
  源码改动必须重新打包/安装才会生效。
- 本报告为内部诊断文档，与 `docs/architecture-analysis.md`、
  `docs/implementation-plan.md` 同类，**不应发布到公开仓库**。
