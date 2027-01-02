# `hj-gesture-merged.user.js` 代码审查报告

> 审查对象：`hj-gesture-merged.user.js` v72.12-hj49（commit `e4151c6a705ef9f4cd076718ca5fb811fe08c1d5`，约 204KB）
> 审查日期：2027-01-02
> 范围：已分页通读全文，并核查了监听器、定时器、存储、DOM 查询等关键模式。以下行号均为**浏览器行号（含空行）**，实际文件行号约为其一半。只读审查，未修改脚本本身。
>
> 总体判断：这是一个经过大量实站打磨的脚本，兼容性经验非常丰富（伪全屏、单击竞态、预览视频隔离、站点控件区放行等都处理得很细）。主要问题不在功能，而在三点：**全站 document-start 的常驻开销、无视频页面的空转、以及状态/生命周期没有统一管理**。优化收益最大的不是微调手势算法，而是"按需激活 + 配置缓存 + 节点引用缓存 + 清理机制"。

---

## 1. 架构总览

单文件 IIFE（L63–6381），无集中 `init()`，顶层代码顺序执行即启动。按浏览器行划分：

| 层 | 行号 | 内容 |
|---|---|---|
| 元数据/启动 | 0–116 | `@match http/https://*/*`、`document-start`；`applyViewportLock` 强制锁定 viewport；协议检查；TrustedTypes 包装 `TT` |
| 配置/i18n | 119–462 | `CFG` 常量、互补色计算、5 语言字典（zh-CN/zh-TW/ja/ko/en，约 230 行）、`formatTime`、三大选择器表 `VIP_SELECTORS`/`FS_BTN_SELECTORS`/`IGNORE_TOUCH_SELECTORS` |
| 全局状态 | 465–490 | 约 40 个闭包级 `let`：`targetV/targetP/action/isTouch/tapCount`、捏合/长按/倍速锁定/全屏模拟等，**单例手势状态** |
| 持久化 | 493–645 | `getVideoKey/saveProgress`（续播历史，上限 1000 条）、`broadcastMsg`（postMessage 跨 frame）、站点级配置读写（边距/XMode/氛围灯/手势/悬浮图标，站点优先、全局兜底）、启动时把配置写成 `<html>` 上的 CSS 变量 |
| 视频识别 | 648–946 | `checkNativeMediaPage`、`isPreviewVideo` 启发式、`getDeviceScale/applyFixedScale`、跨 frame `message` 监听、`isExcludedZone/isControlsZone`、`getValidPlayerRoot`（向上 15 层找播放器根）、`findDeepVid`（Shadow DOM 递归） |
| 全屏 | 951–1359 | 伪全屏（只改内联样式不搬 DOM）、悬浮栏定位 `updateFloatBarPos`、全屏同步 `forceSyncFullscreenUI`、方向锁定、`toggleNativeFullscreen` 降级链（video 原生→容器→WebKit→伪全屏） |
| 反馈 UI | 1362–1887 | `showMsg` Toast、倍速 HUD、折叠按钮定位/拖动、1 秒动态文本定时器、复制源菜单、暂停广告拦截样式 |
| 设置面板 | 1892–2800 | 四页横滑面板；`originalState/draftState` 草稿-回滚模型；保存时整表写 GM 并广播预览 |
| 样式层 | 2803–3383 | `getUICss(S, uid)` 按缩放系数为**每个视频**生成整段 CSS；`GM_addStyle` 全局样式；SVG 图标常量 |
| 命中与 UI 状态 | 3389–4105 | `identify(e)`（composedPath→elementsFromPoint→Shadow→矩形兜底）、`updateUIState`（约 500 行，按钮图标/显隐/悬浮归属/左右列布局）、`wakeUpUI/hideUI`、`applyTransform`、`bindTap` |
| UI 构建 | 4108–4742 | `buildUI`（十余个按钮逐个创建绑定）、`checkAndBuildUI`、`initAmbient`（Canvas 氛围灯，rAF 约 30fps） |
| 视频核心 | 4745–5318 | `initVideoCore`（状态、悬浮栏、续播恢复+防御定时器、音量恢复、timeupdate/progress/pause/play 监听）；`scanAndInitCore` 1.5 秒轮询 + 文档级 play/loadedmetadata 捕获；`setupPlayer`（裸视频包装） |
| 手势引擎 | 5321–6252 | `handleAccumulatedSeek`、`onStart/onMove/onEnd` 状态机（单击/双击/长按倍速/横滑 seek/纵滑音量亮度/双指缩放调速/锁屏） |
| 全局拦截 | 6255–6381 | 1 秒全屏残留清理定时器；document 捕获阶段 touch 四件套 + pointer/click/dblclick 六件套拦截器 |

**数据流**：GM 存储 → 启动时转 CSS 变量 + 各 getter 现读现用；设置面板改草稿 → 预览广播（postMessage 到 top 和所有 iframe）→ 保存整表写回。每视频状态挂在元素扩展属性上（`video.gtState/gtUI/gtRoot/gtFloatBar/gtAmbient*` + `dataset.gt*` 标记），手势状态是全局单例。

**事件流**：`touchstart → onStart`（排除区/命中/控件区判定 → setupPlayer → 单双击/长按计时）→ `onMove`（按 action 分发，seek 只写虚拟时间）→ `onEnd`（提交 currentTime、恢复/锁定倍速、延迟 380ms 判定单击暂停）。pointer/click 拦截器并行存在，负责阻止站点播放器与手势逻辑重复响应。

---

## 2. 做得好的地方

- **竞态处理成熟**：单击暂停延迟判定站点是否已切换（L6192–6235，含 `isConnected`、冷却、放弃 enforce 避免与站点互搏）；seek 用虚拟时间、松手才提交（L5920–5949、6122–6136），避免滑动中频繁 seek 卡顿。
- **尊重站点**：原生 controls 底部区、站点进度条/控制栏、排除选择器都放行（L5483–5520）；伪全屏只改内联样式不搬 DOM，降低与 Vue 等框架冲突（L951 起，注释明确）。
- **降级链完整**：全屏四级降级、方向锁定失败转顶层窗口、截图/PiP 失败有提示、AB 循环校验 B>A+1s。
- **手势细节**：长按倍速 15px 死区 + 上滑锁定 65/45px 滞回（L5805–5835）；数值 clamp 普遍完整；seek/vol/bri 视觉更新有 32ms 节流；倍速写入有 150ms 节流且 onEnd 补写尾值。
- **配置分层**：站点/全局两级、默认值展开合并、旧布尔值兼容；设置面板草稿-回滚模型清晰；历史记录有上限且生成键时剔除 token 类参数。
- **Shadow DOM 意识**：composedPath、host 跳转、Shadow 内 elementsFromPoint、UI 可挂入 root.shadowRoot。
- **氛围灯有基础节流**：1/4 分辨率 Canvas、约 30fps、`{alpha:false}`；悬浮栏同步用 rAF 合并 + 防重入，scroll/resize 是 passive。
- **注释记录了实站经验**（Flutter glass-pane 误判、进全屏前清 transform 等），这是脚本最宝贵的资产，重构时应保留。

---

## 3. 优化点

### P0 — 正确性 / 性能

**P0-1. viewport 强制锁定作用于所有网页，且在协议检查之前**
- 证据：`applyViewportLock` L68–92，在 L97 协议判断之前执行；给所有 http/https 页面追加 `maximum-scale=1, user-scalable=no`。
- 影响：无视频的普通网页也被禁止缩放（无障碍问题、桌面模式排版被改）；若 `document.head` 已存在但站点自己的 viewport meta 尚未解析，会先插入一个、站点再插入第二个，行为取决于浏览器取舍。
- 改法：只在确认存在视频/进入全屏时才锁；或改为仅在手势进行中用 `touch-action` 控制（脚本已有 `--gt-touch-action` 机制）。至少把协议检查提到最前，并提供设置开关。

**P0-2. 跨 frame 消息无来源校验，任意站点脚本可伪造**
- 证据：`broadcastMsg` L548 用 `postMessage(msg, '*')`；监听器 L749–804 只看 `e.data.type`，不查 `e.origin/e.source`。`gt_margin_update` 带 `save:true` 可直接写 GM 存储（L756），还能触发方向锁定、强制显示 UI。
- 改法：配置同步改用 `GM_addValueChangeListener`（天然跨 frame/跨标签、无需 postMessage）；方向锁定这类动作消息至少校验 `e.source` 是 top/parent/已知 iframe 并对数值做 clamp。注意：同页站点 JS 也能 postMessage 给自己，所以 source 校验只是缓解，GM 监听才是根治。

**P0-3. 无视频页面持续空转**
- 证据：三个永不停止的定时器——折叠按钮文本 1 秒（L1619）、全屏残留清理 1 秒（L6257）、视频扫描 1.5 秒（L5175）；document 捕获阶段 touch+pointer+click 共 10 个监听器全站常驻（L6269–6378），每个 `pointermove/click` 都先跑 `isExcludedZone`（composedPath 逐元素匹配长选择器表 L810），pointerdown/up 还多次 `identify(e)`——L6321、L6331 各把同一事件识别两次，`isControlsZone` 内部又识别一次（L866）。此外每页每 frame 都要解析 204KB 脚本、注入 `GM_addStyle`、注册两个菜单命令、写 CSS 变量。
- 改法：做"廉价引导层"——启动只注册一个 MutationObserver（或仅监听 play/loadedmetadata 捕获）等首个视频出现，再激活手势监听与定时器；无视频/页面隐藏（`visibilitychange`）时暂停全部轮询；pointer 拦截器在 `!isTouch && 无手势进行中` 时直接早退，`identify` 结果只算一次并复用。

**P0-4. 视频发现靠轮询，且重复扫描成本被放大**
- 证据：全文件无 `MutationObserver`。`scanAndInitCore` 发现任一未初始化视频就对**全部**视频调用 `initVideoCore`（L5165）；而 `initVideoCore` 的 `gtCoreInit` 早退检查在 `getBoundingClientRect()+getComputedStyle()` **之后**（L4753–4767），且 `!video` 检查在访问 `video.clientWidth` 之后（L4747 vs 4765，实际不可达）。隐藏/1px 探测视频永远不打标记，于是每 1.5 秒对所有视频做一遍布局+样式读取。
- 改法：早退检查提到函数第一行；扫描只处理未初始化的那个；用 MutationObserver（childList+subtree，回调里只查新增节点）替代轮询，play 事件作兜底；对反复判定为隐藏的视频做负缓存（WeakSet + 时间戳）。

**P0-5. touchmove 热路径里反复读 GM 存储和查 DOM**
- 证据：`onMove` 每次移动都调 `getActiveGestures()`（L5842），其内部两次 `GM_getValue` + 对象展开（L588–598）；音量分支节流后仍读 `GM_getValue('gt_vol_boost')`（L5957）；seek 分支每次查 `.gt-seek-marker`（L5939）；pinch 分支**无节流**：缩放每次 `applyTransform`（含重复写 transition/will-change，L4069–4073），调速每次 `showMsg`（内部 querySelector L1368）；长按倍速每次 `updateRateHud`（多次 querySelector L1404–1437）+ 写 playbackRate。
- 做得对的：onMove 本身没有 getBoundingClientRect，seek/vol/bri 有 32ms 节流。
- 改法：配置启动时读入内存缓存对象，保存/收到同步消息时失效重读，热路径只读内存；UI 构建时把 toast/HUD/marker/按钮引用缓存到 `video.gtRefs`，全程不再 querySelector；pinch/rate 也走 rAF 合并（一帧最多写一次 transform/HUD）。

**P0-6. `updateUIState` 全量重渲染，且常被连调两次**
- 证据：L3482–3985 每次调用查十余个按钮、遍历 floatMap、**无条件重写十余个按钮 innerHTML**（L3512–3526，即使图标没变也销毁重建 SVG）、读 GM、读 rect 后大量 `setProperty(..., 'important')`；`applyColLayout` 对同一批按钮重复 querySelector 三轮（L3713–3726、3853–3861、3881–3926），左右列各一份。`wakeUpUI` 本身调它（L4012），而多数按钮处理是 `updateUIState(); wakeUpUI();` 连调（L4176、4183、4304、4333、4364），等于每次点击重渲染两遍；每次 touchstart（非连击）也触发一遍。
- 改法：拆成 `renderIcons`（仅状态变化时、且逐项 diff 后才写 innerHTML）与 `layoutColumns`（仅展开状态/尺寸变化时）；`wakeUpUI` 只负责显隐和计时，不再全量刷新；删掉调用方的重复调用。

**P0-7. timeupdate 持续开销 + 进度保存整表读写**
- 证据：`timeupdate` 处理器（L5032–5112）每次查 fill/markerA/markerB/buffer 四个节点、无条件写 width/display/left、读两次 GM（L5102–5104）；`saveProgress` 每播放 5 秒把最多 1000 条历史整表读出、改一条、整表写回（L533–542，超限还全量排序）。
- 改法：节点引用缓存 + AB 标记仅状态变化时更新；折叠列配置读内存缓存；历史保存改为内存中维护、节流到 15–30 秒或 pause/visibilitychange/emptied 时落盘；或拆成按 host 分片的小表。

**P0-8. 氛围灯对每个视频无条件创建，绘制循环偏重**
- 证据：`initVideoCore` 对每个视频 `setTimeout(() => initAmbient(video), 100)`（L4823），即使该站点没开氛围灯也插入 Canvas、绑三个监听、注入结构 CSS。draw 每帧（约 33ms）跑 `isPreviewVideo`（含 rect+closest 启发式 L4643）、读 GM（L4654）、读 rect、无条件重置 `cvs.width/height`（即使没变也清空重分配 L4702–4704），再叠 `blur(26px)` 全尺寸滤镜。`play/seeked` 处理器启动 rAF 时不保存 ID（L4736、4740），两事件接近时可能起两条循环；多视频共享 `html.gt-ambient-active` 互相干扰（L4658、4668）；pause 只隐藏不取消帧。
- 改法：仅当站点开启氛围灯时才 init；尺寸不变不重置 canvas；预览判定结果缓存；循环启动统一走一个带 ID 记录的入口；全局 class 改为引用计数。


**P0-9. 没有生命周期清理，SPA/多视频下累积泄漏与串扰**
- 证据：每视频的 `gtFloatBar` 直接 append 到 `document.body`（L4788–4797），视频被站点移除后无人回收；UI 层、氛围 Canvas、AudioContext、每视频约 8 个监听、每按钮约 9 个监听（bindTap L4100–4103）均无 teardown；全局 `targetV/targetP/tapGuardRoot` 长期持有已移除元素；`checkAndBuildUI` 会删掉同一容器内其他 `.gt-ui-layer`（L4463–4471）——**两个视频共用一个播放器根时，后建的会删掉先建的 UI**；元素被站点复用（换源、预览转正式）时 `dataset.gt*` 标记与 `gtState`（锁屏/缩放/AB）残留，预览视频被永久标记 `gtSetupDone`（L5205）后转正式可能跳过初始化（L5303）。
- 改法：建一个 `WeakMap<video, record>` 注册表 + 统一 `destroyVideo(video)`（删 floatBar/UI/canvas、关 AudioContext、清定时器）；用 MutationObserver 监听移除或在扫描时顺带回收 `!isConnected` 的记录；UI 层按视频区分而非按容器互删；`emptied`/换源时重置 gtState 中与内容相关的字段。

**P0-10. 音量增强的不可逆副作用 + 死掉的音量恢复**
- 证据：`createMediaElementSource` 在 touchmove 中创建（L5986–6018），对同一元素不可逆、跨域媒体可能直接无声；无 `audioCtx.resume()`、无关闭；创建失败时每次节流移动都重试并弹提示。而 `gt_volume/gt_is_muted` 只在 L4828、4975 被读、**全文件从未写入**，音量恢复实际是死代码（除非别的脚本在写）。
- 改法：增强前明确提示风险、失败后打标记不再重试；AudioContext 随视频销毁关闭；音量在手势结束时写入存储，让恢复逻辑真正生效，或删掉死代码。

**P0-11. 启动时序假设可能让整条路径失效**
- 证据：`nativeVideoEl = checkNativeMediaPage()` 在顶层执行一次（L671），但 `document-start` 时 `document.body` 通常为 null，函数直接返回 null（L650）——原生直链模式在标准 Tampermonkey 时序下很可能永远走不到（Via 的注入时序可能不同，需实测确认）。同理 `applyBufferSetting()` 在顶层执行（L645），此时站点 Hls.js 尚未加载，基本是空转。`nativeVideoEl` 之后也从不更新，SPA 换视频后多处判断仍用旧元素。
- 改法：原生页判定推迟到 DOMContentLoaded/首个视频出现时；Hls 设置改到视频初始化时或用属性拦截；明确写一个 `boot()` 集中启动顺序。

**P0-12. 全屏相关几处正确性问题**
- 退出时同时 `fsBtn.click()` + `document.exitFullscreen()`（L1299–1301），可能与站点状态机互相干扰甚至重新进入；`unlockOrientation` 无条件解锁（L1265），会解除站点自己设的方向锁，且 `orientationLockedByUs` 只写不读；伪全屏中途异常时已写样式无回滚（L967–1045，空 catch 吞错），退出时用旧 style 覆盖站点期间的新样式；`onStart` 先用旧 `targetP` 算 `isFS` 再更新 targetP（L5432 vs 5445），首次触摸/切换目标时判断可能过期；`getValidPlayerRoot` 持续覆盖 `bestMatch` 取**最外层**匹配（L889–902），UI 可能挂到过大的容器；全屏判断口径在各处不一致（有的认 moz/ms、有的不认）。
- 改法：退出全屏二选一（优先原生 API，失败再点站点按钮）；只解锁自己锁的；伪全屏先登记再写样式、异常回滚；统一一个 `isFullscreen()` 并全站复用；根节点取最内层合格匹配。

**P0-13. 续播防御会与用户主动 seek 打架**
- 证据：250ms 定时器只要 `currentTime < 2` 就跳回目标、持续约 5 秒（L4919–4927）；`checkAndRestore` 可被 readyState 与 loadedmetadata 各调一次，重复建 interval 和 timeupdate 监听（L4949–4959），`clearDefense` 只解绑监听不清除 interval；宽松键用 `startsWith` 前缀匹配取最新（L4860–4870），键本身只保留清洗后最后 30 字符、`stream_media` 兜底（L512–514），不同视频可碰撞；`saveProgress` 未排除 `duration === Infinity`，直播也会存进度（L527）；`applyFixedScale` 被耦合在续播开关内（L4947–4961），关续播可能连带不重算缩放。
- 改法：防御窗口内检测到用户手势/seek 事件立即放弃；恢复逻辑加一次性标记；键加分隔符做精确分段匹配；直播不存；缩放应用与续播解耦。

### P1 — 维护性

- **全局状态无结构**：约 40 个散装 `let`（L473–490）+ 元素扩展属性 + dataset 标记三套状态并存；`gtState` 默认值在三处重复构造（L4443、4781、5522），加字段易漏。建议收敛为 `GestureSession` 对象 + `createVideoState()` 工厂。
- **重复逻辑**：`formatTime` 三份（L429、4879、5930，后两份还在热路径里现定义）；折叠按钮 touch/click 切换逻辑复制两份（L1720–1734、1756–1768）且用全局 `targetV || findDeepVid(document)` 而非按钮所属视频，多视频会操作错对象；XMode 计算、左右列定位、全屏元素获取多处重复；`onStart` 有不可达分支和两段重复锁屏判断（L5453、5461、5473、5526）；`action==='pan'` 只有收尾没有移动处理（L6165），疑似遗留。
- **死代码**：`isAmbientEnabled`（只写不读）、`fsViaSiteBtn`、`isSimulatingFS`（写后无人读，且 100ms 复位早于 250ms 伪全屏兜底）；设置面板 `overlay.style.cssText` 先赋一版又整段覆盖（L1984 vs 2381）；`applyColLayout` 里 `side==='l' ? 0.01 : 0.01`。
- **设置面板**：保存后不补发最终广播，只靠修改时预览（L2627–2744），frame 错过预览就与存储不一致；左右列预览先 `updateToggleText` 后写 GM（L2487–2491），而它读的是 GM 旧值，预览实际无效；颜色/边距滑杆每次 input 都重建色板 innerHTML+重绑+跨 frame 广播，无节流（L2474–2482、2573–2582）；`click+touchend` 双绑同一处理器且保存/回滚无幂等保护（L2415–2449、2755–2774）；站点 map 整表读-改-写，多标签页并发会互相覆盖（L2654–2723）；存储数据无形状校验，`pbSites[host].color`、颜色 `toUpperCase()`、i18n `replace()` 任一数据损坏就打不开面板；手势页"仅本站"误用 `lblPbSiteOnly` 文案（L2281）。
- **TrustedTypes 只是绕过不是净化**：`TT` 是恒等策略（L104–116），所有 innerHTML 都靠它放行；静态 SVG 没问题，但拼入 GM 值的模板（色板 `style="background:${h.c}"` L2123、设置模板 L2137）若存储被污染可破坏属性。策略名 `gt-ui-policy` 若与站点/其他脚本冲突，创建失败被空 catch 吞掉，之后 innerHTML 在强制 TT 的站点会直接抛错。建议动态值走 textContent/DOM API，TT 只留给静态图标。
- **每视频一份整段 CSS**：`getUICss` 约 380 浏览器行模板按 uid 实例化（L2803–3182），`applyFixedScale` 每次无条件整段重写 `styleEl.textContent`（L737–742），全屏同步还会连跑两遍（150ms+600ms 两次完整 sync，L1232–1234，不可取消、连续事件排队）。改法：全局一份样式表 + CSS 变量 `--gt-scale`，缩放只改变量；全屏同步合并为一次 rAF。
- **样式副作用常驻**：视频被永久写 `will-change: transform`、`transition: none !important`、`touch-action/overscroll-behavior !important`（L5220–5226），多视频占合成层且覆盖站点样式；亮度手势直接替换 `style.filter`，丢弃站点原有 filter 且不恢复（L6058–6068）；广告拦截 `[title*="广告"]` 等泛用选择器虽限在 `.gt-player-root` 内仍可能误伤（L1831–1863）。
- **空 catch 普遍**：`catch(e){}` 十余处加各种变体，关键路径（伪全屏、绘制、方向锁定）失败完全无痕。建议至少在调试开关下 `console.warn`，`play()` 的拒绝可单独静默。
- **i18n 与模板体积**：5 语言字典约占文件 1/25，设置面板模板约 240 行字符串拼接。单文件分发下可接受，但源码层应拆文件（见路线图）。

### P2 — 锦上添花

- 按钮全是 `div`，无 role/tabindex/键盘/Esc 关闭（移动端场景影响有限，但设置面板至少加 Esc 与焦点管理）。
- `z-index: 2147483648` 超出 int32 被钳制（L2890），与别处 2147483647 不一致，统一即可。
- 进度条用 `width/left` 过渡、悬浮栏用 `top/right` 过渡（L2825–2838、3241），改 `transform: scaleX/translateX` 更省；`transition: all` 范围过宽（L2860、3309）。
- 无限动画（箭头滑动、HUD 上浮 L3112、3195–3203）在元素仅 opacity:0 时可能持续合成，按显示状态启停。
- 毛玻璃 `backdrop-filter: blur` 叠在播放视频上（悬浮栏 L3229、面板 L1992），低端机可考虑降级为纯半透明。
- 时钟/剩余时间模式每秒重写 innerHTML（L1601–1608），值没变就跳过；截图同步生成原始分辨率 PNG（L4214–4230），4K 会卡主线程，可用 `toBlob` 异步化并处理 videoWidth=0。
- 注释与实现不一致：单击注释写 260ms 实际 380ms（L6194 vs 6235）；累积 seek 方向切换不重置累积量（L5321–5336），需确认是否符合预期；`formatTime` 未处理负数/Infinity（L429）。

---

## 4. 重构路线图（分阶段、低风险、可验证）

**阶段 0：建立回归基线（先做，后面每步都靠它）**
固定测试矩阵：无视频普通页、原生 mp4 直链、YouTube/Bilibili 类大站、DPlayer/ArtPlayer 类小站、iframe 播放器、SPA 换集、论坛裸视频、多视频列表页。每站记录：手势全套、进出全屏、续播、设置保存/回滚。再加一个简单的性能观测：无视频页停留 60 秒的定时器触发次数、touchmove 平均耗时（可用 `performance.now` 打点临时版）。

**阶段 1：安全与空转治理（收益最大、改动最局部）**
viewport 锁定改为按需；postMessage 同步换 `GM_addValueChangeListener`；三个定时器加"有视频且页面可见"门控；pointer 拦截器早退 + identify 只算一次；`initVideoCore` 早退检查前置。验证：无视频页零定时器触发、普通网页可正常缩放、设置跨 frame 仍同步。

**阶段 2：配置缓存 + 节点引用缓存（热路径瘦身）**
建 `Settings` 内存缓存（启动读一次、保存/同步时失效），所有 getter 改读缓存；`buildUI` 时生成 `video.gtRefs` 缓存全部子节点，`updateUIState/showMsg/updateRateHud/timeupdate` 全部改用引用；`updateUIState` 拆 render/layout 并加 diff，删重复连调；pinch/rate 走 rAF 合并。验证：手势帧率与阶段 0 对比、按钮状态切换无回归。

**阶段 3：生命周期管理（治泄漏与串扰）**
引入 `WeakMap` 注册表 + `destroyVideo`；MutationObserver 替代 1.5 秒轮询并监听视频移除回收；UI 层按视频隔离；换源时重置内容相关状态；氛围灯按需创建、循环单入口；AudioContext 随销毁关闭、失败不重试。验证：SPA 反复换集后 floatBar/UI 数量不增长、多视频同根互不删 UI。

**阶段 4：样式与设置面板整理**
全局单样式表 + `--gt-scale` 变量替代每视频 CSS 生成；全屏同步合并一次；设置面板保存后补发最终广播、滑杆 input 节流、保存/回滚幂等、存储形状校验、修文案复制错误；删死代码与重复函数（formatTime、gtState 工厂、全屏判断统一）。验证：各缩放档位 UI 尺寸不变、设置预览与保存一致。

**阶段 5：源码模块化 + 构建打包（长期）**
userscript 必须单文件分发，所以不要运行时拆分，而是**源码拆、产物合**：仓库里建 `src/`（meta 头、i18n、settings-store、video-registry、gesture-engine、ui、settings-panel、ambient、fullscreen、site-adapters），用 esbuild/rollup 打成单个 IIFE 产物 `hj-gesture-merged.user.js` 提交到仓库，`@downloadURL/@updateURL` 指向产物不变。可选加 TypeScript 或 `checkJs` + JSDoc 类型，先覆盖状态对象与配置形状。选择器表和站点适配经验单独成文件并保留注释——那是这个脚本最值钱的部分。验证：产物与旧版在阶段 0 矩阵上行为一致，再切换更新源。

---

**一句话总结**：功能与兼容性已经很强，不建议推倒重写；按上面顺序先治"全站常驻 + 空转 + 无清理"，再做缓存与模块化，每一步都可独立发布、独立回滚。

---

## 附：hj50 已实施的第一批优化（2027-01-02）

对应上文阶段 1 及部分阶段 2 的低风险项，已随 v72.12-hj50 落地：

1. 协议检查前置；viewport 改为首次确认真实视频时才锁定（幂等），无视频页面不再被禁缩放（P0-1）。
2. 跨 frame 消息严格格式/数值校验与 clamp；消息处理绝不写 GM 存储（设置面板保存时已自行落盘），堵住站点 JS 伪造写存储的路径（P0-2 的缓解；根治的 `GM_addValueChangeListener` 方案留待后续）。
3. 三个常驻定时器加 `document.hidden` 门控，页面不可见时不空转（P0-3 部分）。
4. `initVideoCore` 早退检查前置到布局/样式读取之前；扫描只处理未初始化视频（P0-4 部分）。
5. `getActiveGestures` 500ms TTL 缓存 + 保存时主动失效，降低 touchmove 热路径 GM 读取（P0-5 部分）。
6. 氛围灯仅在本站开启时创建，设置里开启时自动补建（P0-8 部分）。
7. `saveProgress` 跳过直播（duration 非有限值）（P0-13 部分）。
8. 删除 7 处 `updateUIState(); wakeUpUI();` 重复连调（P0-6 部分）。
9. pointer 拦截器同一事件 `identify(e)` 只算一次复用（P0-3 部分）。

## 附：hj51 已实施的阶段 2 优化（热路径瘦身，2027-01-02）

对应上文阶段 2，已随 v72.12-hj51 落地：

1. **配置内存缓存**（`gmCached`，1 秒 TTL）：站点边距/XMode/氛围灯/悬浮图标、左右列配置、按钮位置、音量增强开关等高频读取改走内存，不再每次 `GM_getValue`（覆盖 timeupdate、touchmove 音量分支、氛围灯 draw、1 秒折叠文本定时器、`updateUIState`）。本 frame 保存/回滚/拖动保存/收到 `gt_col_update`·`gt_ambient_update`·`gt_xmode_update` 同步消息时主动失效，立即生效；跨 frame/跨标签最长 1 秒生效。写入路径仍读新鲜存储，存储格式不变（P0-5、P0-6、P0-7 部分）。
2. **节点引用缓存**（`video.gtRefs`）：`buildUI` 构建时填充进度 fill/buffer/AB 标记/seek marker/锁屏盾/左右折叠按钮/全部功能按钮引用，重建时整体覆盖；toast、倍速 HUD（含子节点）懒创建时补入。`showMsg`、`updateRateHud`/`hideRateHud`、timeupdate、buffer 更新、横滑 seek marker、`updateUIState`、`updateToggleText` 优先用缓存，引用断开（`!isConnected`）或缺失时回退 `querySelector` 并刷新缓存；按钮查找保留视频层/悬浮层双向寻址（P0-5、P0-6、P0-7 部分）。
3. **`updateUIState` 图标 diff**（`setHtmlIfChanged`）：按钮/AB/XMode/折叠按钮/HUD 图标的 `innerHTML` 只在内容变化时才写，不再每次调用销毁重建全部 SVG；`applyColLayout` 按钮引用只查一轮并在各分支复用（原三轮重复 `querySelector` 合并，AB 按钮复用已查引用）（P0-6 部分；函数未大拆，布局逻辑不变）。
4. **pinch/长按倍速 rAF 合并**（`scheduleGestureVisual`/`flushGestureVisual`）：双指缩放的 `applyTransform`、双指调速的 Toast、长按倍速的 `playbackRate` 写入与 HUD 更新一帧最多执行一次、保留最新值；`onEnd` 先 flush 补写尾值再走倍速锁定/恢复收尾，不丢最终值。seek/vol/bri 已有 32ms 节流、倍速写入已有 150ms 节流，未动（P0-5 部分）。
5. **`saveProgress` 落盘节流**：播放中由约 5 秒拉长到 15 秒（调用点与函数内双重门控）；`pause`、`ended`、`emptied`、页面隐藏（`visibilitychange`）时强制落盘，暂停后进度准确。历史整表读写逻辑未重构（P0-7 部分）。

## 附：hj52 已实施的阶段 3 优化（生命周期管理，2027-01-02）

对应上文阶段 3，已随 v72.12-hj52 落地：

1. **视频注册表与统一销毁**（`gtVideoRegistry` Set + `destroyVideo`）：`initVideoCore` 注册视频；销毁时先强制落盘进度，再移除悬浮栏/UI 层/氛围灯 canvas、取消氛围灯 rAF、清氛围灯/续播防御/UI 定时器、清除 `gtRefs/gtUI/gtRoot/gtFloatBar/gtAmbient/gtState` 等扩展属性与 `gtCoreInit/gtSetupDone/gtIsPreview` 初始化标记，全局 `targetV/targetP/tapGuardRoot` 指向该视频时置空。核心监听用独立标记 `gtCoreBound/gtResumeBound/gtAmbientBound` 防重复绑定（销毁只清 UI 与初始化标记，元素复用/重新插入不重复绑监听）（P0-9）。
2. **MutationObserver 替代轮询**：观察 `documentElement` 的 childList+subtree，回调只检查增删节点是否含 video（忽略脚本自己注入的 `gt-` 节点防自触发），debounce 250ms 后回收断开视频 + 扫描新视频；框架搬移节点时视频在 debounce 内已重新连接，`isConnected` 检查不会误销毁。原 1.5 秒轮询降为 5 秒低频安全网（Shadow DOM 内部变化等漏检兜底），observer 不可用时保持 1.5 秒；文档级 play/loadedmetadata 捕获保留（P0-3、P0-4、P0-9）。
3. **UI 层按视频隔离**：`buildUI` 给 UI 层打 `data-gt-owner` 归属标记，`checkAndBuildUI` 只清理同一视频的旧层，不再删除同一播放器根内其他视频的 `.gt-ui-layer`（P0-9）。
4. **换源重置**：`emptied` 时重置 AB 循环、缩放/平移（含清 transform）、锁屏状态（含隐藏锁屏盾），`pinchMode`/列展开等偏好类状态保留；预览视频不再永久标记 `gtSetupDone`，预览转正式时清 `gtCoreInit` 重跑完整初始化（续播/音量逻辑不再被跳过，监听防重复）（P0-9）。
5. **氛围灯循环单入口**（`startAmbientLoop/stopAmbientLoop`）：rAF ID 统一记录，重复 play/seeked 不起第二条循环；pause 直接取消帧；`html.gt-ambient-active` 改引用计数，多视频互不干扰；canvas 尺寸不变不重置（P0-8）。
6. **音量增强收尾**：`createMediaElementSource` 失败后打 `gtBoostFailed` 标记，不再重试/弹窗、音量封顶 100%；AudioContext 存 `video.gtAudioCtx` 并在创建/复用时 `resume()`，销毁时只 `suspend()` 不 `close()`（该 API 对同一元素不可逆，close 会让复用元素永久无声）；手势调音量结束时写入 `gt_volume`（数值）/`gt_is_muted`（布尔），已有音量恢复逻辑真正生效（P0-10）。

### 附：hj53 阶段 4 已实施（2027-01-02）

1. UI 样式全局化：`getUICss(S, uid)` 每视频生成整段 CSS 改为静态全局表 `GT_UI_CSS`（文档级 GM_addStyle 注入一份，Shadow DOM 内注入同一份文本一次）；256 个插值点全部转换（#uid 选择器 122 → 双类 `.gt-ui-layer.gt-ui-layer`，缩放 px 103 → `calc(var(--gt-scale/--gt-ts/--gt-fs) * Npx)`，offX/fsOffX 26，主题色 4，nativeProgStyle 1 → `.gt-native-full` 规则，forceFixed → `.gt-force-fixed` 规则）；`applyFixedScale` 只改 CSS 变量与标记类。新旧 CSS 在 S=0.5/1/1.5/2.7 下逐字等价验证通过（P1 每视频 CSS）。
2. 全屏同步合并：`forceSyncFullscreenUI` 的 150/600ms 定时器组可取消，连续事件只保留最后一组（P1）。
3. 设置面板：保存后补发 pb/xmode/ambient/col/margin 全套最终广播；颜色/不透明度/边距 input 按帧合并重渲染与广播（draft 即时更新不丢尾值）；保存/回滚幂等防双绑重复执行；存储形状校验（pbSites/pbHistory/手势/悬浮 map、颜色、透明度、列样式）数据损坏不打不开面板；手势页新增 `lblGesSiteOnly` 五语言键修复误用文案（P1）。
4. 死代码/重复清理：删除 `isAmbientEnabled`/`fsViaSiteBtn`/`isSimulatingFS`、overlay 死赋值、`side==='l'?0.01:0.01` 无意义三元；`formatTime` 三份合并为一份；gtState 三处构造收敛为 `createVideoState()` 工厂；全屏判断统一 `getFullscreenEl()/isFullscreen()`（含 moz/ms 口径）（P1）。
5. 小项：toggle 按钮 z-index 2147483648 → 2147483647；时钟/剩余时间文本已由 hj51 的 setHtmlIfChanged 保证值不变不重写；截图改 `canvas.toBlob` 异步编码 + videoWidth=0 防御（P2）。

### 附：hj54 全部剩余优化（阶段 1–4 残项 + 阶段 5 模块化，2027-01-02）

**批次 1（A1–A5 正确性收尾）**
1. 配置同步根治：新增 `@grant GM_addValueChangeListener`（typeof 守卫，不支持时降级 postMessage 广播）；监听 23 个配置键，变化后失效缓存并增量刷新 CSS 变量/UI；postMessage 只保留草稿预览/方向锁定/强制显示等瞬时动作，消息处理不写存储（P0-2 根治）。
2. 按需激活引导层：无视频页面不注册 touch/pointer/click 全局拦截器与常驻定时器，MutationObserver/play/loadedmetadata/初始扫描任一发现首个视频时幂等激活；菜单命令常驻；Shadow DOM 深查 + play 捕获兜底（P0-3）。
3. 启动时序：`nativeVideoEl` 推迟到 DOM 就绪/首个视频出现时判定且可更新；`applyBufferSetting` 改到视频初始化时执行；集中 `boot()` 启动顺序（P0-11）。
4. 全屏正确性：退出二选一（原生 API 优先、失败才点站点按钮）；只解锁自己锁的方向；伪全屏逐属性登记、异常回滚、退出不覆盖站点新样式；`onStart` 先更新 targetP 再算 isFS；`getValidPlayerRoot` 改取最内层合格匹配（P0-12）。
5. 续播防御：用户 seek 后立即放弃防御跳回；`checkAndRestore` 一次性标记防重复 interval/监听；历史键新格式 `route|fp|duration` 精确分段匹配，读时兼容并迁移旧键；缩放重算与续播开关解耦（P0-13）。

**批次 2（A6/A7/B9–B12）**
6. `updateUIState` 拆为 `renderIcons`/`layoutColumns`，`wakeUpUI` 只管显隐计时，全部调用点分类核查（P0-6）。
7. 氛围灯 draw 瘦身：预览判定 1 秒缓存、按硬件/画布面积分档降 blur 与分辨率（P0-8）。
8. 重复合并：折叠按钮切换逻辑合一且用所属视频；XMode/列定位抽辅助；onStart 锁屏判断合一；删除 `action==='pan'` 遗留（B9）。
9. 设置面板：左右列预览顺序修复（预览状态不落盘）；保存前重读合并防多标签覆盖；色板改 DOM API 构建 + 颜色白名单（B10）。
10. 样式副作用：touch-action 等手势时才加、结束还原站点原值；亮度保留站点原 filter 其余函数；广告拦截泛用选择器收窄（B11）。
11. 调试日志开关 `gt_debug`（默认关），关键路径 15 处 catch 可观测（B12）。

**批次 3（B8/C13）**
12. 全局手势状态 49 个字段全量收敛为 GestureSession 对象 `GS`，491 处引用替换、裸引用 grep 清零（B8）。
13. P2：按钮 role/tabindex/键盘触发、设置面板 Esc 回滚关闭；进度条 fill 与悬浮栏改 transform 过渡；无限动画按显示启停；毛玻璃低端降级；`formatTime` 负数/Infinity 防御；单击延迟注释对齐 380ms；累积 seek 方向反转重置累积量。

**批次 4（阶段 5 源码模块化）**
14. 仓库建 `src/` 15 个有序片段模块（00-meta … 14-interceptors-boot）+ 无依赖 `build.mjs` 拼装生成单文件产物（支持 `--check`）+ `README.md`；`@downloadURL/@updateURL` 不变。等价验证：构建产物与模块化前 hj54 逐字 diff 零差异，两次构建 sha256 一致，`node --check` 通过。以后改代码改 `src/` 再构建。

**五阶段完成情况**：阶段 1 安全与空转（hj50）、阶段 2 热路径缓存（hj51）、阶段 3 生命周期（hj52）、阶段 4 样式与设置面板（hj53）、阶段 5 源码模块化（hj54），审查报告 P0/P1/P2 清单已全部实施或明确取舍（见下）。

**跳过 / 保留项及原因**
- buffer/marker/seekMarker 进度过渡未改 transform：1px 边框会被 scaleX 压细、marker 的 left% 与 translateX% 基准不等价，保留原过渡并已注释。
- 图标按钮未加 `aria-label`：无现成文案来源，只有 role/tabindex，后续可补 i18n 标签。
- 方向锁 Promise 未决时立即退出全屏的竞态未处理：原有问题、概率低。
- 续播防御窗口内站点自发 seek 与用户 seek 不可区分：一律放弃防御（宁可不跳回，不与用户打架）。
- `GM_addValueChangeListener` 需在 Via 上实测：若 Via 暴露函数但跨 frame 不触发，配置同步会变差；不支持时已降级广播，实测后如有问题需调整降级判定。
- `getValidPlayerRoot` 最内层、touch-action 手势时才加、广告选择器收窄：均为行为变更点，需常用站点实测回归（双击全屏带控件、首帧滑动、暂停广告）。

---

## 附：hj55 稳定性加固（用户实测「太容易失灵」后回退激进项）

可靠性优先于省电/优雅，宁可回退 hj54 行为变更：

1. **拦截器恢复常驻**：boot 时直接注册 touch/pointer/click 拦截器与定时器，不再等首个视频（按需激活在 Shadow DOM/iframe/延迟注入/observer 漏检时手势完全没反应）；无视频时入口极廉价早退。DOMContentLoaded 后 0.5/1.5/3/6 秒多次扫描；boot 每步独立 try。
2. **原生视频误判修复**：判定收紧（name=media / URL 媒体后缀 / 兄弟≤1 且铺满视口）；且只接管落在视频矩形内的触摸——此前只要判定存在就劫持全页触摸。
3. **播放器根回退最外层合格匹配**（hj53 行为）：最内层包装层导致 UI 错位被裁、双击全屏丢控件。
4. **touch-action/overscroll 恢复常驻**（hj53 行为）：浏览器在 touchstart 前决定滚动接管，手势开始时才加太晚；手势结束不清常驻属性，XMode 仍由 `--gt-touch-action` 控制。
5. **全屏进入容器优先**：全屏 `<video>` 本身会把 UI/控件留在全屏外；容器→video→伪全屏降级。
6. **wakeUpUI 恢复完整刷新**：先 `updateUIState` 再显隐计时，不再依赖调用方先 render/layout。
7. **自愈看门狗**：5 秒安全网检查已注册视频，UI/悬浮栏被站点移除、gtState 丢失时重建，destroy 后仍在页面可重新初始化；扫描不再因 `document.hidden` 跳过，逐视频异常隔离。
8. **异常隔离**：GM 值监听逐键 try（失败降级广播）、message 处理全包 try、全屏同步 try、设置面板保存/回滚先摘遮罩防卡死、残留断开遮罩不挡打开。
9. **广告选择器适度放宽**回 hj53 水平（播放器根作用域内恢复 `[title*="广告"]` 与 ad_box/ad-wrap/video-tips/player-tips 子串匹配）。
10. GS 收敛复查：49 字段裸引用 grep 清零（仅同名局部变量），静态未定义变量检查无真阳性，未改。

---

## 附：hj56 修复「时间框一直显示」（用户截图反馈）

截图居中大黑框「33:26 / 52:44」判断为站点播放器自己的 scrub HUD（脚本 toast 在 top:10% 小字、seek-msg 只显 ±秒数），根因是手势拦截吞掉松手事件（touchend/pointerup/click 被 stopPropagation），站点收不到松手、HUD 不隐藏。

1. **放行真实松手事件**：`blockGestureUntil` 只拦 click/dblclick 重复触发，不再拦 touchend/touchcancel/pointerup/pointercancel；全屏拦截只拦 pointerdown；单击 touchend 不再吞（站点先处理，380ms unchanged 检查防双切）；tapGuard 只拦脚本 UI 层内 click，视频面 click 放行；双击 seek 后 click 不再因 activeSeekSide 被拦。
2. **脚本浮层兜底隐藏**：toast/seek-msg/rate-hud 记录显示时间戳，1 秒定时器 + 5 秒看门狗强制隐藏超时浮层（toast >2s、seek-msg >1.5s、rate-hud 非触摸 >1.5s）；onEnd/touchcancel 一律隐藏 seek marker，toast 定时器丢失时重新武装。
3. **站点 HUD 兜底清理**：手势结束 1.2s 后无触摸时，在播放器根内找纯「时间 / 时间」文本、位于视频区域内的最深层可见非 gt- 元素，临时 opacity:0 并记录原值，下次 touchstart 恢复；只碰纯时间文本，不碰进度条/控件/弹幕。
4. **折叠按钮重叠修复**：信息模式只显示文本（清残留 svg、CSS 隐藏 svg），宽度 max-content 自适应，span 防站点绝对定位。

---

## 附：hj57 迷你进度条避让站点进度条（用户反馈「两条进度条重叠」）

站点控制栏自带粗红白进度条时，脚本 `gt-mini-progress`（2px 粉红 fill + 白色 buffer）在视频最底部同时显示，形成两条重叠。

1. **保守检测**（`src/07` `syncMiniProgressYield`）：在播放器根内查 `input[type=range]`、`[role=slider]`、`[class*=progress/seek/scrub i]`；候选须位于视频底部区域（中心在视频下 45% 内）、宽 > 视频宽 40%、宽高比 ≥4、高度 1–56px 且不超视频高 25%；自身及祖先链（至播放器根）`display/visibility/opacity` 实际可见——站点靠控制栏容器淡出自动隐藏时能正确判为不可见。排除 `gt-` 元素、音量条（volume/音量/竖向/窄）、弹幕（danmaku/danmu/barrage）。检测不确定默认不隐藏。
2. **隐藏/恢复**：站点条可见时给迷你条加独立类名 `gt-yield-site-bar`（CSS 只压 `opacity:0`，不改 `--gt-pb-display-w/f` 用户设置语义，带原有 0.3s 过渡）；站点控制栏隐藏后移除类名恢复。全屏/伪全屏同一规则；原生直链页（root 为 body）不扫全页、迷你条照常。
3. **检测时机与性能**：`updateUIState`（`wakeUpUI` 经此覆盖）、`timeupdate`、1 秒定时器（暂停时恢复靠它）、5 秒看门狗强制复查；内部 700ms 节流，缓存候选元素引用，断开/失效/已隐藏才重查（候选上限 200）。

---

## 附：hj58 控制栏图标跑到播放器外修复（用户反馈）

最可能原因：UI 层 `inset:0` 铺满播放器根，而根取最外层合格匹配（hj55）常比视频大（下方标题/控制区/留白），图标按根边缘定位落到视频外；其次默认定位小高度下 top 溢出、展开列不压缩、保存位置比例未钳制、resize 只同步悬浮栏不重排、缩放变量无封顶。

1. **UI 层几何同步 video 矩形**（`src/05` `syncUiLayerGeometry`，`applyFixedScale` 调用）：按 video 相对父容器（根/shadow host，含 transform 缩放比换算）的 offset+尺寸定位；原生直链用 fixed 同步视口内矩形；缩放手势中保留上次几何。几何签名缓存避免重复写样式。CSS 兜底：UI 层 `overflow:hidden` + max 宽高裁剪。
2. **按钮最终钳制**（`src/10` `clampUiButtons`，`layoutColumns` 末尾）：所有 UI 层内可见按钮越界即收回层内（留 2px 边距）；展开列高度不足时压缩步距而非溢出底部，AB/ABC 横向 offset 钳制；`updateUIState` 先重算几何/缩放再布局。
3. **保存位置钳制**（`src/07`）：`gt_btn_pos_sites` 比例读时钳 [0,1] 防 NaN，像素再钳；窄屏半区放不下时以不越层为准；拖动中 transform 钳制、保存比例钳制。toggle 宽度上限改 `min(40vw, 100%-8px)`，信息文本截断（hj56 max-content 溢出修复）。
4. **悬浮栏钳制**（`src/06`）：max-width 视口内，左右/上下钳制不跑出屏幕；resize/visualViewport resize 后 120ms 重算全部 UI 几何与列布局。
5. **缩放封顶**：`getDeviceScale` 结果钳 [0.5, 2.0]，桌面模式/异常 logicalW 不再放大溢出；看门狗周期同步几何（站点改布局不触发 resize 时兜底）。站点根样式副作用未新增：position:relative 仅 static 时（绝对定位必需，不改变尺寸/overflow），transform 只作用 video 本身。
