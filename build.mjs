// 无依赖构建脚本：按清单顺序拼装 src/ 有序片段，生成单文件 userscript 产物。
// 用法：node build.mjs          构建 hj-gesture-merged.user.js
//       node build.mjs --check  只校验产物与 src 拼装一致（不写文件），不一致退出码 1
// 模块为有序片段（非 ES import），共享同一 IIFE 作用域；改代码请改 src/，不要直接改产物。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = dirname(fileURLToPath(import.meta.url));

// 模块清单（顺序即拼装顺序，职责见 README.md）
const MODULES = [
  '00-meta.js',               // userscript 元数据头
  '01-boot-config.js',        // IIFE 入口、调试开关、viewport 锁定、TrustedTypes、CFG、互补色
  '02-i18n-utils.js',         // 五语言字典、formatTime、全屏判断、状态工厂、样式副作用/亮度助手
  '03-site-adapters-state.js',// 站点选择器表、步进配置、GestureSession(GS)、视频注册表/销毁
  '04-settings-store.js',     // 续播历史、配置缓存与站点级 getter/setter、配置刷新、GM 值变化监听
  '05-video-identify.js',     // 原生页判定、预览判定、缩放、跨 frame 消息、命中/播放器根识别
  '06-fullscreen.js',         // 伪全屏、悬浮栏定位、全屏同步、方向锁、原生全屏切换
  '07-feedback-ui.js',        // 节点引用缓存、Toast/倍速 HUD、折叠列、广告拦截样式
  '08-settings-panel.js',     // 综合设置面板、方向切换
  '09-ui-styles.js',          // 全局 UI 样式表 GT_UI_CSS、SVG 图标
  '10-ui-state-build.js',     // identify、renderIcons/layoutColumns、wake/hide、buildUI
  '11-ambient-core.js',       // 氛围灯、initVideoCore（续播/监听/悬浮栏）
  '12-discovery.js',          // 原生视频、扫描、MutationObserver 引导层、setupPlayer
  '13-gesture-engine.js',     // 累积 seek、onStart/onMove/onEnd 手势状态机
  '14-interceptors-boot.js',  // 全局拦截器、按需激活、boot() 启动
];

const parts = MODULES.map((name) => {
  const p = join(root, 'src', name);
  if (!existsSync(p)) { console.error(`missing module: src/${name}`); process.exit(1); }
  return readFileSync(p, 'utf8');
});
const output = parts.join('');

// 语法校验（只编译不执行）
try { new vm.Script(output, { filename: 'hj-gesture-merged.user.js' }); }
catch (e) { console.error('syntax error in assembled output:', e.message); process.exit(1); }

const outPath = join(root, 'hj-gesture-merged.user.js');
const lines = output.split('\n').length - (output.endsWith('\n') ? 1 : 0);
if (process.argv.includes('--check')) {
  const current = existsSync(outPath) ? readFileSync(outPath, 'utf8') : '';
  if (current !== output) {
    console.error('check failed: hj-gesture-merged.user.js differs from src/ assembly; run: node build.mjs');
    process.exit(1);
  }
  console.log(`check ok: product matches src/ assembly (${lines} lines, ${Buffer.byteLength(output)} bytes)`);
} else {
  writeFileSync(outPath, output);
  console.log(`built hj-gesture-merged.user.js (${lines} lines, ${Buffer.byteLength(output)} bytes) from ${MODULES.length} modules`);
}
