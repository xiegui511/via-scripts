    const startAmbientLoop = (v) => {
        if (!v || v.gtAmbientLoop || !v.gtAmbient || !v.gtAmbientDraw || !getSiteAmbient()) return;
        v.gtAmbientLoop = requestAnimationFrame(v.gtAmbientDraw);
    };
    const stopAmbientLoop = (v) => {
        if (!v) return;
        if (v.gtAmbientLoop) { cancelAnimationFrame(v.gtAmbientLoop); v.gtAmbientLoop = null; }
        if (v.gtAmbient) v.gtAmbient.style.opacity = '0';
        setAmbientActive(v, false);
    };

    const initAmbient = (v) => {
        if (isPreviewVideo(v) || v.dataset.gtIsPreview === 'true') return;

        const isYouTube = v.parentNode && v.parentNode.classList && v.parentNode.classList.contains('html5-video-container');
        const phWrapper = v.closest ? v.closest('.mgp_videoWrapper') : null;
        const isPH = !!phWrapper;
        const targetParent = isYouTube ? v.gtRoot : (isPH ? phWrapper : v.parentNode);
        
        if (v.gtAmbient) {
            if (targetParent && v.gtAmbient.parentNode !== targetParent) {
                if (isYouTube || isPH) {
                    targetParent.insertBefore(v.gtAmbient, targetParent.firstChild);
                } else {
                    targetParent.insertBefore(v.gtAmbient, v);
                }
            }
            return;
        }
        
        const CFG_AMB = { blur: 26, opacity: 0.60, saturate: 1.2, brightness: 0.9, spread: 1.02 };
        // blur 降级分档（A7）：氛围灯只是模糊光晕，减小半径/绘制分辨率视觉接近但省合成开销。
        // 阈值：硬件并发 <=2 或设备内存 <=1GB、或画布显示面积 >1920x1080 -> blur12/1/8 分辨率；
        // 并发 <=4、或面积 >1280x720 -> blur18/1/6；其余 blur26/1/4（原值）。
        const ambTier = (area) => {
            const hc = navigator.hardwareConcurrency || 8;
            const mem = navigator.deviceMemory || 8;
            if (hc <= 2 || mem <= 1 || area > 1920 * 1080) return { blur: 12, div: 8 };
            if (hc <= 4 || area > 1280 * 720) return { blur: 18, div: 6 };
            return { blur: CFG_AMB.blur, div: 4 };
        };
        
        if (!document.getElementById('gt-ambient-structural-css')) {
            const style = document.createElement('style');
            style.id = 'gt-ambient-structural-css';
            style.textContent = `
                html.gt-ambient-active video, 
                html.gt-ambient-active #movie_player,
                html.gt-ambient-active .html5-video-player,
                html.gt-ambient-active .html5-video-container,
                html.gt-ambient-active .plyr__video-wrapper, 
                html.gt-ambient-active .plyr__poster,
                html.gt-ambient-active .video-bg-pic,
                html.gt-ambient-active .dplayer-video-wrap,
                html.gt-ambient-active .vjs-tech,
                html.gt-ambient-active .xgplayer-video-wrap,
                html.gt-ambient-active .mgp_videoWrapper,
                html.gt-ambient-active .mgp_videoElement {
                    background: transparent !important;
                    background-color: transparent !important;
                }
                html.gt-ambient-active .mgp_videoWrapper {
                    overflow: visible !important;
                }
                .mgp_screenshot { display: none !important; opacity: 0 !important; pointer-events: none !important; }
            `;
            document.documentElement.appendChild(style);
        }

        if (!targetParent) return;

        const cvs = document.createElement('canvas');
        cvs.className = 'gt-ambient-canvas';
        
        const zIndexVal = (isYouTube || isPH) ? '0' : '-1';
        cvs.style.cssText = `position:absolute !important; top:0 !important; left:0 !important; width:100% !important; height:100% !important; pointer-events:none !important; filter:blur(${ambTier(0).blur}px) saturate(${CFG_AMB.saturate}) brightness(${CFG_AMB.brightness}) !important; opacity:0; transition:opacity 0.5s; z-index:${zIndexVal} !important; margin:0 !important; padding:0 !important; border:none !important; max-width:none !important; max-height:none !important; box-sizing:border-box !important;`;
        
        if (isYouTube || isPH) {
            targetParent.insertBefore(cvs, targetParent.firstChild);
        } else {
            const pStyle = window.getComputedStyle(targetParent);
            if (pStyle.position === 'static') {
                targetParent.style.setProperty('position', 'relative', 'important');
            }
            targetParent.insertBefore(cvs, v);
        }
        
        v.gtAmbient = cvs;
        v.gtAmbientCtx = cvs.getContext('2d', { alpha: false, willReadFrequently: false });
        
        let lastDrawTime = 0;
        let previewCache = null; // {at,w,h,x,y,val} 预览判定缓存（A7）
        let ambBlurApplied = ambTier(0).blur;
        const draw = (now) => {
            // 预览判定结果缓存：isPreviewVideo 含 rect+closest 启发式，原每帧都跑；
            // 视频尺寸/位置无显著变化（8px 内）且缓存未过 1 秒 TTL 时复用，变化即失效重判
            const vRect = v.getBoundingClientRect();
            const nowMs = Date.now();
            let isPreview;
            if (previewCache && nowMs - previewCache.at < 1000
                && Math.abs(vRect.width - previewCache.w) <= 8 && Math.abs(vRect.height - previewCache.h) <= 8
                && Math.abs(vRect.left - previewCache.x) <= 8 && Math.abs(vRect.top - previewCache.y) <= 8) {
                isPreview = previewCache.val;
            } else {
                isPreview = isPreviewVideo(v);
                previewCache = { at: nowMs, w: vRect.width, h: vRect.height, x: vRect.left, y: vRect.top, val: isPreview };
            }
            if (isPreview) {
                setAmbientActive(v, false);
                cvs.remove();
                if (v.gtAmbient === cvs) { v.gtAmbient = null; v.gtAmbientCtx = null; }
                v.gtAmbientLoop = null;
                return;
            }

            // getSiteAmbient 走 gmCached 1 秒 TTL（hj51 已覆盖），draw 每帧调用不读 GM 存储
            if (!document.contains(v) || !getSiteAmbient() || v.paused || v.ended || !v.videoWidth || !v.videoHeight) {
                cvs.style.opacity = '0';
                setAmbientActive(v, false);
                v.gtAmbientLoop = null;
                return;
            }

            setAmbientActive(v, true);
            v.gtAmbientLoop = requestAnimationFrame(draw);

            if (now - lastDrawTime < 33) return;
            lastDrawTime = now;

            if (v.style.transform) {
                cvs.style.transform = v.style.transform;
            } else {
                cvs.style.transform = 'none';
            }

            if (vRect.width === 0 || vRect.height === 0) return;

            cvs.style.opacity = CFG_AMB.opacity.toString();

            const tier = ambTier(vRect.width * vRect.height);
            if (tier.blur !== ambBlurApplied) {
                ambBlurApplied = tier.blur;
                cvs.style.setProperty('filter', `blur(${tier.blur}px) saturate(${CFG_AMB.saturate}) brightness(${CFG_AMB.brightness})`, 'important');
            }
            const cw = Math.max(1, Math.round(vRect.width / tier.div)), ch = Math.max(1, Math.round(vRect.height / tier.div));
            if (cvs.width !== cw) cvs.width = cw; // 尺寸不变不重置（hj52 已做），避免每帧清空重分配
            if (cvs.height !== ch) cvs.height = ch;

            const ctx = v.gtAmbientCtx;
            try {
                ctx.fillStyle = '#000';
                ctx.fillRect(0, 0, cvs.width, cvs.height);

                const spread = CFG_AMB.spread;
                const drawW = cvs.width * spread;
                const drawH = cvs.height * spread;
                const drawX = (cvs.width - drawW) / 2;
                const drawY = (cvs.height - drawH) / 2;

                ctx.drawImage(v, drawX, drawY, drawW, drawH);
            } catch (e) { gtWarn('ambient draw', e); }
        };

        v.gtAmbientDraw = draw;
        if (!v.dataset.gtAmbientBound) {
            v.dataset.gtAmbientBound = 'true';
            // 监听只绑一次（销毁后重建 canvas 不重复绑）；handler 引用当前 gtAmbient/gtAmbientDraw
            v.addEventListener('play', () => startAmbientLoop(v));
            v.addEventListener('seeked', () => { if (!v.paused) startAmbientLoop(v); });
            v.addEventListener('pause', () => stopAmbientLoop(v)); // pause 直接取消帧，不只是隐藏
        }
    };

    const initVideoCore = (video) => {
        // 早退检查必须在布局/样式读取之前：扫描每 1.5 秒会对未初始化视频重试，已初始化的直接返回
        if (!video || video.dataset.gtCoreInit) return;
        if (video.clientWidth === 0 && video.clientHeight === 0 && video.videoWidth === 0) return;
        // 跳过 1px 隐藏探测视频（如糖心解锁脚本的 probeFileDuration），别给它建 UI/改 body 布局
        try {
            const vr = video.getBoundingClientRect();
            if (vr.width < 2 || vr.height < 2) return;
            const cs = window.getComputedStyle(video);
            if (cs.opacity === '0' || cs.visibility === 'hidden') return;
        } catch (e) {}

        video.dataset.gtCoreInit = 'true';
        gtVideoRegistry.add(video);
        // 首个视频出现时补做启动期推迟的判定：native 直链页识别（SPA 换元素时更新）+ Hls 缓冲设置（此时 Hls 已加载）
        if (!nativeVideoEl || !nativeVideoEl.isConnected || video.parentNode === document.body) refreshNativeVideoEl();
        applyBufferSetting();

        // 【按需加载】捕获到播放器组件后，才激活去广告模块
        if (!hasInjectedAdblock) {
            hasInjectedAdblock = true;
            toggleAdBlockStyles(GM_getValue('gt_block_ads', true));
        }

        if (!video.gtState) video.gtState = createVideoState();
        if (!video.gtState.abLoop) video.gtState.abLoop = { state: 0, a: -1, b: -1 };
        
        if (!video.gtFloatBar) {
            const fBar = document.createElement('div');
            fBar.className = 'gt-float-bar';
            (document.body || document.documentElement).appendChild(fBar);
            video.gtFloatBar = fBar;
        }

        if (nativeVideoEl === video) {
            video.dataset.gtIsPreview = 'false';
        } else {
            video.dataset.gtIsPreview = isPreviewVideo(video) ? 'true' : 'false';
            const root = getValidPlayerRoot(video);
            if (root) {
                video.gtRoot = root;
                checkAndBuildUI(root, video); 
            }
        }
        
        // 确认是真实视频后才按需锁定 viewport（预览视频不锁，避免列表页被禁缩放）
        if (video.dataset.gtIsPreview !== 'true') ensureViewportLock();

        // 氛围灯按需创建：本站未开启时不插入 Canvas/不绑监听；之后在设置里开启由 gt_ambient_update 消息补建
        if (getSiteAmbient()) video.gtAmbientTimer = setTimeout(() => initAmbient(video), 100);

        if (video.dataset.gtIsPreview !== 'true') {
            // 续播/emptied/音量恢复监听只绑一次（预览转正式、销毁后重建都不重复绑）
            const firstResumeBind = !video.dataset.gtResumeBound;
            if (firstResumeBind) video.dataset.gtResumeBound = 'true';
            let savedVol = GM_getValue('gt_volume', null);
            let savedMuted = GM_getValue('gt_is_muted', null);
            if (savedVol !== null && !isNaN(savedVol)) video.volume = savedVol;
            if (savedMuted === false && video.muted) video.muted = false;

            const checkAndRestore = () => {
                if (video.currentTime >= 2) return;
                const exactKey = getVideoKey(video, true);
                // 一次性标记（按精确键+源地址）：readyState 与 loadedmetadata 双触发、重复 init 都不重复建防御 interval/监听；
                // 换源后 emptied 清除标记，duration 后知时 exactKey 变化也可重试
                const attemptKey = exactKey + '|' + (video.currentSrc || video.src || '');
                if (video._gtResumeAttemptKey === attemptKey) return;
                video._gtResumeAttemptKey = attemptKey;

                const looseKey = getVideoKey(video, false);
                const legacyExactKey = getVideoKey(video, true, true);
                const legacyLooseKey = getVideoKey(video, false, true);
                const historyRaw = GM_getValue('gt_video_history', {});
                const history = (historyRaw && typeof historyRaw === 'object' && !Array.isArray(historyRaw)) ? historyRaw : {};
                let targetT = 0, matchedKey = null;

                if (history[exactKey] && history[exactKey].t > 3) {
                    targetT = history[exactKey].t; matchedKey = exactKey;
                } else if (history[legacyExactKey] && history[legacyExactKey].t > 3) {
                    targetT = history[legacyExactKey].t; matchedKey = legacyExactKey;
                } else {
                    // 宽松匹配带分隔符做精确分段匹配（新键 '|'、旧键 '_'），fp 为前缀的另一个视频不再误命中；新旧键都兼容读
                    let newestTs = 0;
                    for (let k in history) {
                        const isLooseMatch = k === looseKey || k.startsWith(looseKey + '|') || k === legacyLooseKey || k.startsWith(legacyLooseKey + '_');
                        if (isLooseMatch && history[k] && history[k].t > 3 && history[k].ts > newestTs) {
                            newestTs = history[k].ts;
                            targetT = history[k].t;
                            matchedKey = k;
                        }
                    }
                }

                if (targetT > 3) {
                    // 旧格式记录迁移到新键（duration 已知时），之后读写都走新格式；旧键删除避免并存
                    if (matchedKey && matchedKey !== exactKey && exactKey !== looseKey) {
                        history[exactKey] = { t: targetT, ts: (history[matchedKey] && history[matchedKey].ts) || Date.now() };
                        delete history[matchedKey];
                        try { GM_setValue('gt_video_history', history); } catch (e) {}
                    }
                    let hasToasted = false;
                    let defenseDone = false;

                    const doRestore = () => {
                        applyFixedScale(video.gtRoot, video, video.gtUI, nativeVideoEl === video);
                        if (Math.abs(video.currentTime - targetT) > 2) {
                            video._gtSelfSeekAt = Date.now(); video._gtSelfSeekTarget = targetT; // 标记自发 seek，seeking 监听据此区分用户 seek
                            video.currentTime = targetT;
                        }
                        if (!hasToasted) {
                            hasToasted = true;
                            showMsg(`${i18n.resumedTo} ${formatTime(targetT)}`, video);
                        }
                    };

                    // 防御清理统一入口：同时清 interval 与全部监听，幂等；destroyVideo/emptied 经 _gtDefenseCleanup 调用
                    const clearDefense = (force = false) => {
                        if (defenseDone) return;
                        if (!force && !(video.currentTime > 2 && video.currentTime >= targetT - 2)) return;
                        defenseDone = true;
                        if (video.gtDefenseTimer) { clearInterval(video.gtDefenseTimer); video.gtDefenseTimer = null; }
                        video.removeEventListener('timeupdate', onDefenseTimeupdate);
                        video.removeEventListener('seeking', onDefenseSeeking);
                        video._gtDefenseCleanup = null;
                    };
                    const onDefenseTimeupdate = () => clearDefense(false);
                    const onDefenseSeeking = () => {
                        // 自发跳回触发的 seeking 放行；其余 seek（用户拖站点进度条/双击快进等）立即放弃防御，不与用户打架
                        if (video._gtSelfSeekAt && Date.now() - video._gtSelfSeekAt < 1000 && Math.abs(video.currentTime - targetT) <= 2) return;
                        clearDefense(true);
                    };
                    video._gtDefenseCleanup = () => clearDefense(true);

                    if (video.currentTime < 2) doRestore();

                    let defenseTicks = 0;
                    if (video.gtDefenseTimer) clearInterval(video.gtDefenseTimer);
                    video.gtDefenseTimer = setInterval(() => {
                        // 用户正在手势 seek/双击累积 seek 时立即放弃跳回
                        if (GS.targetV === video && ((GS.isTouch && GS.action === 'seek') || GS.activeSeekSide)) { clearDefense(true); return; }
                        if (video.currentTime < 2) doRestore();
                        defenseTicks++;
                        if (defenseTicks > 20) clearDefense(true);
                    }, 250);
                    video.addEventListener('timeupdate', onDefenseTimeupdate);
                    video.addEventListener('seeking', onDefenseSeeking);
                }
            };

            // loadedmetadata 监听与续播开关解耦：关续播也要重算缩放；续播开关在事件时现读，设置里改完即生效
            if (firstResumeBind) video.addEventListener('loadedmetadata', () => {
                if (video.gtState) video.gtState.looseKey = null;
                applyFixedScale(video.gtRoot, video, video.gtUI, nativeVideoEl === video);
                if (GM_getValue('gt_resume_playback', true)) checkAndRestore();
            });
            if (video.readyState >= 1) {
                applyFixedScale(video.gtRoot, video, video.gtUI, nativeVideoEl === video);
                if (GM_getValue('gt_resume_playback', true)) checkAndRestore();
            }

            if (firstResumeBind) video.addEventListener('emptied', () => {
                if (video.currentTime > 2) saveProgress(video, true);
                if (video._gtDefenseCleanup) video._gtDefenseCleanup();
                delete video._gtResumeAttemptKey; // 换源后允许新内容重新续播判定
                if (video.gtState) {
                    video.gtState.looseKey = null;
                    // 换源重置内容相关状态：AB 循环/缩放平移/锁屏不带到下一集；pinchMode/列展开等偏好类保留
                    video.gtState.abLoop = { state: 0, a: -1, b: -1 };
                    video.gtState.scale = 1.0; video.gtState.panX = 0; video.gtState.panY = 0;
                    video.gtState.isScreenLocked = false;
                }
                if (video.style && video.style.transform) video.style.transform = '';
                clearVideoGestureStyles(video, video.gtRoot); // 换源缩放已重置，手势样式一并移除还原
                const shield = video.gtRefs && video.gtRefs.shield;
                if (shield) shield.style.display = 'none';
            });

            const restoreVol = () => {
                let savedVol = GM_getValue('gt_volume', null);
                let savedMuted = GM_getValue('gt_is_muted', null);
                if (savedVol !== null && !isNaN(savedVol)) video.volume = savedVol;
                if (savedMuted === false && video.muted) video.muted = false;
                video.removeEventListener('play', restoreVol);
                video.removeEventListener('touchstart', restoreVol, {capture: true});
            };
            if (firstResumeBind) {
                video.addEventListener('play', restoreVol);
                video.addEventListener('touchstart', restoreVol, {capture: true, passive: true});
            }
        }

        const updateBufferVisual = () => {
            if (video.gtUI && video.duration > 0 && video.buffered && video.buffered.length > 0) {
                const bufBar = getRef(video, 'buffer', '.gt-mini-progress .gt-buffer');
                if (bufBar) {
                    let maxBuf = 0;
                    for (let i = 0; i < video.buffered.length; i++) {
                        if (video.buffered.start(i) <= video.currentTime && video.buffered.end(i) > maxBuf) {
                            maxBuf = video.buffered.end(i);
                        }
                    }
                    if (maxBuf === 0) maxBuf = video.buffered.end(video.buffered.length - 1);
                    bufBar.style.width = `${(maxBuf / video.duration) * 100}%`;
                }
            }
        };

        // 核心监听只绑一次：销毁只清 UI 与初始化标记，元素复用/重新插入时不重复绑定
        if (!video.dataset.gtCoreBound) {
        video.dataset.gtCoreBound = 'true';
        video.addEventListener('progress', updateBufferVisual);

        let lastSaveTime = 0;
        video.addEventListener('timeupdate', () => {
            if (video.gtState && video.gtState.abLoop && video.gtState.abLoop.state === 2) {
                if (video.currentTime >= video.gtState.abLoop.b || video.currentTime < video.gtState.abLoop.a) {
                    video.currentTime = video.gtState.abLoop.a;
                }
            }

            if (video.dataset.gtIsPreview !== 'true' && Math.abs(video.currentTime - lastSaveTime) > 15) {
                saveProgress(video);
                lastSaveTime = video.currentTime;
            }
            if (video.gtUI && video.duration) {
                const fill = getRef(video, 'fill', '.gt-mini-progress .gt-fill');
                if (fill) fill.style.transform = `scaleX(${Math.min(1, Math.max(0, video.currentTime / video.duration || 0))})`; // C13：width% 等价换 scaleX（左原点满宽），钳制防越界

                const markerA = getRef(video, 'markerA', '.gt-mini-progress .gt-ab-marker-a');
                const markerB = getRef(video, 'markerB', '.gt-mini-progress .gt-ab-marker-b');
                if (markerA && markerB && video.gtState && video.gtState.abLoop) {
                    const s = video.gtState.abLoop;
                    if (s.state === 1) {
                        markerA.style.display = 'block';
                        markerA.style.left = `${(s.a / video.duration) * 100}%`;
                        markerB.style.display = 'none';
                    } else if (s.state === 2 || s.state === 3) { 
                        markerA.style.display = 'block';
                        markerA.style.left = `${(s.a / video.duration) * 100}%`;
                        markerB.style.display = 'block';
                        markerB.style.left = `${(s.b / video.duration) * 100}%`;
                    } else {
                        markerA.style.display = 'none';
                        markerB.style.display = 'none';
                    }
                }
            }

            updateBufferVisual();
            syncMiniProgressYield(video); // hj57：播放中复查站点进度条显隐（内部 700ms 节流）

            const cL = getColStyle('l');
            const cR = getColStyle('r');
            if (cL >= 4 || cR >= 4) {
                updateToggleText(video);
            }
        });

        video.addEventListener('pause', () => { saveProgress(video, true); if (Date.now() < GS.enforceStateUntil && GS.enforceTarget === 'playing') video.play().catch(()=>{}); });
        video.addEventListener('ended', () => { saveProgress(video, true); });
        video.addEventListener('play', () => { if (Date.now() < GS.enforceStateUntil && GS.enforceTarget === 'paused') video.pause(); });
        }
    };

    // --- 按需激活引导层 ---
    // 无视频时只保留 MutationObserver + 文档级 play/loadedmetadata 捕获（+菜单命令常驻）；
    // 首个视频出现（初始扫描/observer 发现/play 捕获任一路径）才 activateGestureLayer 注册全局拦截器与常驻定时器。
    // activateGestureLayer 定义在文件末尾（依赖 onStart/onMove/onEnd），这里只在回调/boot 时引用，
    // 回调均为异步事件、boot 在末尾调用，执行时定义已就绪。每 frame 独立判断本 frame 有无视频。
