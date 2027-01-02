    function restorePseudoStyles(saved) {
        for (let i = saved.length - 1; i >= 0; i--) {
            const rec = saved[i];
            for (let j = rec.props.length - 1; j >= 0; j--) {
                const pr = rec.props[j];
                try {
                    if (rec.el.style.getPropertyValue(pr.name) === pr.appliedValue && rec.el.style.getPropertyPriority(pr.name) === pr.appliedPriority) {
                        if (pr.origValue) rec.el.style.setProperty(pr.name, pr.origValue, pr.origPriority);
                        else rec.el.style.removeProperty(pr.name);
                    }
                } catch (e) { gtWarn('pseudo fullscreen restore ' + pr.name, e); }
            }
        }
    }
    function enterPseudoFullscreen(container, video) {
        if (!container || GS.pseudoFs) return;
        const saved = [];
        const hadFsClass = container.classList.contains('gt-fullscreen-active');
        const prevGtRoot = video ? video.gtRoot : null;
        // 写入前先登记该属性原值；同一属性重复写（如 height 100vh→100dvh）只登记首次原值、更新写入值
        const setProp = (el, name, value) => {
            let rec = saved.find(r => r.el === el);
            if (!rec) { rec = { el, props: [] }; saved.push(rec); }
            let pr = rec.props.find(p => p.name === name);
            if (!pr) { pr = { name, origValue: el.style.getPropertyValue(name), origPriority: el.style.getPropertyPriority(name), appliedValue: '', appliedPriority: 'important' }; rec.props.push(pr); }
            el.style.setProperty(name, value, 'important');
            pr.appliedValue = el.style.getPropertyValue(name); // 记录 CSSOM 规范化后的实际值，退出时据此比对
            pr.appliedPriority = el.style.getPropertyPriority(name);
        };
        try {
            // 只改容器/视频链的内联样式，不移动 DOM —— 避免和 Vue 管理的节点、糖心解锁脚本冲突
            container.classList.add('gt-fullscreen-active');
            setProp(container, 'position', 'fixed');
            // inset 简写与 top/left longhand 互相影响恢复比对，改为四边逐个登记（等价于原 inset:0）
            setProp(container, 'top', '0');
            setProp(container, 'right', '0');
            setProp(container, 'bottom', '0');
            setProp(container, 'left', '0');
            setProp(container, 'width', '100vw');
            setProp(container, 'height', '100vh');
            setProp(container, 'height', '100dvh');
            setProp(container, 'max-width', 'none');
            setProp(container, 'max-height', 'none');
            setProp(container, 'margin', '0');
            setProp(container, 'padding', '0');
            setProp(container, 'background', '#000');
            setProp(container, 'overflow', 'hidden');
            setProp(container, 'z-index', '2147483646');
            let el = video ? video.parentElement : null;
            while (el && el !== container) {
                setProp(el, 'width', '100%');
                setProp(el, 'height', '100%');
                setProp(el, 'padding', '0');
                setProp(el, 'margin', '0');
                setProp(el, 'max-width', '100%');
                setProp(el, 'max-height', '100%');
                setProp(el, 'position', 'relative');
                el = el.parentElement;
            }
            if (video) {
                setProp(video, 'position', 'absolute');
                setProp(video, 'top', '0');
                setProp(video, 'right', '0');
                setProp(video, 'bottom', '0');
                setProp(video, 'left', '0');
                setProp(video, 'width', '100%');
                setProp(video, 'height', '100%');
                setProp(video, 'max-width', '100%');
                setProp(video, 'max-height', '100%');
                setProp(video, 'object-fit', 'contain');
                setProp(video, 'background', '#000');
            }
            GS.pseudoFs = { container, saved, hadFsClass, video, prevGtRoot };
            if (video && video.gtUI) { video.gtUI.classList.add('gt-ui-visible'); video.gtRoot = container; }
        } catch (e) {
            gtWarn('pseudo fullscreen enter', e);
            // 异常回滚：撤销已写入的样式与标记类，不留下半个伪全屏
            GS.pseudoFs = null;
            restorePseudoStyles(saved);
            if (!hadFsClass) { try { container.classList.remove('gt-fullscreen-active'); } catch (err) { gtWarn('pseudo fullscreen rollback class', err); } }
            if (video && video.gtRoot === container && prevGtRoot) video.gtRoot = prevGtRoot;
        }
    }
    function exitPseudoFullscreen() {
        if (!GS.pseudoFs) return;
        const { container, saved, hadFsClass, video, prevGtRoot } = GS.pseudoFs;
        GS.pseudoFs = null;
        if (!hadFsClass) { try { container.classList.remove('gt-fullscreen-active'); } catch (e) { gtWarn('pseudo fullscreen exit class', e); } }
        restorePseudoStyles(saved);
        if (video && video.gtRoot === container && prevGtRoot && prevGtRoot.isConnected) video.gtRoot = prevGtRoot;
    }

    // 引擎：悬浮窗动态排版与节点跨界回收
    const updateFloatBarPos = (video) => {
        if (!video || !video.gtFloatBar) return;
        const bar = video.gtFloatBar;
        const activeFloatKeys = getActiveFloatIcons();
        const isFS = !!getFS() || (video.gtRoot && video.gtRoot.classList.contains('gt-fullscreen-active'));
        
        if (isFS || activeFloatKeys.length === 0) {
            bar.style.display = 'none';
            return;
        }

        // 【修复2b】：参照物改为视频外部包裹容器，防止视频 transform 形变时导致胶囊错位乱跑
        const baseEl = (video.gtRoot && video.gtRoot !== document.body && video.gtRoot !== document.documentElement) ? video.gtRoot : video.parentNode || video;
        const rect = baseEl.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) {
            bar.style.display = 'none'; return;
        }

        bar.style.display = 'flex';
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        const barHeight = 34; // 优化胶囊高度占位计算
        const gap = 10; // 与视频的呼吸距
        
        let top = 0;
        if (spaceBelow >= (barHeight + gap)) {
            top = rect.bottom + gap; 
        } else if (spaceAbove >= (barHeight + gap)) {
            top = rect.top - barHeight - gap; 
        } else {
            top = rect.bottom - barHeight - gap; 
        }

        let rightEdge = Math.min(rect.right, window.innerWidth);
        let rightDist = window.innerWidth - rightEdge;
        rightDist = Math.max(0, rightDist) + gap;
        // hj58：悬浮栏钳制在视口内——栏比视频宽/视频贴边时左端不跑出屏幕，上下不越界
        const barW = bar.getBoundingClientRect().width || bar.offsetWidth || 0;
        if (barW > 0) rightDist = Math.min(rightDist, Math.max(8, window.innerWidth - barW - 8));
        rightDist = Math.max(8, rightDist);
        top = Math.max(8, Math.min(top, Math.max(8, window.innerHeight - barHeight - 8)));

        // C13：原 top/right 定位等价换 transform——锚点 top:0/right:0 时 translate(-rightDist, top)
        // 使右边缘距视口右 rightDist、上边缘距视口顶 top，与原 top/right 像素位置一致
        bar.style.transform = `translate(${-rightDist}px, ${top}px)`;
    };

    let isTrackingLayout = false;
    const syncAllFloatBars = () => {
        if (isTrackingLayout) return;
        isTrackingLayout = true;
        requestAnimationFrame(() => {
            document.querySelectorAll('video').forEach(v => {
                if (v.gtFloatBar && v.gtUI && v.gtUI.classList.contains('gt-ui-visible')) {
                    updateFloatBarPos(v);
                }
            });
            isTrackingLayout = false;
        });
    };
    window.addEventListener('scroll', syncAllFloatBars, { passive: true });
    // hj58：resize/方向变化后重算 UI 几何与列布局（此前只同步悬浮栏，按钮停留在旧尺寸位置跑出播放器）
    let _gtResizeTimer = null;
    const onGtResize = () => {
        syncAllFloatBars();
        if (_gtResizeTimer) clearTimeout(_gtResizeTimer);
        _gtResizeTimer = setTimeout(() => {
            document.querySelectorAll('video').forEach(v => {
                if (v.gtUI && v.gtRoot) { try { updateUIState(v.gtRoot, v); } catch (e) { gtWarn('resize relayout', e); } }
            });
        }, 120);
    };
    window.addEventListener('resize', onGtResize, { passive: true });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onGtResize, { passive: true });

    const forceSyncFullscreenUI = (ev) => {
        const isFsChange = !!(ev && ev.type && /fullscreen/i.test(ev.type));
        const sync = () => { try {
            const fsEl = getFullscreenEl();
            if (!fsEl) {
                if (isFsChange) {
                    if (!GS.activeSimFs || !document.contains(GS.activeSimFs)) {
                        GS.activeSimFs = null;
                        document.querySelectorAll('.gt-fullscreen-active').forEach(el => { if (!GS.pseudoFs || el !== GS.pseudoFs.container) el.classList.remove('gt-fullscreen-active'); });
                    }
                    unlockOrientation();
                    restoreScrollAfterFs();
                }
            } else {
                fsEl.classList.add('gt-fullscreen-active');
            }
            document.querySelectorAll('video').forEach(v => {
                if (v.gtUI && v.gtRoot) {
                    const trueRoot = getValidPlayerRoot(v);
                    if (v.gtUI.parentNode !== trueRoot) { trueRoot.appendChild(v.gtUI); v.gtRoot = trueRoot; }
                    if (typeof applyFixedScale === 'function') applyFixedScale(trueRoot, v, v.gtUI, nativeVideoEl === v);
                    updateUIState(trueRoot, v); 
                }
            });
            applyXModeCss();
            syncAllFloatBars();
        } catch (e) { gtWarn('fullscreen sync', e); } };
        // 连续全屏/方向事件只保留最后一组同步，避免多组 150/600ms 定时器排队重复跑
        forceSyncFullscreenUI._timers.forEach(clearTimeout);
        forceSyncFullscreenUI._timers = [setTimeout(sync, 150), setTimeout(sync, 600)];
    };
    forceSyncFullscreenUI._timers = [];
    
    document.addEventListener('fullscreenchange', forceSyncFullscreenUI); document.addEventListener('webkitfullscreenchange', forceSyncFullscreenUI); document.addEventListener('mozfullscreenchange', forceSyncFullscreenUI); document.addEventListener('MSFullscreenChange', forceSyncFullscreenUI); window.addEventListener('orientationchange', forceSyncFullscreenUI);

    // 方向锁只解锁自己锁的：本地 lock 成功才置 GS.orientationLockedByUs；本地失败转顶层窗口锁时置
    // GS.orientationLockViaTop，顶层 frame 收到消息锁成功后置它自己的 GS.orientationLockedByUs，
    // 解锁消息到顶层时也只在它自己锁过的情况下才真正 unlock，不解除站点自己设的方向锁
    const lockOrientation = (dir) => {
        if (!dir) return;
        const lockViaTop = () => { GS.orientationLockViaTop = true; try { window.top.postMessage({ type: 'gt_lock_orientation', dir: dir }, '*'); } catch (err) {} };
        if (screen.orientation && screen.orientation.lock) {
            screen.orientation.lock(dir).then(() => { GS.orientationLockedByUs = true; GS.orientationLockViaTop = false; }).catch((e) => { gtWarn('orientation lock', e); lockViaTop(); });
        } else lockViaTop();
    };
    const unlockOrientation = () => {
        if (!GS.orientationLockedByUs && !GS.orientationLockViaTop) return;
        const viaTop = GS.orientationLockViaTop;
        GS.orientationLockedByUs = false; GS.orientationLockViaTop = false;
        if (!viaTop && screen.orientation && screen.orientation.unlock) { try { screen.orientation.unlock(); } catch (e) { gtWarn('orientation unlock', e); } }
        if (viaTop) { try { window.top.postMessage({ type: 'gt_unlock_orientation' }, '*'); } catch (e) {} }
    };
    const restoreScrollAfterFs = () => {
        const pos = GS.savedScrollPos; GS.savedScrollPos = null;
        if (!pos) return;
        setTimeout(() => { try { window.scrollTo(pos.x, pos.y); } catch (e) {} }, 60);
    };
    const toggleNativeFullscreen = (container, video) => {
        const isFS = !!getFullscreenEl() || container.classList.contains('gt-fullscreen-active');
        const fsBtn = container.querySelector(FS_BTN_SELECTORS);
        if (isFS) {
            if (GS.pseudoFs) { exitPseudoFullscreen(); }
            else if (getFullscreenEl()) {
                // 退出二选一：原生 exitFullscreen 优先，失败/无原生 API 时才点站点全屏按钮，
                // 不再两者同时做（可能与站点状态机互相干扰甚至重新进入）
                const clickSiteBtn = () => { if (fsBtn) { try { fsBtn.click(); } catch(e){} } };
                const exitFn = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
                if (exitFn) {
                    try { const p = exitFn.call(document); if (p && p.catch) p.catch(clickSiteBtn); } catch (e) { clickSiteBtn(); }
                } else clickSiteBtn();
                container.classList.remove('gt-fullscreen-active');
            } else {
                // 无原生全屏元素、只有标记类（站点 CSS 全屏/模拟全屏）：交给站点按钮退出，无按钮才摘标记类
                if (fsBtn) { try { fsBtn.click(); } catch(e){} }
                container.classList.remove('gt-fullscreen-active');
            }
            if (GS.activeSimFs === container) GS.activeSimFs = null;
            unlockOrientation();
            restoreScrollAfterFs();
        } else {
            GS.savedScrollPos = { x: window.scrollX || 0, y: window.scrollY || 0 };
            // 进全屏前清掉捏合缩放，避免放大后的 transform 带进全屏导致画面偏移
            if (video && video.gtState) { video.gtState.scale = 1.0; video.gtState.panX = 0; video.gtState.panY = 0; }
            if (video) { try { video.style.transform = 'none'; } catch (e) {} clearVideoGestureStyles(video, container); } // 缩放已清，手势样式一并移除
            container.classList.add('gt-fullscreen-active');
            const fallbackFs = () => {
                setTimeout(() => {
                    if (getFullscreenEl() || GS.pseudoFs) return;
                    if (video && video.webkitEnterFullscreen) { try { video.webkitEnterFullscreen(); return; } catch (e) { gtWarn('webkit fullscreen fallback', e); } }
                    enterPseudoFullscreen(container, video);
                }, 250);
            };
            const tryReq = (el) => {
                const fn = el && (el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen);
                if (!fn) return Promise.reject(new Error('no fullscreen api'));
                try { const p = fn.call(el); return (p && p.then) ? p : Promise.resolve(); } catch (e) { return Promise.reject(e); }
            };
            // 容器优先全屏（hj55 回退）：全屏 <video> 本身会把 UI 层/站点控件留在全屏外，
            // 手势按钮全失灵；容器失败再退 video，再失败走伪全屏
            tryReq(container).catch(() => tryReq(video)).catch((e) => { gtWarn('native fullscreen request', e); fallbackFs(); });
        }
    };

    // 节点引用缓存：buildUI 时填充 video.gtRefs，热路径优先用缓存；引用断开/缺失时回退 querySelector 并刷新缓存
