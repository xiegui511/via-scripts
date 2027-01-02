    const setupNativeVideo = (video) => {
        if (!video || !document.body) return;
        video.dataset.gtIsNaked = 'false';
        video.gtRoot = document.body;
        applyResidentTouchStyles(video, null);
        // touch-action/overscroll 不再常驻（B11），onStart 手势开始时才加、结束且无缩放时移除还原
        if (!video.gtUI) video.gtUI = buildUI(document.body, video);
        initVideoCore(video);
    };
    const scanAndInitCore = () => {
        // hj55：不再因 document.hidden 跳过扫描——后台预渲染/切回前台时序下曾漏初始化；
        // 扫描本身廉价，异常隔离不中断看门狗
        try {
            refreshNativeVideoEl();
            const vids = Array.from(document.getElementsByTagName('video'));
            activateGestureLayer();
            if (nativeVideoEl) setupNativeVideo(nativeVideoEl);
            vids.filter(v => !v.dataset.gtCoreInit).forEach(v => { try { initVideoCore(v); } catch (e) { gtWarn('initVideoCore scan', e); } });
        } catch (e) { gtWarn('scanAndInitCore', e); }
    };
    // 自愈看门狗（hj55）：安全网周期检查已注册视频，UI/悬浮栏被站点移除、状态丢失时重建，
    // destroy 后仍在页面的视频重新初始化；每视频独立 try，单个异常不连累其余
    const gtWatchdog = () => {
        try { hideStaleOverlays(); } catch (e) { gtWarn('watchdog overlays', e); } // hj56 浮层兜底隐藏
        try { cleanupDisconnectedVideos(); } catch (e) { gtWarn('watchdog cleanup', e); }
        scanAndInitCore();
        gtVideoRegistry.forEach(v => {
            try {
                if (!v.isConnected) return;
                if (!v.gtState) v.gtState = createVideoState();
                if (!v.gtState.abLoop) v.gtState.abLoop = { state: 0, a: -1, b: -1 };
                if (!v.gtFloatBar || !v.gtFloatBar.isConnected) {
                    const fBar = document.createElement('div'); fBar.className = 'gt-float-bar';
                    (document.body || document.documentElement).appendChild(fBar); v.gtFloatBar = fBar;
                }
                if (v.dataset.gtIsPreview === 'true') return;
                if (!v.gtUI || !v.gtUI.isConnected) {
                    if (v.gtUI) v.gtUI = null;
                    if (nativeVideoEl === v) setupNativeVideo(v);
                    else if (v.gtRoot && v.gtRoot.isConnected) checkAndBuildUI(v.gtRoot, v);
                    else { delete v.dataset.gtSetupDone; setupPlayer(v); }
                }
                if (!v.dataset.gtCoreInit) initVideoCore(v);
                applyResidentTouchStyles(v, v.gtRoot);
                if (v.gtUI) { syncMiniProgressYield(v, true); applyFixedScale(v.gtRoot, v, v.gtUI, nativeVideoEl === v); } // hj57 迷你条避让 + hj58 几何同步（站点改布局不触发 resize 时兜底）
            } catch (e) { gtWarn('watchdog heal', e); }
        });
    };

    // MutationObserver 只在 DOM 增删含 video 时 debounce 250ms 后扫描/回收；
    // 框架搬移节点（remove+insert）时视频在 debounce 内已重新连接，cleanup 的 isConnected 检查不会误销毁。
    // 发现视频时先同步激活拦截器（不等 debounce），避免视频刚插入就被触摸时漏手势。
    let gtDomScanTimer = null;
    const gtPendingDeepVideos = new Set(); // Shadow DOM 内视频：普通扫描查不到，observer 发现后单独 init
    const scheduleDomScan = () => {
        if (gtDomScanTimer) return;
        gtDomScanTimer = setTimeout(() => {
            gtDomScanTimer = null;
            cleanupDisconnectedVideos();
            scanAndInitCore();
            gtPendingDeepVideos.forEach(v => { if (v.isConnected && !v.dataset.gtCoreInit) initVideoCore(v); });
            gtPendingDeepVideos.clear();
        }, 250);
    };
    const nodeHasVideo = (node) => {
        if (!node || node.nodeType !== 1) return false;
        const cls = node.classList;
        if (cls && (cls.contains('gt-ui-layer') || cls.contains('gt-float-bar') || cls.contains('gt-ambient-canvas'))) return false; // 忽略自己注入的节点，避免自触发
        if (node.tagName === 'VIDEO') return true;
        return !!(node.getElementsByTagName && node.getElementsByTagName('video').length);
    };
    // Shadow DOM 内视频 observer 看不到内部变化，但宿主插入时可深查一次（限规模防大子树遍历）；
    // 之后才往已有 shadow 里塞视频的情况靠 play/loadedmetadata 捕获（composedPath）激活兜底，
    // 故未激活时不再保留扫描安全网定时器（原安全网只扫 light DOM，对 shadow 本就无效）
    const nodeDeepVideo = (node) => {
        if (!node || node.nodeType !== 1) return null;
        const cls = node.classList;
        if (cls && (cls.contains('gt-ui-layer') || cls.contains('gt-float-bar') || cls.contains('gt-ambient-canvas'))) return null; // 忽略自己注入的节点
        if (node.id === 'gt-settings-overlay' || node.id === 'gt-toast-global') return null;
        if (node.tagName === 'VIDEO') return node;
        const light = node.getElementsByTagName ? node.getElementsByTagName('video')[0] : null;
        if (light) return light;
        if (!node.shadowRoot && !(node.querySelector && node.querySelector('*'))) return null;
        if (node.getElementsByTagName && node.getElementsByTagName('*').length > 500) return null;
        return findDeepVid(node);
    };
    let observerOk = false;
    const startDomObserver = () => {
        if (!window.MutationObserver || !document.documentElement) return false;
        try {
            new MutationObserver((mutations) => {
                for (const m of mutations) {
                    for (const n of m.addedNodes) {
                        const deep = nodeDeepVideo(n);
                        if (deep) { activateGestureLayer(); if (!document.contains(deep)) gtPendingDeepVideos.add(deep); scheduleDomScan(); return; }
                    }
                    if (gtActivated) for (const n of m.removedNodes) if (nodeHasVideo(n)) { scheduleDomScan(); return; }
                }
            }).observe(document.documentElement, { childList: true, subtree: true });
            return true;
        } catch (e) { gtWarn('activation observer', e); return false; }
    };
    // 扫描安全网只在激活后启动（observer 漏检时兜底回收+扫描）；observer 不可用时 boot 里例外提前启动，
    // 否则暂停状态插入的视频无从发现（保持原 1.5 秒轮询行为，仅限该环境）
    let _scanSafetyTimer = null;
    const startScanSafetyNet = () => {
        if (_scanSafetyTimer) return;
        _scanSafetyTimer = setInterval(gtWatchdog, observerOk ? 5000 : 1500);
    };
    let _guideStarted = false;
    const startGuideLayer = () => {
        if (_guideStarted) return;
        _guideStarted = true;
        observerOk = startDomObserver();
        if (!observerOk && document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => { observerOk = startDomObserver(); scanAndInitCore(); }, { once: true });
            observerOk = true; // 已安排启动，安全网用低频即可
        }
        // 文档级 play/loadedmetadata 捕获：视频已存在但未触发 observer 时、以及 Shadow DOM 内视频开始播放时激活+初始化
        ['play', 'loadedmetadata'].forEach(evt => {
            document.addEventListener(evt, (e) => {
                let v = (e.target && e.target.tagName === 'VIDEO') ? e.target : null;
                if (!v && typeof e.composedPath === 'function') v = e.composedPath().find(el => el && el.tagName === 'VIDEO') || null;
                if (!v) return;
                activateGestureLayer();
                refreshNativeVideoEl();
                if (nativeVideoEl === v) setupNativeVideo(v); else initVideoCore(v);
            }, { capture: true, passive: true });
        });
    };

    const setupPlayer = (video) => {
        if (!video) return false;
        if (nativeVideoEl === video) { setupNativeVideo(video); return true; } // 原生直链走 body 根，不做普通包装
        applyBufferSetting(); // 首次触摸时 Hls 必已加载，补应用缓冲设置（幂等）

        if (isPreviewVideo(video)) {
            video.dataset.gtIsPreview = 'true';
            return false; // 不再永久标记 gtSetupDone，预览转正式时能正常走完整初始化
        }
        const wasPreview = video.dataset.gtIsPreview === 'true';
        video.dataset.gtIsPreview = 'false';

        let root = getValidPlayerRoot(video);
        if (!root || root === document.body || root === document.documentElement) return false;

        ensureViewportLock(); // 已确认是真实播放器（非预览），按需锁定 viewport，幂等只执行一次
        applyResidentTouchStyles(video, root); // hj55：touch-action 常驻，滑动不被浏览器滚动接管
        // 视频样式副作用收敛（B11）：touch-action/overscroll/transition/will-change 不在此常驻，
        // 由 onStart 在手势开始时加、onEnd 无缩放时移除；缩放状态下保留（transform 持久需要）

        const isNaked = isNakedForumVideo(video);
        video.dataset.gtIsNaked = isNaked ? 'true' : 'false';

        if (isNaked && video.parentNode && !video.parentNode.classList.contains('gt-video-wrapper')) {
            const wrapper = document.createElement('div');
            wrapper.className = 'gt-video-wrapper';
            
            const cStyle = window.getComputedStyle(video);
            wrapper.style.position = 'relative';
            wrapper.style.display = (cStyle.display === 'inline' || cStyle.display === 'inline-block') ? 'inline-block' : 'block';
            
            let w = video.style.width || video.getAttribute('width') || cStyle.width;
            let h = video.style.height || video.getAttribute('height') || cStyle.height;
            wrapper.style.width = (!w || w === 'auto' || w === '0px') ? '100%' : w;
            wrapper.style.height = (!h || h === 'auto' || h === '0px') ? '100%' : h;
            wrapper.style.margin = cStyle.margin;
            
            wrapper.style.background = '#000';
            
            video.parentNode.insertBefore(wrapper, video);
            wrapper.appendChild(video);
            
            video.style.margin = '0';
            video.style.width = '100%';
            video.style.height = '100%';
            if (!video.style.objectFit) video.style.objectFit = 'contain';
            
            root = wrapper;
            video.setAttribute('controlslist', 'nofullscreen');
        }

        if (wasPreview) delete video.dataset.gtCoreInit; // 预览期跳过了续播/音量逻辑，转正式后重跑 initVideoCore（监听有防重复标记）
        if (!video.dataset.gtSetupDone || video.gtRoot !== root) {
            video.dataset.gtSetupDone = 'true';
            video.gtRoot = root; 
            initVideoCore(video); 
        }

        checkAndBuildUI(root, video);
        return true;
    };

