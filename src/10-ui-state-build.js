    const identify = (e) => {
        let targetVideo = null;
        let rootContainer = null;
        
        let cx = e.clientX, cy = e.clientY;
        if (e.touches && e.touches.length > 0) { cx = e.touches[0].clientX; cy = e.touches[0].clientY; }
        else if (e.changedTouches && e.changedTouches.length > 0) { cx = e.changedTouches[0].clientX; cy = e.changedTouches[0].clientY; }
        
        const path = (e.composedPath && typeof e.composedPath === 'function') ? e.composedPath() : [];
        for (let el of path) {
            if (el.tagName === 'VIDEO') { targetVideo = el; break; }
        }

        if (!targetVideo && cx !== undefined && cy !== undefined) {
            const elements = document.elementsFromPoint(cx, cy) || [];
            for (let el of elements) {
                if (el.tagName === 'VIDEO') { targetVideo = el; break; }
                if (el.shadowRoot) {
                    const shadowEls = el.shadowRoot.elementsFromPoint(cx, cy) || [];
                    for (let sel of shadowEls) { if (sel.tagName === 'VIDEO') { targetVideo = sel; break; } }
                }
            }
            if (!targetVideo) {
                const vids = document.getElementsByTagName('video');
                for (let i = 0; i < vids.length; i++) {
                    const r = vids[i].getBoundingClientRect();
                    if (r.width > 50 && cx >= r.left - 10 && cx <= r.right + 10 && cy >= r.top - 10 && cy <= r.bottom + 10) {
                        targetVideo = vids[i]; break;
                    }
                }
            }
        }
        
        if (!targetVideo) return null;

        if (targetVideo.gtRoot && document.contains(targetVideo.gtRoot)) {
            rootContainer = targetVideo.gtRoot;
        } else {
            rootContainer = getValidPlayerRoot(targetVideo);
            if (rootContainer && rootContainer !== document.body && rootContainer !== document.documentElement) {
                targetVideo.gtRoot = rootContainer;
            }
        }

        if (!rootContainer || rootContainer === document.body || rootContainer === document.documentElement) return null;

        return { root: rootContainer, video: targetVideo };
    };

    // --- UI 状态拆分（A6）：renderIcons 只管图标/文本/状态类（setHtmlIfChanged diff，状态没变不写 DOM），
    // layoutColumns 只管悬浮栏转移与左右列布局/定位；updateUIState = 两者组合，供配置刷新/全屏同步等
    // 需要全量刷新的调用点。wakeUpUI 只管显隐与隐藏计时，不再全量刷新，调用方按需先 render/layout。
    // 【修复2a】按钮查找跨视频层和悬浮层双向寻址（走 gtRefs 缓存，断开才回退查找）
    const collectUiButtons = (video) => {
        const getBtn = (cls) => getBtnRef(video, cls.slice(1));
        return {
            btnLock: getBtn('.gt-lock-btn'), btnMode: getBtn('.gt-mode-btn'), btnRot: getBtn('.gt-rotate-btn'),
            btnRst: getBtn('.gt-reset-speed-btn'), btnZoomRst: getBtn('.gt-reset-zoom-btn'),
            btnSeekMode: getBtn('.gt-seek-mode-btn'), btnSeekVal: getBtn('.gt-seek-val-btn'),
            btnFit: getBtn('.gt-fit-btn'), btnShot: getBtn('.gt-shot-btn'), btnCopy: getBtn('.gt-copy-btn'),
            btnPip: getBtn('.gt-pip-btn'), shield: getRef(video, 'shield', '.gt-lock-shield'),
            btnAb: getBtn('.gt-ab-btn'), btnAbc: getBtn('.gt-abc-btn'), btnXMode: getBtn('.gt-xmode-btn')
        };
    };

    const renderIcons = (root, video, btns) => {
        if (!video || !video.gtUI || !video.gtState) return;
        const { btnLock, btnMode, btnRot, btnRst, btnZoomRst, btnSeekMode, btnSeekVal, btnFit, btnShot, btnCopy, btnPip, shield, btnAb, btnAbc, btnXMode } = btns || collectUiButtons(video);
        const isFS = !!getFS() || (root && root.classList && root.classList.contains('gt-fullscreen-active'));
        const vState = video.gtState;

        if (btnLock) setHtmlIfChanged(btnLock, vState.isScreenLocked ? SVG_LOCK : SVG_UNLOCK);
        if (btnMode) setHtmlIfChanged(btnMode, vState.pinchMode === 'speed' ? SVG_SPEED : SVG_ZOOM);
        if (btnSeekMode) setHtmlIfChanged(btnSeekMode, seekMode === 'sec' ? SVG_SEC : SVG_FRAME);
        if (btnSeekVal) setHtmlIfChanged(btnSeekVal, `<span>${seekMode === 'sec' ? seekSec + 's' : fpsMode + i18n.frameUnit}</span>`);
        if (btnFit) setHtmlIfChanged(btnFit, SVG_FIT);
        if (btnShot) setHtmlIfChanged(btnShot, SVG_SHOT);
        if (btnCopy) setHtmlIfChanged(btnCopy, SVG_COPY);
        if (btnPip) setHtmlIfChanged(btnPip, SVG_PIP);

        if (btnAb && vState.abLoop) {
            if (vState.abLoop.state === 0) {
                setHtmlIfChanged(btnAb, `<span>A·B</span>`);
            } else if (vState.abLoop.state === 1) {
                setHtmlIfChanged(btnAb, `<span style="color:var(--gt-pb-color, #FF6699);">A·</span>`);
            } else {
                setHtmlIfChanged(btnAb, `<span style="color:var(--gt-pb-color, #FF6699);">A↔B</span>`);
            }
        }

        if (btnAbc && vState.abLoop) {
            if (vState.abLoop.state === 2 || vState.abLoop.state === 3) {
                btnAbc.classList.remove('hidden-by-state');
                const mainColor = 'var(--gt-pb-color, #FF6699)';
                const compColor = 'var(--gt-ab-color, #00FFCC)';
                if (vState.abLoop.state === 2) {
                    setHtmlIfChanged(btnAbc, `<span style="color:${mainColor}; font-weight:900; text-shadow: 0 0 2px rgba(0,0,0,0.5);">‖ C</span>`);
                } else {
                    setHtmlIfChanged(btnAbc, `<span style="color:${compColor}; font-weight:900; text-shadow: 0 0 2px rgba(0,0,0,0.5);">▶ C</span>`);
                }
            } else {
                btnAbc.classList.add('hidden-by-state');
            }
        }

        if (btnXMode) {
            btnXMode.style.color = isXModeFsOn(getSiteXMode()) ? 'var(--gt-pb-color, #FF6699)' : '#ffffff';
            setHtmlIfChanged(btnXMode, SVG_XMODE);
        }

        // 状态显隐（hidden-by-state）归 renderIcons；layoutColumns 排版时据此数可见按钮，
        // 故两者都调时必须先 render 后 layout（updateUIState 已保证顺序）
        if (vState.isScreenLocked) {
            if (shield) shield.style.display = 'block';
            [btnMode, btnRot, btnRst, btnZoomRst, btnSeekMode, btnSeekVal, btnFit, btnShot, btnCopy, btnPip, btnAb, btnXMode].forEach(b => b?.classList.add('hidden-by-state'));
        } else {
            if (shield) shield.style.display = 'none';
            [btnMode, btnSeekMode, btnSeekVal, btnFit, btnShot, btnCopy, btnPip, btnAb, btnXMode].forEach(b => b?.classList.remove('hidden-by-state'));
            if (btnRot) { if (isFS) btnRot.classList.remove('hidden-by-state'); else btnRot.classList.add('hidden-by-state'); }
            if (btnRst) { if (Math.abs((video.playbackRate || 1.0) - 1.0) > 0.05) btnRst.classList.remove('hidden-by-state'); else btnRst.classList.add('hidden-by-state'); }
            if (btnZoomRst) { if (vState.scale > 1.0) btnZoomRst.classList.remove('hidden-by-state'); else btnZoomRst.classList.add('hidden-by-state'); }
        }
    };

    // hj58：最终钳制——所有 UI 层内按钮（默认 CSS 定位/展开列/toggle）不得越出 UI 层。
    // 默认定位在小高度/窄宽下 top 可达 122*S、AB 横向 offset 可越界，这里统一收回。
    const clampUiButtons = (video) => {
        const uiLayer = video && video.gtUI;
        if (!uiLayer) return;
        const ur = uiLayer.getBoundingClientRect();
        if (!ur || ur.width < 20 || ur.height < 20) return;
        uiLayer.querySelectorAll('.gt-btn-base').forEach(b => {
            if (b.classList.contains('gt-col-hidden') || b.classList.contains('hidden-by-state')) return;
            if (b.parentNode !== uiLayer) return;
            const r = b.getBoundingClientRect();
            if (!r || r.width === 0 || r.height === 0) return;
            const gap = 2;
            let dx = 0, dy = 0;
            if (r.left < ur.left + gap) dx = ur.left + gap - r.left;
            else if (r.right > ur.right - gap) dx = ur.right - gap - r.right;
            if (r.top < ur.top + gap) dy = ur.top + gap - r.top;
            else if (r.bottom > ur.bottom - gap) dy = ur.bottom - gap - r.bottom;
            if (!dx && !dy) return;
            const left = Math.max(gap, Math.min(r.left - ur.left + dx, Math.max(gap, ur.width - r.width - gap)));
            const top = Math.max(gap, Math.min(r.top - ur.top + dy, Math.max(gap, ur.height - r.height - gap)));
            b.style.setProperty('left', `${Math.round(left)}px`, 'important');
            b.style.setProperty('right', 'auto', 'important');
            b.style.setProperty('top', `${Math.round(top)}px`, 'important');
            b.style.setProperty('transform', 'none', 'important');
        });
    };

    const layoutColumns = (root, video, btns) => {
        if (!video || !video.gtUI || !video.gtState) return;
        const uiLayer = video.gtUI;
        const { btnAb, btnAbc } = btns || collectUiButtons(video);
        const isFS = !!getFS() || (root && root.classList && root.classList.contains('gt-fullscreen-active'));
        const vState = video.gtState;
        const activeFloats = getActiveFloatIcons();

        // 【动画闪烁修复】：精准判定是否需要转移节点，避免反复插拔 DOM 导致动画重置
        Object.keys(floatMap).forEach(key => {
            const cls = floatMap[key];
            const btn = getBtnRef(video, cls);
            if (!btn) return;

            const shouldFloat = (!isFS && activeFloats.includes(key));

            if (shouldFloat && video.gtFloatBar) {
                // 如果应该在悬浮窗且当前不在，才发生 DOM 转移
                if (btn.parentNode !== video.gtFloatBar) {
                    video.gtFloatBar.appendChild(btn);
                    btn.style.position = 'relative';
                    btn.style.display = 'flex';
                    btn.classList.remove('gt-col-hidden', 'hidden-by-state');
                }
            } else {
                // 如果不该悬浮且当前还在悬浮窗内，则回收至原生图层
                if (btn.parentNode !== uiLayer) {
                    uiLayer.appendChild(btn);
                    btn.style.position = 'absolute';
                    btn.style.display = '';
                }
                // 原生层专属逻辑：隐藏独立版拷贝按钮
                if (cls === 'gt-copy-btn' && btn.parentNode === uiLayer) {
                    btn.classList.add('gt-col-hidden');
                    btn.style.display = 'none';
                }
            }
        });

        if (!isFS && activeFloats.length > 0 && video.gtFloatBar) {
            updateFloatBarPos(video);
        }

        const colL = getColStyle('l');
        const colR = getColStyle('r');
        const tglL = getRef(video, 'tglL', '.gt-toggle-l');
        const tglR = getRef(video, 'tglR', '.gt-toggle-r');
        if (vState.expL === undefined) vState.expL = false;
        if (vState.expR === undefined) vState.expR = false;

        const applyColLayout = (side, tgl, colType, expState, btnList) => {
            if (!tgl) return;
            const isFloated = (clsName) => (!isFS && activeFloats.some(key => floatMap[key] === clsName));
            // 按钮引用只查一轮（gtRefs），下面各分支复用，不再每轮 querySelector
            const btnEls = {}; btnList.forEach(cls => { btnEls[cls] = getBtnRef(video, cls); });

            if (colType === 0) {
                tgl.style.display = 'none';
                btnList.forEach(cls => {
                    if (isFloated(cls)) return;
                    const b = btnEls[cls];
                    if (b) { b.classList.remove('gt-col-hidden'); b.style.removeProperty('top'); b.style.removeProperty('left'); b.style.removeProperty('right'); b.style.removeProperty('margin'); b.style.removeProperty('transform'); }
                });
                if (side === 'l') { [btnAb, btnAbc].forEach(b => { if (b) { b.classList.remove('gt-col-hidden'); b.style.removeProperty('top'); b.style.removeProperty('left'); b.style.removeProperty('right'); b.style.removeProperty('margin'); } }); }
                return;
            }

            tgl.style.display = 'flex';

            const uiRect = uiLayer.getBoundingClientRect();
            const cw = uiRect.width || window.innerWidth;
            const ch = uiRect.height || window.innerHeight;

            const S = getDeviceScale(ch, video.dataset.gtIsPreview === 'true', nativeVideoEl === video);
            const FS = S > 1.0 ? S * 0.5 : 1.0;
            const bHeight = isFS ? 38 * FS : 26 * S;
            const tglWidth = Math.max(bHeight, tgl.getBoundingClientRect().width);

            const anchor = calcColumnAnchor(side, cw, ch, tglWidth, bHeight, isFS);
            const currentX = anchor.x, currentRight = anchor.right, currentY = anchor.y;
            applyColumnAnchor(tgl, side, anchor);

            if (expState) {
                const margin = 10;
                let top = currentY + bHeight + margin;

                let visCount = 0;
                btnList.forEach(cls => {
                    if (isFloated(cls)) return;
                    const b = btnEls[cls];
                    if (b && !b.classList.contains('hidden-by-state')) visCount++;
                });
                // hj58：列高超可用高度时压缩步距（可轻微重叠）而不是溢出底部；
                // 优先 toggle 下方，放不下翻到上方，仍放不下贴顶压缩
                let step = bHeight + 5;
                const availBelow = ch - margin - top;
                const availAbove = currentY - margin * 2;
                if (visCount > 0 && visCount * step > availBelow) {
                    if (visCount * step <= availAbove) {
                        top = currentY - margin - visCount * step;
                    } else {
                        const avail = Math.max(availBelow, availAbove, ch - margin * 2);
                        step = Math.max(14, Math.min(step, avail / visCount));
                        top = availBelow >= availAbove ? top : Math.max(margin, currentY - margin - visCount * step);
                        if (top + visCount * step > ch - margin) top = Math.max(margin, ch - margin - visCount * step);
                    }
                }
                top = Math.max(margin, Math.min(top, Math.max(margin, ch - margin - bHeight)));

                let renderIndex = 0;
                let firstVisibleTop = null;
                btnList.forEach((cls) => {
                    const b = btnEls[cls];
                    if (!b) return;
                    if (isFloated(cls)) return;

                    b.classList.remove('gt-col-hidden');

                    if (!b.classList.contains('hidden-by-state')) {
                        const currentTop = Math.max(margin, Math.min(top + renderIndex * step, Math.max(margin, ch - margin - bHeight)));
                        if (firstVisibleTop === null) firstVisibleTop = currentTop;

                        b.style.setProperty('top', `${currentTop}px`, 'important');
                        if (side === 'l') {
                            b.style.setProperty('left', `${currentX}px`, 'important');
                            b.style.setProperty('right', `auto`, 'important');
                        } else {
                            b.style.setProperty('right', `${currentRight}px`, 'important');
                            b.style.setProperty('left', `auto`, 'important');
                        }

                        b.style.setProperty('transform', 'none', 'important');
                        renderIndex++;
                    }
                });

                if (side === 'l' && firstVisibleTop !== null) {
                    const abBtn = btnAb, abcBtn = btnAbc;
                    const offset1 = isFS ? 48 * FS : 36 * S;
                    const offset2 = isFS ? 102 * FS : 76 * S;
                    if (abBtn) { abBtn.classList.remove('gt-col-hidden'); abBtn.style.setProperty('top', `${firstVisibleTop}px`, 'important'); abBtn.style.setProperty('left', `${Math.max(2, Math.min(currentX + offset1, cw - (isFS ? 48 * FS : 36 * S) - 2))}px`, 'important'); abBtn.style.setProperty('right', `auto`, 'important'); abBtn.style.setProperty('transform', 'none', 'important'); }
                    if (abcBtn) { abcBtn.classList.remove('gt-col-hidden'); abcBtn.style.setProperty('top', `${firstVisibleTop}px`, 'important'); abcBtn.style.setProperty('left', `${Math.max(2, Math.min(currentX + offset2, cw - (isFS ? 36 * FS : 28 * S) - 2))}px`, 'important'); abcBtn.style.setProperty('right', `auto`, 'important'); abcBtn.style.setProperty('transform', 'none', 'important'); }
                }

            } else {
                btnList.forEach(cls => {
                    if (isFloated(cls)) return;
                    const b = btnEls[cls];
                    if (b) { b.classList.add('gt-col-hidden'); b.style.removeProperty('transform'); }
                });
                if (side === 'l') { [btnAb, btnAbc].forEach(b => { if (b) b.classList.add('gt-col-hidden'); }); }
            }
        };

        if (tglL && tglR) {
            if (!vState.isScreenLocked) {
                // 折叠按钮文本先刷新再量宽定位（信息模式宽度随文本变）；原实现左右各调一次，合并为一次
                if (colL > 0 || colR > 0) updateToggleText(video);
                applyColLayout('l', tglL, colL, vState.expL, ['gt-rotate-btn', 'gt-seek-mode-btn', 'gt-seek-val-btn', 'gt-fit-btn', 'gt-shot-btn', 'gt-reset-speed-btn']);
                applyColLayout('r', tglR, colR, vState.expR, ['gt-pip-btn', 'gt-lock-btn', 'gt-mode-btn', 'gt-reset-zoom-btn', 'gt-xmode-btn']);
            } else {
                tglL.style.display = 'none'; tglR.style.display = 'none';
            }
        }
        clampUiButtons(video); // hj58
    };

    // 全量刷新组合：配置变更/全屏同步/触摸开始等状态可能多处变化时用；只改图标或只改布局的调用点直接调单项
    const updateUIState = (root, video) => {
        if (!video || !video.gtUI) return;
        applyFixedScale(root || video.gtRoot, video, video.gtUI, nativeVideoEl === video); // hj58：几何/缩放随视频尺寸重算
        syncMiniProgressYield(video); // hj57：迷你条避让站点进度条（内部 700ms 节流，wakeUpUI 经此覆盖）
        const btns = collectUiButtons(video);
        renderIcons(root, video, btns);
        layoutColumns(root, video, btns);
    };

    // hj55 回退 A6 拆分调用约定：wakeUpUI 恢复先做完整 updateUIState 再显隐计时。
    // 拆分后多处调用点只 wakeUpUI 不刷新，图标/布局停留在旧状态（按钮消失/错位）；
    // 图标已有 diff、布局开销可接受，可靠性优先。
    const wakeUpUI = (root, video) => {
        if (!video || !video.gtUI) return;
        try { updateUIState(root, video); } catch (e) { gtWarn('wakeUpUI refresh', e); }
        const uiLayer = video.gtUI;

        uiLayer.classList.add('gt-ui-visible');
        uiLayer.classList.add('gt-ui-arming');
        if (uiLayer._gtArmTimer) clearTimeout(uiLayer._gtArmTimer);
        uiLayer._gtArmTimer = setTimeout(() => { uiLayer.classList.remove('gt-ui-arming'); }, 420);
        if (video.gtFloatBar) {
            video.gtFloatBar.classList.add('gt-ui-visible');
            updateFloatBarPos(video);
        }

        if (video.gtUITimer) clearTimeout(video.gtUITimer);
        video.gtUITimer = setTimeout(() => {
            uiLayer.classList.remove('gt-ui-visible');
            if (video.gtFloatBar) video.gtFloatBar.classList.remove('gt-ui-visible');
            if (video.gtState) { video.gtState.expL = false; video.gtState.expR = false; }
            layoutColumns(root, video); // 计时隐藏只收起左右列，图标状态未变不重刷
        }, CFG.uiTimeout);
    };

    const hideUI = (video) => {
        if (video && video.gtUI) {
            video.gtUI.classList.remove('gt-ui-visible');
            if (video.gtFloatBar) video.gtFloatBar.classList.remove('gt-ui-visible');
            if (video.gtState) { video.gtState.expL = false; video.gtState.expR = false; layoutColumns(video.gtRoot, video); }
            if (video.gtUITimer) clearTimeout(video.gtUITimer);
        }
    };

    const applyTransform = (video) => {
        if(!video || !video.gtState) return;
        const vState = video.gtState;
        if (vState.scale <= 1.05) { 
            vState.scale = 1.0; vState.panX = 0; vState.panY = 0; 
        } else {
            const mX = (video.clientWidth * vState.scale - video.clientWidth) / 2, mY = (video.clientHeight * vState.scale - video.clientHeight) / 2;
            vState.panX = Math.max(-mX, Math.min(mX, vState.panX)); vState.panY = Math.max(-mY, Math.min(mY, vState.panY));
        }
        // transition/will-change 只在缩放手势/缩放状态下加（B11），松手且 scale 回到 1 时由 onEnd 移除还原
        setGestureStyle(video, 'transition', 'none');
        setGestureStyle(video, 'will-change', 'transform');
        video.style.transform = `translate(${vState.panX}px, ${vState.panY}px) scale(${vState.scale})`;
    };

    // 倍速节流状态已收敛入 GS（B8）
    const setRateThrottled = (v, rate) => { GS.pendingRate = rate; const now = Date.now(); if (now - GS.lastRateUpdateTime > 150) { v.playbackRate = GS.pendingRate; GS.lastRateUpdateTime = now; GS.pendingRate = null; } };

    const bindTap = (btn, handler) => {
        // 键盘可达（C13）：div 按钮统一补 role/tabindex，Enter/Space 走同一 wrap
        //（300ms 防重入与手势屏蔽期判断一致），Space preventDefault 防页面滚动；触摸/click 不变。
        // 注：UI 隐藏时按钮 opacity:0 仍可 Tab 到，:focus-visible 规则会将其显形描边
        btn.setAttribute('role', 'button'); btn.tabIndex = 0;
        let lastExec = 0;
        const wrap = (e) => {
            e.stopPropagation(); e.stopImmediatePropagation(); if (e.type === 'touchend' && e.cancelable) e.preventDefault();
            const now = Date.now(); if (now - lastExec < 300) return; if (now < GS.blockGestureUntil) return; lastExec = now; handler(e); 
            const icon = btn.querySelector('svg') || btn.querySelector('span');
            if (icon) { icon.classList.remove('gt-pop-anim'); void icon.offsetWidth; icon.classList.add('gt-pop-anim'); }
        };
        btn.addEventListener('touchend', wrap, {passive: false, capture: true}); btn.addEventListener('click', wrap, {capture: true});
        btn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) wrap(e); } });
        ['touchstart', 'mousedown', 'pointerdown', 'mouseup', 'pointerup', 'contextmenu', 'dblclick'].forEach(evt => { btn.addEventListener(evt, (e)=>{e.stopPropagation(); e.stopImmediatePropagation();}, { capture: true, passive: false }); });
    };

    const buildUI = (root, video) => {
        const uid = 'gt-ui-' + Math.random().toString(36).substr(2, 9);
        let uiLayer = document.createElement('div');
        uiLayer.id = uid;
        uiLayer.className = 'gt-ui-layer';
        uiLayer.dataset.gtOwner = video.gtUid || (video.gtUid = 'v' + Math.random().toString(36).substr(2, 9)); // UI 层归属标记，供按视频隔离清理
        
        const isNativeFull = nativeVideoEl === video;
        
        // 样式走全局 GT_UI_CSS，这里只按本视频缩放设置 CSS 变量与原生全屏标记
        applyFixedScale(root, video, uiLayer, isNativeFull);

        const bar = document.createElement('div'); bar.className = 'gt-mini-progress'; 
        bar.innerHTML = TT('<div class="gt-ab-marker-a" style="display:none;"></div><div class="gt-ab-marker-b" style="display:none;"></div><div class="gt-buffer"></div><div class="gt-fill"></div><div class="gt-seek-marker" style="opacity:0;"></div>');
        uiLayer.appendChild(bar); 
        
        const shield = document.createElement('div'); shield.className = 'gt-lock-shield';
        const blk = (e) => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); wakeUpUI(root, video); };
        ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'touchstart', 'touchend'].forEach(evt => shield.addEventListener(evt, blk, {capture:true, passive:false}));
        uiLayer.appendChild(shield);

        const rBtn = document.createElement('div'); rBtn.className = 'gt-btn-base gt-rotate-btn'; rBtn.innerHTML = TT(`<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><polyline points="3 3 3 8 8 8"></polyline></svg>`);
        bindTap(rBtn, () => { toggleOrientation(); wakeUpUI(root, video); }); uiLayer.appendChild(rBtn);
        const smBtn = document.createElement('div'); smBtn.className = 'gt-btn-base gt-seek-mode-btn';
        bindTap(smBtn, () => { seekMode = seekMode === 'sec' ? 'frame' : 'sec'; GM_setValue('gt_seek_mode', seekMode); broadcastSavedConfig({ type: 'gt_seek_update' }); showMsg(seekMode==='sec'?i18n.switchSec:i18n.switchFrame, video); renderIcons(root, video); wakeUpUI(root, video); }); uiLayer.appendChild(smBtn);
        const svBtn = document.createElement('div'); svBtn.className = 'gt-btn-base gt-seek-val-btn';
        bindTap(svBtn, () => { if(seekMode==='sec'){ const a=[10,15,30,1,5]; seekSec=a[(a.indexOf(seekSec)+1)%a.length]; GM_setValue('gt_seek_sec', seekSec); showMsg(`${i18n.step}: ${seekSec}s`, video);} else { fpsMode=fpsMode===30?60:30; GM_setValue('gt_fps', fpsMode); showMsg(`${i18n.fps}: ${fpsMode}`, video); } broadcastSavedConfig({ type: 'gt_seek_update' }); renderIcons(root, video); wakeUpUI(root, video); }); uiLayer.appendChild(svBtn);
        
        const fitBtn = document.createElement('div'); fitBtn.className = 'gt-btn-base gt-fit-btn'; fitBtn.innerHTML = TT(SVG_FIT);
        bindTap(fitBtn, () => {
            const fits = ['contain', 'cover', 'fill'];
            const current = video.style.objectFit || 'contain';
            const next = fits[(fits.indexOf(current) + 1) % fits.length];
            video.style.objectFit = next;
            showMsg(next === 'cover' ? i18n.fitCover : (next === 'fill' ? i18n.fitFill : i18n.fitContain), video);
            wakeUpUI(root, video);
        });
        uiLayer.appendChild(fitBtn);

        const shotBtn = document.createElement('div'); shotBtn.className = 'gt-btn-base gt-shot-btn'; shotBtn.innerHTML = TT(SVG_SHOT);
        bindTap(shotBtn, () => {
            try {
                if (!video.videoWidth || !video.videoHeight) throw new Error('no frame');
                const canvas = document.createElement('canvas');
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
                const saveShot = (href, revoke) => {
                    const a = document.createElement('a');
                    a.href = href;
                    a.download = `Screenshot_${Math.floor(Date.now()/1000)}.png`;
                    a.click();
                    if (revoke) setTimeout(() => URL.revokeObjectURL(href), 4000);
                    showMsg(i18n.shotSaved, video);
                };
                // toBlob 异步编码，避免 4K 帧 toDataURL 同步卡主线程；跨域污染时回调 blob 为 null
                if (canvas.toBlob) canvas.toBlob((blob) => { if (blob) saveShot(URL.createObjectURL(blob), true); else showMsg(i18n.shotFailed, video); }, 'image/png');
                else saveShot(canvas.toDataURL('image/png'), false);
            } catch (e) {
                showMsg(i18n.shotFailed, video);
            }
            wakeUpUI(root, video);
        });
        uiLayer.appendChild(shotBtn);

        const copyBtn = document.createElement('div'); copyBtn.className = 'gt-btn-base gt-copy-btn gt-col-hidden'; copyBtn.style.display = 'none'; copyBtn.innerHTML = TT(SVG_COPY);
        bindTap(copyBtn, () => {
            let src = video.src; if (!src || src.startsWith('blob:')) { const s = video.querySelector('source'); if (s && s.src) src = s.src; }
            if (src && !src.startsWith('blob:')) { GM_setClipboard(src); showMsg(i18n.copyVid, video); } else { GM_setClipboard(window.location.href); showMsg(i18n.copyWeb, video); }
            wakeUpUI(root, video);
        });
        uiLayer.appendChild(copyBtn);

        const abBtn = document.createElement('div'); abBtn.className = 'gt-btn-base gt-ab-btn';
        bindTap(abBtn, () => {
            if (!video.gtState || !video.gtState.abLoop) return;
            const s = video.gtState.abLoop;
            if (s.state === 0) {
                s.a = video.currentTime; s.state = 1;
                showMsg(i18n.abA + formatTime(s.a), video);
            } else if (s.state === 1) {
                s.b = video.currentTime;
                if (s.b <= s.a + 1.0) {
                    showMsg(i18n.abErr, video);
                    s.state = 0; s.a = -1; s.b = -1;
                } else {
                    s.state = 2;
                    showMsg(i18n.abB, video);
                }
            } else {
                s.state = 0; s.a = -1; s.b = -1;
                showMsg(i18n.abClear, video);
            }
            updateUIState(root, video);
            wakeUpUI(root, video);
        });
        uiLayer.appendChild(abBtn);

        const abcBtn = document.createElement('div'); abcBtn.className = 'gt-btn-base gt-abc-btn hidden-by-state';
        bindTap(abcBtn, () => {
            if (!video.gtState || !video.gtState.abLoop) return;
            const s = video.gtState.abLoop;
            if (s.state === 2) {
                s.state = 3; 
                showMsg(i18n.abPause, video);
            } else if (s.state === 3) {
                s.state = 2; 
                showMsg(i18n.abResume, video);
            }
            renderIcons(root, video);
            wakeUpUI(root, video);
        });
        uiLayer.appendChild(abcBtn);

        const xBtn = document.createElement('div'); xBtn.className = 'gt-btn-base gt-xmode-btn';
        xBtn.innerHTML = TT(SVG_XMODE); 
        bindTap(xBtn, () => {
            const currentMode = getSiteXMode();
            const nextMode = currentMode ^ 2; 
            setSiteXMode(nextMode);
            applyXModeCss();
            broadcastSavedConfig({ type: 'gt_xmode_update', val: nextMode }); // 已落盘，其它 frame 经 GM 监听刷新
            
            showMsg(isXModeFsOn(nextMode) ? i18n.xModeFSToggleOn : i18n.xModeFSToggleOff, video);
            
            wakeUpUI(root, video);
        });
        uiLayer.appendChild(xBtn);

        if (document.pictureInPictureEnabled) {
            const pipBtn = document.createElement('div'); pipBtn.className = 'gt-btn-base gt-pip-btn'; pipBtn.innerHTML = TT(SVG_PIP);
            bindTap(pipBtn, () => {
                if (document.pictureInPictureElement) document.exitPictureInPicture();
                else video.requestPictureInPicture().catch(() => showMsg(i18n.pipFailed, video));
                wakeUpUI(root, video);
            });
            uiLayer.appendChild(pipBtn);
        }

        const lBtn = document.createElement('div'); lBtn.className = 'gt-btn-base gt-lock-btn';
        bindTap(lBtn, () => { if(!video.gtState)return; video.gtState.isScreenLocked = !video.gtState.isScreenLocked; if(video.gtState.isScreenLocked){ const r=video.getBoundingClientRect(); const clk=new MouseEvent('click', {bubbles:true, cancelable:true, clientX:r.left+r.width/2, clientY:r.top+r.height/2}); video.dispatchEvent(clk); } updateUIState(root, video); wakeUpUI(root, video); }); uiLayer.appendChild(lBtn);
        const mBtn = document.createElement('div'); mBtn.className = 'gt-btn-base gt-mode-btn';
        bindTap(mBtn, () => { if(!video.gtState)return; video.gtState.pinchMode = video.gtState.pinchMode==='speed'?'zoom':'speed'; renderIcons(root, video); wakeUpUI(root, video); showMsg(video.gtState.pinchMode==='speed'? i18n.twoFingerSpeed : i18n.twoFingerPan, video); }); uiLayer.appendChild(mBtn);
        const rstBtn = document.createElement('div'); rstBtn.className = 'gt-btn-base gt-reset-speed-btn'; rstBtn.innerHTML = TT(`<span>1.0x</span>`);
        bindTap(rstBtn, () => { video.playbackRate = 1.0; showMsg(i18n.resetSpeed, video); updateUIState(root, video); wakeUpUI(root, video); }); uiLayer.appendChild(rstBtn);
        const zoomRstBtn = document.createElement('div'); zoomRstBtn.className = 'gt-btn-base gt-reset-zoom-btn'; zoomRstBtn.innerHTML = TT(SVG_RESET_ZOOM);
        bindTap(zoomRstBtn, () => { if(!video.gtState)return; video.gtState.scale = 1.0; video.gtState.panX = 0; video.gtState.panY = 0; if (video.parentNode && video.parentNode.dataset.gtOverflow) { video.parentNode.style.overflow = video.parentNode.dataset.gtOverflow; } video.style.transform = ''; clearVideoGestureStyles(video, root); showMsg(i18n.resetZoom, video); updateUIState(root, video); wakeUpUI(root, video); }); uiLayer.appendChild(zoomRstBtn);
        
        const tglL = document.createElement('div'); tglL.className = 'gt-btn-base gt-toggle-btn gt-toggle-l hidden-by-state'; makeToggleDraggable(tglL, 'l', video); uiLayer.appendChild(tglL);
        const tglR = document.createElement('div'); tglR.className = 'gt-btn-base gt-toggle-btn gt-toggle-r hidden-by-state'; makeToggleDraggable(tglR, 'r', video); uiLayer.appendChild(tglR);

        if (root.shadowRoot) {
            // 全局样式不穿透 Shadow DOM：同一份静态表在 shadow 内只注入一次
            if (!root.shadowRoot.querySelector('style.gt-ui-global-style')) {
                const shadowStyle = document.createElement('style');
                shadowStyle.className = 'gt-ui-global-style';
                shadowStyle.textContent = GT_UI_CSS;
                root.shadowRoot.appendChild(shadowStyle);
            }
            root.shadowRoot.appendChild(uiLayer);
        } else {
            const style = window.getComputedStyle(root);
            if (style.position === 'static' && nativeVideoEl !== video) root.style.position = 'relative';
            root.appendChild(uiLayer);
        }
        // 节点引用缓存随 UI 构建刷新（重建时整体覆盖，toast/HUD 等懒创建节点由各自逻辑补入）
        video.gtRefs = {};
        [['miniBar', '.gt-mini-progress'], ['fill', '.gt-mini-progress .gt-fill'], ['buffer', '.gt-mini-progress .gt-buffer'], ['markerA', '.gt-mini-progress .gt-ab-marker-a'], ['markerB', '.gt-mini-progress .gt-ab-marker-b'], ['seekMarker', '.gt-seek-marker'], ['shield', '.gt-lock-shield'], ['tglL', '.gt-toggle-l'], ['tglR', '.gt-toggle-r']].forEach(([k, sel]) => { const el = uiLayer.querySelector(sel); if (el) video.gtRefs[k] = el; });
        ['gt-lock-btn', 'gt-mode-btn', 'gt-rotate-btn', 'gt-reset-speed-btn', 'gt-reset-zoom-btn', 'gt-seek-mode-btn', 'gt-seek-val-btn', 'gt-fit-btn', 'gt-shot-btn', 'gt-copy-btn', 'gt-pip-btn', 'gt-ab-btn', 'gt-abc-btn', 'gt-xmode-btn'].forEach(cls => { const el = uiLayer.querySelector('.' + cls); if (el) video.gtRefs[cls] = el; });
        return uiLayer;
    };

    const checkAndBuildUI = (root, video) => {
        if (!video.gtState) {
            video.gtState = createVideoState();
        }
        if (!video.gtState.abLoop) {
            video.gtState.abLoop = { state: 0, a: -1, b: -1 };
        }
        if (root && root.classList) root.classList.add('gt-player-root');

        const container = root.shadowRoot || root;
        
        Array.from(container.children).forEach(child => {
            // UI 层按视频隔离：只清理同一视频的旧层，不再删除同一播放器根内其他视频的 UI
            if (child.classList && child.classList.contains('gt-ui-layer') && child !== video.gtUI && video.gtUid && child.dataset.gtOwner === video.gtUid) {
                child.remove();
            }
        });

        if (video.gtUI) {
            if (video.gtUI.parentNode !== container) container.appendChild(video.gtUI);
            if (typeof applyFixedScale === 'function') applyFixedScale(root, video, video.gtUI, nativeVideoEl === video);
        } else {
            video.gtUI = buildUI(root, video);
        }
        
        return video.gtUI;
    };

    // 氛围灯循环单入口：rAF ID 统一记录在 gtAmbientLoop，重复 play/seeked 不起第二条循环
