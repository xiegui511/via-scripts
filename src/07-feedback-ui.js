    const getRef = (video, key, selector) => {
        if (!video || !video.gtUI) return null;
        const refs = video.gtRefs || (video.gtRefs = {});
        let el = refs[key];
        if (el && el.isConnected) return el;
        el = video.gtUI.querySelector(selector);
        if (el) refs[key] = el; else delete refs[key];
        return el;
    };
    // 按钮可能被转移到悬浮栏：缓存命中且仍连接就直接用，查找时双向寻址
    const getBtnRef = (video, cls) => {
        if (!video) return null;
        const refs = video.gtRefs || (video.gtRefs = {});
        let el = refs[cls];
        if (el && el.isConnected) return el;
        el = (video.gtUI ? video.gtUI.querySelector('.' + cls) : null) || (video.gtFloatBar ? video.gtFloatBar.querySelector('.' + cls) : null);
        if (el) refs[cls] = el; else delete refs[cls];
        return el;
    };
    // innerHTML diff：内容没变就不重写，避免每次 updateUIState 销毁重建全部 SVG
    const setHtmlIfChanged = (el, html) => { if (el && el._gtHtml !== html) { el._gtHtml = html; el.innerHTML = TT(html); } };

    const showMsg = (txt, video = null, duration = 800) => {
        const owner = (video && video.gtUI) ? video : (GS.targetV && GS.targetV.gtUI ? GS.targetV : null);
        let uiLayer = owner ? owner.gtUI : null; let t;
        if (uiLayer) {
            t = getRef(owner, 'toast', '.gt-toast');
            if (!t) { t = document.createElement('div'); t.className = 'gt-toast'; uiLayer.appendChild(t); owner.gtRefs.toast = t; } t.style.position = 'absolute';
        } else {
            t = document.getElementById('gt-toast-global');
            if (!t) { t = document.createElement('div'); t.id = 'gt-toast-global'; t.className = 'gt-toast'; (document.body || document.documentElement).appendChild(t); }
            t.style.position = 'fixed'; t.style.zIndex = '2147483647';
            const isFS = !!getFS() || (GS.targetP && GS.targetP.classList.contains('gt-fullscreen-active'));
            const baseS = getDeviceScale(window.innerHeight, false), TS = baseS > 1.0 ? baseS * 0.75 : baseS, FS = baseS > 1.0 ? baseS * 0.5 : 1.0; 
            const activeS = isFS ? FS : TS;
            t.style.padding = `${4 * activeS}px ${10 * activeS}px`; t.style.borderRadius = `${4 * activeS}px`; t.style.fontSize = `${14 * activeS}px`; t.style.textShadow = `0 0 ${2 * activeS}px #000`;
        }
        t.innerText = txt; t.classList.add('show');
        t._gtShownAt = Date.now(); t._gtDuration = duration; // hj56：看门狗兜底隐藏的时间戳
        if (t.gtTimer) clearTimeout(t.gtTimer); t.gtTimer = setTimeout(() => t.classList.remove('show'), duration);
    };

    const updateRateHud = (video, rate, progress = 0, locked = false) => {
        const owner = (video && video.gtUI) ? video : (GS.targetV && GS.targetV.gtUI ? GS.targetV : null);
        const uiLayer = owner ? owner.gtUI : null;
        if (!uiLayer) return;
        let hud = getRef(owner, 'rateHud', '.gt-rate-hud');
        if (!hud) {
            hud = document.createElement('div');
            hud.className = 'gt-rate-hud';
            hud.innerHTML = TT(`<span class="gt-rh-val"></span><span class="gt-rh-sep"></span><span class="gt-rh-hint"><span class="gt-rh-up">↑</span><span class="gt-rh-ico"></span><span class="gt-rh-txt"></span></span>`);
            uiLayer.appendChild(hud);
            owner.gtRefs.rateHud = hud;
            owner.gtRefs.rhVal = hud.querySelector('.gt-rh-val'); owner.gtRefs.rhIco = hud.querySelector('.gt-rh-ico'); owner.gtRefs.rhTxt = hud.querySelector('.gt-rh-txt');
        }
        const rhVal = (owner.gtRefs.rhVal && owner.gtRefs.rhVal.isConnected) ? owner.gtRefs.rhVal : (owner.gtRefs.rhVal = hud.querySelector('.gt-rh-val'));
        rhVal.innerText = `${rate.toFixed(1)}x`;
        const wasLocked = hud.dataset.locked === '1';
        if (wasLocked !== locked || !hud.dataset.init) {
            hud.dataset.init = '1';
            hud.dataset.locked = locked ? '1' : '0';
            hud.classList.toggle('is-locked', locked);
            const ico = (owner.gtRefs.rhIco && owner.gtRefs.rhIco.isConnected) ? owner.gtRefs.rhIco : (owner.gtRefs.rhIco = hud.querySelector('.gt-rh-ico'));
            setHtmlIfChanged(ico, locked ? SVG_LOCK : SVG_UNLOCK);
            ico.classList.remove('gt-pop-anim'); void ico.offsetWidth; ico.classList.add('gt-pop-anim');
            const rhTxt = (owner.gtRefs.rhTxt && owner.gtRefs.rhTxt.isConnected) ? owner.gtRefs.rhTxt : (owner.gtRefs.rhTxt = hud.querySelector('.gt-rh-txt'));
            rhTxt.innerText = locked ? i18n.rateReleaseLock : i18n.rateSwipeLock;
        }
        // 阻尼跟随位移：随上滑进度轻柔上提，锁定后定格在 -8px
        const lift = locked ? -8 : -(progress * 6);
        hud.style.transform = `translate(-50%, ${lift.toFixed(1)}px)`;
        hud.classList.add('show'); hud._gtShownAt = Date.now(); // hj56：看门狗兜底隐藏
    };

    const hideRateHud = (video) => {
        const owner = (video && video.gtUI) ? video : (GS.targetV && GS.targetV.gtUI ? GS.targetV : null);
        if (!owner) return;
        const hud = getRef(owner, 'rateHud', '.gt-rate-hud');
        if (hud) {
            hud.classList.remove('show', 'is-locked');
            hud.dataset.locked = '0';
            hud.style.transform = 'translate(-50%, 0)';
        }
    };

    // hj56：脚本自身浮层兜底隐藏。show 类若因定时器被站点清理/异常而卡住，
    // 看门狗按显示时间戳强制移除：toast 超过 max(2s, 应有时长+0.5s)、seek-msg 超 1.5s、
    // rate-hud 非触摸中且超 1.5s。正常路径仍由各自定时器/onEnd 隐藏，这里只兜底。
    const hideStaleOverlays = () => {
        const now = Date.now();
        const checkToast = (t) => { if (t && t.classList.contains('show') && t._gtShownAt && now - t._gtShownAt > Math.max(2000, (t._gtDuration || 800) + 500)) t.classList.remove('show'); };
        checkToast(document.getElementById('gt-toast-global'));
        document.querySelectorAll('video').forEach(v => {
            try {
                if (!v.gtUI) return;
                checkToast(getRef(v, 'toast', '.gt-toast'));
                const sm = v.gtUI.querySelector('.gt-seek-msg');
                if (sm && sm.classList.contains('show') && sm._gtShownAt && now - sm._gtShownAt > 1500) {
                    sm.classList.remove('show');
                    if (GS.activeSeekSide && !GS.isTouch) { GS.activeSeekSide = null; GS.seekAccumulator = 0; }
                }
                const hud = getRef(v, 'rateHud', '.gt-rate-hud');
                if (hud && hud.classList.contains('show') && !GS.isTouch && hud._gtShownAt && now - hud._gtShownAt > 1500) hideRateHud(v);
                const marker = getRef(v, 'seekMarker', '.gt-seek-marker');
                if (marker && !GS.isTouch && marker.style.opacity === '1') marker.style.opacity = '0';
            } catch (e) { gtWarn('hideStaleOverlays', e); }
        });
    };
    // hj57：迷你进度条避让站点进度条。站点控制栏自带粗进度条时，脚本 gt-mini-progress
    // 在视频最底部同时显示会形成两条重叠；检测到站点条可见就给迷你条加独立类名隐藏
    // （只改 opacity，不动用户 gt_pb_display 对应的 --gt-pb-display-w/f 变量语义），
    // 站点控制栏自动隐藏后移除类名恢复。保守检测：候选须在视频底部区域、宽 > 视频宽 40%、
    // 高度合理、自身及祖先链实际可见；排除 gt- 元素、音量条、弹幕。检测不确定默认不隐藏。
    const isVisibleSiteProgressBar = (el, video, vRect) => {
        if (!el || !el.isConnected || el === video) return false;
        if (el.closest && el.closest('.gt-ui-layer, .gt-float-bar')) return false;
        const tag = (el.tagName || '').toLowerCase();
        if (tag === 'input' && (el.type || '').toLowerCase() !== 'range') return false;
        const label = `${el.className && el.className.baseVal !== undefined ? el.className.baseVal : (el.className || '')} ${el.id || ''} ${el.getAttribute && (el.getAttribute('aria-label') || '')}`.toLowerCase();
        if (/(^|[\s_-])gt-/.test(label)) return false;
        if (/volume|音量|danmaku|danmu|barrage|弹幕/.test(label)) return false;
        if (el.getAttribute && el.getAttribute('aria-orientation') === 'vertical') return false;
        const r = el.getBoundingClientRect();
        if (r.width <= vRect.width * 0.4 || r.width < r.height * 4) return false; // 窄/竖向多为音量条
        if (r.height < 1 || r.height > Math.min(56, Math.max(24, vRect.height * 0.25))) return false;
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        if (cx < vRect.left || cx > vRect.right) return false;
        if (cy < vRect.top + vRect.height * 0.55 || cy > vRect.bottom) return false; // 只认视频底部区域
        if (r.bottom > vRect.bottom + 8) return false;
        // 自身及祖先链可见性：站点常靠控制栏容器 opacity/display/visibility 自动隐藏，
        // 只查元素本身会在控制栏已淡出时仍误判可见、迷你条永不恢复
        let node = el;
        for (let i = 0; node && node.nodeType === 1 && i < 10; i++, node = node.parentElement) {
            const cs = getComputedStyle(node);
            if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
            const op = parseFloat(cs.opacity);
            if (Number.isFinite(op) && op < 0.05) return false;
            if (node === video.gtRoot) break;
        }
        return true;
    };
    const syncMiniProgressYield = (video, force = false) => {
        try {
            if (!video || !video.gtUI) return;
            const bar = getRef(video, 'miniBar', '.gt-mini-progress');
            if (!bar) return;
            const now = Date.now();
            if (!force && video._gtBarSyncAt && now - video._gtBarSyncAt < 700) return; // 节流：updateUIState/timeupdate 高频调用不重复查 DOM
            video._gtBarSyncAt = now;
            const root = video.gtRoot;
            // 原生直链页 root 为 body、无站点进度条：迷你条照常，也不扫全页
            if (!root || root === document.body || root === document.documentElement || nativeVideoEl === video) {
                bar.classList.remove('gt-yield-site-bar');
                return;
            }
            const vRect = video.getBoundingClientRect();
            if (vRect.width < 40 || vRect.height < 40) { bar.classList.remove('gt-yield-site-bar'); return; }
            // 缓存候选引用：仍可见直接用；断开/失效/已隐藏才重查（站点可能换了进度条节点）
            let found = null;
            const cached = video._gtSiteBarEl;
            if (cached && video._gtSiteBarRoot === root && isVisibleSiteProgressBar(cached, video, vRect)) {
                found = cached;
            } else {
                const cands = root.querySelectorAll('input[type="range"], [role="slider"], [class*="progress" i], [class*="seek" i], [class*="scrub" i]');
                for (let i = 0; i < cands.length && i < 200; i++) {
                    if (isVisibleSiteProgressBar(cands[i], video, vRect)) { found = cands[i]; break; }
                }
                video._gtSiteBarEl = found;
                video._gtSiteBarRoot = root;
            }
            bar.classList.toggle('gt-yield-site-bar', !!found);
        } catch (e) { gtWarn('syncMiniProgressYield', e); }
    };
    // 手势结束时统一收尾脚本浮层：seek marker 立即隐藏；toast 不立即隐藏（让其正常计时），
    // 但若定时器丢失则按剩余时长重新武装，保证一定会消失。
    const settleGestureOverlays = (video) => {
        try {
            if (!video || !video.gtUI) return;
            const marker = getRef(video, 'seekMarker', '.gt-seek-marker');
            if (marker) marker.style.opacity = '0';
            const t = getRef(video, 'toast', '.gt-toast');
            if (t && t.classList.contains('show') && !t.gtTimer) {
                const remain = Math.max(0, (t._gtDuration || 800) - (Date.now() - (t._gtShownAt || Date.now())));
                t.gtTimer = setTimeout(() => t.classList.remove('show'), remain);
            }
        } catch (e) { gtWarn('settleGestureOverlays', e); }
    };

    // hj56：站点 scrub HUD 兜底清理。截图中居中大黑框「33:26 / 52:44」是站点播放器自己的
    // seek HUD（脚本 toast 在 top:10% 小字、seek-msg 只显 ±秒数），站点靠松手事件隐藏它；
    // 手势拦截吞掉 touchend/pointerup/click 时它会一直挂着。已优先放行真实松手事件（见 13/14），
    // 这里再兜底：手势结束 1.2s 后无触摸时，在播放器根内找纯「时间 / 时间」文本的可见非 gt- 元素
    // （限定在视频矩形内、尺寸像 HUD、取最深层），临时 opacity:0 并记录原值，下次 touchstart 恢复。
    // 保守原则：只碰纯时间文本，不碰进度条/控件栏/弹幕；找不到就不做。
    const restoreSiteHud = (video) => {
        if (!video || !video._gtHiddenSiteHuds) return;
        video._gtHiddenSiteHuds.forEach(rec => {
            try {
                if (rec.opacity) rec.el.style.setProperty('opacity', rec.opacity, rec.priority || '');
                else rec.el.style.removeProperty('opacity');
            } catch (e) {}
        });
        video._gtHiddenSiteHuds = null;
    };
    const scheduleSiteHudCleanup = (video, root) => {
        if (!video) return;
        if (video._gtSiteHudTimer) clearTimeout(video._gtSiteHudTimer);
        video._gtSiteHudTimer = setTimeout(() => {
            video._gtSiteHudTimer = null;
            try {
                if (GS.isTouch || !video.isConnected) return; // 触摸中不清理，站点 HUD 本就该显示
                const scope = (root && root.isConnected) ? root : (video.gtRoot && video.gtRoot.isConnected ? video.gtRoot : video.parentElement);
                if (!scope || !scope.querySelectorAll) return;
                const vRect = video.getBoundingClientRect();
                if (vRect.width < 50 || vRect.height < 50) return;
                const timeRe = /^\d{1,2}:\d{2}(?::\d{2})?\s*\/\s*\d{1,2}:\d{2}(?::\d{2})?$/;
                const hidden = video._gtHiddenSiteHuds || (video._gtHiddenSiteHuds = []);
                const els = scope.querySelectorAll('*');
                const limit = Math.min(els.length, 1200);
                for (let i = 0; i < limit; i++) {
                    const el = els[i];
                    if (!el.classList || el.closest('.gt-ui-layer, .gt-float-bar')) continue;
                    if ([...el.classList].some(c => c.startsWith('gt-'))) continue;
                    const txt = (el.textContent || '').trim();
                    if (!timeRe.test(txt)) continue;
                    // 只取最深层：子元素文本同样匹配时跳过父层，避免整块容器被隐藏
                    let childMatch = false;
                    for (const ch of el.children) { if (timeRe.test((ch.textContent || '').trim())) { childMatch = true; break; } }
                    if (childMatch) continue;
                    const r = el.getBoundingClientRect();
                    if (r.width < 60 || r.width > vRect.width * 0.85 || r.height < 18 || r.height > vRect.height * 0.35) continue;
                    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
                    if (cx < vRect.left || cx > vRect.right || cy < vRect.top || cy > vRect.bottom) continue; // 必须落在视频区域内
                    const cs = window.getComputedStyle(el);
                    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
                    if (hidden.some(rec => rec.el === el)) continue;
                    hidden.push({ el, opacity: el.style.getPropertyValue('opacity'), priority: el.style.getPropertyPriority('opacity') });
                    el.style.setProperty('opacity', '0', 'important');
                }
                if (!hidden.length) video._gtHiddenSiteHuds = null;
            } catch (e) { gtWarn('siteHudCleanup', e); }
        }, 1200);
    };

    // 左右列锚点计算只此一处（B9）：按站点保存的比例位置 + 边缘间隙钳制出折叠按钮的 x/right/y；
    // bHeight 由调用方按各自口径传入（拖动后定位用 TS 口径、列布局用 S 口径，沿用原差异不改）
    const calcColumnAnchor = (side, cw, ch, tglWidth, bHeight, isFS) => {
        const posMap = gmCached('gt_btn_pos_sites', {});
        const sPos = posMap[getTopHost()] && posMap[getTopHost()][side];
        let pXorR = 0.01, py = 0.2;
        if (Array.isArray(sPos)) {
            // hj58：保存比例先钳到 [0,1] 并防 NaN/旧数据，窄屏/竖屏下再按像素钳制
            if (Number.isFinite(sPos[0])) pXorR = Math.max(0, Math.min(1, sPos[0]));
            if (side === 'r' && pXorR > 0.5) pXorR = 1.0 - pXorR;
            if (Number.isFinite(sPos[1])) py = Math.max(0, Math.min(1, sPos[1]));
        }
        cw = Math.max(40, Number.isFinite(cw) ? cw : 40);
        ch = Math.max(40, Number.isFinite(ch) ? ch : 40);
        const edgeGapX = Math.min(isFS ? 35 : 4, Math.max(2, cw / 8));
        const edgeGapY = isFS ? 5 : 4;
        tglWidth = Math.max(20, Math.min(Number.isFinite(tglWidth) ? tglWidth : 26, cw - edgeGapX * 2));
        bHeight = Math.max(16, Math.min(Number.isFinite(bHeight) ? bHeight : 26, ch - edgeGapY * 2));
        pXorR = Math.max(0, Math.min(pXorR, Math.max(0, (cw - tglWidth - edgeGapX) / cw)));
        py = Math.max(0, Math.min(py, Math.max(0, (ch - bHeight - edgeGapY) / ch)));
        const y = Math.max(edgeGapY, Math.min(Math.max(edgeGapY, ch - bHeight - edgeGapY), py * ch));
        // 优先留在本侧半区，但半区放不下（窄屏/宽 toggle）时以不越出 UI 层为准
        const maxOff = Math.max(edgeGapX, Math.min(cw / 2 - tglWidth > edgeGapX ? cw / 2 - tglWidth : cw - tglWidth - edgeGapX, cw - tglWidth - edgeGapX));
        let x = 0, right = 0;
        if (side === 'l') x = Math.max(edgeGapX, Math.min(maxOff, pXorR * cw));
        else right = Math.max(edgeGapX, Math.min(maxOff, pXorR * cw));
        return { x, right, y };
    };
    const applyColumnAnchor = (el, side, anchor) => {
        if (side === 'l') {
            el.style.setProperty('left', `${anchor.x}px`, 'important');
            el.style.setProperty('right', 'auto', 'important');
        } else {
            el.style.setProperty('right', `${anchor.right}px`, 'important');
            el.style.setProperty('left', 'auto', 'important');
        }
        el.style.setProperty('top', `${anchor.y}px`, 'important');
    };

    const applyTogglePos = (btn, side, cw, ch) => {
        const isFS = isFullscreen();
        const S = getDeviceScale(ch, false, false);
        const bHeight = isFS ? 38 * (S > 1.0 ? S * 0.5 : 1.0) : 26 * (S > 1.0 ? S * 0.75 : S);
        const tglWidth = Math.max(bHeight, btn.getBoundingClientRect().width);
        applyColumnAnchor(btn, side, calcColumnAnchor(side, cw, ch, tglWidth, bHeight, isFS));
        btn.style.setProperty('margin', '0', 'important');
    };

    const updateToggleText = (v) => {
        if (!v || !v.gtUI) return;
        const colL = getColStyle('l');
        const colR = getColStyle('r');

        const setHtml = (btn, style, side) => {
            if (!btn) return;
            btn.className = `gt-btn-base gt-toggle-btn gt-toggle-${side}`; 
            if (style >= 3) btn.classList.add('gt-info-mode'); else btn.classList.add('gt-classic-mode');
            
            if (style === 1) setHtmlIfChanged(btn, `<span>...</span>`);
            else if (style === 2) setHtmlIfChanged(btn, side === 'l' ? `<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16" stroke-width="2" stroke="currentColor"></path></svg>` : `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="5" r="2" fill="currentColor"/><circle cx="12" cy="19" r="2" fill="currentColor"/></svg>`);
            else if (style === 3) setHtmlIfChanged(btn, `<span>${v.playbackRate.toFixed(1)}x</span>`);
            else if (style === 4) setHtmlIfChanged(btn, `<span>-${formatTime(Math.max(0, v.duration - v.currentTime))}</span>`);
            else if (style === 5) setHtmlIfChanged(btn, `<span>${formatTime(v.currentTime)} / ${formatTime(v.duration)}</span>`);
            else if (style === 6) { const d = new Date(); setHtmlIfChanged(btn, `<span>${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}</span>`); }
            // hj56：信息模式只显示文本。setHtmlIfChanged 缓存与 className 重置叠加时旧 svg 可能残留，
            // 与「1.0x」文本叠在一起（截图左侧）；强制清掉 svg 子节点，只留一个 span
            if (style >= 3) btn.querySelectorAll('svg').forEach(s => s.remove());
        };
        if (colL > 0) setHtml(getRef(v, 'tglL', '.gt-toggle-l'), colL, 'l');
        if (colR > 0) setHtml(getRef(v, 'tglR', '.gt-toggle-r'), colR, 'r');
    };

    // 折叠文本 1 秒定时器改为激活时才启动（无视频页面不注册常驻定时器），幂等
    let _toggleTextTimer = null;
    const startToggleTextTimer = () => {
        if (_toggleTextTimer) return;
        _toggleTextTimer = setInterval(() => {
            hideStaleOverlays(); // hj56：1 秒级浮层兜底（toast/seek-msg/rate-hud 卡住强制隐藏）
            if (document.hidden) return; // 页面不可见时不空转
            document.querySelectorAll('video').forEach(v => {
                if (v.gtUI && v.gtRoot) {
                    syncMiniProgressYield(v); // hj57：1 秒级复查站点进度条显隐（暂停时 timeupdate 不触发也靠这里恢复）
                    const l = getColStyle('l'), r = getColStyle('r');
                    if (l >= 4 || r >= 4) updateToggleText(v);
                }
            });
        }, 1000);
    };

    const makeToggleDraggable = (btn, side, video) => {
        // 折叠切换只此一处（B9）：操作按钮所属视频（构建时闭包传入），不再用全局 GS.targetV/findDeepVid 猜，
        // 多视频同页时不会展开/收起错对象；展开状态只影响列布局，图标不变，故只 layoutColumns + wakeUpUI
        const toggleColumn = () => {
            const v = video;
            if (v && v.gtState) {
                v.gtState['exp' + side.toUpperCase()] = !v.gtState['exp' + side.toUpperCase()];
                const icon = btn.querySelector('svg') || btn.querySelector('span');
                if (icon) { icon.classList.remove('gt-pop-anim'); void icon.offsetWidth; icon.classList.add('gt-pop-anim'); }
                layoutColumns(v.gtRoot, v);
                wakeUpUI(v.gtRoot, v);
            }
        };
        let isDragging = false, dragHasMoved = false, startX, startY, initLeft, initTop;
        btn.addEventListener('touchstart', e => {
            e.stopPropagation(); e.stopImmediatePropagation();
            isDragging = false; dragHasMoved = false; startX = e.touches[0].clientX; startY = e.touches[0].clientY;
            initLeft = btn.offsetLeft; initTop = btn.offsetTop;
        }, {passive: false, capture: true});
        btn.addEventListener('touchmove', e => {
            e.stopPropagation(); e.stopImmediatePropagation();
            if (e.touches.length > 1) return;
            const dx = e.touches[0].clientX - startX, dy = e.touches[0].clientY - startY;
            if (Math.abs(dx) > 5 || Math.abs(dy) > 5) { isDragging = true; dragHasMoved = true; }
            if (isDragging) { e.preventDefault(); const pr = btn.parentNode ? btn.parentNode.getBoundingClientRect() : null; const cdx = pr ? Math.max(-initLeft + 2, Math.min(pr.width - initLeft - btn.offsetWidth - 2, dx)) : dx; const cdy = pr ? Math.max(-initTop + 2, Math.min(pr.height - initTop - btn.offsetHeight - 2, dy)) : dy; btn.style.transform = `translate3d(${cdx}px, ${cdy}px, 0)`; }
        }, {passive: false, capture: true});
        btn.addEventListener('touchend', e => {
            e.stopPropagation(); e.stopImmediatePropagation();
            if (isDragging && dragHasMoved) {
                e.preventDefault(); 
                const dx = e.changedTouches[0].clientX - startX, dy = e.changedTouches[0].clientY - startY;
                const uiRect = btn.parentNode.getBoundingClientRect(), bRect = btn.getBoundingClientRect();
                
                const isFS = isFullscreen();
                const edgeGapX = isFS ? 35 : 4;
                const edgeGapY = isFS ? 5 : 4;
                
                let finalX = initLeft + dx, finalY = initTop + dy;
                const minX = side === 'l' ? edgeGapX : uiRect.width / 2;
                const maxX = side === 'l' ? uiRect.width / 2 - bRect.width : uiRect.width - bRect.width - edgeGapX;
                const minY = edgeGapY, maxY = uiRect.height - bRect.height - edgeGapY;
                
                finalX = Math.max(minX, Math.min(maxX, finalX)); finalY = Math.max(minY, Math.min(maxY, finalY));
                
                // 保存前重读最新存储，只覆盖本 host 本侧，其它标签页改的位置不被旧快照覆盖
                let posMap = GM_getValue('gt_btn_pos_sites', {}); if (!posMap || typeof posMap !== 'object' || Array.isArray(posMap)) posMap = {};
                if (!posMap[getTopHost()] || typeof posMap[getTopHost()] !== 'object') posMap[getTopHost()] = {};
                let pVal = side === 'l' ? (finalX / uiRect.width) : ((uiRect.width - finalX - bRect.width) / uiRect.width);
                posMap[getTopHost()][side] = [Math.max(0, Math.min(1, pVal)), Math.max(0, Math.min(1, finalY / uiRect.height))];
                GM_setValue('gt_btn_pos_sites', posMap);
                _cfgCache.delete('gt_btn_pos_sites'); // 拖动保存后失效缓存，下面 applyTogglePos 立即读到新位置
                broadcastSavedConfig({ type: 'gt_col_update' }); // 其它 frame 经 GM 监听刷新；不支持时降级广播刷新列布局
                
                btn.style.transform = 'none'; 
                applyTogglePos(btn, side, uiRect.width, uiRect.height);
                setTimeout(() => { isDragging = false; dragHasMoved = false; }, 50);
            } else {
                e.preventDefault();
                toggleColumn();
                isDragging = false; dragHasMoved = false;
            }
        }, {passive: false, capture: true});

        ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'contextmenu', 'dblclick'].forEach(evt => {
            btn.addEventListener(evt, e => { e.stopPropagation(); e.stopImmediatePropagation(); }, { capture: true, passive: false });
        });

        // 键盘可达（C13）：折叠按钮不走 bindTap，单独补 role/tabindex 与 Enter/Space
        btn.setAttribute('role', 'button'); btn.tabIndex = 0;
        btn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) toggleColumn(); } });

        btn.addEventListener('click', e => {
            e.stopPropagation(); e.stopImmediatePropagation();
            if (isDragging || dragHasMoved) { e.preventDefault(); return; }
            e.preventDefault();
            toggleColumn();
        }, {capture: true});
    };

    GM_registerMenuCommand(i18n.menuCopy, () => {
        const fsEl = getFullscreenEl() || document.querySelector('.gt-fullscreen-active');
        if (window.top !== window && !fsEl) return;
        if (window.top === window && fsEl && fsEl.tagName === 'IFRAME') return;

        let v = GS.targetV || findDeepVid(document);
        if (!v) { showMsg(i18n.noVideo); return; }
        let src = v.src; if (!src || src.startsWith('blob:')) { const s = v.querySelector('source'); if (s && s.src) src = s.src; }
        if (src && !src.startsWith('blob:')) { GM_setClipboard(src); showMsg(i18n.copyVid); } else { GM_setClipboard(window.location.href); showMsg(i18n.copyWeb); }
    });

    const toggleAdBlockStyles = (enable) => {
        let styleEl = document.getElementById('gt-adblock-style');
        if (enable) {
            if (!styleEl) {
                styleEl = document.createElement('style');
                styleEl.id = 'gt-adblock-style';
                styleEl.textContent = `
                    /* 第一梯队：具有极高特异性的专用播放器广告类名（全局安全） */
                    .hl-player-notice, .MacPlayer-notice, 
                    .myui-player__box .tips, .tips.close-box,
                    .dplayer-pause-ad, .dplayer-notice, .dplayer-ad, 
                    .artplayer-plugin-ads, .art-ad, .art-notice, 
                    .xgplayer-prompt, .xgplayer-tips, .xgplayer-error,
                    .mui-player-notice, .prism-notice { 
                        opacity: 0 !important; pointer-events: none !important; position: absolute !important; z-index: -2147483648 !important; 
                    }
                    /* 第二梯队：泛用型易误杀的广告属性，严格限制在视频容器作用域内。
                       收窄原则（B11）：裸 [title*="广告"] 会误伤带广告字样 title 的正常按钮，只保留
                       关闭广告/精确 title="广告"；ad_box/ad-wrap/video-tips/player-tips 的子串匹配会误中
                       read_box/read-wrap 等正常类名，改为精确类/id。pause-ad/play-ad/player_ad/
                       player-notice 等短语特异性足够且为小站暂停广告实测所需，保留子串匹配。 */
                    .gt-player-root .play-ad, .gt-player-root .pause-ad, .gt-player-root .player-ad, .gt-player-root .ad-box, .gt-player-root .ad-mask, 
                    .gt-player-root .pause-html, .gt-player-root #pause-html, 
                    .gt-player-root [class*="pause-html"], .gt-player-root [id*="pause-html"], 
                    .gt-player-root [class*="pause-ad"], .gt-player-root [id*="pause-ad"], 
                    .gt-player-root [class*="play-ad"], .gt-player-root [id*="play-ad"], 
                    .gt-player-root .ad_box, .gt-player-root #ad_box,
                    .gt-player-root .ad-wrap, .gt-player-root #ad-wrap,
                    .gt-player-root [class*="player_ad"], .gt-player-root [id*="player_ad"], 
                    .gt-player-root [class*="player-notice"], .gt-player-root [id*="player-notice"],
                    .gt-player-root [class*="player_notice"], .gt-player-root [id*="player_notice"],
                    .gt-player-root [class*="video-notice"], .gt-player-root [class*="video_notice"],
                    .gt-player-root .video-tips, .gt-player-root .player-tips,
                    .gt-player-root [id*="player_pause"], .gt-player-root [class*="player_pause"], 
                    .gt-player-root [title*="关闭广告"], .gt-player-root [title="广告"], .gt-player-root [title*="广告"],
                    .gt-player-root [class*="ad_box"], .gt-player-root [class*="ad-wrap"], .gt-player-root [class*="video-tips"], .gt-player-root [class*="player-tips"],
                    .gt-player-root a[href*="mms0.baidu.com"], .gt-player-root img[src*="mms0.baidu.com"] { 
                        opacity: 0 !important; pointer-events: none !important; position: absolute !important; z-index: -2147483648 !important; 
                    }
                `;
                const injectSafe = () => {
                    if (document.head) document.head.appendChild(styleEl);
                    else if (document.documentElement) document.documentElement.appendChild(styleEl);
                    else setTimeout(injectSafe, 10);
                };
                injectSafe();
            }
        } else {
            if (styleEl) styleEl.remove();
        }
    };
    let hasInjectedAdblock = false;

