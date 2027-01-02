# via-scripts

Via / Tampermonkey userscripts 仓库。

## hj-gesture-merged.user.js（HTML5 视频手势）

单文件产物由 `src/` 下的有序片段拼装生成，`@downloadURL` / `@updateURL` 指向仓库根目录的产物文件，不要改动。

### 开发方式

- 改代码请改 `src/` 里的模块，**不要直接改** `hj-gesture-merged.user.js`（会被下次构建覆盖）。
- 构建：`node build.mjs`（无依赖，只需 Node；构建时自动做语法校验）。
- 校验产物与源码一致：`node build.mjs --check`（不一致退出码为 1，适合提交前检查）。
- 模块是有序片段而非 ES import，全部共享同一个 IIFE 作用域；新增顶层声明时注意顺序依赖（靠前的模块不能引用靠后模块的 `const`，除非在运行时回调里）。

### 模块清单

| 文件 | 职责 |
|---|---|
| `src/00-meta.js` | userscript 元数据头 |
| `src/01-boot-config.js` | IIFE 入口、调试开关、viewport 按需锁定、TrustedTypes、CFG、互补色 |
| `src/02-i18n-utils.js` | 五语言字典、formatTime、全屏判断、状态工厂、样式副作用/亮度助手 |
| `src/03-site-adapters-state.js` | 站点选择器表、步进配置、GestureSession（GS）、视频注册表/统一销毁 |
| `src/04-settings-store.js` | 续播历史、配置缓存与站点级 getter/setter、配置刷新公共层、GM 值变化监听 |
| `src/05-video-identify.js` | 原生页判定、预览判定、缩放、跨 frame 消息、命中/播放器根识别 |
| `src/06-fullscreen.js` | 伪全屏、悬浮栏定位、全屏同步、方向锁、原生全屏切换 |
| `src/07-feedback-ui.js` | 节点引用缓存、Toast/倍速 HUD、折叠列、广告拦截样式 |
| `src/08-settings-panel.js` | 综合设置面板、方向切换 |
| `src/09-ui-styles.js` | 全局 UI 样式表 `GT_UI_CSS`、SVG 图标 |
| `src/10-ui-state-build.js` | identify、renderIcons/layoutColumns、wake/hide、buildUI |
| `src/11-ambient-core.js` | 氛围灯、initVideoCore（续播/监听/悬浮栏） |
| `src/12-discovery.js` | 原生视频、扫描、MutationObserver 引导层、setupPlayer |
| `src/13-gesture-engine.js` | 累积 seek、onStart/onMove/onEnd 手势状态机 |
| `src/14-interceptors-boot.js` | 全局拦截器、按需激活、boot() 启动 |

审查与优化记录见 `REVIEW-hj-gesture-merged.md`。
