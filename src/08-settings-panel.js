    const openSettingsPanel = () => {
        const _existOverlay = document.getElementById('gt-settings-overlay');
        if (_existOverlay && _existOverlay.isConnected) return;
        if (_existOverlay) _existOverlay.remove(); // 残留的断开遮罩不能挡住面板打开（hj55）

        const fsEl = getFullscreenEl() || document.querySelector('.gt-fullscreen-active');
        if (window.top !== window && !fsEl) return; 
        if (window.top === window && fsEl && fsEl.tagName === 'IFRAME') return; 

        const host = getTopHost();
        // 存储形状校验：数据损坏/旧版本格式异常时回退默认值，保证面板能打开
        const asMap = (v) => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
        const asColor = (v) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) ? v : CFG.progressBarColor;
        const asOpacity = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0.1, Math.min(1, n)) : 0.9; };
        const asCol = (v) => { const n = parseInt(v); return (n >= 0 && n <= 6) ? n : 0; };
        const asMargin = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(45, Math.round(n))) : 0; };
        const pbSites = asMap(GM_getValue('gt_pb_sites', {}));
        const pbSpec = asMap(pbSites[host]);
        const isPbSpec = !!pbSites[host] && typeof pbSites[host] === 'object';
        let pbHistory = GM_getValue('gt_pb_history', []);
        pbHistory = Array.isArray(pbHistory) ? pbHistory.filter(h => h && typeof h.c === 'string' && /^#[0-9a-fA-F]{6}$/.test(h.c) && Number.isFinite(Number(h.o))).map(h => ({ c: h.c, o: asOpacity(h.o) })) : [];
        
        const defaultGes = { tapPause: true, dblSeek: true, dblFs: true, long: true, swpSeek: true, swpVol: true, swpBri: true, pinch: true };
        const gGes = { ...defaultGes, ...asMap(GM_getValue('gt_gestures_global', defaultGes)) };
        const sGesMap = asMap(GM_getValue('gt_gestures_sites', {}));
        const isGesSpec = !!sGesMap[host];
        const activeGes = isGesSpec ? { ...defaultGes, ...asMap(sGesMap[host]) } : gGes;

        const originalState = {
            resume: GM_getValue('gt_resume_playback', true),
            adblock: GM_getValue('gt_block_ads', true),
            boost: GM_getValue('gt_vol_boost', false),
            ambient: getSiteAmbient(),
            buf: GM_getValue('gt_buffer_sec', 0),
            xmode: getSiteXMode(), 
            margin: asMargin(getSiteMargin()),
            pbWin: GM_getValue('gt_pb_windowed', true),
            pbFs: GM_getValue('gt_pb_fullscreen', true),
            pbColor: asColor(isPbSpec ? pbSpec.color : GM_getValue('gt_pb_color', CFG.progressBarColor)),
            pbOpacity: asOpacity(isPbSpec ? pbSpec.opacity : GM_getValue('gt_pb_opacity', 0.9)),
            pbSiteOnly: isPbSpec,
            gesSiteOnly: isGesSpec,
            ges: { ...activeGes },
            colL: asCol(GM_getValue('gt_col_l', 0)),
            colR: asCol(GM_getValue('gt_col_r', 0))
        };
        
        const sFloatMap = asMap(GM_getValue('gt_float_sites', {}));
        const isFloatSpec = !!sFloatMap[host];
        originalState.floatSiteOnly = isFloatSpec;
        originalState.floatIcons = [...getActiveFloatIcons()];

        let draftState = { ...originalState };
        draftState.ges = { ...originalState.ges };
        draftState.floatIcons = [...originalState.floatIcons];

        const overlay = document.createElement('div');
        overlay.id = 'gt-settings-overlay';

        const style = document.createElement('style');
        style.textContent = `
            .gt-panel { background: rgba(20,20,20,0.25); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); color: #fff; width: 90%; max-width: 360px; border-radius: 16px; font-family: system-ui, sans-serif; box-shadow: 0 10px 30px rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.15); display: flex; flex-direction: column; overflow: hidden; height: 78vh; max-height: 550px; min-height: 350px; }
            .gt-view-container { display: flex; width: 400%; transition: transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1); flex: 1; min-height: 0; }
            .gt-view { width: 25%; flex-shrink: 0; display: flex; flex-direction: column; height: 100%; min-height: 0; }
            .gt-panel.show-pb .gt-view-container { transform: translateX(-25%); }
            .gt-panel.show-ges .gt-view-container { transform: translateX(-50%); }
            .gt-panel.show-float .gt-view-container { transform: translateX(-75%); }

            .gt-view-header { padding: 20px 20px 10px; flex-shrink: 0; }
            .gt-panel-title { font-size: 18px; font-weight: 700; text-align: center; letter-spacing: 0.5px; margin: 0; }
            .gt-scroll-area { flex: 1; overflow-y: auto; padding: 0 20px; overscroll-behavior: contain; min-height: 0; }
            .gt-scroll-area::-webkit-scrollbar { width: 4px; }
            .gt-scroll-area::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.2); border-radius: 4px; }
            .gt-footer { padding: 15px 20px; flex-shrink: 0; background: rgba(0,0,0,0.2); border-top: 1px solid rgba(255,255,255,0.05); }

            .gt-group { background: rgba(0,0,0,0.25); border-radius: 12px; padding: 10px 15px; margin-bottom: 16px; }
            .gt-group-lbl { font-size: 13px; color: var(--gt-pb-color, ${CFG.progressBarColor}); font-weight: 600; margin-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 6px; transition: color 0.2s; }
            .gt-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; font-size: 15px; }
            .gt-row:last-child { margin-bottom: 0; }
            
            .gt-toggle { position: relative; display: inline-block; width: 44px; height: 24px; }
            .gt-toggle input { opacity: 0; width: 0; height: 0; }
            .gt-slider { position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(255,255,255,0.2); transition: .3s; border-radius: 24px; }
            .gt-slider:before { position: absolute; content: ""; height: 20px; width: 20px; left: 2px; bottom: 2px; background-color: white; transition: .3s; border-radius: 50%; box-shadow: 0 2px 4px rgba(0,0,0,0.3); }
            .gt-toggle input:checked + .gt-slider { background-color: var(--gt-pb-color, ${CFG.progressBarColor}); }
            .gt-toggle input:checked + .gt-slider:before { transform: translateX(20px); }
            .gt-toggle input:disabled + .gt-slider { opacity: 0.4; cursor: not-allowed; }

            .gt-select { background: rgba(255,255,255,0.1); color: #fff; border: none; padding: 4px 8px; border-radius: 6px; font-size: 14px; outline: none; }
            .gt-select option { background: #333; color: #fff; }

            .gt-range { -webkit-appearance: none; width: 100px; background: transparent; }
            .gt-range::-webkit-slider-runnable-track { width: 100%; height: 4px; background: rgba(255,255,255,0.2); border-radius: 4px; }
            .gt-range::-webkit-slider-thumb { -webkit-appearance: none; width: 16px; height: 16px; border-radius: 50%; background: var(--gt-pb-color, ${CFG.progressBarColor}); margin-top: -6px; }

            .gt-btn { width: 100%; padding: 12px; border-radius: 10px; color: #fff; text-align: center; font-size: 16px; font-weight: 600; cursor: pointer; transition: opacity 0.2s; user-select: none; touch-action: manipulation; }
            .gt-btn-primary { background: linear-gradient(135deg, var(--gt-pb-color, ${CFG.progressBarColor}), #ff4081); box-shadow: 0 4px 15px rgba(255,102,153,0.3); }
            .gt-btn-nav { background: rgba(255,255,255,0.1); margin-bottom: 12px; display: flex; justify-content: space-between; padding: 12px 15px; }
            .gt-btn-secondary { background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.1); }
            .gt-btn:active { opacity: 0.8; }

            .gt-color-picker { -webkit-appearance: none; border: none; width: 28px; height: 28px; border-radius: 50%; cursor: pointer; padding: 0; background: transparent; overflow: hidden; }
            .gt-color-picker::-webkit-color-swatch-wrapper { padding: 0; }
            .gt-color-picker::-webkit-color-swatch { border: 2px solid rgba(255,255,255,0.6); border-radius: 50%; }

            .gt-swatch-container { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 6px; }
            .gt-swatch { width: 26px; height: 26px; border-radius: 50%; cursor: pointer; transition: transform 0.2s; position: relative; box-shadow: 0 2px 4px rgba(0,0,0,0.3); }
            .gt-swatch:active { transform: scale(0.85); }
            .gt-swatch.active::after { content: ""; position: absolute; top: -3px; left: -3px; right: -3px; bottom: -3px; border: 2px solid #fff; border-radius: 50%; }
            .gt-btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
            @media (prefers-reduced-transparency: reduce) { .gt-panel { backdrop-filter: none; -webkit-backdrop-filter: none; background: rgba(20,20,20,0.88); } }
        ` + (gtReduceBlur ? '.gt-panel { backdrop-filter: none; -webkit-backdrop-filter: none; background: rgba(20,20,20,0.88); }' : '');

        const bufOptions = [0, 30, 60, 180, 300, 600, 900, 1800];
        const bufSelectHTML = bufOptions.map(v => `<option value="${v}" ${v === draftState.buf ? 'selected' : ''}>${v === 0 ? 'Default' : v + 's'}</option>`).join('');

        const xModeOptions = [0, 1, 2, 3];
        const xModeSelectHTML = xModeOptions.map(v => `<option value="${v}" ${v === draftState.xmode ? 'selected' : ''}>${i18n['xOpt' + v]}</option>`).join('');

        const colOptions = [0, 1, 2, 3, 4, 5, 6];
        const getColHTML = (val) => colOptions.map(v => `<option value="${v}" ${v === val ? 'selected' : ''}>${i18n['colOpt'+v]}</option>`).join('');

        // 色板用 DOM API 构建（B10）：颜色/不透明度来自 GM 存储，不再拼 innerHTML 模板；
        // 颜色严格 hex 白名单、不透明度钳制后才写 style/dataset，静态模板其余动态值均为
        // 固定选项数组/i18n/已校验数值（margin/pbColor/pbOpacity/col 均在上方 sanitize）
        const buildSwatches = (container) => {
            if (!container) return;
            container.textContent = '';
            const defaultPreset = { c: CFG.progressBarColor.toUpperCase(), o: 0.9 };
            [defaultPreset, ...pbHistory].forEach((h) => {
                if (!h || typeof h.c !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(h.c)) return;
                const opa = asOpacity(h.o);
                const sw = document.createElement('div');
                sw.className = 'gt-swatch' + ((h.c.toUpperCase() === draftState.pbColor.toUpperCase() && opa === draftState.pbOpacity) ? ' active' : '');
                sw.dataset.color = h.c;
                sw.dataset.opacity = opa;
                sw.style.background = h.c;
                sw.style.opacity = opa;
                container.appendChild(sw);
            });
        };

        const dialog = document.createElement('div');
        dialog.className = 'gt-panel';
        
        dialog.innerHTML = TT(`
            <div class="gt-view-container">
                <div class="gt-view" id="view-main">
                    <div class="gt-view-header"><div class="gt-panel-title">${i18n.menuSettings}</div></div>
                    <div class="gt-scroll-area">
                        <div class="gt-btn gt-btn-nav" id="btn-goto-ges">
                            <span style="pointer-events:none;">${i18n.lblGesSettings}</span><span style="opacity:0.6; pointer-events:none;">›</span>
                        </div>
                        <div class="gt-btn gt-btn-nav" id="btn-goto-pb">
                            <span style="pointer-events:none;">${i18n.lblPbSettings}</span><span style="opacity:0.6; pointer-events:none;">›</span>
                        </div>
                        <div class="gt-btn gt-btn-nav" id="btn-goto-float">
                            <span style="pointer-events:none;">${i18n.lblFloatSettings}</span><span style="opacity:0.6; pointer-events:none;">›</span>
                        </div>
                        <div class="gt-group" style="margin-bottom: 10px;">
                            <div class="gt-group-lbl">${i18n.groupGlobal}</div>
                            <div class="gt-row"><span>${i18n.lblColL}</span><select class="gt-select" id="ui-col-l">${getColHTML(draftState.colL)}</select></div>
                            <div class="gt-row"><span>${i18n.lblColR}</span><select class="gt-select" id="ui-col-r">${getColHTML(draftState.colR)}</select></div>
                            <div class="gt-row"><span>${i18n.lblResume}</span><label class="gt-toggle"><input type="checkbox" id="ui-resume" ${draftState.resume ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                            <div class="gt-row"><span>${i18n.lblAdblock}</span><label class="gt-toggle"><input type="checkbox" id="ui-adblock" ${draftState.adblock ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                            <div class="gt-row"><span>${i18n.lblBoost}</span><label class="gt-toggle"><input type="checkbox" id="ui-boost" ${draftState.boost ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                            <div class="gt-row" style="margin-bottom: 0;"><span>${i18n.lblBuf}</span><select class="gt-select" id="ui-buf">${bufSelectHTML}</select></div>
                        </div>
                        <div class="gt-group" style="margin-bottom: 20px;">
                            <div class="gt-group-lbl">${i18n.groupSite}</div>
                            <div class="gt-row"><span>${i18n.lblAmbient}</span><label class="gt-toggle"><input type="checkbox" id="ui-ambient" ${draftState.ambient ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                            <div class="gt-row"><span>${i18n.lblXMode}</span><select class="gt-select" id="ui-xmode">${xModeSelectHTML}</select></div>
                            <div class="gt-row" style="margin-bottom: 0;"><span>${i18n.lblMargin} (<span id="ui-margin-val">${draftState.margin}</span>px)</span><input type="range" class="gt-range" id="ui-margin" min="0" max="45" value="${draftState.margin}"></div>
                        </div>
                    </div>
                    <div class="gt-footer"><div class="gt-btn gt-btn-primary ui-close-btn">${i18n.btnClose}</div></div>
                </div>

                <div class="gt-view" id="view-pb">
                    <div class="gt-view-header"><div class="gt-panel-title">${(i18n.lblPbSettings || '').replace('🎨 ', '')}</div></div>
                    <div class="gt-scroll-area">
                        <div class="gt-group" style="margin-bottom: 10px;">
                            <div class="gt-group-lbl">${i18n.groupGlobal}</div>
                            <div class="gt-row"><span>${i18n.lblPbWindowed}</span><label class="gt-toggle"><input type="checkbox" id="ui-pb-win" ${draftState.pbWin ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                            <div class="gt-row" style="margin-bottom: 0;"><span>${i18n.lblPbFullscreen}</span><label class="gt-toggle"><input type="checkbox" id="ui-pb-fs" ${draftState.pbFs ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                        </div>

                        <div class="gt-group" style="margin-bottom: 10px;">
                            <div class="gt-row"><span>${i18n.lblPbColor}</span><input type="color" class="gt-color-picker" id="ui-pb-color" value="${draftState.pbColor}"></div>
                            <div class="gt-row" style="margin-bottom: 0;"><span>${i18n.lblPbOpacity} (<span id="ui-pb-opa-val">${Math.round(draftState.pbOpacity * 100)}</span>%)</span><input type="range" class="gt-range" id="ui-pb-opacity" min="0.1" max="1.0" step="0.05" value="${draftState.pbOpacity}"></div>
                            <div style="font-size:12px; color:rgba(255,255,255,0.6); margin-top:12px; border-top:1px dashed rgba(255,255,255,0.1); padding-top:10px;">${i18n.lblPbHistory}</div>
                            <div class="gt-swatch-container" id="ui-pb-swatches"></div>
                        </div>

                        <div class="gt-group" style="margin-bottom: 20px;">
                            <div class="gt-group-lbl">${i18n.groupSite}</div>
                            <div class="gt-row" style="margin-bottom: 0;"><span>${i18n.lblPbSiteOnly}</span><label class="gt-toggle"><input type="checkbox" id="ui-pb-site" ${draftState.pbSiteOnly ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                        </div>
                    </div>
                    <div class="gt-footer">
                        <div style="display:flex; gap:12px;">
                            <div class="gt-btn gt-btn-secondary btn-back-main" style="flex:1;">‹ ${i18n.btnBack}</div>
                            <div class="gt-btn gt-btn-primary ui-close-btn" style="flex:1.5;">${i18n.btnClose}</div>
                        </div>
                    </div>
                </div>

                <div class="gt-view" id="view-ges">
                    <div class="gt-view-header"><div class="gt-panel-title">${(i18n.lblGesSettings || '').replace('✋ ', '')}</div></div>
                    <div class="gt-scroll-area">
                        <div class="gt-group" style="margin-bottom: 10px;">
                            <div class="gt-group-lbl">${i18n.groupSite}</div>
                            <div class="gt-row" style="margin-bottom: 0;"><span>${i18n.lblGesSiteOnly || i18n.lblPbSiteOnly}</span><label class="gt-toggle"><input type="checkbox" id="ui-ges-site" ${draftState.gesSiteOnly ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                        </div>
                        <div class="gt-group" style="margin-bottom: 20px;">
                            <div class="gt-row"><span>${i18n.lblGesTapPause}</span><label class="gt-toggle"><input type="checkbox" id="ui-ges-tapPause" ${draftState.ges.tapPause ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                            <div class="gt-row"><span>${i18n.lblGesDblSeek}</span><label class="gt-toggle"><input type="checkbox" id="ui-ges-dblSeek" ${draftState.ges.dblSeek ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                            <div class="gt-row"><span>${i18n.lblGesDblFs}</span><label class="gt-toggle"><input type="checkbox" id="ui-ges-dblFs" ${draftState.ges.dblFs ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                            <div class="gt-row"><span>${i18n.lblGesLong}</span><label class="gt-toggle"><input type="checkbox" id="ui-ges-long" ${draftState.ges.long ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                            <div class="gt-row"><span>${i18n.lblGesSwpSeek}</span><label class="gt-toggle"><input type="checkbox" id="ui-ges-swpSeek" ${draftState.ges.swpSeek ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                            <div class="gt-row"><span>${i18n.lblGesSwpVol}</span><label class="gt-toggle"><input type="checkbox" id="ui-ges-swpVol" ${draftState.ges.swpVol ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                            <div class="gt-row"><span>${i18n.lblGesSwpBri}</span><label class="gt-toggle"><input type="checkbox" id="ui-ges-swpBri" ${draftState.ges.swpBri ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                            <div class="gt-row" style="margin-bottom: 0;"><span>${i18n.lblGesPinch}</span><label class="gt-toggle"><input type="checkbox" id="ui-ges-pinch" ${draftState.ges.pinch ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                        </div>
                    </div>
                    <div class="gt-footer">
                        <div style="display:flex; gap:12px;">
                            <div class="gt-btn gt-btn-secondary btn-back-main" style="flex:1;">‹ ${i18n.btnBack}</div>
                            <div class="gt-btn gt-btn-primary ui-close-btn" style="flex:1.5;">${i18n.btnClose}</div>
                        </div>
                    </div>
                </div>

                <div class="gt-view" id="view-float">
                    <div class="gt-view-header"><div class="gt-panel-title">${(i18n.lblFloatSettings || '').replace('🪟 ', '')}</div></div>
                    <div class="gt-scroll-area">
                        <div class="gt-group" style="margin-bottom: 10px;">
                            <div class="gt-group-lbl">${i18n.groupSite}</div>
                            <div class="gt-row" style="margin-bottom: 0;"><span>${i18n.lblFloatSiteOnly}</span><label class="gt-toggle"><input type="checkbox" id="ui-float-site" ${draftState.floatSiteOnly ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                        </div>
                        <div class="gt-group" style="margin-bottom: 20px;">
                            <div class="gt-group-lbl">${i18n.lblFloatItems}</div>
                            ${['shot', 'fit', 'pip', 'lock', 'mode', 'copy'].map(k => `
                                <div class="gt-row"><span>${i18n['fOpt_'+k]}</span><label class="gt-toggle"><input type="checkbox" class="gt-float-cb" value="${k}" ${draftState.floatIcons.includes(k) ? 'checked' : ''}><span class="gt-slider"></span></label></div>
                            `).join('')}
                        </div>
                    </div>
                    <div class="gt-footer">
                        <div style="display:flex; gap:12px;">
                            <div class="gt-btn gt-btn-secondary btn-back-main" style="flex:1;">‹ ${i18n.btnBack}</div>
                            <div class="gt-btn gt-btn-primary ui-close-btn" style="flex:1.5;">${i18n.btnClose}</div>
                        </div>
                    </div>
                </div>

            </div>
        `);

        buildSwatches(dialog.querySelector('#ui-pb-swatches'));

        overlay.style.cssText = 'position:fixed !important; top:0 !important; left:0 !important; width:100vw !important; height:100vh !important; z-index:2147483647 !important; background:rgba(0,0,0,0.4) !important; display:flex !important; align-items:center !important; justify-content:center !important; margin:0 !important; padding:0 !important;';
        
        overlay.appendChild(style);
        overlay.appendChild(dialog);
        
        const topEl = getFullscreenEl() || document.querySelector('.gt-fullscreen-active') || document.documentElement || document.body;
        topEl.appendChild(overlay);

        broadcastMsg({ type: 'gt_force_show_ui', show: true });

        const btnPb = dialog.querySelector('#btn-goto-pb');
        const btnGes = dialog.querySelector('#btn-goto-ges');
        const btnFloat = dialog.querySelector('#btn-goto-float');
        
        if (btnPb) {
            const handler = (e) => { e.preventDefault(); e.stopPropagation(); dialog.classList.add('show-pb'); dialog.classList.remove('show-ges', 'show-float'); };
            btnPb.addEventListener('click', handler);
            btnPb.addEventListener('touchend', handler);
        }
        if (btnGes) {
            const handler = (e) => { e.preventDefault(); e.stopPropagation(); dialog.classList.add('show-ges'); dialog.classList.remove('show-pb', 'show-float'); };
            btnGes.addEventListener('click', handler);
            btnGes.addEventListener('touchend', handler);
        }
        if (btnFloat) {
            const handler = (e) => { e.preventDefault(); e.stopPropagation(); dialog.classList.add('show-float'); dialog.classList.remove('show-pb', 'show-ges'); };
            btnFloat.addEventListener('click', handler);
            btnFloat.addEventListener('touchend', handler);
        }
        dialog.querySelectorAll('.btn-back-main').forEach(btn => {
            const handler = (e) => { e.preventDefault(); e.stopPropagation(); dialog.classList.remove('show-pb', 'show-ges', 'show-float'); };
            btn.addEventListener('click', handler);
            btn.addEventListener('touchend', handler);
        });

        const floatCbs = dialog.querySelectorAll('.gt-float-cb');
        const updateFloatCbState = () => {
            let checkedCount = Array.from(floatCbs).filter(c => c.checked).length;
            floatCbs.forEach(c => { if (!c.checked) c.disabled = (checkedCount >= 4); });
            draftState.floatIcons = Array.from(floatCbs).filter(c => c.checked).map(c => c.value);
        };
        floatCbs.forEach(cb => cb.addEventListener('change', updateFloatCbState));
        updateFloatCbState();
        dialog.querySelector('#ui-float-site').addEventListener('change', e => { draftState.floatSiteOnly = e.target.checked; });


        const pushPbStateNow = () => {
            dialog.style.setProperty('--gt-pb-color', draftState.pbColor);
            buildSwatches(dialog.querySelector('#ui-pb-swatches'));
            bindSwatchEvents();
            broadcastMsg({ type: 'gt_pb_update', win: draftState.pbWin, fs: draftState.pbFs, color: draftState.pbColor, opacity: draftState.pbOpacity });
        };
        // 滑杆/取色 input 高频触发：draft 值即时更新（保存不丢尾值），重渲染+广播按帧合并
        let _pbPushScheduled = false;
        const pushPbState = () => {
            if (_pbPushScheduled) return;
            _pbPushScheduled = true;
            requestAnimationFrame(() => { _pbPushScheduled = false; pushPbStateNow(); });
        };

        // 左右列预览顺序（B10）：先更新 draft 并写预览状态，再刷新 toggle 文本/列布局，预览立即正确；
        // 原实现先 updateToggleText 后（且从未）写新值，读到的永远是 GM 旧值，预览无效。
        // 预览不落盘，保存/回滚时清空预览状态（见 saveAndClose/closeAndRevert）。
        const previewCols = () => {
            gtColPreview = { l: draftState.colL, r: draftState.colR };
            refreshAllVideoUi();
            broadcastMsg({ type: 'gt_col_update', preview: true, l: draftState.colL, r: draftState.colR });
        };
        dialog.querySelector('#ui-col-l').addEventListener('change', (e) => { draftState.colL = asCol(e.target.value); previewCols(); });
        dialog.querySelector('#ui-col-r').addEventListener('change', (e) => { draftState.colR = asCol(e.target.value); previewCols(); });
        dialog.querySelector('#ui-pb-win').addEventListener('change', (e) => { draftState.pbWin = e.target.checked; pushPbState(); });
        dialog.querySelector('#ui-pb-fs').addEventListener('change', (e) => { draftState.pbFs = e.target.checked; pushPbState(); });
        dialog.querySelector('#ui-pb-site').addEventListener('change', (e) => { draftState.pbSiteOnly = e.target.checked; });
        
        const pbColorInput = dialog.querySelector('#ui-pb-color');
        pbColorInput.addEventListener('input', (e) => { draftState.pbColor = e.target.value; pushPbState(); });

        const pbOpaInput = dialog.querySelector('#ui-pb-opacity');
        const pbOpaVal = dialog.querySelector('#ui-pb-opa-val');
        pbOpaInput.addEventListener('input', (e) => {
            draftState.pbOpacity = parseFloat(e.target.value);
            pbOpaVal.innerText = Math.round(draftState.pbOpacity * 100);
            pushPbState();
        });

        const bindSwatchEvents = () => {
            dialog.querySelectorAll('.gt-swatch').forEach(sw => {
                sw.addEventListener('click', (e) => {
                    draftState.pbColor = e.target.dataset.color;
                    draftState.pbOpacity = parseFloat(e.target.dataset.opacity);
                    pbColorInput.value = draftState.pbColor;
                    pbOpaInput.value = draftState.pbOpacity;
                    pbOpaVal.innerText = Math.round(draftState.pbOpacity * 100);
                    pushPbState();
                });
            });
        };
        bindSwatchEvents();

        dialog.querySelector('#ui-resume').addEventListener('change', (e) => { draftState.resume = e.target.checked; });
        dialog.querySelector('#ui-adblock').addEventListener('change', (e) => { draftState.adblock = e.target.checked; toggleAdBlockStyles(draftState.adblock); });
        dialog.querySelector('#ui-boost').addEventListener('change', (e) => { draftState.boost = e.target.checked; });
        dialog.querySelector('#ui-ambient').addEventListener('change', (e) => { draftState.ambient = e.target.checked; broadcastMsg({ type: 'gt_ambient_update', val: draftState.ambient }); });
        dialog.querySelector('#ui-buf').addEventListener('change', (e) => { draftState.buf = parseInt(e.target.value); });
        dialog.querySelector('#ui-xmode').addEventListener('change', (e) => { 
            draftState.xmode = parseInt(e.target.value); 
            broadcastMsg({ type: 'gt_xmode_update', val: draftState.xmode }); 
        });

        const marginSlider = dialog.querySelector('#ui-margin');
        const marginVal = dialog.querySelector('#ui-margin-val');
        let _marginBroadcastScheduled = false;
        marginSlider.addEventListener('input', (e) => {
            draftState.margin = parseInt(e.target.value);
            marginVal.innerText = draftState.margin;
            document.documentElement.style.setProperty('--gt-margin-x', draftState.margin + 'px', 'important');
            if (!_marginBroadcastScheduled) {
                _marginBroadcastScheduled = true;
                requestAnimationFrame(() => { _marginBroadcastScheduled = false; broadcastMsg({ type: 'gt_margin_update', val: draftState.margin, save: false }); });
            }
        });

        ['tapPause', 'dblSeek', 'dblFs', 'long', 'swpSeek', 'swpVol', 'swpBri', 'pinch'].forEach(k => {
            dialog.querySelector(`#ui-ges-${k}`).addEventListener('change', e => { draftState.ges[k] = e.target.checked; });
        });
        dialog.querySelector('#ui-ges-site').addEventListener('change', e => { draftState.gesSiteOnly = e.target.checked; });

        let panelClosed = false; // click+touchend 双绑防重复保存/回滚
        const closeAndRevert = () => {
            if (panelClosed) return; panelClosed = true;
            document.removeEventListener('keydown', onPanelKeydown, true);
            overlay.remove(); // 先摘遮罩：后续回滚任一步抛错也不会把面板卡在屏幕上（hj55）
            toggleAdBlockStyles(originalState.adblock);
            gtColPreview = null; // 列预览从未落盘，清掉预览状态即回到存储值，不再写回原值覆盖并发标签页的改动
            refreshStoredConfigUi(); // 回滚后本 frame 按存储值整体刷新（失效缓存+CSS 变量+UI），立即生效
            // 草稿预览曾改过其它 frame 的 CSS 变量/氛围灯，广播原值撤销预览（瞬时动作，保留 postMessage）
            broadcastMsg({ type: 'gt_xmode_update', val: originalState.xmode });
            broadcastMsg({ type: 'gt_margin_update', val: originalState.margin, save: false });
            broadcastMsg({ type: 'gt_ambient_update', val: originalState.ambient });
            broadcastMsg({ type: 'gt_pb_update', win: originalState.pbWin, fs: originalState.pbFs, color: originalState.pbColor, opacity: originalState.pbOpacity });
            broadcastMsg({ type: 'gt_col_update' }); // 通知其它 frame 清除列预览、改读存储值
            
            broadcastMsg({ type: 'gt_force_show_ui', show: false });
        };

        // Esc 关闭设置面板（C13）：等同点遮罩回滚未保存草稿、不保存；capture 抢在站点快捷键前，
        // 关闭（保存/回滚两路）时移除监听。onPanelKeydown 在 closeAndRevert 之后定义，
        // 其闭包引用在事件触发时已初始化，无 TDZ 问题
        const onPanelKeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAndRevert(); } };
        document.addEventListener('keydown', onPanelKeydown, true);

        const saveAndClose = () => {
            if (panelClosed) return; panelClosed = true;
            document.removeEventListener('keydown', onPanelKeydown, true);
            overlay.remove(); // 先摘遮罩：保存任一步抛错也不会把面板卡死在屏幕上（hj55）
            // 多标签并发缓解（B10）：站点 map 保存前重读最新存储，只覆盖本 host 的键，
            // 不用打开面板时的旧快照整表覆盖其它标签页期间的改动；标量/全局键只写本次改过的，
            // 未改动的键不写，避免覆盖并发修改。存储格式不变。
            const writeIfChanged = (key, draft, orig) => { if (draft !== orig) GM_setValue(key, draft); };
            writeIfChanged('gt_resume_playback', draftState.resume, originalState.resume);
            writeIfChanged('gt_block_ads', draftState.adblock, originalState.adblock);
            writeIfChanged('gt_vol_boost', draftState.boost, originalState.boost);
            writeIfChanged('gt_buffer_sec', draftState.buf, originalState.buf);
            if (draftState.ambient !== originalState.ambient) setSiteAmbient(draftState.ambient); // setSite* 内部已重读最新 map 只改本 host
            if (draftState.xmode !== originalState.xmode) setSiteXMode(draftState.xmode);
            if (draftState.margin !== originalState.margin) setSiteMargin(draftState.margin);

            writeIfChanged('gt_pb_windowed', draftState.pbWin, originalState.pbWin);
            writeIfChanged('gt_pb_fullscreen', draftState.pbFs, originalState.pbFs);
            writeIfChanged('gt_col_l', draftState.colL, originalState.colL);
            writeIfChanged('gt_col_r', draftState.colR, originalState.colR);
            gtColPreview = null; // 预览结束，下面 refreshStoredConfigUi 按已落盘值刷新

            const pbChanged = draftState.pbColor !== originalState.pbColor || draftState.pbOpacity !== originalState.pbOpacity;
            if (draftState.pbSiteOnly) {
                if (!originalState.pbSiteOnly || pbChanged) {
                    const freshPbSites = asMap(GM_getValue('gt_pb_sites', {}));
                    freshPbSites[host] = { color: draftState.pbColor, opacity: draftState.pbOpacity };
                    GM_setValue('gt_pb_sites', freshPbSites);
                }
            } else {
                if (originalState.pbSiteOnly) {
                    const freshPbSites = asMap(GM_getValue('gt_pb_sites', {}));
                    delete freshPbSites[host];
                    GM_setValue('gt_pb_sites', freshPbSites);
                }
                if (originalState.pbSiteOnly || pbChanged) {
                    GM_setValue('gt_pb_color', draftState.pbColor);
                    GM_setValue('gt_pb_opacity', draftState.pbOpacity);
                }
            }

            const gesChanged = Object.keys(defaultGes).some(k => draftState.ges[k] !== originalState.ges[k]);
            if (draftState.gesSiteOnly) {
                if (!originalState.gesSiteOnly || gesChanged) {
                    const freshGesMap = asMap(GM_getValue('gt_gestures_sites', {}));
                    freshGesMap[host] = draftState.ges;
                    GM_setValue('gt_gestures_sites', freshGesMap);
                }
            } else {
                if (originalState.gesSiteOnly) {
                    const freshGesMap = asMap(GM_getValue('gt_gestures_sites', {}));
                    delete freshGesMap[host];
                    GM_setValue('gt_gestures_sites', freshGesMap);
                }
                if (originalState.gesSiteOnly || gesChanged) GM_setValue('gt_gestures_global', draftState.ges);
            }

            const floatChanged = draftState.floatIcons.length !== originalState.floatIcons.length || draftState.floatIcons.some((k, i) => k !== originalState.floatIcons[i]);
            if (draftState.floatSiteOnly) {
                if (!originalState.floatSiteOnly || floatChanged) {
                    const freshFloatMap = asMap(GM_getValue('gt_float_sites', {}));
                    freshFloatMap[host] = draftState.floatIcons;
                    GM_setValue('gt_float_sites', freshFloatMap);
                }
            } else {
                if (originalState.floatSiteOnly) {
                    const freshFloatMap = asMap(GM_getValue('gt_float_sites', {}));
                    delete freshFloatMap[host];
                    GM_setValue('gt_float_sites', freshFloatMap);
                }
                if (originalState.floatSiteOnly || floatChanged) GM_setValue('gt_float_global', draftState.floatIcons);
            }

            // 历史色板同样重读最新再合并本次颜色，不覆盖其它标签页刚加的历史
            const freshHistoryRaw = GM_getValue('gt_pb_history', []);
            pbHistory = Array.isArray(freshHistoryRaw) ? freshHistoryRaw.filter(h => h && typeof h.c === 'string' && /^#[0-9a-fA-F]{6}$/.test(h.c) && Number.isFinite(Number(h.o))).map(h => ({ c: h.c, o: asOpacity(h.o) })) : [];
            const defaultPreset = { c: CFG.progressBarColor.toUpperCase(), o: 0.9 };
            let newHist = { c: draftState.pbColor.toUpperCase(), o: draftState.pbOpacity };

            if (!(newHist.c === defaultPreset.c && newHist.o === defaultPreset.o)) {
                pbHistory = pbHistory.filter(h => !(h.c === newHist.c && h.o === newHist.o));
                pbHistory.unshift(newHist);
                if (pbHistory.length > 7) pbHistory = pbHistory.slice(0, 7);
            }
            GM_setValue('gt_pb_history', pbHistory);

            applyBufferSetting();
            // 设置已落盘：本 frame 按存储值整体刷新立即生效；其它 frame/标签页经 GM 值变化监听增量刷新，
            // 仅 GM 监听不支持时 broadcastSavedConfig 降级补发全套最终值广播（预览期间错过消息的 frame 也与存储一致）
            refreshStoredConfigUi();
            broadcastMsg({ type: 'gt_col_update' }); // 清除其它 frame 的列预览状态，改读已落盘值
            broadcastSavedConfig({ type: 'gt_margin_update', val: draftState.margin, save: false });
            broadcastSavedConfig({ type: 'gt_pb_update', win: draftState.pbWin, fs: draftState.pbFs, color: draftState.pbColor, opacity: draftState.pbOpacity });
            broadcastSavedConfig({ type: 'gt_xmode_update', val: draftState.xmode });
            broadcastSavedConfig({ type: 'gt_ambient_update', val: draftState.ambient });
            broadcastSavedConfig({ type: 'gt_col_update' });

            broadcastMsg({ type: 'gt_force_show_ui', show: false });
            showMsg(i18n.btnClose, GS.targetV);
        };

        // 设置面板 div 按钮键盘可达（C13）：补 role/tabindex，Enter/Space 转 click 复用既有 handler，
        // Space preventDefault 防滚动；触摸/click 路径不变
        dialog.querySelectorAll('.gt-btn').forEach(btn => {
            btn.setAttribute('role', 'button'); btn.tabIndex = 0;
            btn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) btn.click(); } });
        });

        dialog.querySelectorAll('.ui-close-btn').forEach(btn => {
            btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); saveAndClose(); });
            btn.addEventListener('touchend', (e) => { e.preventDefault(); e.stopPropagation(); saveAndClose(); });
        });
        
        ['touchstart', 'touchmove', 'touchend', 'click', 'dblclick', 'mousedown', 'mouseup'].forEach(evt => { dialog.addEventListener(evt, (e) => { e.stopPropagation(); }); });
        ['touchend', 'mouseup', 'click'].forEach(evt => {
            overlay.addEventListener(evt, (e) => {
                if (e.target === overlay) { e.preventDefault(); e.stopPropagation(); closeAndRevert(); }
            }, { capture: true, passive: false });
        });
    };

    GM_registerMenuCommand(i18n.menuSettings || '⚙️ 综合控制面板', openSettingsPanel);

    const toggleOrientation = () => { 
        if (!screen.orientation) { showMsg('Rotation not supported', GS.targetV); return; }
        const dir = screen.orientation.type.startsWith('landscape') ? 'portrait' : 'landscape';
        if (screen.orientation.lock) {
            lockOrientation(dir);
            showMsg('Rotated', GS.targetV);
        } else {
            showMsg('Lock API missing', GS.targetV);
        }
    };

    // 全局静态 UI 样式表：只注入一份（文档级 GM_addStyle；Shadow DOM 内由 buildUI 注入同一份文本）。
    // 缩放尺寸全部走 CSS 变量 --gt-scale/--gt-ts/--gt-fs（applyFixedScale 按视频设置），选择器用双类提高特异性以替代原 #uid。
