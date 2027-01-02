// ==UserScript==
// @name         HTML5视频手势
// @name:zh-CN   HTML5视频手势
// @name:zh-TW   HTML5影片手勢
// @name:en      HTML5 Video Gestures
// @name:ja      HTML5ビデオジェスチャー
// @name:ko      HTML5 비디오 제스처
// @namespace    http://tampermonkey.net/
// @version      72.12-hj58
// @description  集多家之长的手机浏览器触摸手势插件。
// @description:zh-CN 集多家之长的手机浏览器触摸手势插件。
// @description:zh-TW 集多家之長的手機瀏覽器觸摸手勢插件。
// @description:en    A mobile browser touch gesture plugin that combines the strengths of many.
// @description:ja    多くの強みを組み合わせたモバイルブラウザのタッチジェスチャープラグイン。
// @description:ko    많은 장점을 결합한 모바일 브라우저 터치 제스처 플러그인입니다。
// @author       Gemini & 仙
// @license      MIT
// @match        http://*/*
// @match        https://*/*
// @exclude      devtools://*
// @exclude      chrome-extension://*
// @grant        GM_addStyle
// @grant        GM_setClipboard
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addValueChangeListener
// @downloadURL  https://raw.githubusercontent.com/xiegui511/via-scripts/main/hj-gesture-merged.user.js
// @updateURL    https://raw.githubusercontent.com/xiegui511/via-scripts/main/hj-gesture-merged.user.js
// @run-at       document-start
// ==/UserScript==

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


    const i18n = (() => {
        const lang = (navigator.language || navigator.userLanguage || 'en').toLowerCase();
        const dicts = {
            'zh-cn': {
                switchSec: '切换为: 按秒', switchFrame: '切换为: 按帧', step: '步进', fps: '帧率',
                fitCover: '画面: 铺满裁切', fitFill: '画面: 暴力拉伸', fitContain: '画面: 原始比例',
                shotSaved: '截图已保存', shotFailed: '截图失败: 跨域限制', pipFailed: '小窗启动失败',
                twoFingerSpeed: '双指: 变速', twoFingerPan: '双指: 缩平移', resetSpeed: '恢复原速', resetZoom: '恢复大小',
                copySniffed: '已复制嗅探流媒体直链', noVideo: '未找到视频元素', copyVid: '已复制视频直链', copyWeb: '已复制网页源地址',
                resumedTo: '已恢复至', menuCopy: '🔗 拷贝视频源(直链/页面)', frameUnit: '帧', boostFailed: '音量增强失败: 设备或跨域限制', bufMsg: '缓冲区设为: ', 
                abA: '起点 A 已设定: ', abB: 'A-B 循环已开启', abClear: 'A-B 循环已关闭', abErr: '终点 B 必须大于 A', abPause: 'A-B 循环已暂停 (保留断点)', abResume: 'A-B 循环已恢复',
                xModeFSToggleOn: '全屏沉浸滑动: 已开启', xModeFSToggleOff: '全屏沉浸滑动: 已关闭',
                menuSettings: '⚙️ 综合控制面板', groupGlobal: '🌍 全局通用设置', groupSite: '🏠 当前网站独立设置',
                lblResume: '历史位置恢复', lblAdblock: '拦截暂停广告', lblBoost: '音量增强许可', lblBuf: '默认缓冲大小', lblAmbient: '视频沉浸氛围灯', lblXMode: '沉浸滑动 (X兼容)', lblMargin: '侧边图标边距', btnClose: '完成保存',
                lblPbSettings: '🎨 迷你进度条设置', lblPbWindowed: '半屏显示', lblPbFullscreen: '全屏显示', lblPbColor: '主题颜色', lblPbOpacity: '不透明度', btnBack: '返回', lblPbHistory: '历史记录与预设', lblPbSiteOnly: '仅生效当前网站', lblGesSiteOnly: '仅生效当前网站',
                xOpt0: '关闭', xOpt1: '仅半屏', xOpt2: '仅全屏', xOpt3: '双屏均开启',
                lblGesSettings: '✋ 手势控制设置', lblGesDblSeek: '双击边缘: 快进/快退', lblGesTapPause: '单击画面: 暂停/播放', lblGesDblFs: '双击中心: 切换全屏', lblGesLong: '长按画面: 变速播放', lblGesSwpSeek: '横向滑动: 调节进度', lblGesSwpVol: '右侧竖滑: 调节音量', lblGesSwpBri: '左侧竖滑: 调节亮度', lblGesPinch: '双指捏合: 缩放/调速',
                lblColL: '左侧按钮收纳', lblColR: '右侧按钮收纳', colOpt0: '不收缩 (展开)', colOpt1: '经典 (...)', colOpt2: '极简图标', colOpt3: '实时倍速', colOpt4: '剩余时间', colOpt5: '播放进度', colOpt6: '系统时间',
                lblFloatSettings: '🪟 半屏外置悬浮窗', lblFloatSiteOnly: '仅生效当前网站', lblFloatItems: '悬浮功能 (最多4项)',
                rateSwipeLock: '上滑锁定', rateReleaseLock: '松手锁定', rateLockedMsg: '已锁定倍速',
                fOpt_shot: '截图', fOpt_fit: '比例', fOpt_pip: '画中画', fOpt_lock: '锁定', fOpt_mode: '手势', fOpt_copy: '复制链接'
            },
            'zh-tw': {
                switchSec: '切換為: 按秒', switchFrame: '切換為: 按幀', step: '步進', fps: '幀率',
                fitCover: '畫面: 鋪滿裁切', fitFill: '畫面: 暴力拉伸', fitContain: '畫面: 原始比例',
                shotSaved: '截圖已保存', shotFailed: '截圖失敗: 跨域限制', pipFailed: '小窗啟動失敗',
                twoFingerSpeed: '雙指: 變速', twoFingerPan: '雙指: 縮平移', resetSpeed: '恢復原速', resetZoom: '恢復大小',
                copySniffed: '已複製嗅探流媒體直鏈', noVideo: '未找到視頻元素', copyVid: '已複製視頻直鏈', copyWeb: '已複製網頁源地址',
                resumedTo: '已恢復至', menuCopy: '🔗 拷貝視頻源(直鏈/頁面)', frameUnit: '幀', boostFailed: '音量增強失敗: 設備或跨域限制', bufMsg: '緩衝區設為: ', 
                abA: '起點 A 已設定: ', abB: 'A-B 循環已開啟', abClear: 'A-B 循環已關閉', abErr: '終點 B 必須大於 A', abPause: 'A-B 循環已暫停 (保留斷點)', abResume: 'A-B 循環已恢復',
                xModeFSToggleOn: '全屏沉浸滑動: 已開啟', xModeFSToggleOff: '全屏沉浸滑動: 已關閉',
                menuSettings: '⚙️ 綜合控制面板', groupGlobal: '🌍 全局通用設置', groupSite: '🏠 當前網站獨立設置',
                lblResume: '歷史位置恢復', lblAdblock: '攔截暫停廣告', lblBoost: '音量增強許可', lblBuf: '默認緩衝大小', lblAmbient: '視頻沉浸氛圍燈', lblXMode: '沉浸滑動 (X兼容)', lblMargin: '側邊圖標邊距', btnClose: '完成保存',
                lblPbSettings: '🎨 迷你進度條設置', lblPbWindowed: '半屏顯示', lblPbFullscreen: '全屏顯示', lblPbColor: '主題顏色', lblPbOpacity: '不透明度', btnBack: '返回', lblPbHistory: '歷史記錄與預設', lblPbSiteOnly: '僅生效當前網站', lblGesSiteOnly: '僅生效當前網站',
                xOpt0: '關閉', xOpt1: '僅半屏', xOpt2: '僅全屏', xOpt3: '雙屏均開啟',
                lblGesSettings: '✋ 手勢控制設定', lblGesDblSeek: '雙擊邊緣: 快進/退', lblGesTapPause: '單擊畫面: 暫停/播放', lblGesDblFs: '雙擊中心: 全螢幕', lblGesLong: '長按畫面: 變速', lblGesSwpSeek: '橫向滑動: 進度', lblGesSwpVol: '右側豎滑: 音量', lblGesSwpBri: '左側豎滑: 亮度', lblGesPinch: '雙指捏合: 縮放/調速',
                lblColL: '左側按鈕收納', lblColR: '右側按鈕收納', colOpt0: '不收縮 (展開)', colOpt1: '經典 (...)', colOpt2: '極簡圖標', colOpt3: '實時倍速', colOpt4: '剩餘時間', colOpt5: '播放進度', colOpt6: '系統時間',
                lblFloatSettings: '🪟 半屏外置懸浮窗', lblFloatSiteOnly: '僅生效當前網站', lblFloatItems: '懸浮功能 (最多4項)',
                rateSwipeLock: '上滑鎖定', rateReleaseLock: '鬆手鎖定', rateLockedMsg: '已鎖定倍速',
                fOpt_shot: '截圖', fOpt_fit: '比例', fOpt_pip: '畫中畫', fOpt_lock: '鎖定', fOpt_mode: '手勢', fOpt_copy: '複製鏈接'
            },
            'ja': {
                switchSec: '切り替え: 秒単位', switchFrame: '切り替え: フレーム単位', step: 'ステップ', fps: 'フレームレート',
                fitCover: '画面: クロップ再生', fitFill: '画面: ストレッチ再生', fitContain: '画面: オリジナル比率',
                shotSaved: 'スクリーンショットを保存しました', shotFailed: '保存失敗', pipFailed: 'PIP起動失敗',
                twoFingerSpeed: '二本指: 変速', twoFingerPan: '二本指: ズーム/移動', resetSpeed: '元の速度に戻す', resetZoom: '元のサイズに戻す',
                copySniffed: 'スニッフィングしたリンクをコピー', noVideo: 'ビデオが見つかりません', copyVid: '直リンクをコピーしました', copyWeb: 'URLをコピーしました',
                resumedTo: 'から再開しました', menuCopy: '🔗 ビデオソースをコピー', frameUnit: 'f', boostFailed: '音量ブースト失敗', bufMsg: 'バッファサイズ: ', 
                abA: '始点Aを設定: ', abB: 'A-Bループ有効', abClear: 'A-Bループ無効', abErr: '終点BはAより后', abPause: 'A-B ループ一時停止', abResume: 'A-B ループ再開',
                xModeFSToggleOn: '全画面X互換: オン', xModeFSToggleOff: '全画面X互換: オフ',
                menuSettings: '⚙️ コントロールパネル', groupGlobal: '🌍 グローバル設定', groupSite: '🏠 サイト別設定',
                lblResume: '前回位置から再開', lblAdblock: '広告ブロック', lblBoost: '音量ブースト', lblBuf: 'バッファサイズ', lblAmbient: 'アンビエントライト', lblXMode: 'X互換モード', lblMargin: 'UIマージン', btnClose: '完了',
                lblPbSettings: '🎨 プログレスバー設定', lblPbWindowed: '通常表示', lblPbFullscreen: '全画面表示', lblPbColor: 'テーマカラー', lblPbOpacity: '不透明度', btnBack: '戻る', lblPbHistory: '履歴とプリセット', lblPbSiteOnly: '現在のサイトのみ', lblGesSiteOnly: '現在のサイトのみ',
                xOpt0: 'オフ', xOpt1: '通常表示のみ', xOpt2: '全画面のみ', xOpt3: '常にオン',
                lblGesSettings: '✋ ジェスチャー設定', lblGesDblSeek: 'ダブルタップ: シーク', lblGesTapPause: 'シングルタップ: 再生/一時停止', lblGesDblFs: 'ダブルタップ: 全画面', lblGesLong: '長押し: 倍速', lblGesSwpSeek: '横スワイプ: シーク', lblGesSwpVol: '右縦スワイプ: 音量', lblGesSwpBri: '左縦スワイプ: 明るさ', lblGesPinch: 'ピンチ: ズーム/倍速',
                lblColL: '左ボタン収納', lblColR: '右ボタン収納', colOpt0: '収納しない', colOpt1: 'クラシック (...)', colOpt2: 'シンプル', colOpt3: '再生速度', colOpt4: '残り時間', colOpt5: '再生進捗', colOpt6: 'システム時刻',
                lblFloatSettings: '🪟 フローティングパネル', lblFloatSiteOnly: '現在のサイトのみ', lblFloatItems: '機能 (最大4つ)',
                rateSwipeLock: '上スワイプで固定', rateReleaseLock: '離して固定', rateLockedMsg: '速度を固定',
                fOpt_shot: 'スクショ', fOpt_fit: '比率', fOpt_pip: 'PIP', fOpt_lock: 'ロック', fOpt_mode: 'ジェスチャー', fOpt_copy: 'URLコピー'
            },
            'ko': {
                switchSec: '전환: 초 단위', switchFrame: '전환: 프레임 단위', step: '이동 간격', fps: '프레임 레이트',
                fitCover: '화면: 크롭 채우기', fitFill: '화면: 강제 채우기', fitContain: '화면: 원본 비율',
                shotSaved: '스크린샷 저장됨', shotFailed: '스크린샷 실패: CORS 제한', pipFailed: 'PIP 팝업창 실행 실패',
                twoFingerSpeed: '두 손가락: 배속 변경', twoFingerPan: '두 손가락: 확대/이동', resetSpeed: '기본 속도로 복원', resetZoom: '기본 크기로 복원',
                copySniffed: '감지된 스트리밍 직링크 복사됨', noVideo: '비디오 요소를 찾을 수 없습니다', copyVid: '비디오 직링크 복사됨', copyWeb: '웹페이지 주소 복사됨',
                resumedTo: '위치로 이동 완료:', menuCopy: '🔗 비디오 소스 복사', frameUnit: '프레임', boostFailed: '음량 증폭 실패', bufMsg: '버퍼 크기: ', 
                abA: '시작점 A 설정: ', abB: 'A-B 구간 반복 켜짐', abClear: 'A-B 구간 반복 꺼짐', abErr: '종점 B는 A보다 커야 합니다', abPause: 'A-B 일시정지', abResume: 'A-B 재개',
                xModeFSToggleOn: '전체화면 X모드: 켜짐', xModeFSToggleOff: '전체화면 X모드: 꺼짐',
                menuSettings: '⚙️ 제어판', groupGlobal: '🌍 전역 설정', groupSite: '🏠 사이트별 설정',
                lblResume: '이전 위치 복원', lblAdblock: '일시정지 광고 차단', lblBoost: '음량 증폭', lblBuf: '버퍼 크기', lblAmbient: '앰비언트 라이트', lblXMode: 'X 호환 모드', lblMargin: 'UI 여백', btnClose: '완료',
                lblPbSettings: '🎨 미니 진행률 표시줄', lblPbWindowed: '기본 화면 표시', lblPbFullscreen: '전체 화면 표시', lblPbColor: '테마 색상', lblPbOpacity: '불투명도', btnBack: '뒤로', lblPbHistory: '기록 및 사전 설정', lblPbSiteOnly: '현재 사이트에만 적용', lblGesSiteOnly: '현재 사이트에만 적용',
                xOpt0: '꺼짐', xOpt1: '기본 화면만', xOpt2: '전체 화면만', xOpt3: '항상 켜짐',
                lblGesSettings: '✋ 제스처 설정', lblGesDblSeek: '더블 탭: 탐색', lblGesTapPause: '싱글 탭: 재생/일시정지', lblGesDblFs: '더블 탭: 전체화면', lblGesLong: '길게 누르기: 배속', lblGesSwpSeek: '가로 스와이프: 탐색', lblGesSwpVol: '우측 세로 스와이프: 음량', lblGesSwpBri: '좌측 세로 스와이프: 밝기', lblGesPinch: '핀치: 줌/배속',
                lblColL: '좌측 버튼 숨기기', lblColR: '우측 버튼 숨기기', colOpt0: '숨기지 않음', colOpt1: '클래식 (...)', colOpt2: '미니멀', colOpt3: '현재 배속', colOpt4: '남은 시간', colOpt5: '재생 진행률', colOpt6: '시스템 시간',
                lblFloatSettings: '🪟 플로팅 패널', lblFloatSiteOnly: '현재 사이트에만 적용', lblFloatItems: '기능 (최대 4개)',
                rateSwipeLock: '위로 밀어 잠금', rateReleaseLock: '놓아서 잠금', rateLockedMsg: '배속 잠금',
                fOpt_shot: '스크린샷', fOpt_fit: '비율', fOpt_pip: 'PIP', fOpt_lock: '잠금', fOpt_mode: '제스처', fOpt_copy: '링크 복사'
            },
            'en': {
                switchSec: 'Mode: Sec', switchFrame: 'Mode: Frame', step: 'Step', fps: 'FPS',
                fitCover: 'Fit: Cover', fitFill: 'Fit: Fill', fitContain: 'Fit: Contain',
                shotSaved: 'Screenshot Saved', shotFailed: 'Screenshot Failed (CORS)', pipFailed: 'PiP Failed',
                twoFingerSpeed: '2-Finger: Speed', twoFingerPan: '2-Finger: Pan/Zoom', resetSpeed: 'Speed Reset', resetZoom: 'Zoom Reset',
                copySniffed: 'Copied media link', noVideo: 'Video element not found', copyVid: 'Copied video link', copyWeb: 'Copied page URL',
                resumedTo: 'Resumed to', menuCopy: '🔗 Copy Video Source', frameUnit: 'f', boostFailed: 'Volume boost failed', bufMsg: 'Buffer size set to: ', 
                abA: 'Point A set: ', abB: 'A-B Loop enabled', abClear: 'A-B Loop disabled', abErr: 'Point B must be > A', abPause: 'A-B Loop Paused', abResume: 'A-B Loop Resumed',
                xModeFSToggleOn: 'FS X-Mode: ON', xModeFSToggleOff: 'FS X-Mode: OFF',
                menuSettings: '⚙️ Control Panel', groupGlobal: '🌍 Global Settings', groupSite: '🏠 Site Settings',
                lblResume: 'Resume Playback', lblAdblock: 'Block Pause Ads', lblBoost: 'Volume Boost', lblBuf: 'Buffer Size', lblAmbient: 'Ambient Light', lblXMode: 'X-Mode', lblMargin: 'UI Margin', btnClose: 'Done',
                lblPbSettings: '🎨 Mini Progress Bar Settings', lblPbWindowed: 'Show Windowed', lblPbFullscreen: 'Show Fullscreen', lblPbColor: 'Theme Color', lblPbOpacity: 'Opacity', btnBack: 'Back', lblPbHistory: 'History & Presets', lblPbSiteOnly: 'Apply only to current site', lblGesSiteOnly: 'Apply only to current site',
                xOpt0: 'OFF', xOpt1: 'Windowed Only', xOpt2: 'Fullscreen Only', xOpt3: 'Always ON',
                lblGesSettings: '✋ Gesture Settings', lblGesDblSeek: 'Double Tap: Seek', lblGesTapPause: 'Single Tap: Play/Pause', lblGesDblFs: 'Double Tap: Fullscreen', lblGesLong: 'Long Press: Speed', lblGesSwpSeek: 'Swipe X: Seek', lblGesSwpVol: 'Swipe Y (Right): Volume', lblGesSwpBri: 'Swipe Y (Left): Brightness', lblGesPinch: 'Pinch: Zoom/Speed',
                lblColL: 'Left Buttons Collapse', lblColR: 'Right Buttons Collapse', colOpt0: 'None (Expand)', colOpt1: 'Classic (...)', colOpt2: 'Minimal Icon', colOpt3: 'Real-time Speed', colOpt4: 'Time Remaining', colOpt5: 'Progress', colOpt6: 'System Clock',
                lblFloatSettings: '🪟 Floating Panel', lblFloatSiteOnly: 'Current site only', lblFloatItems: 'Functions (Max 4)',
                rateSwipeLock: 'Swipe up to lock', rateReleaseLock: 'Release to lock', rateLockedMsg: 'Speed Locked',
                fOpt_shot: 'Screenshot', fOpt_fit: 'Fit', fOpt_pip: 'PiP', fOpt_lock: 'Lock', fOpt_mode: 'Gesture', fOpt_copy: 'Copy URL'
            }
        };
        if (lang === 'zh-tw' || lang === 'zh-hk' || lang === 'zh-mo') return dicts['zh-tw'];
        if (lang.includes('zh')) return dicts['zh-cn'];
        if (lang.includes('ja')) return dicts['ja'];
        if (lang.includes('ko')) return dicts['ko'];
        return dicts['en'];
    })();

    const formatTime = (t) => {
        const n = Number(t);
        if (!Number.isFinite(n) || n < 0) return '00:00'; // 负数/Infinity/NaN 防御（C13），与原无效值回退一致
        let h = Math.floor(n / 3600).toString().padStart(2, '0');
        let m = Math.floor((n % 3600) / 60).toString().padStart(2, '0');
        let s = Math.floor(n % 60).toString().padStart(2, '0');
        return h !== '00' ? `${h}:${m}:${s}` : `${m}:${s}`;
    };

    // 全屏判断统一口径（含 webkit/moz/ms 前缀）；isFullscreen 另认伪全屏标记类
    const getFullscreenEl = () => document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement;
    const isFullscreen = () => !!(getFullscreenEl() || document.querySelector('.gt-fullscreen-active'));
    // 每视频状态工厂：默认值只在此构造一处，加字段不再漏改
    const createVideoState = () => ({ isScreenLocked: false, pinchMode: 'speed', scale: 1.0, panX: 0, panY: 0, looseKey: null, abLoop: { state: 0, a: -1, b: -1 }, expL: false, expR: false });

    // --- 样式副作用收敛（B11）：touch-action/overscroll/transition/will-change 不再常驻视频，
    // 只在手势进行中或缩放状态（scale>1，transform 持久）时加，手势结束且无缩放时移除并还原站点原内联值 ---
    const _gtSavedInline = new WeakMap(); // el -> Map(prop -> {value, priority})，首次覆盖前登记站点原值
    const setGestureStyle = (el, prop, value) => {
        if (!el || !el.style) return;
        let m = _gtSavedInline.get(el);
        if (!m) { m = new Map(); _gtSavedInline.set(el, m); }
        if (!m.has(prop)) m.set(prop, { value: el.style.getPropertyValue(prop), priority: el.style.getPropertyPriority(prop) });
        el.style.setProperty(prop, value, 'important');
    };
    const clearGestureStyles = (el) => {
        const m = el && _gtSavedInline.get(el);
        if (!m) return;
        m.forEach((orig, prop) => {
            // touch-action/overscroll 已回退为常驻（hj55）：手势结束不清，否则下次滑动又被浏览器滚动接管；
            // 浏览器在 touchstart 前就按 touch-action 决定滚动接管，手势开始时才加太晚、滑动易中断
            if (prop === 'touch-action' || prop === 'overscroll-behavior') return;
            if (orig.value) el.style.setProperty(prop, orig.value, orig.priority);
            else el.style.removeProperty(prop);
        });
        m.clear();
    };
    const applyGestureTouchStyles = (video, root) => {
        setGestureStyle(video, 'touch-action', 'var(--gt-touch-action, none)');
        setGestureStyle(video, 'overscroll-behavior', 'none');
        if (root && root !== video) {
            setGestureStyle(root, 'touch-action', 'var(--gt-touch-action, none)');
            setGestureStyle(root, 'overscroll-behavior', 'none');
        }
    };
    // 常驻触摸样式（hj55 回退 B11）：播放器根/视频一经确认就常驻 touch-action/overscroll，
    // 与 hj53 行为一致；XMode 纵滑滚动仍由 --gt-touch-action 变量控制（pan-y 时放行）
    const applyResidentTouchStyles = (video, root) => {
        try {
            if (video && video.style) { video.style.setProperty('touch-action', 'var(--gt-touch-action, none)', 'important'); video.style.setProperty('overscroll-behavior', 'none', 'important'); }
            if (root && root !== video && root.style) { root.style.setProperty('touch-action', 'var(--gt-touch-action, none)', 'important'); root.style.setProperty('overscroll-behavior', 'none', 'important'); }
        } catch (e) { gtWarn('resident touch styles', e); }
    };
    const clearVideoGestureStyles = (video, root) => {
        clearGestureStyles(video);
        if (root && root !== video) clearGestureStyles(root);
        if (video && video.gtRoot && video.gtRoot !== root) clearGestureStyles(video.gtRoot);
    };
    // 亮度手势与站点原 filter 组合而非整体替换：首次修改前保存站点完整原 filter，
    // 写入时用我们的 brightness(/contrast) 替换原值中的同名函数、保留其余（如 saturate）；
    // 亮度回到 1.0 或销毁时精确还原完整原值。若当前 filter 已不是我们上次写入的值，
    // 说明站点期间改过 filter，重新捕获原值不覆盖站点新值。
    const stripBriContrast = (f) => (f || '').replace(/\bbrightness\([^)]*\)/g, '').replace(/\bcontrast\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
    const applyBrightness = (video, b) => {
        if (!video) return;
        const cur = video.style.filter || '';
        if (video._gtBriBase === undefined || (video._gtBriApplied !== undefined && cur !== video._gtBriApplied)) video._gtBriBase = cur;
        let next;
        if (Math.abs(b - 1) < 0.001) next = video._gtBriBase;
        else {
            const base = stripBriContrast(video._gtBriBase);
            const bri = b <= 1.0 ? `brightness(${b})` : `brightness(${b}) contrast(${1.0 - ((b - 1.0) * 0.3)})`;
            next = base ? `${bri} ${base}` : bri;
        }
        video.style.filter = next;
        video._gtBriApplied = video.style.filter;
    };
    const restoreBrightnessBase = (video) => {
        if (video && video._gtBriBase !== undefined) {
            video.style.filter = video._gtBriBase;
            delete video._gtBriBase; delete video._gtBriApplied;
        }
    };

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

    const checkNativeMediaPage = () => {
        if (!document.body) return null; const vids = document.querySelectorAll('video');
        if (vids.length === 1 && vids[0].parentNode === document.body) {
            let validSiblings = 0;
            for (let el of document.body.children) {
                const tag = el.tagName.toUpperCase();
                if (tag !== 'SCRIPT' && tag !== 'STYLE' && tag !== 'LINK' && tag !== 'META') { if (el.classList && (el.classList.contains('gt-ui-layer') || el.classList.contains('gt-float-bar'))) continue; if (el.id === 'gt-toast-global' || el.id === 'gt-settings-overlay') continue; validSiblings++; }
            }
            // 收紧判定（hj55）：普通页单视频直挂 body 且有少量兄弟节点时曾被误判为原生直链页，
            // 进而劫持全页触摸。原生直链页特征：name=media，或兄弟<=1 且视频基本铺满视口，
            // 或 URL 路径本身是媒体文件。任一满足才认定。
            const vr = vids[0].getBoundingClientRect();
            const fillsViewport = vr.width >= window.innerWidth * 0.9 && vr.height >= window.innerHeight * 0.7;
            const mediaUrl = /\.(mp4|webm|mov|m4v|mkv|avi|mp3|m4a|ogg|wav)(\?|#|$)/i.test(window.location.pathname + window.location.search);
            if (vids[0].getAttribute('name') === 'media' || mediaUrl || (validSiblings <= 1 && fillsViewport)) return vids[0];
        } return null;
    };
    // 不在顶层判定：document-start 时 document.body 通常为 null，顶层判定恒为 null；
    // 推迟到 boot 初始扫描/DOMContentLoaded/observer 扫描/play 捕获时由 refreshNativeVideoEl 执行，且可随 SPA 换元素更新
    let nativeVideoEl = null;
    const refreshNativeVideoEl = () => {
        if (nativeVideoEl && (!nativeVideoEl.isConnected || nativeVideoEl.parentNode !== document.body)) nativeVideoEl = null;
        const found = checkNativeMediaPage();
        if (found) nativeVideoEl = found;
        // 已确认的原生视频仍挂在 body 下时，即使复查因页面临时多出节点未通过也保留，避免判定抖动
        return nativeVideoEl;
    };

    const isPreviewVideo = (v) => {
        if (!v) return false;
        if (!v.hasAttribute('controls') && (v.loop || v.hasAttribute('loop')) && (v.muted || v.hasAttribute('muted'))) return true;
        if (typeof v.className === 'string' && /(preview|thumb|related|videopv|hover-?play)/i.test(v.className)) return true;
        if (v.closest && v.closest('.singleVideo, [data-label="related_video_container"], .related_video, .videopv, .phimage, .videoThumb, .js-videoPreview, .webm-previewEl')) return true;
        const rect = v.getBoundingClientRect(); if (rect.width > 0 && rect.width < 350) return true;
        let p = v.parentNode, depth = 0;
        while (p && p !== document.body && depth < 10) {
            if (p.tagName === 'A') return true; 
            if (typeof p.className === 'string' && /(hover-?play|preview-?vid|phimage|thumb|card-?video|videopv|singlevideo|related_video)/.test(p.className.toLowerCase())) return true;
            p = p.parentNode; depth++;
        }
        const isSilentAuto = !v.hasAttribute('controls') && (v.muted || v.hasAttribute('muted')) && (v.autoplay || v.hasAttribute('autoplay'));
        if (isSilentAuto && rect.width > 0 && rect.width < 640) return true; return false;
    };

    const getDeviceScale = (containerH, isPreview, isNativeFull = false) => {
        if (isPreview) return 0.5; let logicalW = GM_getValue('gt_logical_w', 0); let innerW = window.innerWidth, screenW = Math.min(window.screen.width, window.screen.height);
        if ('ontouchstart' in window || navigator.maxTouchPoints > 0) { if (logicalW === 0 || Math.abs(logicalW - screenW) > 50) { if (screenW < 600) { logicalW = screenW; GM_setValue('gt_logical_w', logicalW); } else if (logicalW === 0) logicalW = 400; } }
        let scale = 1.0; const isMobileHW = logicalW > 0 && logicalW < 600;
        if (isMobileHW && innerW >= 800) { let fullScale = innerW / logicalW; if (containerH > 0 && !isNativeFull) { let maxAllowedScale = (containerH - 40) / 180; scale = Math.min(fullScale, Math.max(1.0, maxAllowedScale)); } else scale = fullScale; }
        // hj58：缩放封顶，桌面模式/异常 logicalW 时不再把按钮放大到溢出播放器
        return Math.max(0.5, Math.min(2.0, Number.isFinite(scale) ? scale : 1.0));
    };

    // UI 样式为全局静态表（GT_UI_CSS），缩放只改每层 CSS 变量，不再整段重写样式文本
    // --gt-scale=S；--gt-ts/--gt-fs 沿用原 TS/FS 公式（S>1 时分别为 0.75S/0.5S，否则 S/1）
    // hj58：UI 层几何同步到 video 实际矩形。播放器根取最外层合格匹配（hj55），
    // 根常比视频大（下方标题/控制区/留白），UI 层 inset:0 铺满根会让图标落到视频外。
    // 按 video 相对父容器（根或 shadow host）的 offset+尺寸定位；缩放手势中 video
    // rect 被 transform 放大，此时保留上次几何不跟随，避免按钮跟着缩放跑出。
    const syncUiLayerGeometry = (root, video, uiLayer, forceFixed = false) => {
        if (!uiLayer || !video || !video.getBoundingClientRect) return;
        try {
            if (video.gtState && video.gtState.scale > 1.05) return;
            const vr = video.getBoundingClientRect();
            if (!vr || vr.width < 20 || vr.height < 20) return;
            if (forceFixed || nativeVideoEl === video) {
                const sig = `f${Math.round(vr.left)},${Math.round(vr.top)},${Math.round(vr.width)},${Math.round(vr.height)}`;
                if (uiLayer.dataset.gtGeo === sig) return;
                uiLayer.dataset.gtGeo = sig;
                uiLayer.style.setProperty('position', 'fixed', 'important');
                uiLayer.style.setProperty('left', `${Math.round(vr.left)}px`, 'important');
                uiLayer.style.setProperty('top', `${Math.round(vr.top)}px`, 'important');
                uiLayer.style.setProperty('width', `${Math.round(vr.width)}px`, 'important');
                uiLayer.style.setProperty('height', `${Math.round(vr.height)}px`, 'important');
                return;
            }
            const parent = uiLayer.parentNode;
            const host = parent && parent.nodeType === 11 ? parent.host : (parent && parent.getBoundingClientRect ? parent : root);
            if (!host || !host.getBoundingClientRect) return;
            const hr = host.getBoundingClientRect();
            if (!hr || hr.width < 20 || hr.height < 20) return;
            // 父容器可能被站点 transform 缩放：rect 差除以缩放比换回布局像素
            const sx = host.offsetWidth ? hr.width / host.offsetWidth : 1;
            const sy = host.offsetHeight ? hr.height / host.offsetHeight : 1;
            const left = (vr.left - hr.left) / (sx || 1);
            const top = (vr.top - hr.top) / (sy || 1);
            const w = vr.width / (sx || 1);
            const h = vr.height / (sy || 1);
            const sig = `a${Math.round(left)},${Math.round(top)},${Math.round(w)},${Math.round(h)}`;
            if (uiLayer.dataset.gtGeo === sig) return;
            uiLayer.dataset.gtGeo = sig;
            uiLayer.style.setProperty('position', 'absolute', 'important');
            uiLayer.style.setProperty('left', `${Math.round(left)}px`, 'important');
            uiLayer.style.setProperty('top', `${Math.round(top)}px`, 'important');
            uiLayer.style.setProperty('width', `${Math.round(w)}px`, 'important');
            uiLayer.style.setProperty('height', `${Math.round(h)}px`, 'important');
            uiLayer.style.setProperty('right', 'auto', 'important');
            uiLayer.style.setProperty('bottom', 'auto', 'important');
        } catch (e) { gtWarn('syncUiLayerGeometry', e); }
    };

    const applyFixedScale = (root, video, uiLayer, forceFixed = false) => {
        if (!uiLayer) return;
        const containerH = video.clientHeight || (root ? root.clientHeight : 0) || window.innerHeight;
        const S = getDeviceScale(containerH, video.dataset.gtIsPreview === 'true', nativeVideoEl === video);
        uiLayer.style.setProperty('--gt-scale', S);
        uiLayer.style.setProperty('--gt-ts', S > 1.0 ? S * 0.75 : S);
        uiLayer.style.setProperty('--gt-fs', S > 1.0 ? S * 0.5 : 1.0);
        uiLayer.classList.toggle('gt-native-full', nativeVideoEl === video);
        uiLayer.classList.toggle('gt-force-fixed', !!forceFixed);
        syncUiLayerGeometry(root, video, uiLayer, forceFixed);
    };

    // postMessage 只保留瞬时动作：草稿预览（未保存）、方向锁定、强制显示 UI；
    // 已保存配置同步走 GM_addValueChangeListener，仅在不支持时由 broadcastSavedConfig 降级到这里。
    // 跨 frame 消息无法可靠区分来源（broadcastMsg 合法地发给 top 自身，站点 JS 也能伪造），故只做严格的格式/数值校验，
    // 且绝不在消息处理里写 GM 存储：设置面板保存时已自行落盘（saveAndClose 里 setSiteMargin 等），广播只是通知各 frame 刷新样式。
    window.addEventListener('message', (e) => { try {
        const d = e.data;
        if (!d || typeof d !== 'object' || typeof d.type !== 'string' || !d.type.startsWith('gt_')) return;
        // 收到预览/降级同步消息说明别处刚改了配置，失效内存缓存让本 frame 立即读到新值（不等 1 秒 TTL）
        if (d.type === 'gt_col_update' || d.type === 'gt_ambient_update' || d.type === 'gt_xmode_update') invalidateCfgCache();
        if (d.type === 'gt_lock_orientation') { if (['any', 'natural', 'landscape', 'portrait', 'portrait-primary', 'portrait-secondary', 'landscape-primary', 'landscape-secondary'].includes(d.dir) && screen.orientation && screen.orientation.lock) screen.orientation.lock(d.dir).then(() => { GS.orientationLockedByUs = true; }).catch((e) => gtWarn('orientation lock (top)', e)); }
        else if (d.type === 'gt_unlock_orientation') { if (GS.orientationLockedByUs && screen.orientation && screen.orientation.unlock) { try { screen.orientation.unlock(); } catch (err) { gtWarn('orientation unlock (top)', err); } GS.orientationLockedByUs = false; } }
        else if (d.type === 'gt_margin_update') applyMarginCss(d.val);
        else if (d.type === 'gt_xmode_update') applyXModeValue(d.val);
        else if (d.type === 'gt_pb_update') applyPbCss({ color: d.color, opacity: d.opacity, win: d.win, fs: d.fs });
        else if (d.type === 'gt_ambient_update') { if (typeof d.val === 'boolean') refreshAmbientUi(d.val); }
        else if (d.type === 'gt_col_update') {
            // 带 preview 的是设置面板草稿预览（数值严格校验 0-6）；不带的是保存/回滚后的清除信号，改读存储
            if (d.preview && Number.isInteger(d.l) && Number.isInteger(d.r) && d.l >= 0 && d.l <= 6 && d.r >= 0 && d.r <= 6) gtColPreview = { l: d.l, r: d.r };
            else gtColPreview = null;
            refreshAllVideoUi();
        }
        else if (d.type === 'gt_seek_update') { // 仅 GM 监听不支持时的降级同步：从存储重读步进设置，消息本身不携带可信数值
            seekSec = asSeekSec(GM_getValue('gt_seek_sec', 10)); seekMode = GM_getValue('gt_seek_mode', 'sec') === 'frame' ? 'frame' : 'sec'; fpsMode = asFps(GM_getValue('gt_fps', 30)); refreshAllVideoUi();
        }
        else if (d.type === 'gt_force_show_ui') {
            if (d.show === true) {
                let maxArea = 0, targetEl = null;
                document.querySelectorAll('video').forEach(v => { if (v.offsetWidth > 0 && v.offsetHeight > 0) { const area = v.offsetWidth * v.offsetHeight; if (area > maxArea) { maxArea = area; targetEl = v.gtUI; } } });
                document.querySelectorAll('.gt-ui-layer').forEach(el => { if (el === targetEl) el.classList.add('gt-force-show'); else el.classList.remove('gt-force-show'); });
            } else document.querySelectorAll('.gt-ui-layer').forEach(el => el.classList.remove('gt-force-show'));
        }
    } catch (err) { gtWarn('message handler', err); } });

    const findUp = (el, selector) => { while (el && el !== document.body && el !== document.documentElement) { if (el.matches && el.matches(selector)) return el; el = el.parentNode || el.host; } return null; };
    const isExcludedZone = (e) => { const path = (typeof e.composedPath === 'function') ? e.composedPath() : []; if (path.length > 0) { for (let el of path) { if (el.matches && el.matches(IGNORE_TOUCH_SELECTORS)) return true; } return false; } return !!findUp(e.target, IGNORE_TOUCH_SELECTORS); };
    // 全屏判断兜底：Android 原生视频全屏（video.webkitDisplayingFullscreen）时 document.fullscreenElement 可能是 null
    const isVideoFullscreen = (v) => {
        try {
            if (getFS()) return true;
            for (const el of document.querySelectorAll('video')) { if (el.webkitDisplayingFullscreen) return true; }
            if (v) {
                const vw = window.innerWidth, vh = window.innerHeight;
                const cover = (r) => r && r.width >= vw * 0.98 && r.height >= vh * 0.88;
                if (cover(v.getBoundingClientRect())) return true;
                // 站点 CSS 全屏：播放器根节点铺满视口（不再看 fixed 祖先——Flutter 的 flt-glass-pane 平时就是 fixed 全屏，会误判）
                if (v.gtRoot && cover(v.gtRoot.getBoundingClientRect())) return true;
            }
        } catch (e) {}
        return false;
    };
    // 站点播放器控件区（进度条/控制栏）：只认控件元素或播放器底部一条，不再匹配宽泛的 control 祖先类
    const isControlsZone = (e) => {
        try {
            const path = (typeof e.composedPath === 'function') ? e.composedPath() : [];
            for (const el of path) {
                if (el && el.matches && el.matches('[class*="progress"], [class*="slider"], [class*="timeline"], [class*="seek"], [id*="progress"], [data-testid*="progress"], [class*="controls"], [class*="control-bar"], [class*="controlbar"]')) return true;
            }
            const pt = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e;
            if (!pt || pt.clientY === undefined) return false;
            let v = (nativeVideoEl && nativeVideoEl.isConnected) ? nativeVideoEl : null;
            if (!v) { try { const h = identify(e); v = h && h.video; } catch (err) {} }
            if (!v) return false;
            const r = (v.gtRoot || v).getBoundingClientRect();
            if (!r || r.height <= 0) return false;
            const zone = Math.min(56, Math.max(30, r.height * 0.28));
            return pt.clientY >= r.bottom - zone;
        } catch (err) { return false; }
    };

    const getValidPlayerRoot = (video) => {
        // hj55 回退最内层改动：取最外层合格匹配（hj53 行为）。最内层常是纯视频包装层，
        // UI 挂上去按钮错位/被裁剪、双击全屏只全屏包装层丢站点控件，实测易失灵；
        // 合格 = 尺寸 >50 且基本覆盖视频本体（宽高均 >= 视频 85%），避免误选小徽标/缩略容器；
        // VIP 匹配优先于含控件栏的容器匹配（原优先级），同类持续覆盖取最外层；全屏元素覆盖不变。
        let current = video.parentNode || (video.getRootNode && video.getRootNode().host) || video;
        let vipMatch = null, controlsMatch = null, fallbackMatch = null, depth = 0;
        const vRect = video.getBoundingClientRect ? video.getBoundingClientRect() : null;
        while (current && current !== document.body && current !== document.documentElement && depth < 15) {
            if (current.getBoundingClientRect) {
                const rect = current.getBoundingClientRect();
                if (rect.width > 50 && rect.height > 50) {
                    fallbackMatch = current;
                    const coversVideo = !vRect || vRect.width <= 0 || vRect.height <= 0 || (rect.width >= vRect.width * 0.85 && rect.height >= vRect.height * 0.85);
                    if (coversVideo && current.matches && current.matches(VIP_SELECTORS)) vipMatch = current;
                    if (coversVideo && current.querySelector && current.querySelector('.buttons-bar, .vjs-control-bar, .plyr__controls, .dplayer-controller, .art-controls, .bpx-player-control-wrap, .xgplayer-controls, .controls_vod')) controlsMatch = current;
                }
            }
            current = current.parentNode || current.host; depth++;
        }
        const root = vipMatch || controlsMatch || fallbackMatch || video.parentNode || video;
        const fsEl = getFullscreenEl();
        if (fsEl && fsEl !== document.body && fsEl !== document.documentElement) { if (fsEl.contains(video) || fsEl === video) return fsEl; }
        return root;
    };

    const isNakedForumVideo = (video) => {
        if (findUp(video, VIP_SELECTORS.replace(', iframe', ''))) return false;
        let p = video.parentNode; if (!p || p === document.body || p === document.documentElement) return true;
        const className = (p.className || '').toLowerCase(); if (/(bbs|thread|post|article|content|message|text)/.test(className)) return true;
        const pRect = p.getBoundingClientRect(), vRect = video.getBoundingClientRect();
        if (pRect.height - vRect.height > 50 || pRect.width - vRect.width > 50) return true; return false;
    };

    const findDeepVid = (root) => {
        if (!root) return null; let v = root.querySelector ? root.querySelector('video') : null; if (v) return v;
        let els = root.querySelectorAll ? root.querySelectorAll('*') : [];
        for (let el of els) { if (el.shadowRoot) { v = findDeepVid(el.shadowRoot); if (v) return v; } } return null;
    };

    // 原生全屏不可用时的兜底：把播放器容器搬到顶层全屏遮罩里，竖屏/横屏都能铺满，页面内容不残留
    // 逐属性登记原值与我们写入的值：中途异常按登记回滚；退出时只恢复当前值仍等于我们写入值的属性，
    // 站点在伪全屏期间新写的样式不被旧值覆盖（原实现整串 style 覆盖会吞掉站点期间的新样式）
    function restorePseudoStyles(saved) {
        for (let i = saved.length - 1; i >= 0; i--) {
            const rec = saved[i];
            for (let j = rec.props.length - 1; j >= 0; j--) {
                const pr = rec.props[j];
                try {
                    if (rec.el.style.getPropertyValue(pr.name) === pr.appliedValue && rec.el.style.getPropertyPriority(pr.name) === pr.appliedPriority) {
                        if (pr.origValue) rec.el.style.setProperty(pr.name, pr.origValue, pr.origPriority);
                        else rec.el.style.removeProperty(pr.name);
                    }
                } catch (e) { gtWarn('pseudo fullscreen restore ' + pr.name, e); }
            }
        }
    }
    function enterPseudoFullscreen(container, video) {
        if (!container || GS.pseudoFs) return;
        const saved = [];
        const hadFsClass = container.classList.contains('gt-fullscreen-active');
        const prevGtRoot = video ? video.gtRoot : null;
        // 写入前先登记该属性原值；同一属性重复写（如 height 100vh→100dvh）只登记首次原值、更新写入值
        const setProp = (el, name, value) => {
            let rec = saved.find(r => r.el === el);
            if (!rec) { rec = { el, props: [] }; saved.push(rec); }
            let pr = rec.props.find(p => p.name === name);
            if (!pr) { pr = { name, origValue: el.style.getPropertyValue(name), origPriority: el.style.getPropertyPriority(name), appliedValue: '', appliedPriority: 'important' }; rec.props.push(pr); }
            el.style.setProperty(name, value, 'important');
            pr.appliedValue = el.style.getPropertyValue(name); // 记录 CSSOM 规范化后的实际值，退出时据此比对
            pr.appliedPriority = el.style.getPropertyPriority(name);
        };
        try {
            // 只改容器/视频链的内联样式，不移动 DOM —— 避免和 Vue 管理的节点、糖心解锁脚本冲突
            container.classList.add('gt-fullscreen-active');
            setProp(container, 'position', 'fixed');
            // inset 简写与 top/left longhand 互相影响恢复比对，改为四边逐个登记（等价于原 inset:0）
            setProp(container, 'top', '0');
            setProp(container, 'right', '0');
            setProp(container, 'bottom', '0');
            setProp(container, 'left', '0');
            setProp(container, 'width', '100vw');
            setProp(container, 'height', '100vh');
            setProp(container, 'height', '100dvh');
            setProp(container, 'max-width', 'none');
            setProp(container, 'max-height', 'none');
            setProp(container, 'margin', '0');
            setProp(container, 'padding', '0');
            setProp(container, 'background', '#000');
            setProp(container, 'overflow', 'hidden');
            setProp(container, 'z-index', '2147483646');
            let el = video ? video.parentElement : null;
            while (el && el !== container) {
                setProp(el, 'width', '100%');
                setProp(el, 'height', '100%');
                setProp(el, 'padding', '0');
                setProp(el, 'margin', '0');
                setProp(el, 'max-width', '100%');
                setProp(el, 'max-height', '100%');
                setProp(el, 'position', 'relative');
                el = el.parentElement;
            }
            if (video) {
                setProp(video, 'position', 'absolute');
                setProp(video, 'top', '0');
                setProp(video, 'right', '0');
                setProp(video, 'bottom', '0');
                setProp(video, 'left', '0');
                setProp(video, 'width', '100%');
                setProp(video, 'height', '100%');
                setProp(video, 'max-width', '100%');
                setProp(video, 'max-height', '100%');
                setProp(video, 'object-fit', 'contain');
                setProp(video, 'background', '#000');
            }
            GS.pseudoFs = { container, saved, hadFsClass, video, prevGtRoot };
            if (video && video.gtUI) { video.gtUI.classList.add('gt-ui-visible'); video.gtRoot = container; }
        } catch (e) {
            gtWarn('pseudo fullscreen enter', e);
            // 异常回滚：撤销已写入的样式与标记类，不留下半个伪全屏
            GS.pseudoFs = null;
            restorePseudoStyles(saved);
            if (!hadFsClass) { try { container.classList.remove('gt-fullscreen-active'); } catch (err) { gtWarn('pseudo fullscreen rollback class', err); } }
            if (video && video.gtRoot === container && prevGtRoot) video.gtRoot = prevGtRoot;
        }
    }
    function exitPseudoFullscreen() {
        if (!GS.pseudoFs) return;
        const { container, saved, hadFsClass, video, prevGtRoot } = GS.pseudoFs;
        GS.pseudoFs = null;
        if (!hadFsClass) { try { container.classList.remove('gt-fullscreen-active'); } catch (e) { gtWarn('pseudo fullscreen exit class', e); } }
        restorePseudoStyles(saved);
        if (video && video.gtRoot === container && prevGtRoot && prevGtRoot.isConnected) video.gtRoot = prevGtRoot;
    }

    // 引擎：悬浮窗动态排版与节点跨界回收
    const updateFloatBarPos = (video) => {
        if (!video || !video.gtFloatBar) return;
        const bar = video.gtFloatBar;
        const activeFloatKeys = getActiveFloatIcons();
        const isFS = !!getFS() || (video.gtRoot && video.gtRoot.classList.contains('gt-fullscreen-active'));
        
        if (isFS || activeFloatKeys.length === 0) {
            bar.style.display = 'none';
            return;
        }

        // 【修复2b】：参照物改为视频外部包裹容器，防止视频 transform 形变时导致胶囊错位乱跑
        const baseEl = (video.gtRoot && video.gtRoot !== document.body && video.gtRoot !== document.documentElement) ? video.gtRoot : video.parentNode || video;
        const rect = baseEl.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) {
            bar.style.display = 'none'; return;
        }

        bar.style.display = 'flex';
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        const barHeight = 34; // 优化胶囊高度占位计算
        const gap = 10; // 与视频的呼吸距
        
        let top = 0;
        if (spaceBelow >= (barHeight + gap)) {
            top = rect.bottom + gap; 
        } else if (spaceAbove >= (barHeight + gap)) {
            top = rect.top - barHeight - gap; 
        } else {
            top = rect.bottom - barHeight - gap; 
        }

        let rightEdge = Math.min(rect.right, window.innerWidth);
        let rightDist = window.innerWidth - rightEdge;
        rightDist = Math.max(0, rightDist) + gap;
        // hj58：悬浮栏钳制在视口内——栏比视频宽/视频贴边时左端不跑出屏幕，上下不越界
        const barW = bar.getBoundingClientRect().width || bar.offsetWidth || 0;
        if (barW > 0) rightDist = Math.min(rightDist, Math.max(8, window.innerWidth - barW - 8));
        rightDist = Math.max(8, rightDist);
        top = Math.max(8, Math.min(top, Math.max(8, window.innerHeight - barHeight - 8)));

        // C13：原 top/right 定位等价换 transform——锚点 top:0/right:0 时 translate(-rightDist, top)
        // 使右边缘距视口右 rightDist、上边缘距视口顶 top，与原 top/right 像素位置一致
        bar.style.transform = `translate(${-rightDist}px, ${top}px)`;
    };

    let isTrackingLayout = false;
    const syncAllFloatBars = () => {
        if (isTrackingLayout) return;
        isTrackingLayout = true;
        requestAnimationFrame(() => {
            document.querySelectorAll('video').forEach(v => {
                if (v.gtFloatBar && v.gtUI && v.gtUI.classList.contains('gt-ui-visible')) {
                    updateFloatBarPos(v);
                }
            });
            isTrackingLayout = false;
        });
    };
    window.addEventListener('scroll', syncAllFloatBars, { passive: true });
    // hj58：resize/方向变化后重算 UI 几何与列布局（此前只同步悬浮栏，按钮停留在旧尺寸位置跑出播放器）
    let _gtResizeTimer = null;
    const onGtResize = () => {
        syncAllFloatBars();
        if (_gtResizeTimer) clearTimeout(_gtResizeTimer);
        _gtResizeTimer = setTimeout(() => {
            document.querySelectorAll('video').forEach(v => {
                if (v.gtUI && v.gtRoot) { try { updateUIState(v.gtRoot, v); } catch (e) { gtWarn('resize relayout', e); } }
            });
        }, 120);
    };
    window.addEventListener('resize', onGtResize, { passive: true });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onGtResize, { passive: true });

    const forceSyncFullscreenUI = (ev) => {
        const isFsChange = !!(ev && ev.type && /fullscreen/i.test(ev.type));
        const sync = () => { try {
            const fsEl = getFullscreenEl();
            if (!fsEl) {
                if (isFsChange) {
                    if (!GS.activeSimFs || !document.contains(GS.activeSimFs)) {
                        GS.activeSimFs = null;
                        document.querySelectorAll('.gt-fullscreen-active').forEach(el => { if (!GS.pseudoFs || el !== GS.pseudoFs.container) el.classList.remove('gt-fullscreen-active'); });
                    }
                    unlockOrientation();
                    restoreScrollAfterFs();
                }
            } else {
                fsEl.classList.add('gt-fullscreen-active');
            }
            document.querySelectorAll('video').forEach(v => {
                if (v.gtUI && v.gtRoot) {
                    const trueRoot = getValidPlayerRoot(v);
                    if (v.gtUI.parentNode !== trueRoot) { trueRoot.appendChild(v.gtUI); v.gtRoot = trueRoot; }
                    if (typeof applyFixedScale === 'function') applyFixedScale(trueRoot, v, v.gtUI, nativeVideoEl === v);
                    updateUIState(trueRoot, v); 
                }
            });
            applyXModeCss();
            syncAllFloatBars();
        } catch (e) { gtWarn('fullscreen sync', e); } };
        // 连续全屏/方向事件只保留最后一组同步，避免多组 150/600ms 定时器排队重复跑
        forceSyncFullscreenUI._timers.forEach(clearTimeout);
        forceSyncFullscreenUI._timers = [setTimeout(sync, 150), setTimeout(sync, 600)];
    };
    forceSyncFullscreenUI._timers = [];
    
    document.addEventListener('fullscreenchange', forceSyncFullscreenUI); document.addEventListener('webkitfullscreenchange', forceSyncFullscreenUI); document.addEventListener('mozfullscreenchange', forceSyncFullscreenUI); document.addEventListener('MSFullscreenChange', forceSyncFullscreenUI); window.addEventListener('orientationchange', forceSyncFullscreenUI);

    // 方向锁只解锁自己锁的：本地 lock 成功才置 GS.orientationLockedByUs；本地失败转顶层窗口锁时置
    // GS.orientationLockViaTop，顶层 frame 收到消息锁成功后置它自己的 GS.orientationLockedByUs，
    // 解锁消息到顶层时也只在它自己锁过的情况下才真正 unlock，不解除站点自己设的方向锁
    const lockOrientation = (dir) => {
        if (!dir) return;
        const lockViaTop = () => { GS.orientationLockViaTop = true; try { window.top.postMessage({ type: 'gt_lock_orientation', dir: dir }, '*'); } catch (err) {} };
        if (screen.orientation && screen.orientation.lock) {
            screen.orientation.lock(dir).then(() => { GS.orientationLockedByUs = true; GS.orientationLockViaTop = false; }).catch((e) => { gtWarn('orientation lock', e); lockViaTop(); });
        } else lockViaTop();
    };
    const unlockOrientation = () => {
        if (!GS.orientationLockedByUs && !GS.orientationLockViaTop) return;
        const viaTop = GS.orientationLockViaTop;
        GS.orientationLockedByUs = false; GS.orientationLockViaTop = false;
        if (!viaTop && screen.orientation && screen.orientation.unlock) { try { screen.orientation.unlock(); } catch (e) { gtWarn('orientation unlock', e); } }
        if (viaTop) { try { window.top.postMessage({ type: 'gt_unlock_orientation' }, '*'); } catch (e) {} }
    };
    const restoreScrollAfterFs = () => {
        const pos = GS.savedScrollPos; GS.savedScrollPos = null;
        if (!pos) return;
        setTimeout(() => { try { window.scrollTo(pos.x, pos.y); } catch (e) {} }, 60);
    };
    const toggleNativeFullscreen = (container, video) => {
        const isFS = !!getFullscreenEl() || container.classList.contains('gt-fullscreen-active');
        const fsBtn = container.querySelector(FS_BTN_SELECTORS);
        if (isFS) {
            if (GS.pseudoFs) { exitPseudoFullscreen(); }
            else if (getFullscreenEl()) {
                // 退出二选一：原生 exitFullscreen 优先，失败/无原生 API 时才点站点全屏按钮，
                // 不再两者同时做（可能与站点状态机互相干扰甚至重新进入）
                const clickSiteBtn = () => { if (fsBtn) { try { fsBtn.click(); } catch(e){} } };
                const exitFn = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
                if (exitFn) {
                    try { const p = exitFn.call(document); if (p && p.catch) p.catch(clickSiteBtn); } catch (e) { clickSiteBtn(); }
                } else clickSiteBtn();
                container.classList.remove('gt-fullscreen-active');
            } else {
                // 无原生全屏元素、只有标记类（站点 CSS 全屏/模拟全屏）：交给站点按钮退出，无按钮才摘标记类
                if (fsBtn) { try { fsBtn.click(); } catch(e){} }
                container.classList.remove('gt-fullscreen-active');
            }
            if (GS.activeSimFs === container) GS.activeSimFs = null;
            unlockOrientation();
            restoreScrollAfterFs();
        } else {
            GS.savedScrollPos = { x: window.scrollX || 0, y: window.scrollY || 0 };
            // 进全屏前清掉捏合缩放，避免放大后的 transform 带进全屏导致画面偏移
            if (video && video.gtState) { video.gtState.scale = 1.0; video.gtState.panX = 0; video.gtState.panY = 0; }
            if (video) { try { video.style.transform = 'none'; } catch (e) {} clearVideoGestureStyles(video, container); } // 缩放已清，手势样式一并移除
            container.classList.add('gt-fullscreen-active');
            const fallbackFs = () => {
                setTimeout(() => {
                    if (getFullscreenEl() || GS.pseudoFs) return;
                    if (video && video.webkitEnterFullscreen) { try { video.webkitEnterFullscreen(); return; } catch (e) { gtWarn('webkit fullscreen fallback', e); } }
                    enterPseudoFullscreen(container, video);
                }, 250);
            };
            const tryReq = (el) => {
                const fn = el && (el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen);
                if (!fn) return Promise.reject(new Error('no fullscreen api'));
                try { const p = fn.call(el); return (p && p.then) ? p : Promise.resolve(); } catch (e) { return Promise.reject(e); }
            };
            // 容器优先全屏（hj55 回退）：全屏 <video> 本身会把 UI 层/站点控件留在全屏外，
            // 手势按钮全失灵；容器失败再退 video，再失败走伪全屏
            tryReq(container).catch(() => tryReq(video)).catch((e) => { gtWarn('native fullscreen request', e); fallbackFs(); });
        }
    };

    // 节点引用缓存：buildUI 时填充 video.gtRefs，热路径优先用缓存；引用断开/缺失时回退 querySelector 并刷新缓存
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
    let _fsCleanupTimer = null;
    const startFullscreenCleanupTimer = () => {
        if (_fsCleanupTimer) return;
        _fsCleanupTimer = setInterval(() => {
            if (document.hidden) return; // 页面不可见时不空转
            if (getFullscreenEl()) return;
            document.querySelectorAll('.gt-fullscreen-active').forEach(el => { if (el !== GS.activeSimFs && el !== (GS.pseudoFs && GS.pseudoFs.container)) el.classList.remove('gt-fullscreen-active'); });
        }, 1000);
    };

    const onPointerIntercept = (e) => {
        // 常驻拦截器的极廉价早退（hj55）：页面无任何 video 且不在手势/屏蔽期时直接放行，
        // 不跑排除区选择器匹配；Shadow 内视频靠 composedPath 命中判断
        if (!GS.isTouch && !GS.action && Date.now() >= GS.blockGestureUntil && !nativeVideoEl
            && document.getElementsByTagName('video').length === 0
            && !(typeof e.composedPath === 'function' && e.composedPath().some(el => el && el.tagName === 'VIDEO'))) return;
        const isEx = isExcludedZone(e);
        if (isEx) { GS.enforceStateUntil = 0; GS.enforceTarget = null; }
        // 同一事件只 identify 一次并复用（identify 含 elementsFromPoint/矩形兜底，重复算很贵；其 gtRoot 赋值副作用幂等）
        let _hitVideo, _hitComputed = false;
        const getHitVideo = () => { if (!_hitComputed) { _hitComputed = true; const nv = (nativeVideoEl && nativeVideoEl.isConnected) ? nativeVideoEl : null; const h = nv ? null : identify(e); _hitVideo = nv || (h && h.video); } return _hitVideo; };

        if (e.type === 'pointermove' && GS.isTouch && GS.action) {
            if (GS.action !== 'scroll') {
                if (e.cancelable) e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
            }
            return;
        }

        if (e.type === 'dblclick' && !isEx && getHitVideo()) {
            e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
            return;
        }

        if (e.type === 'pointerdown' && !isEx) {
            const nowP = Date.now();
            const px = e.clientX || 0, py = e.clientY || 0;
            const isSecondTap = (nowP - GS.lastPtrDownAt < 350) && (Math.abs(px - GS.lastPtrDownX) < 80) && (Math.abs(py - GS.lastPtrDownY) < 80);
            GS.lastPtrDownAt = nowP; GS.lastPtrDownX = px; GS.lastPtrDownY = py;
            if (isSecondTap) {
                const hv = getHitVideo();
                if (hv && !isControlsZone(e)) { e.stopPropagation(); e.stopImmediatePropagation(); return; }
            }
        }
        if (e.type === 'pointerdown' && !isEx) {
            const hitFs = getHitVideo();
            if (hitFs && isVideoFullscreen(hitFs) && !isControlsZone(e)) {
                // 全屏下视频表面的 pointerdown 拦掉（不 preventDefault），避免站点/原生控件重复切换暂停。
                // hj56：pointerup/pointercancel 一律放行——站点 scrub HUD 靠松手事件隐藏，吞掉会常显。
                e.stopPropagation(); e.stopImmediatePropagation();
                return;
            }
        }
        // hj56：blockGestureUntil 只拦 click/dblclick 的重复触发，不拦 pointerup/pointercancel/touchend 的站点收尾
        if ((e.type === 'click' || e.type === 'dblclick') && Date.now() < GS.blockGestureUntil) {
            if (!isEx) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); }
        } else if (e.type === 'click') {
            // hj56：tapGuard 只拦落在脚本 UI 层内的 click；视频面 click 放行给站点（隐藏 HUD/点按切换），
            // 单击补切有 380ms unchanged 检查防双切，不靠吞 click
            if (!isEx && !isControlsZone(e) && Date.now() < GS.tapGuardUntil && e.target && e.target.closest && e.target.closest('.gt-ui-layer, .gt-float-bar')) {
                e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
                return;
            }
            const isL = GS.targetV && GS.targetV.gtState && GS.targetV.gtState.isScreenLocked && !isEx && ((!!getFS()) || (GS.targetP && (e.composedPath().includes(GS.targetP) || GS.targetP.contains(e.target))));
            if (isL) { e.stopPropagation(); e.stopImmediatePropagation(); e.preventDefault(); if (GS.targetP && GS.targetV) wakeUpUI(GS.targetP, GS.targetV); } // hj56：activeSeekSide 不再拦 click，站点 HUD 需要 click/松手收尾
        }
    };

    // 按需激活：首个视频出现时才注册全局 touch/pointer/click/dblclick 拦截器与常驻定时器，幂等。
    // 触发路径：boot 初始扫描发现已有视频、MutationObserver 发现 video（含 Shadow 深查）、
    // 文档级 play/loadedmetadata 捕获、DOMContentLoaded/回前台补扫描。视频已存在但未 play 时
    // 由初始扫描/observer 覆盖，触摸可用；菜单命令与引导层常驻，无视频时打开设置/复制菜单不依赖激活。
    const activateGestureLayer = () => {
        if (gtActivated) return false;
        gtActivated = true; // 先置位防重入；注册失败由 boot 的看门狗/重复扫描再试（下方 catch 复位）
        const pOpt = { passive: false, capture: true };
        document.addEventListener('touchstart', onStart, pOpt); document.addEventListener('touchmove', onMove, pOpt); document.addEventListener('touchend', onEnd, pOpt); document.addEventListener('touchcancel', onEnd, pOpt);
        ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click', 'dblclick'].forEach(evt => {
            document.addEventListener(evt, onPointerIntercept, { capture: true, passive: false });
        });
        try {
            startToggleTextTimer();
            startFullscreenCleanupTimer();
            startScanSafetyNet();
        } catch (e) { gtWarn('activate timers', e); }
        return true;
    };

    // 集中启动顺序：引导层先行（observer+play 捕获），再初始扫描（已有视频立即激活+初始化，
    // native 判定在此/DOMContentLoaded 时执行而非 document-start 顶层），无视频则保持廉价引导状态
    const boot = () => {
        // hj55 稳定性：每步独立 try，任一步异常不中断后续初始化；拦截器常驻注册（回退按需激活），
        // DOMContentLoaded 后数秒内多次扫描，覆盖延迟注入/框架水合晚到视频；看门狗安全网常驻
        const step = (name, fn) => { try { fn(); } catch (e) { gtWarn('boot ' + name, e); } };
        step('guide', startGuideLayer);
        step('activate', activateGestureLayer);
        step('safety-net', startScanSafetyNet);
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => { scanAndInitCore(); [500, 1500, 3000, 6000].forEach(ms => setTimeout(scanAndInitCore, ms)); }, { once: true });
        } else {
            [500, 1500, 3000, 6000].forEach(ms => setTimeout(scanAndInitCore, ms));
        }
        document.addEventListener('visibilitychange', () => { if (!document.hidden) scanAndInitCore(); });
        step('initial-scan', scanAndInitCore);
    };
    boot();

})();
