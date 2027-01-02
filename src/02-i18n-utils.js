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

