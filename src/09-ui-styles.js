    const GT_UI_CSS = `
        .gt-ui-layer.gt-ui-layer { position: absolute !important; top: 0; left: 0; width: 100%; height: 100%; max-width: 100% !important; max-height: 100% !important; overflow: hidden !important; box-sizing: border-box !important; pointer-events: none !important; z-index: 2147483647 !important; } /* hj58：几何由 syncUiLayerGeometry 同步到 video 矩形，overflow 兜底裁剪，图标不跑到播放器外 */
        .gt-ui-layer.gt-ui-layer .gt-mini-progress { position: absolute; bottom: 0; left: 0; width: 100%; height: 2px; background: rgba(255,255,255,0.15); z-index: 2147483640; pointer-events: none; overflow: hidden; transition: height 0.2s, opacity 0.3s; box-shadow: 0 -1px 1px rgba(0,0,0,0.2); opacity: var(--gt-pb-opacity, 0.9) !important; display: var(--gt-pb-display-w, block) !important; }
        .gt-ui-layer.gt-ui-layer .gt-mini-progress .gt-ab-marker-a, .gt-ui-layer.gt-ui-layer .gt-mini-progress .gt-ab-marker-b { position: absolute; top: -1px; width: 3px; height: calc(100% + 2px); background: var(--gt-ab-color, #00FFCC) !important; border-radius: 2px; z-index: 30; pointer-events: none; box-shadow: 0 0 6px var(--gt-ab-color, #00FFCC) !important; transition: left 0.1s; }
        
        /* C13：buffer 的 1px 右边框会被 scaleX 压细、marker 的 left% 换 translateX% 基准变为自身宽度，均不等价，保留原 width/left 过渡；仅 fill 改 transform */
        .gt-ui-layer.gt-ui-layer .gt-mini-progress .gt-buffer { position: absolute; height: 100%; left: 0; top: 0; width: 0%; transition: width 0.2s linear; z-index: 15; background: rgba(255,255,255,0.4) !important; border-right: 1px solid rgba(255,255,255,0.9); box-shadow: 1px 0 3px rgba(0,0,0,0.5); pointer-events: none; }
        .gt-ui-layer.gt-ui-layer .gt-mini-progress .gt-fill { position: relative; height: 100%; width: 100%; transform: scaleX(0); transform-origin: left center; transition: transform 0.1s linear; z-index: 20; background: var(--gt-pb-color, #FF6699) !important; box-shadow: 0 0 4px var(--gt-pb-color, #FF6699) !important; }
        .gt-ui-layer.gt-ui-layer .gt-mini-progress .gt-seek-marker { position: absolute; top: -1px; width: 2px; height: calc(100% + 2px); background: #fff !important; z-index: 25; pointer-events: none; box-shadow: 0 0 6px #fff !important; transition: left 0.1s, opacity 0.2s; }

        :fullscreen .gt-ui-layer.gt-ui-layer .gt-mini-progress, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-mini-progress { height: 3px !important; display: var(--gt-pb-display-f, block) !important; }
        /* hj57：站点自带进度条可见时迷你条避让隐藏（独立类名，只压 opacity，
           不改 --gt-pb-display-w/f 用户设置语义；全屏/伪全屏同一规则） */
        .gt-ui-layer.gt-ui-layer .gt-mini-progress.gt-yield-site-bar { opacity: 0 !important; }
        
        .gt-ui-layer.gt-ui-layer .gt-lock-shield { position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 2147483645; background: rgba(0,0,0,0); touch-action: none; display: none; pointer-events: auto; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-lock-shield, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-lock-shield { position: fixed !important; top: 0 !important; left: 0 !important; width: 100vw !important; height: 100vh !important; height: 100dvh !important; }
        
        .gt-ui-layer.gt-ui-layer .gt-btn-base { position: absolute; max-width: calc(100% - 8px) !important; max-height: calc(100% - 8px) !important; box-sizing: border-box !important; width: calc(var(--gt-scale, 1) * 26px); height: calc(var(--gt-scale, 1) * 26px); display: flex; align-items: center; justify-content: center; z-index: 2147483647; opacity: 0; pointer-events: none; transition: opacity 0.3s ease, transform 0.15s ease; border: none; background: transparent; color: rgba(255, 255, 255, 0.95); filter: drop-shadow(0px 2px 4px rgba(0,0,0,0.8)); }
        .gt-ui-layer.gt-ui-layer .gt-btn-base * { pointer-events: none !important; }
        .gt-ui-layer.gt-ui-layer .gt-btn-base svg { width: calc(var(--gt-scale, 1) * 15px); height: calc(var(--gt-scale, 1) * 15px); transition: all 0.2s ease; transform-origin: center center; fill: none !important; stroke: currentColor !important; stroke-width: 2 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }
        .gt-ui-layer.gt-ui-layer .gt-btn-base svg * { fill: none !important; stroke: currentColor !important; stroke-width: 2 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }
        
        .gt-ui-layer.gt-ui-layer .gt-btn-base span { white-space: nowrap !important; display: inline-block; padding: 0 2px; min-width: max-content; font-size: calc(var(--gt-scale, 1) * 11px); font-weight: 800; font-family: system-ui; letter-spacing: 0.5px; transform-origin: center center; }
        
        .gt-ui-layer.gt-ui-layer.gt-ui-visible .gt-btn-base { opacity: 0.65 !important; pointer-events: auto !important; }
        .gt-ui-layer.gt-ui-layer.gt-ui-arming .gt-btn-base { pointer-events: none !important; }
        .gt-ui-layer.gt-ui-layer.gt-ui-visible .gt-btn-base.hidden-by-state { display: none !important; pointer-events: none !important; }
        
        .gt-ui-layer.gt-ui-layer:not(.gt-ui-visible) .gt-info-mode { opacity: 0.3 !important; pointer-events: auto !important; }
        .gt-ui-layer.gt-ui-layer .gt-btn-base:active { opacity: 0.9 !important; color: #fff; }
        .gt-ui-layer.gt-ui-layer .gt-btn-base:focus-visible { outline: 2px solid rgba(255,255,255,0.9); outline-offset: 1px; opacity: 0.9 !important; }
        .gt-ui-layer.gt-ui-layer.gt-force-show .gt-btn-base { opacity: 0.8 !important; pointer-events: none !important; }
        
        .gt-ui-layer.gt-ui-layer .gt-toggle-btn { position: absolute; width: auto !important; height: calc(var(--gt-scale, 1) * 26px); min-width: calc(var(--gt-scale, 1) * 26px); padding: 0 calc(var(--gt-scale, 1) * 8px); border-radius: 99px; background: rgba(0,0,0,0.4); border: 1px solid rgba(255,255,255,0.15); display: flex; align-items: center; justify-content: center; z-index: 2147483647; touch-action: none; color: #fff; pointer-events: auto !important; box-sizing: border-box; transition: opacity 0.3s; }
        .gt-ui-layer.gt-ui-layer .gt-toggle-btn svg { width: calc(var(--gt-scale, 1) * 15px); height: calc(var(--gt-scale, 1) * 15px); }
        .gt-ui-layer.gt-ui-layer .gt-toggle-btn span { font-size: calc(var(--gt-scale, 1) * 11px); font-weight: 800; font-family: system-ui; font-variant-numeric: tabular-nums; line-height: 1; white-space: nowrap !important; padding: 0 !important; }
        .gt-ui-layer.gt-ui-layer .gt-info-mode { background: transparent !important; color: #fff !important; text-shadow: 0 1px 2px rgba(0,0,0,0.8); border: none !important; }
        /* hj56：折叠按钮信息模式防重叠——宽度随文本自适应，span 不被站点 CSS 绝对定位，svg 不与文本叠 */
        .gt-ui-layer.gt-ui-layer .gt-toggle-btn { width: max-content !important; max-width: min(40vw, calc(100% - 8px)) !important; overflow: hidden !important; } /* hj58：toggle 宽度上限按 UI 层而非视口，信息文本过长截断不溢出 */
        .gt-ui-layer.gt-ui-layer .gt-toggle-btn span { position: static !important; flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
        .gt-ui-layer.gt-ui-layer .gt-toggle-btn svg { flex: none; }
        .gt-ui-layer.gt-ui-layer .gt-info-mode svg { display: none !important; }
        .gt-ui-layer.gt-ui-layer .gt-classic-mode { background: transparent !important; color: #fff !important; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.8)); border: none !important; }
        
        .gt-ui-layer.gt-ui-layer:not(.gt-ui-visible) .gt-classic-mode { opacity: 0 !important; pointer-events: none !important; }
        
        .gt-ui-layer.gt-ui-layer .gt-rotate-btn { top: calc(var(--gt-scale, 1) * 10px); left: calc(var(--gt-scale, 1) * 10px + var(--gt-margin-x, 0px)); }
        .gt-ui-layer.gt-ui-layer .gt-seek-mode-btn { top: calc(var(--gt-scale, 1) * 10px); left: calc(var(--gt-scale, 1) * 10px + var(--gt-margin-x, 0px)); }
        .gt-ui-layer.gt-ui-layer .gt-seek-val-btn { top: calc(var(--gt-scale, 1) * 38px); left: calc(var(--gt-scale, 1) * 10px + var(--gt-margin-x, 0px)); }
        .gt-ui-layer.gt-ui-layer .gt-fit-btn { top: calc(var(--gt-scale, 1) * 66px); left: calc(var(--gt-scale, 1) * 10px + var(--gt-margin-x, 0px)); }
        .gt-ui-layer.gt-ui-layer .gt-shot-btn { top: calc(var(--gt-scale, 1) * 94px); left: calc(var(--gt-scale, 1) * 10px + var(--gt-margin-x, 0px)); }
        
        .gt-ui-layer.gt-ui-layer .gt-reset-speed-btn { top: calc(var(--gt-scale, 1) * 122px); left: calc(var(--gt-scale, 1) * 10px + var(--gt-margin-x, 0px)); width: auto !important; padding: 0 calc(var(--gt-scale, 1) * 4px); }
        .gt-ui-layer.gt-ui-layer .gt-ab-btn { top: calc(var(--gt-scale, 1) * 10px); left: calc(calc(var(--gt-scale, 1) * 10px + var(--gt-margin-x, 0px)) + calc(var(--gt-scale, 1) * 36px)); width: calc(var(--gt-scale, 1) * 36px) !important; padding: 0 !important; }
        .gt-ui-layer.gt-ui-layer .gt-abc-btn { top: calc(var(--gt-scale, 1) * 10px); left: calc(calc(var(--gt-scale, 1) * 10px + var(--gt-margin-x, 0px)) + calc(var(--gt-scale, 1) * 76px)); width: calc(var(--gt-scale, 1) * 28px) !important; padding: 0 !important; }

        .gt-ui-layer.gt-ui-layer .gt-xmode-btn { display: none; }
        .gt-ui-layer.gt-ui-layer .gt-pip-btn { top: calc(var(--gt-scale, 1) * 10px); right: calc(var(--gt-scale, 1) * 10px + var(--gt-margin-x, 0px)); }
        .gt-ui-layer.gt-ui-layer .gt-lock-btn { top: calc(50% - calc(var(--gt-scale, 1) * 32px)); right: calc(var(--gt-scale, 1) * 10px + var(--gt-margin-x, 0px)); transform: translateY(-50%); }
        .gt-ui-layer.gt-ui-layer .gt-mode-btn { top: calc(50% + calc(var(--gt-scale, 1) * 32px)); right: calc(var(--gt-scale, 1) * 10px + var(--gt-margin-x, 0px)); transform: translateY(-50%); }
        .gt-ui-layer.gt-ui-layer .gt-reset-zoom-btn { top: calc(50% + calc(var(--gt-scale, 1) * 62px)); right: calc(var(--gt-scale, 1) * 10px + var(--gt-margin-x, 0px)); transform: translateY(-50%); }
        
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-btn-base, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-btn-base { width: calc(var(--gt-fs, 1) * 38px) !important; height: calc(var(--gt-fs, 1) * 38px) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer.gt-ui-visible .gt-btn-base, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer.gt-ui-visible .gt-btn-base { opacity: 0.5 !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer:not(.gt-ui-visible) .gt-info-mode, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer:not(.gt-ui-visible) .gt-info-mode { opacity: 0.3 !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-btn-base svg, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-btn-base svg { width: calc(var(--gt-fs, 1) * 22px) !important; height: calc(var(--gt-fs, 1) * 22px) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-btn-base span, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-btn-base span { font-size: calc(var(--gt-fs, 1) * 14px) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-toggle-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-toggle-btn { min-width: calc(var(--gt-fs, 1) * 38px) !important; padding: 0 calc(var(--gt-fs, 1) * 12px) !important; }
        
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-rotate-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-rotate-btn { top: 20px !important; left: calc(20px + var(--gt-margin-x, 0px)) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-seek-mode-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-seek-mode-btn { top: calc(20px + calc(var(--gt-fs, 1) * 48px)) !important; left: calc(20px + var(--gt-margin-x, 0px)) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-seek-val-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-seek-val-btn { top: calc(20px + calc(var(--gt-fs, 1) * 96px)) !important; left: calc(20px + var(--gt-margin-x, 0px)) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-fit-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-fit-btn { top: calc(20px + calc(var(--gt-fs, 1) * 144px)) !important; left: calc(20px + var(--gt-margin-x, 0px)) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-shot-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-shot-btn { top: calc(20px + calc(var(--gt-fs, 1) * 192px)) !important; left: calc(20px + var(--gt-margin-x, 0px)) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-copy-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-copy-btn { top: calc(20px + calc(var(--gt-fs, 1) * 240px)) !important; left: calc(20px + var(--gt-margin-x, 0px)) !important; }
        
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-reset-speed-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-reset-speed-btn { top: calc(20px + calc(var(--gt-fs, 1) * 288px)) !important; left: calc(20px + var(--gt-margin-x, 0px)) !important; padding: 0 8px !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-ab-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-ab-btn { top: 20px !important; left: calc(calc(20px + var(--gt-margin-x, 0px)) + calc(var(--gt-fs, 1) * 48px)) !important; width: calc(var(--gt-fs, 1) * 48px) !important; padding: 0 !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-abc-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-abc-btn { top: 20px !important; left: calc(calc(20px + var(--gt-margin-x, 0px)) + calc(var(--gt-fs, 1) * 102px)) !important; width: calc(var(--gt-fs, 1) * 36px) !important; padding: 0 !important; }

        :fullscreen .gt-ui-layer.gt-ui-layer .gt-xmode-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-xmode-btn { display: flex !important; top: calc(20px + calc(var(--gt-fs, 1) * 48px)) !important; right: calc(20px + var(--gt-margin-x, 0px)) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-pip-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-pip-btn { top: 20px !important; right: calc(20px + var(--gt-margin-x, 0px)) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-lock-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-lock-btn { top: calc(50% - calc(var(--gt-fs, 1) * 35px)) !important; right: calc(20px + var(--gt-margin-x, 0px)) !important; transform: translateY(-50%) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-mode-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-mode-btn { top: calc(50% + calc(var(--gt-fs, 1) * 35px)) !important; right: calc(20px + var(--gt-margin-x, 0px)) !important; transform: translateY(-50%) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-reset-zoom-btn, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-reset-zoom-btn { top: calc(50% + calc(var(--gt-fs, 1) * 75px)) !important; right: calc(20px + var(--gt-margin-x, 0px)) !important; transform: translateY(-50%) !important; }
        
        .gt-ui-layer.gt-ui-layer .gt-seek-msg { 
            position: absolute !important; top: 45% !important; 
            color: rgba(255, 255, 255, 0.95) !important; 
            z-index: 2147483647 !important; 
            pointer-events: none !important; opacity: 0; 
            transition: opacity 0.15s ease-out; 
            display: flex !important; 
            flex-direction: row !important; 
            align-items: center !important; 
            justify-content: center !important; 
            gap: calc(var(--gt-ts, 1) * 6px) !important; 
            font-family: system-ui, -apple-system, sans-serif !important; 
            white-space: nowrap !important;
            text-shadow: 0 0 calc(var(--gt-ts, 1) * 10px) rgba(0,0,0,0.8) !important;
        }
        .gt-ui-layer.gt-ui-layer .gt-seek-msg.left { left: 15%; transform: translateY(-50%); }
        .gt-ui-layer.gt-ui-layer .gt-seek-msg.right { right: 15%; transform: translateY(-50%); }
        .gt-ui-layer.gt-ui-layer .gt-seek-msg.show { opacity: 1; }
        .gt-ui-layer.gt-ui-layer .gt-seek-text { 
            display: inline-block !important; 
            font-size: calc(var(--gt-ts, 1) * 15px) !important; 
            font-weight: 500 !important; 
            line-height: 1 !important; 
            vertical-align: middle !important;
        }
        .gt-ui-layer.gt-ui-layer .gt-arrows { 
            display: flex !important; 
            align-items: center !important; 
            font-size: calc(var(--gt-ts, 1) * 26px) !important; 
            font-weight: 400 !important; 
            line-height: calc(var(--gt-ts, 1) * 15px) !important; 
            height: calc(var(--gt-ts, 1) * 15px) !important;
            margin-top: calc(var(--gt-ts, 1) * -4px) !important; 
        }
        .gt-ui-layer.gt-ui-layer .gt-arrows span { 
            display: block !important; 
            line-height: calc(var(--gt-ts, 1) * 15px) !important; 
            height: calc(var(--gt-ts, 1) * 15px) !important;
            vertical-align: middle !important;
        }
        .gt-ui-layer.gt-ui-layer .gt-toast { position: absolute; top: 10%; left: 50%; transform: translateX(-50%); background: rgba(0,0,0,0.15); color: #fff; padding: calc(var(--gt-ts, 1) * 4px) calc(var(--gt-ts, 1) * 10px); border-radius: calc(var(--gt-ts, 1) * 4px); font: 700 calc(var(--gt-ts, 1) * 14px) system-ui; z-index: 2147483647; pointer-events: none; opacity: 0; transition: opacity 0.2s; text-shadow: 0 0 calc(var(--gt-ts, 1) * 2px) #000; border: 1px solid rgba(255,255,255,0.05); }
        .gt-ui-layer.gt-ui-layer .gt-toast.show { opacity: 1; }
        .gt-ui-layer.gt-ui-layer .gt-rate-hud { position: absolute; top: 8%; left: 50%; transform: translate(-50%, 0); display: inline-flex; align-items: center; gap: calc(var(--gt-ts, 1) * 5px); padding: 0; background: transparent; border: none; box-shadow: none; color: rgba(255, 255, 255, 0.85); font: 700 calc(var(--gt-ts, 1) * 12.5px) system-ui; z-index: 2147483647; pointer-events: none; opacity: 0; transition: opacity 0.18s ease, color 0.2s ease; white-space: nowrap; text-shadow: 0 0 calc(var(--gt-ts, 1) * 4px) rgba(0, 0, 0, 0.85), 0 1px calc(var(--gt-ts, 1) * 2px) rgba(0, 0, 0, 0.9); }
        .gt-ui-layer.gt-ui-layer .gt-rate-hud.show { opacity: 1; }
        .gt-ui-layer.gt-ui-layer .gt-rate-hud.is-locked { color: rgba(255, 255, 255, 0.95); }
        .gt-ui-layer.gt-ui-layer .gt-rate-hud .gt-rh-val { font-variant-numeric: tabular-nums; min-width: calc(var(--gt-ts, 1) * 30px); text-align: center; }
        .gt-ui-layer.gt-ui-layer .gt-rate-hud .gt-rh-sep { width: 1px; height: calc(var(--gt-ts, 1) * 10px); background: rgba(255, 255, 255, 0.35); box-shadow: 0 0 calc(var(--gt-ts, 1) * 2px) rgba(0, 0, 0, 0.8); }
        .gt-ui-layer.gt-ui-layer .gt-rate-hud .gt-rh-hint { display: inline-flex; align-items: center; gap: calc(var(--gt-ts, 1) * 3px); font-size: calc(var(--gt-ts, 1) * 11px); font-weight: 600; opacity: 0.85; transition: color 0.2s ease, opacity 0.2s ease; }
        .gt-ui-layer.gt-ui-layer .gt-rate-hud.is-locked .gt-rh-hint { color: var(--gt-pb-color, #FF6699); opacity: 1; text-shadow: 0 0 calc(var(--gt-ts, 1) * 4px) rgba(0, 0, 0, 0.95), 0 0 calc(var(--gt-ts, 1) * 8px) var(--gt-pb-color, #FF6699); }
        .gt-ui-layer.gt-ui-layer .gt-rate-hud .gt-rh-ico { width: calc(var(--gt-ts, 1) * 12px); height: calc(var(--gt-ts, 1) * 12px); display: inline-flex; align-items: center; justify-content: center; filter: drop-shadow(0 1px calc(var(--gt-ts, 1) * 2px) rgba(0, 0, 0, 0.85)); }
        .gt-ui-layer.gt-ui-layer .gt-rate-hud .gt-rh-ico svg { width: 100%; height: 100%; fill: none !important; stroke: currentColor !important; stroke-width: 2.2 !important; stroke-linecap: round !important; stroke-linejoin: round !important; }
        .gt-ui-layer.gt-ui-layer .gt-rate-hud .gt-rh-ico svg * { fill: none !important; stroke: currentColor !important; stroke-width: 2.2 !important; }
        .gt-ui-layer.gt-ui-layer .gt-rate-hud .gt-rh-up { display: inline-block; font-size: calc(var(--gt-ts, 1) * 11px); line-height: 1; }
        .gt-ui-layer.gt-ui-layer .gt-rate-hud.is-locked .gt-rh-up { display: none; }
        /* C13：无限上浮动画只在 HUD 可见且未锁定时跑，opacity:0 时不空转 */
        .gt-ui-layer.gt-ui-layer .gt-rate-hud.show:not(.is-locked) .gt-rh-up { animation: gt-float-up 0.9s infinite ease-in-out; }
        
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-seek-msg, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-seek-msg { 
            top: 45% !important; 
            gap: calc(var(--gt-fs, 1) * 8px) !important; 
            text-shadow: 0 0 calc(var(--gt-fs, 1) * 10px) rgba(0,0,0,0.8), 0 0 calc(var(--gt-fs, 1) * 4px) rgba(0,0,0,0.6), 0 calc(var(--gt-fs, 1) * 2px) calc(var(--gt-fs, 1) * 4px) rgba(0,0,0,0.5) !important; 
        }
        
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-seek-text, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-seek-text { 
            font-size: calc(var(--gt-fs, 1) * 20px) !important; 
            line-height: calc(var(--gt-fs, 1) * 20px) !important;
            vertical-align: middle !important;
        }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-arrows, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-arrows { 
            font-size: calc(var(--gt-fs, 1) * 30px) !important; 
            line-height: calc(var(--gt-fs, 1) * 20px) !important; 
            height: calc(var(--gt-fs, 1) * 20px) !important;
            margin-top: calc(var(--gt-fs, 1) * -5px) !important; 
        }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-toast, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-toast { 
            padding: calc(var(--gt-fs, 1) * 4px) calc(var(--gt-fs, 1) * 10px) !important; 
            border-radius: calc(var(--gt-fs, 1) * 4px) !important; 
            font-size: calc(var(--gt-fs, 1) * 14px) !important; 
            text-shadow: 0 0 calc(var(--gt-fs, 1) * 2px) #000 !important; 
        }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-rate-hud, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-rate-hud { gap: calc(var(--gt-fs, 1) * 6px) !important; padding: 0 !important; font-size: calc(var(--gt-fs, 1) * 14px) !important; text-shadow: 0 0 calc(var(--gt-fs, 1) * 4px) rgba(0, 0, 0, 0.85), 0 1px calc(var(--gt-fs, 1) * 2px) rgba(0, 0, 0, 0.9) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-rate-hud .gt-rh-hint, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-rate-hud .gt-rh-hint { font-size: calc(var(--gt-fs, 1) * 12px) !important; gap: calc(var(--gt-fs, 1) * 4px) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-rate-hud .gt-rh-ico, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-rate-hud .gt-rh-ico { width: calc(var(--gt-fs, 1) * 14px) !important; height: calc(var(--gt-fs, 1) * 14px) !important; }
        :fullscreen .gt-ui-layer.gt-ui-layer .gt-rate-hud .gt-rh-sep, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-rate-hud .gt-rh-sep { height: calc(var(--gt-fs, 1) * 11px) !important; }
        
        .gt-ui-layer.gt-ui-layer .gt-col-hidden, :fullscreen .gt-ui-layer.gt-ui-layer .gt-col-hidden, .gt-fullscreen-active .gt-ui-layer.gt-ui-layer .gt-col-hidden { display: none !important; opacity: 0 !important; pointer-events: none !important; transform: scale(0) !important; z-index: -999 !important; }
                .gt-ui-layer.gt-ui-layer.gt-native-full .gt-mini-progress { height: 4px !important; bottom: env(safe-area-inset-bottom, 2px) !important; }
        .gt-ui-layer.gt-ui-layer.gt-force-fixed { position: fixed !important; top: 0 !important; left: 0 !important; width: 100vw !important; height: 100dvh !important; }
`;

    GM_addStyle(GT_UI_CSS + `
        :fullscreen { background-color: #000 !important; --gt-touch-action: none !important; }
        .gt-fullscreen-active { --gt-touch-action: none !important; }
        .gt-pop-anim { animation: gt-pop 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275); }
        @keyframes gt-pop { 0% { transform: scale(1); } 40% { transform: scale(1.35); } 100% { transform: scale(1); } }
        .gt-arrow-slide-r { animation: gt-slide-r 0.6s infinite; }
        @keyframes gt-slide-r { 0% { transform: translateX(-4px); opacity: 0; } 40% { opacity: 1; } 100% { transform: translateX(4px); opacity: 0; } }
        .gt-arrow-slide-l { animation: gt-slide-l 0.6s infinite; }
        @keyframes gt-slide-l { 0% { transform: translateX(4px); opacity: 0; } 40% { opacity: 1; } 100% { transform: translateX(-4px); opacity: 0; } }
        @keyframes gt-float-up { 0%, 100% { transform: translateY(1.5px); opacity: 0.45; } 50% { transform: translateY(-2.5px); opacity: 1; } }
        #gt-toast-global { position: fixed; top: 10%; left: 50%; transform: translateX(-50%); background: rgba(0,0,0,0.15); color: #fff; padding: 4px 10px; border-radius: 4px; font: 700 14px system-ui; z-index: 2147483647; pointer-events: none; opacity: 0; transition: opacity 0.2s; text-shadow: 0 0 2px #000; border: 1px solid rgba(255,255,255,0.05); }
        #gt-toast-global.show { opacity: 1; }
        
        .gt-float-bar {
            position: fixed !important;
            top: 0; right: 0; /* C13：定位改 transform 平移（见 updateFloatBarPos），锚点固定右上角 */
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: 10px !important;             /* 【缩小图标间距】减小宽度 */
            padding: 6px 14px !important;     /* 【缩小上下左右内边距】减小高度和宽度 */
            background: rgba(30, 30, 30, 0.15) !important;  /* 【增加透明度】使颜色更浅 */
            backdrop-filter: blur(5px);      /* 【增强毛玻璃效果】更接近真实玻璃质感 */
            -webkit-backdrop-filter: blur(5px);
            border-radius: 999px !important;
            z-index: 2147483647 !important;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.3s ease, transform 0.2s ease;
            box-sizing: border-box !important;
            max-width: calc(100vw - 16px) !important;
            overflow: hidden !important;
            box-shadow: 0 2px 10px rgba(0,0,0,0.15) !important;
            border: 1px solid rgba(255,255,255,0.08) !important;
        }
        .gt-float-bar.gt-ui-visible {
            opacity: 1 !important;
        }
        .gt-float-bar .gt-btn-base {
            position: relative !important;
            top: auto !important; left: auto !important; right: auto !important; bottom: auto !important;
            margin: 2px 0 0 0 !important;     /* 【图标往下掉一点】通过 top margin 微调中心偏上问题 */
            width: 22px !important;
            height: 22px !important;
            background: transparent !important;
            border: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            pointer-events: auto !important;
            opacity: 0.9 !important;
            display: flex !important;
            transform: none !important;
            color: rgba(255, 255, 255, 0.95) !important;
            filter: drop-shadow(0px 1px 3px rgba(0,0,0,0.6)) !important;
        }
        .gt-float-bar .gt-btn-base * { pointer-events: none !important; }
        .gt-float-bar .gt-btn-base svg {
            width: 18px !important;
            height: 18px !important;
            fill: none !important;
            stroke: currentColor !important;
            stroke-width: 2 !important;
            stroke-linecap: round !important;
            stroke-linejoin: round !important;
            transition: all 0.2s ease;
        }
        .gt-float-bar .gt-btn-base svg * {
            fill: none !important;
            stroke: currentColor !important;
            stroke-width: 2 !important;
            stroke-linecap: round !important;
            stroke-linejoin: round !important;
        }
        .gt-float-bar .gt-btn-base span {
            color: #fff !important;
            font-size: 11px !important;
            font-weight: 800 !important;
            font-family: system-ui !important;
        }
        .gt-float-bar .gt-btn-base:active {
            opacity: 1 !important;
            transform: scale(0.85) !important;
        }
        .gt-float-bar .gt-btn-base:focus-visible { outline: 2px solid rgba(255,255,255,0.9); outline-offset: 1px; }
        /* C13：seek 箭头无限滑动只在提示可见（.show）时跑，隐藏时 animation:none 不空转 */
        .gt-ui-layer .gt-seek-msg:not(.show) .gt-arrow-slide-r, .gt-ui-layer .gt-seek-msg:not(.show) .gt-arrow-slide-l { animation: none; }
        @media (prefers-reduced-transparency: reduce) { .gt-float-bar { backdrop-filter: none; -webkit-backdrop-filter: none; background: rgba(30,30,30,0.72) !important; } }
    ` + (gtReduceBlur ? '.gt-float-bar { backdrop-filter: none; -webkit-backdrop-filter: none; background: rgba(30,30,30,0.72) !important; }' : ''));

    const SVG_LOCK = `<svg viewBox="0 0 24 24" width="100%" height="100%"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>`;
    const SVG_UNLOCK = `<svg viewBox="0 0 24 24" width="100%" height="100%"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 9.9-1"></path></svg>`;
    const SVG_SPEED = `<svg viewBox="0 0 24 24" width="100%" height="100%"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>`;
    const SVG_ZOOM = `<svg viewBox="0 0 24 24" width="100%" height="100%"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line><line x1="11" y1="8" x2="11" y2="14"></line><line x1="8" y1="11" x2="14" y2="11"></line></svg>`;
    const SVG_RESET_ZOOM = `<svg viewBox="0 0 24 24" width="100%" height="100%"><rect x="3" y="3" width="18" height="18" rx="2" ry="2" stroke-dasharray="4 2"></rect></svg>`;
    const SVG_SEC = `<svg viewBox="0 0 24 24" width="100%" height="100%"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>`;
    const SVG_FRAME = `<svg viewBox="0 0 24 24" width="100%" height="100%"><rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"></rect><line x1="7" y1="2" x2="7" y2="22"></line><line x1="17" y1="2" x2="17" y2="22"></line><line x1="2" y1="12" x2="22" y2="12"></line><line x1="2" y1="7" x2="7" y2="7"></line><line x1="2" y1="17" x2="7" y2="17"></line><line x1="17" y1="17" x2="22" y2="17"></line><line x1="17" y1="7" x2="22" y2="7"></line></svg>`;
    const SVG_FIT = `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4"></path></svg>`;
    const SVG_SHOT = `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>`;
    const SVG_PIP = `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M19 7h-8v6h8V7zm2-4H3c-1.1 0-2 .9-2 2v14c0 1.1.9 1.98 2 1.98h18c1.1 0 2-.88 2-1.98V5c0-1.1-.9-2-2-2zm0 16.01H3V4.98h18v14.03z"></path></svg>`;
    const SVG_XMODE = `<svg viewBox="0 0 24 24" width="100%" height="100%"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
    const SVG_COPY = `<svg viewBox="0 0 24 24" width="100%" height="100%"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;

    const getFS = getFullscreenEl;

