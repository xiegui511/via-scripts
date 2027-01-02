    const VIP_SELECTORS = '.mgp_container, .playerFlvContainer, .video-js, .vjs-custom-skin, .player-container, .art-video-player, .xgplayer, .tcplayer, .prism-player, .mui-player, [data-testid="videoComponent"], [data-testid="video-container"], [data-testid="player-root"], .player-wrapper, .one-video-player_display-w, .one-video-player, vk-video-player, [aria-label="Видео плеер"], [aria-label="Video Player"], .plyr, #html5video, #movie_player, .html5-video-player, .bpx-player-container, .dplayer, .artplayer-app, .MacPlayer, .ckplayer, #playleft, iframe';
    const FS_BTN_SELECTORS = '.art-icon-fullscreenOn, .art-control-fullscreen, .dplayer-full-icon, .plyr__control[data-plyr="fullscreen"], .vjs-fullscreen-control, .xgplayer-fullscreen, .tcplayer-fullscreen-btn, .prism-fullscreen-btn, [aria-label*="全屏"], [title*="全屏"], .fullscreen-btn, .bilibili-player-video-btn-fullscreen, [data-testid="btn-fullscreen"], [aria-label="На весь экран"], .fullscreen_toggle_button, [data-testid="fullscreen-toggle-button"], .mgp_fullscreen, .mgp_expand, .ytp-fullscreen-button, .mVideoPlay-fullscreen';
    
    const IGNORE_TOUCH_SELECTORS = '.tx-fab, .tx-fab-panel, .tx-dl-box, #gt-settings-overlay, .gt-panel, .gt-scroll-area, .gt-btn-base, .gt-float-bar, button, [role="button"], [role="slider"], .ytp-chrome-bottom, .ytp-chrome-top, .ytp-button, .dplayer-controller, .dplayer-bar-wrap, .vjs-control-bar, .vjs-big-play-button, .art-bottom, .art-controls, .art-state, .bpx-player-control-wrap, .bpx-player-state-wrap, .plyr__controls, .plyr__control, .xgplayer-controls, .xgplayer-start, .tcplayer-controls, .prism-controlbar, .mui-player-controls, .wrapper-bottom, [data-testid="player_controls"], [data-testid="progress_bar"], [data-testid="volume-slider"], input[type="range"], .buttons-bar, .progress-bar-container, .controls_layer_1, .layout_top, .layout_bottom, .mgp_controls, .mgp_controlBar, [class*="control-bar"], [class*="controlBar"], [class*="controls-bar"], [class*="player-control"], [class*="play-btn"], [class*="pause-btn"]';

    // 步进配置数值校验：这些值会拼进按钮 innerHTML，存储被污染时回退默认而非原样插入
    const asSeekSec = (v) => { const n = Number(v); return (Number.isFinite(n) && n > 0) ? n : 10; };
    const asFps = (v) => { const n = Number(v); return (Number.isFinite(n) && n > 0) ? n : 30; };
    let seekSec = asSeekSec(GM_getValue('gt_seek_sec', 10));
    let seekMode = GM_getValue('gt_seek_mode', 'sec') === 'frame' ? 'frame' : 'sec';
    let fpsMode = asFps(GM_getValue('gt_fps', 30));
    
    // --- 全局手势状态收敛（B8）：原 49 个闭包级 let 收敛为单一 GestureSession 对象 GS，
    // 字段名与初值/重置语义不变，引用一律 GS.<字段>；seekSec/seekMode/fpsMode 是持久化配置而非
    // 会话状态，仍独立保留。归组：目标/触摸、初始快照、点按/长按、累积 seek、捏合、
    // 倍速锁定/节流、守卫/强制状态、模拟全屏/方向锁、视觉 rAF 合并 ---
    const GS = {
        // 目标与当前触摸
        targetV: undefined, targetP: undefined, isTouch: false, action: null, startX: undefined, startY: undefined,
        // 手势开始时的初始快照与横滑虚拟时间
        initVol: undefined, initTime: undefined, initRate: undefined, initBri: 1.0, virtualTime: null, lastThrottledTime: 0,
        // 点按/长按序列
        lpTimer: null, lastTapTime: 0, tapCount: 0, singleTapTimer: null, wasPlayingBeforeSequence: false,
        tapGuardUntil: 0, tapGuardRoot: null, lastPtrDownAt: 0, lastPtrDownX: 0, lastPtrDownY: 0, tapPauseCooldownUntil: 0,
        // 双击累积 seek
        activeSeekSide: null, seekAccumulator: 0, seekSessionTimer: null,
        // 双指捏合
        initPinchDist: 0, initScale: 1.0, initPanX: 0, initPanY: 0, initSpeed: 1.0, initCenterX: 0, initCenterY: 0, originDx: 0, originDy: 0,
        // 倍速锁定与节流写
        isRateLocked: false, rateLockedVal: 1.0, pendingRate: null, lastRateUpdateTime: 0,
        // 手势屏蔽与播放状态强制
        blockGestureUntil: 0, enforceStateUntil: 0, enforceTarget: null,
        // 模拟全屏与方向锁
        activeSimFs: null, pseudoFs: null, savedScrollPos: null, orientationLockedByUs: false, orientationLockViaTop: false,
        // 视觉更新 rAF 合并
        _gestureRaf: 0, _gesturePending: null
    };

    // --- 生命周期管理（阶段3）：注册表 + 统一销毁 ---
    // 用 Set 而非 WeakMap：需要遍历做断开回收；销毁时从集合移除，不长期强引用已移除的视频
    const gtVideoRegistry = new Set();
    let gtAmbientActiveCount = 0;
    const setAmbientActive = (v, on) => {
        if (!v || !!v.gtAmbientOn === !!on) return;
        v.gtAmbientOn = !!on;
        gtAmbientActiveCount = Math.max(0, gtAmbientActiveCount + (on ? 1 : -1));
        document.documentElement.classList.toggle('gt-ambient-active', gtAmbientActiveCount > 0);
    };
    const destroyVideo = (video) => {
        if (!video) return;
        gtVideoRegistry.delete(video);
        try { if (video.currentTime > 2) saveProgress(video, true); } catch (e) {}
        if (video.gtAmbientLoop) { cancelAnimationFrame(video.gtAmbientLoop); video.gtAmbientLoop = null; }
        setAmbientActive(video, false);
        if (video.gtAmbientTimer) { clearTimeout(video.gtAmbientTimer); video.gtAmbientTimer = null; }
        if (video._gtDefenseCleanup) { try { video._gtDefenseCleanup(); } catch (e) {} }
        if (video.gtDefenseTimer) { clearInterval(video.gtDefenseTimer); video.gtDefenseTimer = null; }
        delete video._gtResumeAttemptKey;
        if (video.gtUITimer) { clearTimeout(video.gtUITimer); video.gtUITimer = null; }
        if (video.gtFloatBar) video.gtFloatBar.remove();
        if (video.gtUI) video.gtUI.remove();
        if (video.gtAmbient) video.gtAmbient.remove();
        // AudioContext 只 suspend 不 close：createMediaElementSource 对同一元素不可逆，
        // 元素被框架搬移/复用后 close 会让它永久无声；suspend 释放渲染且之后可 resume
        if (video.gtAudioCtx && video.gtAudioCtx.state === 'running') { try { video.gtAudioCtx.suspend(); } catch (e) {} }
        const oldRoot = video.gtRoot;
        clearVideoGestureStyles(video, oldRoot); // 销毁时还原站点原内联样式，不把手势样式留在被复用的元素上
        restoreBrightnessBase(video);
        ['gtRefs', 'gtUI', 'gtRoot', 'gtFloatBar', 'gtAmbient', 'gtAmbientCtx', 'gtAmbientDraw', 'gtState'].forEach(k => { try { delete video[k]; } catch (e) { video[k] = null; } });
        // 只清初始化标记，元素重新插入时能重建 UI；gtCoreBound/gtResumeBound/gtAmbientBound/gtAudioInit 保留，
        // 核心监听只绑一次，元素复用时不重复绑定
        delete video.dataset.gtCoreInit;
        delete video.dataset.gtSetupDone;
        delete video.dataset.gtIsPreview;
        if (GS.targetV === video) { GS.targetV = null; GS.targetP = null; GS.isTouch = false; GS.action = null; }
        if (GS.tapGuardRoot && (GS.tapGuardRoot === video || GS.tapGuardRoot === oldRoot)) GS.tapGuardRoot = null;
    };
    const cleanupDisconnectedVideos = () => {
        gtVideoRegistry.forEach(v => { if (!v.isConnected) destroyVideo(v); });
    };

    // 历史键新格式用 '|' 分隔 route/fp/duration 三段，宽松匹配时带分隔符做精确分段匹配，
    // 避免旧格式 startsWith(looseKey) 让 fp 为前缀的另一个视频误命中；legacy=true 生成旧格式键供读时兼容/迁移
