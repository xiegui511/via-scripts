    const handleAccumulatedSeek = (dir, uiLayer, video) => {
        // 方向反转时重置累积量（C13）：否则上一方向的累积会带入新方向显示跳变
        //（如左累积 -30 后按右显示 +40 而非 +10）；同方向连按仍累积，800ms 会话结束照常清零
        if (GS.activeSeekSide && GS.activeSeekSide !== dir) GS.seekAccumulator = 0;
        GS.activeSeekSide = dir; const stepVal = seekMode === 'sec' ? seekSec : (1 / fpsMode); GS.seekAccumulator += stepVal;
        
        if (video) {
            const dur = video.duration;
            const maxT = (isFinite(dur) && dur > 0) ? dur : Infinity;
            const cur = isFinite(video.currentTime) ? video.currentTime : 0;
            video.currentTime = dir === 'left' ? Math.max(0, cur - stepVal) : Math.min(maxT, cur + stepVal);
        }
        
        let t = uiLayer.querySelector('.gt-seek-msg');
        if (!t) { 
            t = document.createElement('div'); uiLayer.appendChild(t); 
        }
        t.className = `gt-seek-msg ${dir}`;
        
        let textNode = t.querySelector('.gt-seek-text'); 
        
        if (!textNode || t.dataset.dir !== dir) {
            t.dataset.dir = dir;
            t.innerHTML = TT(dir === 'left' 
                ? `<div class="gt-arrows"><span>‹</span><span class="gt-arrow-slide-l">‹</span></div><span class="gt-seek-text gt-pop-anim">-${seekMode==='sec'?GS.seekAccumulator:Math.round(GS.seekAccumulator*fpsMode)}${seekMode==='sec'?'':i18n.frameUnit}</span>` 
                : `<span class="gt-seek-text gt-pop-anim">+${seekMode==='sec'?GS.seekAccumulator:Math.round(GS.seekAccumulator*fpsMode)}${seekMode==='sec'?'':i18n.frameUnit}</span><div class="gt-arrows"><span class="gt-arrow-slide-r">›</span><span>›</span></div>`);
            textNode = t.querySelector('.gt-seek-text');
        } else {
            textNode.classList.remove('gt-pop-anim');
            void textNode.offsetWidth; 
            textNode.classList.add('gt-pop-anim');
            textNode.innerText = (dir === 'left' ? '-' : '+') + (seekMode === 'sec' ? GS.seekAccumulator : Math.round(GS.seekAccumulator * fpsMode)) + (seekMode === 'sec' ? '' : i18n.frameUnit);
        }

        t.classList.add('show'); t._gtShownAt = Date.now(); clearTimeout(GS.seekSessionTimer); // hj56 时间戳供看门狗兜底
        
        GS.seekSessionTimer = setTimeout(() => { 
            t.classList.remove('show'); 
            GS.activeSeekSide = null; 
            GS.seekAccumulator = 0; 
            setTimeout(() => { if (t && t.parentNode && !t.classList.contains('show')) t.innerHTML = ''; }, 200); 
        }, 800); 
    };

    const getPinchData = (touches) => {
        const dx = touches[0].clientX - touches[1].clientX, dy = touches[0].clientY - touches[1].clientY;
        return { dist: Math.hypot(dx, dy), cx: (touches[0].clientX + touches[1].clientX) / 2, cy: (touches[0].clientY + touches[1].clientY) / 2 };
    };

    const onStart = (e) => {
        // 常驻拦截器廉价早退（hj55）：无 video 且触摸路径不含 VIDEO 时不跑排除区/命中逻辑
        if (!nativeVideoEl && document.getElementsByTagName('video').length === 0
            && !(typeof e.composedPath === 'function' && e.composedPath().some(el => el && el.tagName === 'VIDEO'))) return;
        const isEx = isExcludedZone(e);
        // 只清站点残留的全屏/UI 类；脚本自己的模拟全屏（.gt-fullscreen-active）不能被一次触摸摘掉
        if (!getFS() && !isEx && !document.querySelector('.gt-fullscreen-active')) {
            document.querySelectorAll('.plyr--fullscreen-active, .jw-flag-fullscreen, .gt-ui-visible').forEach(el => {
                el.classList.remove('plyr--fullscreen-active', 'jw-flag-fullscreen', 'gt-ui-visible');
            });
        }
        
        if (isEx) { GS.enforceStateUntil = 0; GS.enforceTarget = null; GS.isTouch = false; return; }

        // 先更新 GS.targetV/GS.targetP 再算 isFS：原实现用上一次触摸的旧 GS.targetP 判断全屏，
        // 首次触摸/切换目标视频时判断过期。native 直链不走 identify（其 root 为 body 会被 identify 判空）
        if (!nativeVideoEl || !nativeVideoEl.isConnected) refreshNativeVideoEl();
        // hj55：原生视频只接管落在它身上的触摸；此前只要 nativeVideoEl 存在就劫持全页触摸，
        // 误判时页面其它区域滑动/点击全被手势吞掉（典型失灵）
        const _touchPt = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e;
        const _nativeHit = !!(nativeVideoEl && nativeVideoEl.isConnected && _touchPt && _touchPt.clientX !== undefined && (() => { const r = nativeVideoEl.getBoundingClientRect(); return r.width > 0 && _touchPt.clientX >= r.left && _touchPt.clientX <= r.right && _touchPt.clientY >= r.top && _touchPt.clientY <= r.bottom; })());
        const isNativeTouch = _nativeHit;
        if (isNativeTouch) {
            GS.targetV = nativeVideoEl;
            GS.targetP = document.body;
            if (!GS.targetV.gtUI) setupNativeVideo(GS.targetV);
        } else {
            let hit = identify(e); if (!hit || !hit.video) return;
            GS.targetV = hit.video;
            GS.targetP = hit.root || GS.targetV.gtRoot;
        }
        restoreSiteHud(GS.targetV); // hj56：上次兜底隐藏的站点 HUD 在新触摸时恢复，站点可正常再显示/隐藏
        const isFS = !!getFS() || (GS.targetP && GS.targetP.classList && GS.targetP.classList.contains('gt-fullscreen-active')) || !!(GS.pseudoFs && GS.pseudoFs.container === GS.targetP);

        // 手势样式在触摸开始时才加（B11），onEnd 无缩放时移除；setupPlayer 换根后下方再补加一次到新根
        applyGestureTouchStyles(GS.targetV, GS.targetP);

        if (isFS && e.touches && e.touches.length > 0) {
            const ty = e.touches[0].clientY;
            if (ty < 50 || ty > window.innerHeight - 50) return;
        }

        // 锁屏判断只此一处（B9），两个检查点共用：setupPlayer 前拦截（不让锁屏触摸落到站点控件区逻辑），
        // setupPlayer 后再查（GS.targetP 可能换成 gtRoot、gtState 可能刚创建）；锁屏时只唤醒显隐，图标已是锁定态不重刷
        const handleLockedTouch = () => {
            if (!(GS.targetV.gtState && GS.targetV.gtState.isScreenLocked)) return false;
            if (!(isFS || (GS.targetP && (e.composedPath().includes(GS.targetP) || GS.targetP.contains(e.target))))) return false;
            if (e.cancelable) e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
            wakeUpUI(GS.targetP, GS.targetV); GS.lastTapTime = Date.now();
            return true;
        };
        if (handleLockedTouch()) return;
        // 豁免原生 <video controls> 底部内建控制栏区域（Shadow DOM 内部无法被选择器匹配）
        if (GS.targetV.hasAttribute('controls') && e.touches && e.touches.length > 0) {
            const vRect = GS.targetV.getBoundingClientRect();
            if (vRect.height > 0 && (vRect.bottom - e.touches[0].clientY) < 48) {
                clearTimeout(GS.lpTimer); clearTimeout(GS.singleTapTimer);
                GS.enforceStateUntil = 0; GS.enforceTarget = null; GS.isTouch = false;
                return;
            }
        }
        if (!isNativeTouch) {
            setupPlayer(GS.targetV);
            GS.targetP = GS.targetV.gtRoot;
            applyGestureTouchStyles(GS.targetV, GS.targetP); // 根可能已换成 wrapper/gtRoot，补加到实际根
        }
        if (!GS.targetV || !GS.targetP) return;
        // 点在站点控件区（进度条/控制栏）不接管：点击直接交给站点
        if (isControlsZone(e)) {
            clearTimeout(GS.lpTimer); clearTimeout(GS.singleTapTimer);
            GS.enforceStateUntil = 0; GS.enforceTarget = null; GS.isTouch = false;
            return;
        }
        if (!GS.targetV.gtState) GS.targetV.gtState = createVideoState();

        if (handleLockedTouch()) return;
        
        let uiLayer = GS.targetV.gtUI || (GS.targetP.shadowRoot ? GS.targetP.shadowRoot.querySelector('.gt-ui-layer') : GS.targetP.querySelector('.gt-ui-layer'));
        if (!uiLayer) return;

        clearTimeout(GS.lpTimer); clearTimeout(GS.singleTapTimer);
        const now = Date.now();
        const actGes = getActiveGestures();

        if (now >= GS.tapGuardUntil) { GS.tapGuardRoot = null; }
        const isRapid = (now - GS.lastTapTime < 350);
        if (!isRapid) {
            GS.tapCount = 1;
            GS.wasPlayingBeforeSequence = !GS.targetV.paused;
            updateUIState(GS.targetP, GS.targetV); // 触摸开始状态可能多处变化（倍速/缩放/全屏/配置），图标+布局都刷再唤醒
            wakeUpUI(GS.targetP, GS.targetV);
        } else {
            GS.tapCount++;
        }
        GS.lastTapTime = now;

        if (e.touches && e.touches.length > 1) {
            if (e.cancelable) e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
            GS.tapCount = 0;
            GS.enforceTarget = GS.wasPlayingBeforeSequence ? 'playing' : 'paused'; GS.enforceStateUntil = now + 800;
            if (GS.enforceTarget === 'playing' && GS.targetV.paused) GS.targetV.play().catch(()=>{});
            else if (GS.enforceTarget === 'paused' && !GS.targetV.paused) GS.targetV.pause();
        }

        if (GS.tapCount >= 2) {
            GS.blockGestureUntil = now + 500; 
            if (e.cancelable) e.preventDefault(); 
            e.stopPropagation(); e.stopImmediatePropagation();
            
            const rRect = GS.targetP.getBoundingClientRect();
            const rClientX = (e.touches ? e.touches[0].clientX : e.clientX);
            const rWidth = rRect.width || window.innerWidth;
            const rLeft = rRect.width ? rRect.left : 0;
            const r = (rClientX - rLeft) / rWidth;
            
            if (r < 0.3) { if(actGes.dblSeek) handleAccumulatedSeek('left', uiLayer, GS.targetV); }
            else if (r > 0.7) { if(actGes.dblSeek) handleAccumulatedSeek('right', uiLayer, GS.targetV); }
            else if (GS.tapCount === 2 && GS.targetV.dataset.gtIsPreview !== 'true') {
                if(actGes.dblFs) toggleNativeFullscreen(GS.targetP, GS.targetV);
            }

            if (r < 0.3 || r > 0.7) {
                GS.enforceTarget = GS.wasPlayingBeforeSequence ? 'playing' : 'paused'; GS.enforceStateUntil = now + 800;
                if (GS.enforceTarget === 'playing' && GS.targetV.paused) GS.targetV.play().catch(()=>{});
                else if (GS.enforceTarget === 'paused' && !GS.targetV.paused) GS.targetV.pause();
            } else {
                const expectedState = GS.wasPlayingBeforeSequence;
                const safeRestore = () => {
                    if (GS.targetV) {
                        if (expectedState && GS.targetV.paused) GS.targetV.play().catch(()=>{});
                        else if (!expectedState && !GS.targetV.paused) GS.targetV.pause();
                    }
                }
                setTimeout(safeRestore, 150);
                setTimeout(safeRestore, 400);
            }

            GS.isTouch = false;
            if (getFS()) hideUI(GS.targetV); 
            return; 
        }

        GS.isTouch = true; GS.action = null; GS.startX = e.touches[0].clientX; GS.startY = e.touches[0].clientY;
        
        GS.initVol = GS.targetV.muted ? 0 : GS.targetV.volume;
        if (gmCached('gt_vol_boost', false) && GS.targetV.gtGainNode && GS.targetV.gtGainNode.gain.value > 1.0) {
            GS.initVol = GS.targetV.gtGainNode.gain.value;
        }
        
        GS.initTime = GS.targetV.currentTime; GS.initRate = GS.targetV.playbackRate;
        GS.virtualTime = null;

        const bMatch = GS.targetV.style.filter ? GS.targetV.style.filter.match(/brightness\(([\d.]+)\)/) : null;
        GS.initBri = bMatch ? parseFloat(bMatch[1]) : 1.0;

        if (e.touches.length === 2) {
            if (actGes.pinch) {
                const p = getPinchData(e.touches); GS.initPinchDist = p.dist; GS.initCenterX = p.cx; GS.initCenterY = p.cy;
                GS.initScale = GS.targetV.gtState.scale; GS.initPanX = GS.targetV.gtState.panX; GS.initPanY = GS.targetV.gtState.panY; GS.initSpeed = GS.targetV.playbackRate;
                const rect = GS.targetV.getBoundingClientRect(); GS.originDx = GS.initCenterX - (rect.left + rect.width/2 - GS.initPanX); GS.originDy = GS.initCenterY - (rect.top + rect.height/2 - GS.initPanY);
                GS.action = 'pinch'; if (getFS()) hideUI(GS.targetV);
            }
        } else if (e.touches.length === 1 && GS.targetV.gtState.scale === 1.0) {
            if (actGes.long) {
                GS.lpTimer = setTimeout(() => { 
                    if (GS.isTouch && GS.targetV && (!GS.action || GS.action === 'rate')) { 
                        clearTimeout(GS.singleTapTimer);
                        GS.action = 'rate';
                        GS.isRateLocked = false;
                        GS.rateLockedVal = Math.max(0.1, GS.initRate + CFG.rateBase - 1.0);
                        GS.targetV.playbackRate = GS.rateLockedVal;
                        updateRateHud(GS.targetV, GS.rateLockedVal, 0, false);
                        if (getFS()) hideUI(GS.targetV); 
                    } 
                }, CFG.longPress);
            }
        }
    };

    // pinch/长按倍速视觉更新 rAF 合并：一帧最多执行一次，保留最新值；onEnd 时 flush 补写尾值
    // rAF 合并状态已收敛入 GS（B8）
    const scheduleGestureVisual = (fn) => {
        GS._gesturePending = fn;
        if (GS._gestureRaf) return;
        GS._gestureRaf = requestAnimationFrame(() => { GS._gestureRaf = 0; const f = GS._gesturePending; GS._gesturePending = null; if (f) f(); });
    };
    const flushGestureVisual = () => {
        if (GS._gestureRaf) cancelAnimationFrame(GS._gestureRaf);
        GS._gestureRaf = 0; const f = GS._gesturePending; GS._gesturePending = null; if (f) f();
    };

    const onMove = (e) => {
        if (!GS.targetV || !GS.targetV.gtState) return;
        const vState = GS.targetV.gtState;

        if (vState.isScreenLocked) {
            if (!isExcludedZone(e) && (!!getFS() || (GS.targetP && (e.composedPath().includes(GS.targetP) || GS.targetP.contains(e.target))))) {
                if (e.cancelable) e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
            } return;
        }

        if (!GS.isTouch) return;

        if (e.touches && e.touches.length > 1) { clearTimeout(GS.lpTimer); clearTimeout(GS.singleTapTimer); }
        
        if (GS.action === 'pinch' || GS.action === 'rate' || GS.action === 'seek' || GS.action === 'vol' || GS.action === 'bri') {
            if (e.cancelable) e.preventDefault();
            e.stopPropagation(); e.stopImmediatePropagation();
        }

        if (GS.action === 'pinch' && e.touches.length === 2) {
            const p = getPinchData(e.touches);
            if (vState.pinchMode === 'zoom') {
                vState.scale = Math.max(1.0, Math.min(CFG.maxScale, GS.initScale * (p.dist/GS.initPinchDist)));
                if (vState.scale > 1.0) { const ds = vState.scale/GS.initScale; vState.panX = (p.cx-GS.initCenterX)+GS.initPanX*ds+GS.originDx*(1-ds); vState.panY = (p.cy-GS.initCenterY)+GS.initPanY*ds+GS.originDy*(1-ds); }
                else { vState.panX = 0; vState.panY = 0; }
                const _zv = GS.targetV; scheduleGestureVisual(() => applyTransform(_zv));
            } else {
                let s = GS.initSpeed + ((p.dist-GS.initPinchDist) * 0.005);
                let finalSpeed = s;
                if (finalSpeed > 0.95 && finalSpeed < 1.05) finalSpeed = 1.0;
                finalSpeed = Math.max(0.1, Math.min(5.0, finalSpeed));
                setRateThrottled(GS.targetV, finalSpeed);
                const _sv = GS.targetV, _ss = finalSpeed;
                scheduleGestureVisual(() => showMsg(_ss === 1.0 ? '1.0x' : `${_ss.toFixed(2)}x`, _sv));
            } return;
        }

        if (GS.action === 'pinch' || GS.action === 'pinch_wait') return; 

        const dx = e.touches[0].clientX - GS.startX, dy = GS.startY - e.touches[0].clientY;

        if (GS.action === 'rate') {
            // 纵向未明显上滑且未锁定时，允许带 15px 死区的横向调速，避免上滑弧线导致倍速漂移
            let _writeRate = false;
            if (!GS.isRateLocked && dy < 25) {
                const effDx = Math.abs(dx) > 15 ? (dx > 0 ? dx - 15 : dx + 15) : 0;
                GS.rateLockedVal = Math.max(0.1, Math.min(GS.initRate + 5.0, GS.initRate + (CFG.rateBase + effDx * CFG.senseRate) - 1.0));
                _writeRate = true;
            }
            // 上滑锁定滞回判定：>= 65px 锁定，< 45px 解除
            if (!GS.isRateLocked && dy >= 65) {
                GS.isRateLocked = true;
                if (navigator.vibrate) { try { navigator.vibrate(15); } catch(err){} }
            } else if (GS.isRateLocked && dy < 45) {
                GS.isRateLocked = false;
            }
            const progress = Math.max(0, Math.min(1, (dy - 15) / 50));
            // 倍速写入与 HUD 一帧最多一次（保留最新值）；锁定/恢复的最终值由 onEnd flush + 收尾逻辑保证
            const _rv = GS.targetV, _rVal = GS.rateLockedVal, _rProg = progress, _rLocked = GS.isRateLocked;
            scheduleGestureVisual(() => { if (_writeRate) _rv.playbackRate = _rVal; updateRateHud(_rv, _rVal, _rProg, _rLocked); });
            return;
        }

        const actGes = getActiveGestures();

        if (!GS.action) { 
            if (Math.abs(dx) > CFG.minDist || Math.abs(dy) > CFG.minDist) { 
                clearTimeout(GS.lpTimer); clearTimeout(GS.singleTapTimer);
                
                const isVert = Math.abs(dy) > Math.abs(dx);
                const isFS = !!getFS() || (GS.targetP && GS.targetP.classList.contains('gt-fullscreen-active'));
                
                const allowX = xModeAllowsScroll(getSiteXMode(), isFS);
                
                if (isVert && allowX) {
                    GS.action = 'scroll';
                } else {
                    let detAct = 'seek';
                    if (isVert) detAct = (GS.startX < innerWidth/2) ? 'bri' : 'vol';
                    
                    if (detAct === 'seek' && !actGes.swpSeek) return;
                    if (detAct === 'vol' && !actGes.swpVol) return;
                    if (detAct === 'bri' && !actGes.swpBri) return;

                    GS.action = detAct; 
                    GS.enforceTarget = GS.wasPlayingBeforeSequence ? 'playing' : 'paused'; 
                    GS.enforceStateUntil = Date.now() + 800;
                    if (GS.enforceTarget === 'playing' && GS.targetV.paused) GS.targetV.play().catch(()=>{});
                    else if (GS.enforceTarget === 'paused' && !GS.targetV.paused) GS.targetV.pause();
                    
                    if (isFS) hideUI(GS.targetV);
                }
            } else {
                if (e.cancelable && GS.targetV.dataset.gtIsNaked === 'true') {
                    e.preventDefault();
                }
                return; 
            }
        }

        const now = Date.now();
        const canUpdateVisual = (now - GS.lastThrottledTime > 32);

        if (GS.action === 'seek') { 
            const _dur = GS.targetV.duration;
            const _maxT = (isFinite(_dur) && _dur > 0) ? _dur : Infinity;
            GS.virtualTime = Math.max(0, Math.min(_maxT, GS.initTime + dx * CFG.senseX)); 
            if (canUpdateVisual) {
                showMsg(`${formatTime(GS.virtualTime)}`, GS.targetV); 
                
                if (GS.targetV.gtUI && GS.targetV.duration > 0) {
                    const sm = getRef(GS.targetV, 'seekMarker', '.gt-seek-marker');
                    if (sm) { sm.style.opacity = '1'; sm.style.left = `${(GS.virtualTime / GS.targetV.duration) * 100}%`; }
                }
                
                GS.lastThrottledTime = now;
            }
        }
        else if (GS.action === 'vol') { 
            if (canUpdateVisual) {
                let boostActive = gmCached('gt_vol_boost', false) && !GS.targetV.dataset.gtBoostFailed;
                let sense = boostActive ? CFG.senseY * 0.5 : CFG.senseY; 
                let totalVol = GS.initVol + dy/innerHeight * 2 * sense;
                
                const safeZero = 0.001;
                
                if (boostActive) {
                    totalVol = Math.max(safeZero, Math.min(2.0, totalVol));
                    if (totalVol > safeZero && GS.targetV.muted) GS.targetV.muted = false;

                    if (totalVol <= 1.0) {
                        GS.targetV.volume = totalVol;
                        if (GS.targetV.gtGainNode) GS.targetV.gtGainNode.gain.value = 1.0;
                    } else {
                        GS.targetV.volume = 1.0;
                        try {
                            if (!GS.targetV.gtAudioInit) {
                                const AudioContextClass = window.AudioContext || window.webkitAudioContext;
                                if (!AudioContextClass) { GS.targetV.dataset.gtBoostFailed = 'true'; throw new Error('no AudioContext'); }
                                let audioCtx = new AudioContextClass();
                                let source = audioCtx.createMediaElementSource(GS.targetV);
                                let gainNode = audioCtx.createGain();
                                source.connect(gainNode);
                                gainNode.connect(audioCtx.destination);
                                GS.targetV.gtAudioCtx = audioCtx;
                                GS.targetV.gtGainNode = gainNode;
                                GS.targetV.gtAudioInit = true;
                                if (audioCtx.resume) audioCtx.resume().catch(()=>{});
                            } else if (GS.targetV.gtAudioCtx && GS.targetV.gtAudioCtx.state === 'suspended' && GS.targetV.gtAudioCtx.resume) {
                                GS.targetV.gtAudioCtx.resume().catch(()=>{}); // 销毁时 suspend 过，复用时恢复
                            }
                            if (GS.targetV.gtGainNode) {
                                GS.targetV.gtGainNode.gain.value = totalVol;
                            }
                        } catch (err) {
                            GS.targetV.dataset.gtBoostFailed = 'true'; // 增强失败后不再重试/弹窗，音量封顶 100%
                            totalVol = 1.0;
                            GS.targetV.volume = 1.0;
                            showMsg(i18n.boostFailed, GS.targetV);
                        }
                    }
                    showMsg(`Vol: ${totalVol === safeZero ? 0 : Math.round(totalVol*100)}%`, GS.targetV); 
                } else {
                    GS.targetV.volume = Math.max(safeZero, Math.min(1, totalVol)); 
                    if (GS.targetV.volume > safeZero && GS.targetV.muted) GS.targetV.muted = false;
                    showMsg(`Vol: ${GS.targetV.volume === safeZero ? 0 : Math.round(GS.targetV.volume*100)}%`, GS.targetV); 
                }
                GS.lastThrottledTime = now;
            }
        }
        else if (GS.action === 'bri') { 
            if (canUpdateVisual) {
                let b = Math.max(0.1, Math.min(1.3, GS.initBri + dy/innerHeight * 2 * CFG.senseY));
                applyBrightness(GS.targetV, b); // 与站点原 filter 组合，回到 1.0 精确还原（B11）
                
                showMsg(`Bri: ${Math.round(b*100)}%`, GS.targetV); 
                GS.lastThrottledTime = now;
            }
        }
    };

    const onEnd = (e) => {
        const now = Date.now();
        const isEx = isExcludedZone(e);
        // 手势样式清理（B11）：无缩放时移除并还原站点原值；缩放状态保留（transform 持久、下一手势直接可用）
        const cleanupGestureStyles = () => {
            if (GS.targetV && !(GS.targetV.gtState && GS.targetV.gtState.scale > 1.0)) clearVideoGestureStyles(GS.targetV, GS.targetP);
        };

        if (now < GS.blockGestureUntil && !isEx) {
            // hj56：屏蔽期只拦 click/dblclick 的重复触发（见 14），touchend/touchcancel 必须放行给站点，
            // 否则站点 scrub HUD（居中「当前/总时长」大黑框）收不到松手事件会一直挂着不消失
            GS.isTouch = false;
            settleGestureOverlays(GS.targetV);
            scheduleSiteHudCleanup(GS.targetV, GS.targetP);
            cleanupGestureStyles();
            return;
        }

        if (GS.targetV && GS.targetV.gtState && GS.targetV.gtState.isScreenLocked) {
            if (!isEx && (!!getFS() || (GS.targetP && (e.composedPath().includes(GS.targetP) || GS.targetP.contains(e.target))))) { e.stopPropagation(); e.stopImmediatePropagation(); }
            GS.isTouch = false; settleGestureOverlays(GS.targetV); scheduleSiteHudCleanup(GS.targetV, GS.targetP); cleanupGestureStyles(); return;
        }
        if (!GS.isTouch) { cleanupGestureStyles(); return; }
        flushGestureVisual(); // 补写 pinch/倍速最后一帧，避免松手时尾值丢失（倍速锁定/恢复在下面收尾）
        if (e.touches.length > 0) { if (GS.action === 'pinch') GS.action = 'pinch_wait'; return; }
        
        if (GS.pendingRate !== null && GS.targetV) { GS.targetV.playbackRate = GS.pendingRate; GS.pendingRate = null; }

        if (GS.action === 'vol' && GS.targetV) {
            // 写入音量供下次恢复逻辑读取（gt_volume 数值 / gt_is_muted 布尔，与恢复处读的格式一致）
            try { GM_setValue('gt_volume', Math.max(0, Math.min(1, GS.targetV.volume))); GM_setValue('gt_is_muted', !!GS.targetV.muted); } catch (e) {}
        }

        if (GS.action === 'seek' && GS.virtualTime !== null && GS.targetV) {
            GS.targetV.currentTime = GS.virtualTime;
            GS.virtualTime = null;
            if (GS.targetV.gtUI) {
                const sm = getRef(GS.targetV, 'seekMarker', '.gt-seek-marker');
                if (sm) sm.style.opacity = '0';
            }
        }

        clearTimeout(GS.lpTimer); 
        if (GS.action === 'rate' && GS.targetV) {
            hideRateHud(GS.targetV);
            if (GS.isRateLocked && e.type !== 'touchcancel') {
                GS.targetV.playbackRate = GS.rateLockedVal;
                showMsg(`${i18n.rateLockedMsg}: ${GS.targetV.playbackRate.toFixed(1)}x`, GS.targetV, 1200);
                updateToggleText(GS.targetV);
            } else {
                GS.targetV.playbackRate = GS.initRate;
            }
            GS.isRateLocked = false;
            updateUIState(GS.targetP, GS.targetV); // 倍速变化影响重置按钮显隐与列布局，图标+布局都刷
            wakeUpUI(GS.targetP, GS.targetV);
        }
        // GS.action==='pan' 为遗留残留（B9）：全文件无任何赋值、onMove 无 pan 分支（缩放平移在 pinch 内完成），删除该条件
        if ((GS.action === 'pinch' || GS.action === 'pinch_wait') && GS.targetV) { updateUIState(GS.targetP, GS.targetV); wakeUpUI(GS.targetP, GS.targetV); }
        
        if (!GS.action) { 
            if (!GS.activeSeekSide) wakeUpUI(GS.targetP, GS.targetV); 
            if (GS.tapCount >= 2) {
                clearTimeout(GS.singleTapTimer);
                GS.blockGestureUntil = now + 500;
            } else if (GS.tapCount === 1 && GS.targetV && GS.targetV.dataset.gtIsPreview !== 'true') {
                const vRef = GS.targetV;
                const pRef = GS.targetP;
                const initPlaying = GS.wasPlayingBeforeSequence;
                const actGes = getActiveGestures();

                clearTimeout(GS.singleTapTimer);
                if (actGes.tapPause) {
                    // 不立刻锁状态/切换：先让站点播放器（Flutter 按钮/Plyr 等）处理，380ms 后状态没变才由脚本切。
                    // hj56：touchend 不再 stopPropagation/preventDefault——吞掉松手会让站点 HUD 不隐藏、
                    // 也让站点自己的点按处理失效；站点若已切换，380ms 的 unchanged 检查会放弃补切，不会双切。
                    // tapGuard 只保留给脚本按钮区的 click 防护（14 中已收窄，不再拦视频面 click）。
                    GS.tapGuardUntil = now + 600; GS.tapGuardRoot = pRef || vRef;

                    GS.singleTapTimer = setTimeout(() => {
                        if (GS.tapCount === 1 && !GS.activeSeekSide && vRef && vRef.isConnected) {
                            if (Date.now() < GS.tapPauseCooldownUntil) return;
                            const unchanged = (vRef.paused === !initPlaying);
                            if (!unchanged) return; // 站点自己已经切过了
                            // 不再设 GS.enforceTarget/GS.enforceStateUntil：避免和站点播放器互相 play/pause 形成闪动
                            GS.enforceTarget = null; GS.enforceStateUntil = 0;
                            GS.tapPauseCooldownUntil = Date.now() + 500;
                            const nextState = !initPlaying;
                            if (nextState) {
                                vRef.play().catch(()=>{});
                            } else {
                                vRef.pause();
                                if (pRef) wakeUpUI(pRef, vRef);
                            }
                        }
                    }, 380);
                }
            }
        } else if (GS.action === 'scroll') {
        } else { 
            GS.blockGestureUntil = now + 500; 
        }

        settleGestureOverlays(GS.targetV); // hj56：seek marker 立即隐藏，toast 正常计时消失
        scheduleSiteHudCleanup(GS.targetV, GS.targetP); // hj56：站点 HUD 1.2s 后兜底清理
        cleanupGestureStyles();
        GS.isTouch = false; GS.targetV = null; GS.action = null;
    };

    // 全屏残留清理 1 秒定时器改为激活时才启动，幂等
    // 残留清理：没有真实全屏、也不是我们登记的模拟全屏时，摘掉 gt-fullscreen-active
