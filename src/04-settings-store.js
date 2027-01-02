    const getVideoKey = (v, isStrict = true, legacy = false) => {
        let searchParams = window.location.search.replace(/&?(t|time|start)=[^&]+/ig, ''); if (searchParams === '?') searchParams = ''; 
        let hashParams = window.location.hash.replace(/&?(t|time|start)=[^&]+/ig, ''); if (hashParams === '#') hashParams = '';
        let route = window.location.host + window.location.pathname + searchParams + hashParams;
        let fp = ''; let dataStr = '';
        for (let key in v.dataset) { if (typeof v.dataset[key] === 'string' && !key.startsWith('gt')) dataStr += v.dataset[key]; }
        if (dataStr.length > 5) fp += dataStr;
        if (!fp) { let posterAttr = v.getAttribute('poster'); if (posterAttr && posterAttr.length > 2) fp += posterAttr; }
        if (!fp) { let srcAttr = v.getAttribute('src') || ''; if (srcAttr && !srcAttr.startsWith('blob:')) fp += srcAttr.replace(/(token|auth|sign|expires|timestamp|ts|key|mac)=[^&]+/ig, ''); }
        if (!fp) fp = 'stream_media'; 
        fp = fp.replace(/[^a-zA-Z0-9]/g, '').slice(-30);
        const sep = legacy ? '_' : '|';
        let key = route + sep + fp;
        if (isStrict && v.duration && !isNaN(v.duration) && v.duration !== Infinity) key += sep + Math.floor(v.duration);
        return key;
    };

    const saveProgress = (v, force = false) => {
        if (!v || !Number.isFinite(v.duration) || v.duration <= 5 || v.currentTime < 2) return; // 直播 duration=Infinity/NaN 不存续播进度
        if (v.dataset.gtIsPreview === 'true') return;
        // 播放中落盘节流到 15 秒（整表读写不便宜）；pause/ended/页面隐藏时 force 落盘保证准确
        const nowMs = Date.now();
        if (!force && v._gtLastSaveAt && nowMs - v._gtLastSaveAt < 15000) return;
        v._gtLastSaveAt = nowMs;
        const key = getVideoKey(v, true);
        let history = GM_getValue('gt_video_history', {});
        if (!history || typeof history !== 'object' || Array.isArray(history)) history = {};
        history[key] = { t: Math.floor(v.currentTime), ts: Date.now() };
        delete history[getVideoKey(v, true, true)]; // 新写入用新键，顺手清掉同视频旧格式键，避免新旧记录并存
        const keys = Object.keys(history);
        if (keys.length > 1000) { keys.sort((a, b) => history[b].ts - history[a].ts); let newHistory = {}; for (let i = 0; i < 1000; i++) newHistory[keys[i]] = history[keys[i]]; history = newHistory; }
        GM_setValue('gt_video_history', history);
    };

    // 切后台/锁屏时把所有视频进度强制落盘，避免 15 秒节流窗口内丢进度
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) document.querySelectorAll('video').forEach(v => saveProgress(v, true));
    });


    const broadcastMsg = (msg) => { try { window.top.postMessage(msg, '*'); } catch(e){} try { document.querySelectorAll('iframe').forEach(f => { try { f.contentWindow.postMessage(msg, '*'); } catch(e){} }); } catch(e){} };
    // 已保存配置的跨 frame/跨标签同步走 GM_addValueChangeListener（见下方注册处）；Via 等不支持时
    // gmValueListenerOk 保持 false，broadcastSavedConfig 降级为原 postMessage 广播，不报错。
    // postMessage 只保留草稿预览（未保存）、方向锁定、强制显示 UI 等瞬时动作。
    let gmValueListenerOk = false;
    const broadcastSavedConfig = (msg) => { if (!gmValueListenerOk) broadcastMsg(msg); };

    let _cachedTopHost = null;
    const getTopHost = () => {
        if (_cachedTopHost) return _cachedTopHost;
        try {
            if (window.top === window) return _cachedTopHost = window.location.host;
            if (window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0) return _cachedTopHost = new URL(window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]).host;
            return _cachedTopHost = window.location.host; 
        } catch(e) { return _cachedTopHost = window.location.host; }
    };

    // 高频配置内存缓存（1 秒 TTL）：timeupdate/touchmove/氛围灯 draw/1 秒定时器不再每次读 GM 存储；
    // 跨 frame/跨标签改设置最长 1 秒生效，本 frame 保存/收到同步消息时主动失效立即生效。缓存对象只读，写入路径仍走新鲜 GM_getValue。
    const _cfgCache = new Map();
    const gmCached = (key, def) => {
        const now = Date.now(); const hit = _cfgCache.get(key);
        if (hit && now - hit.at < 1000) return hit.val;
        const val = GM_getValue(key, def); _cfgCache.set(key, { val, at: now }); return val;
    };
    const invalidateCfgCache = () => { _cfgCache.clear(); _gesCacheAt = 0; };
    // 左右列草稿预览状态（B10）：设置面板改列样式时先写这里（+广播给其它 frame）再刷新 toggle 文本/布局，
    // 预览立即正确且不落盘；保存/回滚时清空，改读存储值。null 表示无预览、读 GM 配置。
    let gtColPreview = null;
    const getColStyle = (side) => gtColPreview ? gtColPreview[side] : gmCached(side === 'l' ? 'gt_col_l' : 'gt_col_r', 0);
    const getSiteMargin = () => { const margins = gmCached('gt_ui_margins', {}); return margins[getTopHost()] || 0; };
    const setSiteMargin = (val) => { const margins = GM_getValue('gt_ui_margins', {}); const host = getTopHost(); if (val === 0) delete margins[host]; else margins[host] = val; GM_setValue('gt_ui_margins', margins); _cfgCache.delete('gt_ui_margins'); };
    const getSiteXMode = () => { const modes = gmCached('gt_x_mode_sites', {}); const val = modes[getTopHost()]; if (val === true) return 1; if (val === false || val === undefined) return 0; return parseInt(val) || 0; };
    const setSiteXMode = (val) => { const modes = GM_getValue('gt_x_mode_sites', {}); const host = getTopHost(); if (val === 0) delete modes[host]; else modes[host] = val; GM_setValue('gt_x_mode_sites', modes); _cfgCache.delete('gt_x_mode_sites'); };
    // XMode 判定只此一处（B9）：0=关 1=仅非全屏允许纵滑滚动 2=仅全屏 3=总是；按钮高亮看全屏档是否开
    const isXModeFsOn = (mode) => mode === 2 || mode === 3;
    const xModeAllowsScroll = (mode, isFS) => mode === 3 || (mode === 1 && !isFS) || (mode === 2 && isFS);
    const getSiteAmbient = () => { const modes = gmCached('gt_ambient_sites', {}); return !!modes[getTopHost()]; };
    const setSiteAmbient = (val) => { const modes = GM_getValue('gt_ambient_sites', {}); const host = getTopHost(); if (val) modes[host] = true; else delete modes[host]; GM_setValue('gt_ambient_sites', modes); _cfgCache.delete('gt_ambient_sites'); };
    // touchmove 热路径会频繁调用，500ms 短 TTL 缓存避免每次都读 GM 存储；设置保存时主动失效（见 saveAndClose）
    let _gesCache = null, _gesCacheAt = 0;
    const getActiveGestures = () => {
        const now = Date.now();
        if (_gesCache && now - _gesCacheAt < 500) return _gesCache;
        const def = { tapPause: true, dblSeek: true, dblFs: true, long: true, swpSeek: true, swpVol: true, swpBri: true, pinch: true };
        const sMap = GM_getValue('gt_gestures_sites', {});
        _gesCache = sMap[getTopHost()] ? { ...def, ...sMap[getTopHost()] } : { ...def, ...GM_getValue('gt_gestures_global', def) };
        _gesCacheAt = now;
        return _gesCache;
    };
    
    // --- 悬浮窗控制钩子 ---
    const getActiveFloatIcons = () => { const sMap = gmCached('gt_float_sites', {}); if (sMap[getTopHost()]) return sMap[getTopHost()]; return gmCached('gt_float_global', []); };
    const floatMap = { 'shot': 'gt-shot-btn', 'fit': 'gt-fit-btn', 'pip': 'gt-pip-btn', 'lock': 'gt-lock-btn', 'mode': 'gt-mode-btn', 'copy': 'gt-copy-btn' };

    // --- 配置刷新公共函数：postMessage 预览、GM 值变化监听、设置保存/回滚共用同一份，避免三处各写一遍 ---
    // 其中 refreshAllVideoUi/refreshAmbientUi/refreshConfigKey 会引用后面才定义的 updateUIState/initAmbient 等，
    // 但只在消息/GM 回调/用户操作时调用（IIFE 已执行完），不会在定义期触发；启动期只用 apply*Css 三个。
    const applyMarginCss = (val) => {
        const n = Number(val);
        if (Number.isFinite(n) && document.documentElement) document.documentElement.style.setProperty('--gt-margin-x', Math.max(0, Math.min(45, Math.round(n))) + 'px', 'important');
    };
    const applyXModeValue = (mode) => {
        const m = parseInt(mode); if (!(m >= 0 && m <= 3) || !document.documentElement) return;
        const allow = xModeAllowsScroll(m, isFullscreen());
        document.documentElement.style.setProperty('--gt-touch-action', allow ? 'pan-y' : 'none', 'important');
        document.querySelectorAll('.gt-xmode-btn').forEach(btn => { btn.style.color = isXModeFsOn(m) ? 'var(--gt-pb-color, #FF6699)' : '#ffffff'; });
    };
    const applyXModeCss = () => applyXModeValue(getSiteXMode());
    const applyPbCss = (pb) => {
        if (!pb || !document.documentElement) return;
        if (typeof pb.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(pb.color)) { document.documentElement.style.setProperty('--gt-pb-color', pb.color, 'important'); document.documentElement.style.setProperty('--gt-ab-color', getComplementaryColor(pb.color), 'important'); }
        const opa = Number(pb.opacity); if (Number.isFinite(opa)) document.documentElement.style.setProperty('--gt-pb-opacity', Math.max(0.1, Math.min(1, opa)), 'important');
        if (typeof pb.win === 'boolean') document.documentElement.style.setProperty('--gt-pb-display-w', pb.win ? 'block' : 'none', 'important');
        if (typeof pb.fs === 'boolean') document.documentElement.style.setProperty('--gt-pb-display-f', pb.fs ? 'block' : 'none', 'important');
    };
    // 按存储里的站点优先/全局兜底重算进度条 CSS 变量（启动初始化与 GM 同步共用）
    const applyStoredPbCss = () => {
        const host = getTopHost(); const pbSitesRaw = GM_getValue('gt_pb_sites', {}); const pbSites = (pbSitesRaw && typeof pbSitesRaw === 'object' && !Array.isArray(pbSitesRaw)) ? pbSitesRaw : {}; const pbSpec = (pbSites[host] && typeof pbSites[host] === 'object') ? pbSites[host] : null;
        const colorRaw = pbSpec ? pbSpec.color : GM_getValue('gt_pb_color', CFG.progressBarColor);
        const opacityRaw = Number(pbSpec ? pbSpec.opacity : GM_getValue('gt_pb_opacity', 0.9));
        applyPbCss({
            color: (typeof colorRaw === 'string' && /^#[0-9a-fA-F]{6}$/.test(colorRaw)) ? colorRaw : CFG.progressBarColor,
            opacity: Number.isFinite(opacityRaw) ? Math.max(0.1, Math.min(1, opacityRaw)) : 0.9,
            win: !!GM_getValue('gt_pb_windowed', true), fs: !!GM_getValue('gt_pb_fullscreen', true)
        });
    };
    const refreshAllVideoUi = () => {
        document.querySelectorAll('video').forEach(v => { if (v.gtUI && v.gtRoot) updateUIState(v.gtRoot, v); });
        syncAllFloatBars();
    };
    const refreshAmbientUi = (enabled) => {
        // 氛围灯按需创建：开启时先补建 canvas/监听，再派发 play 唤醒绘制循环；关闭时直接停循环隐藏，不再派发假 play
        document.querySelectorAll('video').forEach(v => {
            if (enabled) { if (!v.gtAmbient) initAmbient(v); if (v.gtAmbient && !v.paused && v.gtAmbientLoop == null && v.dispatchEvent) v.dispatchEvent(new Event('play')); }
            else if (v.gtAmbient) stopAmbientLoop(v);
        });
    };
    // 本 frame 保存/回滚后按存储值整体刷新（幂等）；其它 frame 由 GM 监听走 refreshConfigKey 增量刷新
    const refreshStoredConfigUi = () => {
        invalidateCfgCache();
        applyMarginCss(getSiteMargin()); applyXModeCss(); applyStoredPbCss();
        refreshAmbientUi(getSiteAmbient()); refreshAllVideoUi();
    };
    // 单个配置键变化后的增量刷新（GM 监听回调入口）；全部幂等，重复触发无副作用
    const refreshConfigKey = (key, newValue) => {
        invalidateCfgCache(); // 先失效 gmCached/手势缓存，下面读到的都是新值
        switch (key) {
            case 'gt_ui_margins': applyMarginCss(getSiteMargin()); break;
            case 'gt_x_mode_sites': applyXModeCss(); break;
            case 'gt_ambient_sites': refreshAmbientUi(getSiteAmbient()); break;
            case 'gt_pb_sites': case 'gt_pb_color': case 'gt_pb_opacity': case 'gt_pb_windowed': case 'gt_pb_fullscreen': applyStoredPbCss(); break;
            case 'gt_col_l': case 'gt_col_r': case 'gt_float_sites': case 'gt_float_global': case 'gt_btn_pos_sites': refreshAllVideoUi(); break;
            case 'gt_seek_sec': { const n = Number(newValue); if (Number.isFinite(n) && n > 0) seekSec = n; refreshAllVideoUi(); break; }
            case 'gt_seek_mode': if (newValue === 'sec' || newValue === 'frame') seekMode = newValue; refreshAllVideoUi(); break;
            case 'gt_fps': { const n = Number(newValue); if (Number.isFinite(n) && n > 0) fpsMode = n; refreshAllVideoUi(); break; }
            case 'gt_block_ads': if (gtActivated) { hasInjectedAdblock = true; toggleAdBlockStyles(!!newValue); } break;
            case 'gt_buffer_sec': applyBufferSetting(); break;
            case 'gt_debug': _gtDebug = newValue === true; break;
            // gt_gestures_*/gt_vol_boost/gt_resume_playback/gt_pb_history：缓存已失效，使用处现读新值，无需额外 UI 刷新
            default: break;
        }
    };
    // 监听全部用户配置键；gt_video_history/gt_volume/gt_is_muted/gt_logical_w 是高频运行时状态不监听
    //（续播/音量恢复/缩放都在使用时现读存储，监听只会带来无谓 churn）
    const GT_CONFIG_KEYS = ['gt_ui_margins', 'gt_x_mode_sites', 'gt_ambient_sites', 'gt_gestures_sites', 'gt_gestures_global', 'gt_float_sites', 'gt_float_global', 'gt_pb_sites', 'gt_pb_color', 'gt_pb_opacity', 'gt_pb_windowed', 'gt_pb_fullscreen', 'gt_pb_history', 'gt_col_l', 'gt_col_r', 'gt_btn_pos_sites', 'gt_seek_sec', 'gt_seek_mode', 'gt_fps', 'gt_resume_playback', 'gt_block_ads', 'gt_vol_boost', 'gt_buffer_sec', 'gt_debug'];
    if (typeof GM_addValueChangeListener === 'function') {
        // 逐键 try（hj55）：Via 等环境实现不完整时单个键抛错不中断启动、也不连累其余键；
        // 任一键注册失败则 gmValueListenerOk=false，保存时同时降级广播（重复刷新幂等无害）
        let _gmListenerAllOk = true;
        try {
            GT_CONFIG_KEYS.forEach(key => { try { GM_addValueChangeListener(key, (k, oldValue, newValue, remote) => {
                // remote=false 是本 frame 自己写的，写入处已同步刷新本地 UI，跳过避免重复刷新；
                // remote=true 来自其它 frame/标签页，增量刷新（函数本身幂等，双保险）
                if (!remote) return;
                try { refreshConfigKey(k, newValue); } catch (e) { gtWarn('config listener ' + k, e); }
            }); } catch (e) { _gmListenerAllOk = false; gtWarn('config listener register ' + key, e); } });
            gmValueListenerOk = _gmListenerAllOk;
        } catch (e) { gmValueListenerOk = false; gtWarn('config listener register', e); } // 注册失败（如 Via 不支持）降级 postMessage 广播
    }

    if (document.documentElement) {
        applyMarginCss(getSiteMargin()); applyXModeCss(); applyStoredPbCss();
    }

    // 不在顶层执行：document-start 时站点 Hls.js 尚未加载，顶层调用基本空转；
    // 改到视频初始化（initVideoCore/setupPlayer，Hls 已加载）与设置保存时执行
    function applyBufferSetting() { const val = GM_getValue('gt_buffer_sec', 0); if (val === 0) return; try { if (window.Hls && window.Hls.DefaultConfig) { window.Hls.DefaultConfig.maxBufferLength = val; window.Hls.DefaultConfig.maxMaxBufferLength = val * 2; } } catch(e){} }

