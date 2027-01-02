    let _fsCleanupTimer = null;
    const startFullscreenCleanupTimer = () => {
        if (_fsCleanupTimer) return;
        _fsCleanupTimer = setInterval(() => {
            if (document.hidden) return; // 页面不可见时不空转
            if (getFullscreenEl()) return;
            document.querySelectorAll('.gt-fullscreen-active').forEach(el => { if (el !== GS.activeSimFs && el !== (GS.pseudoFs && GS.pseudoFs.container)) el.classList.remove('gt-fullscreen-active'); });
        }, 1000);
    };

    const onPointerIntercept = (e) => {
        // 常驻拦截器的极廉价早退（hj55）：页面无任何 video 且不在手势/屏蔽期时直接放行，
        // 不跑排除区选择器匹配；Shadow 内视频靠 composedPath 命中判断
        if (!GS.isTouch && !GS.action && Date.now() >= GS.blockGestureUntil && !nativeVideoEl
            && document.getElementsByTagName('video').length === 0
            && !(typeof e.composedPath === 'function' && e.composedPath().some(el => el && el.tagName === 'VIDEO'))) return;
        const isEx = isExcludedZone(e);
        if (isEx) { GS.enforceStateUntil = 0; GS.enforceTarget = null; }
        // 同一事件只 identify 一次并复用（identify 含 elementsFromPoint/矩形兜底，重复算很贵；其 gtRoot 赋值副作用幂等）
        let _hitVideo, _hitComputed = false;
        const getHitVideo = () => { if (!_hitComputed) { _hitComputed = true; const nv = (nativeVideoEl && nativeVideoEl.isConnected) ? nativeVideoEl : null; const h = nv ? null : identify(e); _hitVideo = nv || (h && h.video); } return _hitVideo; };

        if (e.type === 'pointermove' && GS.isTouch && GS.action) {
            if (GS.action !== 'scroll') {
                if (e.cancelable) e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
            }
            return;
        }

        if (e.type === 'dblclick' && !isEx && getHitVideo()) {
            e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
            return;
        }

        if (e.type === 'pointerdown' && !isEx) {
            const nowP = Date.now();
            const px = e.clientX || 0, py = e.clientY || 0;
            const isSecondTap = (nowP - GS.lastPtrDownAt < 350) && (Math.abs(px - GS.lastPtrDownX) < 80) && (Math.abs(py - GS.lastPtrDownY) < 80);
            GS.lastPtrDownAt = nowP; GS.lastPtrDownX = px; GS.lastPtrDownY = py;
            if (isSecondTap) {
                const hv = getHitVideo();
                if (hv && !isControlsZone(e)) { e.stopPropagation(); e.stopImmediatePropagation(); return; }
            }
        }
        if (e.type === 'pointerdown' && !isEx) {
            const hitFs = getHitVideo();
            if (hitFs && isVideoFullscreen(hitFs) && !isControlsZone(e)) {
                // 全屏下视频表面的 pointerdown 拦掉（不 preventDefault），避免站点/原生控件重复切换暂停。
                // hj56：pointerup/pointercancel 一律放行——站点 scrub HUD 靠松手事件隐藏，吞掉会常显。
                e.stopPropagation(); e.stopImmediatePropagation();
                return;
            }
        }
        // hj56：blockGestureUntil 只拦 click/dblclick 的重复触发，不拦 pointerup/pointercancel/touchend 的站点收尾
        if ((e.type === 'click' || e.type === 'dblclick') && Date.now() < GS.blockGestureUntil) {
            if (!isEx) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); }
        } else if (e.type === 'click') {
            // hj56：tapGuard 只拦落在脚本 UI 层内的 click；视频面 click 放行给站点（隐藏 HUD/点按切换），
            // 单击补切有 380ms unchanged 检查防双切，不靠吞 click
            if (!isEx && !isControlsZone(e) && Date.now() < GS.tapGuardUntil && e.target && e.target.closest && e.target.closest('.gt-ui-layer, .gt-float-bar')) {
                e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
                return;
            }
            const isL = GS.targetV && GS.targetV.gtState && GS.targetV.gtState.isScreenLocked && !isEx && ((!!getFS()) || (GS.targetP && (e.composedPath().includes(GS.targetP) || GS.targetP.contains(e.target))));
            if (isL) { e.stopPropagation(); e.stopImmediatePropagation(); e.preventDefault(); if (GS.targetP && GS.targetV) wakeUpUI(GS.targetP, GS.targetV); } // hj56：activeSeekSide 不再拦 click，站点 HUD 需要 click/松手收尾
        }
    };

    // 按需激活：首个视频出现时才注册全局 touch/pointer/click/dblclick 拦截器与常驻定时器，幂等。
    // 触发路径：boot 初始扫描发现已有视频、MutationObserver 发现 video（含 Shadow 深查）、
    // 文档级 play/loadedmetadata 捕获、DOMContentLoaded/回前台补扫描。视频已存在但未 play 时
    // 由初始扫描/observer 覆盖，触摸可用；菜单命令与引导层常驻，无视频时打开设置/复制菜单不依赖激活。
    const activateGestureLayer = () => {
        if (gtActivated) return false;
        gtActivated = true; // 先置位防重入；注册失败由 boot 的看门狗/重复扫描再试（下方 catch 复位）
        const pOpt = { passive: false, capture: true };
        document.addEventListener('touchstart', onStart, pOpt); document.addEventListener('touchmove', onMove, pOpt); document.addEventListener('touchend', onEnd, pOpt); document.addEventListener('touchcancel', onEnd, pOpt);
        ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click', 'dblclick'].forEach(evt => {
            document.addEventListener(evt, onPointerIntercept, { capture: true, passive: false });
        });
        try {
            startToggleTextTimer();
            startFullscreenCleanupTimer();
            startScanSafetyNet();
        } catch (e) { gtWarn('activate timers', e); }
        return true;
    };

    // 集中启动顺序：引导层先行（observer+play 捕获），再初始扫描（已有视频立即激活+初始化，
    // native 判定在此/DOMContentLoaded 时执行而非 document-start 顶层），无视频则保持廉价引导状态
    const boot = () => {
        // hj55 稳定性：每步独立 try，任一步异常不中断后续初始化；拦截器常驻注册（回退按需激活），
        // DOMContentLoaded 后数秒内多次扫描，覆盖延迟注入/框架水合晚到视频；看门狗安全网常驻
        const step = (name, fn) => { try { fn(); } catch (e) { gtWarn('boot ' + name, e); } };
        step('guide', startGuideLayer);
        step('activate', activateGestureLayer);
        step('safety-net', startScanSafetyNet);
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => { scanAndInitCore(); [500, 1500, 3000, 6000].forEach(ms => setTimeout(scanAndInitCore, ms)); }, { once: true });
        } else {
            [500, 1500, 3000, 6000].forEach(ms => setTimeout(scanAndInitCore, ms));
        }
        document.addEventListener('visibilitychange', () => { if (!document.hidden) scanAndInitCore(); });
        step('initial-scan', scanAndInitCore);
    };
    boot();

})();
