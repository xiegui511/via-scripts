(function() {
    'use strict';

    const currentProto = window.location.protocol;
    if (currentProto === 'devtools:' || currentProto === 'chrome-extension:' || currentProto === 'chrome:') {
        return;
    }

    // 调试开关（B12）：GM 值 gt_debug=true 时关键路径 catch 才 console.warn，默认关；
    // 经 GM 值变化监听可热切换（见 GT_CONFIG_KEYS），play() 拒绝等预期静默不走这里
    let _gtDebug = null;
    const gtDebugEnabled = () => { if (_gtDebug === null) { try { _gtDebug = GM_getValue('gt_debug', false) === true; } catch (e) { _gtDebug = false; } } return _gtDebug; };
    const gtWarn = (ctx, e) => { if (gtDebugEnabled()) console.warn('[hj-gesture]', ctx, e); };

    // 激活标志（hj55 稳定性回退）：拦截器改为 boot 时常驻注册，不再等首个视频——按需激活在
    // Shadow DOM/iframe/延迟注入/observer 漏检时手势完全没反应，可靠性优先于省电；无视频时
    // 拦截器入口有极廉价早退（无 video 直接返回），开销可忽略。activateGestureLayer 幂等
    let gtActivated = false;
    // viewport 锁定改为按需：启动时不锁无视频的普通网页，首次确认有真实视频（initVideoCore/setupPlayer）时才锁，且只执行一次
    let _viewportLocked = false;
    const applyViewportLock = () => {
        if (_viewportLocked) return;
        _viewportLocked = true;
        try {
            let mv = document.querySelector('meta[name="viewport"]');
            if (!mv) {
                mv = document.createElement('meta'); mv.name = 'viewport';
                mv.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
                (document.head || document.documentElement).appendChild(mv);
            } else if (!/user-scalable\s*=\s*no/i.test(mv.content || '')) {
                mv.content = (mv.content || 'width=device-width, initial-scale=1') + ', maximum-scale=1, user-scalable=no';
            }
        } catch (e) { gtWarn('viewport lock', e); }
    };
    const ensureViewportLock = () => {
        if (_viewportLocked) return;
        // document-start 时 head 可能尚未解析；等 DOM 就绪再锁，避免抢在站点自己的 viewport meta 之前插入
        if (!document.head && document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyViewportLock, { once: true });
        else applyViewportLock();
    };

    const TT = (() => {
        let p;
        if (window.trustedTypes && window.trustedTypes.createPolicy) {
            try { p = window.trustedTypes.createPolicy('gt-ui-policy', { createHTML: s => s }); } catch (e) {}
        }
        return (html) => p ? p.createHTML(html) : html;
    })();

    const CFG = { 
        minDist: 10, longPress: 500, rateBase: 2.0, senseX: 0.25, senseY: 1.0, 
        progressBarColor: '#FF6699', uiTimeout: 2500, maxScale: 8.0, senseRate: 0.015 
    };

    // backdrop-filter 低端降级（C13）：低核/低内存设备关毛玻璃、改半透明实底，视觉接近省合成开销；
    // 另有 prefers-reduced-transparency 媒体查询兜底（见设置面板样式与全局样式尾部）
    const gtReduceBlur = (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4) || (navigator.deviceMemory > 0 && navigator.deviceMemory <= 2);

    const getComplementaryColor = (hex) => {
        if (!hex || hex.length < 7) return '#00FFCC';
        let r = parseInt(hex.slice(1,3), 16) / 255, g = parseInt(hex.slice(3,5), 16) / 255, b = parseInt(hex.slice(5,7), 16) / 255;
        let max = Math.max(r, g, b), min = Math.min(r, g, b);
        let h, s, l = (max + min) / 2;
        if (max === min) h = s = 0; else {
            let d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            switch(max) {
                case r: h = (g - b) / d + (g < b ? 6 : 0); break;
                case g: h = (b - r) / d + 2; break;
                case b: h = (r - g) / d + 4; break;
            }
            h /= 6;
        }
        h = (h + 0.5) % 1; 
        l = Math.max(0.6, l); 
        s = Math.max(0.8, s); 
        const hue2rgb = (p, q, t) => {
            if(t < 0) t += 1; if(t > 1) t -= 1;
            if(t < 1/6) return p + (q - p) * 6 * t;
            if(t < 1/2) return q;
            if(t < 2/3) return p + (q - p) * (2/3 - t) * 6;
            return p;
        };
        let q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        let p = 2 * l - q;
        let rr = Math.round(hue2rgb(p, q, h + 1/3) * 255).toString(16).padStart(2,'0');
        let gg = Math.round(hue2rgb(p, q, h) * 255).toString(16).padStart(2,'0');
        let bb = Math.round(hue2rgb(p, q, h - 1/3) * 255).toString(16).padStart(2,'0');
        return `#${rr}${gg}${bb}`;
    };


