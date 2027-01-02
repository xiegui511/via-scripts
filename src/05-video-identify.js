    const checkNativeMediaPage = () => {
        if (!document.body) return null; const vids = document.querySelectorAll('video');
        if (vids.length === 1 && vids[0].parentNode === document.body) {
            let validSiblings = 0;
            for (let el of document.body.children) {
                const tag = el.tagName.toUpperCase();
                if (tag !== 'SCRIPT' && tag !== 'STYLE' && tag !== 'LINK' && tag !== 'META') { if (el.classList && (el.classList.contains('gt-ui-layer') || el.classList.contains('gt-float-bar'))) continue; if (el.id === 'gt-toast-global' || el.id === 'gt-settings-overlay') continue; validSiblings++; }
            }
            // 收紧判定（hj55）：普通页单视频直挂 body 且有少量兄弟节点时曾被误判为原生直链页，
            // 进而劫持全页触摸。原生直链页特征：name=media，或兄弟<=1 且视频基本铺满视口，
            // 或 URL 路径本身是媒体文件。任一满足才认定。
            const vr = vids[0].getBoundingClientRect();
            const fillsViewport = vr.width >= window.innerWidth * 0.9 && vr.height >= window.innerHeight * 0.7;
            const mediaUrl = /\.(mp4|webm|mov|m4v|mkv|avi|mp3|m4a|ogg|wav)(\?|#|$)/i.test(window.location.pathname + window.location.search);
            if (vids[0].getAttribute('name') === 'media' || mediaUrl || (validSiblings <= 1 && fillsViewport)) return vids[0];
        } return null;
    };
    // 不在顶层判定：document-start 时 document.body 通常为 null，顶层判定恒为 null；
    // 推迟到 boot 初始扫描/DOMContentLoaded/observer 扫描/play 捕获时由 refreshNativeVideoEl 执行，且可随 SPA 换元素更新
    let nativeVideoEl = null;
    const refreshNativeVideoEl = () => {
        if (nativeVideoEl && (!nativeVideoEl.isConnected || nativeVideoEl.parentNode !== document.body)) nativeVideoEl = null;
        const found = checkNativeMediaPage();
        if (found) nativeVideoEl = found;
        // 已确认的原生视频仍挂在 body 下时，即使复查因页面临时多出节点未通过也保留，避免判定抖动
        return nativeVideoEl;
    };

    const isPreviewVideo = (v) => {
        if (!v) return false;
        if (!v.hasAttribute('controls') && (v.loop || v.hasAttribute('loop')) && (v.muted || v.hasAttribute('muted'))) return true;
        if (typeof v.className === 'string' && /(preview|thumb|related|videopv|hover-?play)/i.test(v.className)) return true;
        if (v.closest && v.closest('.singleVideo, [data-label="related_video_container"], .related_video, .videopv, .phimage, .videoThumb, .js-videoPreview, .webm-previewEl')) return true;
        const rect = v.getBoundingClientRect(); if (rect.width > 0 && rect.width < 350) return true;
        let p = v.parentNode, depth = 0;
        while (p && p !== document.body && depth < 10) {
            if (p.tagName === 'A') return true; 
            if (typeof p.className === 'string' && /(hover-?play|preview-?vid|phimage|thumb|card-?video|videopv|singlevideo|related_video)/.test(p.className.toLowerCase())) return true;
            p = p.parentNode; depth++;
        }
        const isSilentAuto = !v.hasAttribute('controls') && (v.muted || v.hasAttribute('muted')) && (v.autoplay || v.hasAttribute('autoplay'));
        if (isSilentAuto && rect.width > 0 && rect.width < 640) return true; return false;
    };

    const getDeviceScale = (containerH, isPreview, isNativeFull = false) => {
        if (isPreview) return 0.5; let logicalW = GM_getValue('gt_logical_w', 0); let innerW = window.innerWidth, screenW = Math.min(window.screen.width, window.screen.height);
        if ('ontouchstart' in window || navigator.maxTouchPoints > 0) { if (logicalW === 0 || Math.abs(logicalW - screenW) > 50) { if (screenW < 600) { logicalW = screenW; GM_setValue('gt_logical_w', logicalW); } else if (logicalW === 0) logicalW = 400; } }
        let scale = 1.0; const isMobileHW = logicalW > 0 && logicalW < 600;
        if (isMobileHW && innerW >= 800) { let fullScale = innerW / logicalW; if (containerH > 0 && !isNativeFull) { let maxAllowedScale = (containerH - 40) / 180; scale = Math.min(fullScale, Math.max(1.0, maxAllowedScale)); } else scale = fullScale; }
        // hj58：缩放封顶，桌面模式/异常 logicalW 时不再把按钮放大到溢出播放器
        return Math.max(0.5, Math.min(2.0, Number.isFinite(scale) ? scale : 1.0));
    };

    // UI 样式为全局静态表（GT_UI_CSS），缩放只改每层 CSS 变量，不再整段重写样式文本
    // --gt-scale=S；--gt-ts/--gt-fs 沿用原 TS/FS 公式（S>1 时分别为 0.75S/0.5S，否则 S/1）
    // hj58：UI 层几何同步到 video 实际矩形。播放器根取最外层合格匹配（hj55），
    // 根常比视频大（下方标题/控制区/留白），UI 层 inset:0 铺满根会让图标落到视频外。
    // 按 video 相对父容器（根或 shadow host）的 offset+尺寸定位；缩放手势中 video
    // rect 被 transform 放大，此时保留上次几何不跟随，避免按钮跟着缩放跑出。
    const syncUiLayerGeometry = (root, video, uiLayer, forceFixed = false) => {
        if (!uiLayer || !video || !video.getBoundingClientRect) return;
        try {
            if (video.gtState && video.gtState.scale > 1.05) return;
            const vr = video.getBoundingClientRect();
            if (!vr || vr.width < 20 || vr.height < 20) return;
            if (forceFixed || nativeVideoEl === video) {
                const sig = `f${Math.round(vr.left)},${Math.round(vr.top)},${Math.round(vr.width)},${Math.round(vr.height)}`;
                if (uiLayer.dataset.gtGeo === sig) return;
                uiLayer.dataset.gtGeo = sig;
                uiLayer.style.setProperty('position', 'fixed', 'important');
                uiLayer.style.setProperty('left', `${Math.round(vr.left)}px`, 'important');
                uiLayer.style.setProperty('top', `${Math.round(vr.top)}px`, 'important');
                uiLayer.style.setProperty('width', `${Math.round(vr.width)}px`, 'important');
                uiLayer.style.setProperty('height', `${Math.round(vr.height)}px`, 'important');
                return;
            }
            const parent = uiLayer.parentNode;
            const host = parent && parent.nodeType === 11 ? parent.host : (parent && parent.getBoundingClientRect ? parent : root);
            if (!host || !host.getBoundingClientRect) return;
            const hr = host.getBoundingClientRect();
            if (!hr || hr.width < 20 || hr.height < 20) return;
            // 父容器可能被站点 transform 缩放：rect 差除以缩放比换回布局像素
            const sx = host.offsetWidth ? hr.width / host.offsetWidth : 1;
            const sy = host.offsetHeight ? hr.height / host.offsetHeight : 1;
            const left = (vr.left - hr.left) / (sx || 1);
            const top = (vr.top - hr.top) / (sy || 1);
            const w = vr.width / (sx || 1);
            const h = vr.height / (sy || 1);
            const sig = `a${Math.round(left)},${Math.round(top)},${Math.round(w)},${Math.round(h)}`;
            if (uiLayer.dataset.gtGeo === sig) return;
            uiLayer.dataset.gtGeo = sig;
            uiLayer.style.setProperty('position', 'absolute', 'important');
            uiLayer.style.setProperty('left', `${Math.round(left)}px`, 'important');
            uiLayer.style.setProperty('top', `${Math.round(top)}px`, 'important');
            uiLayer.style.setProperty('width', `${Math.round(w)}px`, 'important');
            uiLayer.style.setProperty('height', `${Math.round(h)}px`, 'important');
            uiLayer.style.setProperty('right', 'auto', 'important');
            uiLayer.style.setProperty('bottom', 'auto', 'important');
        } catch (e) { gtWarn('syncUiLayerGeometry', e); }
    };

    const applyFixedScale = (root, video, uiLayer, forceFixed = false) => {
        if (!uiLayer) return;
        const containerH = video.clientHeight || (root ? root.clientHeight : 0) || window.innerHeight;
        const S = getDeviceScale(containerH, video.dataset.gtIsPreview === 'true', nativeVideoEl === video);
        uiLayer.style.setProperty('--gt-scale', S);
        uiLayer.style.setProperty('--gt-ts', S > 1.0 ? S * 0.75 : S);
        uiLayer.style.setProperty('--gt-fs', S > 1.0 ? S * 0.5 : 1.0);
        uiLayer.classList.toggle('gt-native-full', nativeVideoEl === video);
        uiLayer.classList.toggle('gt-force-fixed', !!forceFixed);
        syncUiLayerGeometry(root, video, uiLayer, forceFixed);
    };

    // postMessage 只保留瞬时动作：草稿预览（未保存）、方向锁定、强制显示 UI；
    // 已保存配置同步走 GM_addValueChangeListener，仅在不支持时由 broadcastSavedConfig 降级到这里。
    // 跨 frame 消息无法可靠区分来源（broadcastMsg 合法地发给 top 自身，站点 JS 也能伪造），故只做严格的格式/数值校验，
    // 且绝不在消息处理里写 GM 存储：设置面板保存时已自行落盘（saveAndClose 里 setSiteMargin 等），广播只是通知各 frame 刷新样式。
    window.addEventListener('message', (e) => { try {
        const d = e.data;
        if (!d || typeof d !== 'object' || typeof d.type !== 'string' || !d.type.startsWith('gt_')) return;
        // 收到预览/降级同步消息说明别处刚改了配置，失效内存缓存让本 frame 立即读到新值（不等 1 秒 TTL）
        if (d.type === 'gt_col_update' || d.type === 'gt_ambient_update' || d.type === 'gt_xmode_update') invalidateCfgCache();
        if (d.type === 'gt_lock_orientation') { if (['any', 'natural', 'landscape', 'portrait', 'portrait-primary', 'portrait-secondary', 'landscape-primary', 'landscape-secondary'].includes(d.dir) && screen.orientation && screen.orientation.lock) screen.orientation.lock(d.dir).then(() => { GS.orientationLockedByUs = true; }).catch((e) => gtWarn('orientation lock (top)', e)); }
        else if (d.type === 'gt_unlock_orientation') { if (GS.orientationLockedByUs && screen.orientation && screen.orientation.unlock) { try { screen.orientation.unlock(); } catch (err) { gtWarn('orientation unlock (top)', err); } GS.orientationLockedByUs = false; } }
        else if (d.type === 'gt_margin_update') applyMarginCss(d.val);
        else if (d.type === 'gt_xmode_update') applyXModeValue(d.val);
        else if (d.type === 'gt_pb_update') applyPbCss({ color: d.color, opacity: d.opacity, win: d.win, fs: d.fs });
        else if (d.type === 'gt_ambient_update') { if (typeof d.val === 'boolean') refreshAmbientUi(d.val); }
        else if (d.type === 'gt_col_update') {
            // 带 preview 的是设置面板草稿预览（数值严格校验 0-6）；不带的是保存/回滚后的清除信号，改读存储
            if (d.preview && Number.isInteger(d.l) && Number.isInteger(d.r) && d.l >= 0 && d.l <= 6 && d.r >= 0 && d.r <= 6) gtColPreview = { l: d.l, r: d.r };
            else gtColPreview = null;
            refreshAllVideoUi();
        }
        else if (d.type === 'gt_seek_update') { // 仅 GM 监听不支持时的降级同步：从存储重读步进设置，消息本身不携带可信数值
            seekSec = asSeekSec(GM_getValue('gt_seek_sec', 10)); seekMode = GM_getValue('gt_seek_mode', 'sec') === 'frame' ? 'frame' : 'sec'; fpsMode = asFps(GM_getValue('gt_fps', 30)); refreshAllVideoUi();
        }
        else if (d.type === 'gt_force_show_ui') {
            if (d.show === true) {
                let maxArea = 0, targetEl = null;
                document.querySelectorAll('video').forEach(v => { if (v.offsetWidth > 0 && v.offsetHeight > 0) { const area = v.offsetWidth * v.offsetHeight; if (area > maxArea) { maxArea = area; targetEl = v.gtUI; } } });
                document.querySelectorAll('.gt-ui-layer').forEach(el => { if (el === targetEl) el.classList.add('gt-force-show'); else el.classList.remove('gt-force-show'); });
            } else document.querySelectorAll('.gt-ui-layer').forEach(el => el.classList.remove('gt-force-show'));
        }
    } catch (err) { gtWarn('message handler', err); } });

    const findUp = (el, selector) => { while (el && el !== document.body && el !== document.documentElement) { if (el.matches && el.matches(selector)) return el; el = el.parentNode || el.host; } return null; };
    const isExcludedZone = (e) => { const path = (typeof e.composedPath === 'function') ? e.composedPath() : []; if (path.length > 0) { for (let el of path) { if (el.matches && el.matches(IGNORE_TOUCH_SELECTORS)) return true; } return false; } return !!findUp(e.target, IGNORE_TOUCH_SELECTORS); };
    // 全屏判断兜底：Android 原生视频全屏（video.webkitDisplayingFullscreen）时 document.fullscreenElement 可能是 null
    const isVideoFullscreen = (v) => {
        try {
            if (getFS()) return true;
            for (const el of document.querySelectorAll('video')) { if (el.webkitDisplayingFullscreen) return true; }
            if (v) {
                const vw = window.innerWidth, vh = window.innerHeight;
                const cover = (r) => r && r.width >= vw * 0.98 && r.height >= vh * 0.88;
                if (cover(v.getBoundingClientRect())) return true;
                // 站点 CSS 全屏：播放器根节点铺满视口（不再看 fixed 祖先——Flutter 的 flt-glass-pane 平时就是 fixed 全屏，会误判）
                if (v.gtRoot && cover(v.gtRoot.getBoundingClientRect())) return true;
            }
        } catch (e) {}
        return false;
    };
    // 站点播放器控件区（进度条/控制栏）：只认控件元素或播放器底部一条，不再匹配宽泛的 control 祖先类
    const isControlsZone = (e) => {
        try {
            const path = (typeof e.composedPath === 'function') ? e.composedPath() : [];
            for (const el of path) {
                if (el && el.matches && el.matches('[class*="progress"], [class*="slider"], [class*="timeline"], [class*="seek"], [id*="progress"], [data-testid*="progress"], [class*="controls"], [class*="control-bar"], [class*="controlbar"]')) return true;
            }
            const pt = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e;
            if (!pt || pt.clientY === undefined) return false;
            let v = (nativeVideoEl && nativeVideoEl.isConnected) ? nativeVideoEl : null;
            if (!v) { try { const h = identify(e); v = h && h.video; } catch (err) {} }
            if (!v) return false;
            const r = (v.gtRoot || v).getBoundingClientRect();
            if (!r || r.height <= 0) return false;
            const zone = Math.min(56, Math.max(30, r.height * 0.28));
            return pt.clientY >= r.bottom - zone;
        } catch (err) { return false; }
    };

    const getValidPlayerRoot = (video) => {
        // hj55 回退最内层改动：取最外层合格匹配（hj53 行为）。最内层常是纯视频包装层，
        // UI 挂上去按钮错位/被裁剪、双击全屏只全屏包装层丢站点控件，实测易失灵；
        // 合格 = 尺寸 >50 且基本覆盖视频本体（宽高均 >= 视频 85%），避免误选小徽标/缩略容器；
        // VIP 匹配优先于含控件栏的容器匹配（原优先级），同类持续覆盖取最外层；全屏元素覆盖不变。
        let current = video.parentNode || (video.getRootNode && video.getRootNode().host) || video;
        let vipMatch = null, controlsMatch = null, fallbackMatch = null, depth = 0;
        const vRect = video.getBoundingClientRect ? video.getBoundingClientRect() : null;
        while (current && current !== document.body && current !== document.documentElement && depth < 15) {
            if (current.getBoundingClientRect) {
                const rect = current.getBoundingClientRect();
                if (rect.width > 50 && rect.height > 50) {
                    fallbackMatch = current;
                    const coversVideo = !vRect || vRect.width <= 0 || vRect.height <= 0 || (rect.width >= vRect.width * 0.85 && rect.height >= vRect.height * 0.85);
                    if (coversVideo && current.matches && current.matches(VIP_SELECTORS)) vipMatch = current;
                    if (coversVideo && current.querySelector && current.querySelector('.buttons-bar, .vjs-control-bar, .plyr__controls, .dplayer-controller, .art-controls, .bpx-player-control-wrap, .xgplayer-controls, .controls_vod')) controlsMatch = current;
                }
            }
            current = current.parentNode || current.host; depth++;
        }
        const root = vipMatch || controlsMatch || fallbackMatch || video.parentNode || video;
        const fsEl = getFullscreenEl();
        if (fsEl && fsEl !== document.body && fsEl !== document.documentElement) { if (fsEl.contains(video) || fsEl === video) return fsEl; }
        return root;
    };

    const isNakedForumVideo = (video) => {
        if (findUp(video, VIP_SELECTORS.replace(', iframe', ''))) return false;
        let p = video.parentNode; if (!p || p === document.body || p === document.documentElement) return true;
        const className = (p.className || '').toLowerCase(); if (/(bbs|thread|post|article|content|message|text)/.test(className)) return true;
        const pRect = p.getBoundingClientRect(), vRect = video.getBoundingClientRect();
        if (pRect.height - vRect.height > 50 || pRect.width - vRect.width > 50) return true; return false;
    };

    const findDeepVid = (root) => {
        if (!root) return null; let v = root.querySelector ? root.querySelector('video') : null; if (v) return v;
        let els = root.querySelectorAll ? root.querySelectorAll('*') : [];
        for (let el of els) { if (el.shadowRoot) { v = findDeepVid(el.shadowRoot); if (v) return v; } } return null;
    };

    // 原生全屏不可用时的兜底：把播放器容器搬到顶层全屏遮罩里，竖屏/横屏都能铺满，页面内容不残留
    // 逐属性登记原值与我们写入的值：中途异常按登记回滚；退出时只恢复当前值仍等于我们写入值的属性，
    // 站点在伪全屏期间新写的样式不被旧值覆盖（原实现整串 style 覆盖会吞掉站点期间的新样式）
