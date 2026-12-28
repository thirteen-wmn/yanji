'use strict';

/* 温沐宁 · v1.4.0 · 安卓原生桥接层
 * 在浏览器/PWA 中 NativeApp.available === false，所有调用都会安全跳过。
 * 只有本地打包的 Android WebView 才注入 window.AndroidHost。
 */
(function () {
  const host = window.AndroidHost;
  const available = !!(host && typeof host.getReminderStatus === 'function');

  function call(method, ...args) {
    if (!available || typeof host[method] !== 'function') return undefined;
    try {
      return host[method](...args);
    } catch (error) {
      console.warn('AndroidHost.' + method + ' 调用失败', error);
      return undefined;
    }
  }
  function parseResult(raw) {
    if (typeof raw !== 'string' || !raw) return null;
    try { return JSON.parse(raw); } catch (error) { return null; }
  }

  const app = {
    available,
    platform: available ? 'android' : 'web',
    status() {
      return available ? parseResult(call('getReminderStatus')) : null;
    },
    scheduleCountdown(triggerAtMs, title, body) {
      if (!available) return null;
      return parseResult(call('scheduleCountdown', String(Math.round(triggerAtMs)), String(title || ''), String(body || '')));
    },
    cancelCountdown() {
      call('cancelCountdown');
    },
    consumeDeliveredAlert() {
      return available && !!call('consumeDeliveredAlert');
    },
    setFocusGuard(enabled) {
      if (available) call('setFocusGuard', !!enabled);
    },
    /** 暂停时保留原生守护到额度到期；旧版原生壳没有该入口时返回 false，由网页退回旧行为。 */
    armPauseGuard(triggerAtMs) {
      if (!available || typeof host.setPauseGuard !== 'function') return false;
      call('setPauseGuard', String(Math.round(triggerAtMs)));
      return true;
    },
    openStrictOverlaySettings() { call('openStrictOverlaySettings'); },
    openStrictAccessibilitySettings() { call('openStrictAccessibilitySettings'); },
    isForeground() {
      if (!available) return true;
      const value = call('isAppInForeground');
      return value === undefined ? true : !!value;
    },
    requestNotifications() { call('requestNotificationPermission'); },
    openExactAlarmSettings() { call('openExactAlarmSettings'); },
    openFullScreenSettings() { call('openFullScreenIntentSettings'); },
    openBatterySettings() { call('openBatteryOptimizationSettings'); },
    openAutoStartSettings() { call('openAutoStartSettings'); },
    openAppDetails() { call('openAppDetails'); },
    saveBackup(name, text) {
      return available && !!call('saveBackup', String(name), String(text));
    }
  };

  Object.defineProperty(window, 'NativeApp', { value: Object.freeze(app), enumerable: true });
  if (available) document.documentElement.classList.add('native-android');

  // MainActivity 在 onResume / 权限设置返回后会调用它。
  window.__nativeOnResume = function () {
    try {
      if (typeof window.refreshNativeReminderUI === 'function') window.refreshNativeReminderUI();
    } catch (error) {
      console.warn('刷新安卓提醒状态失败', error);
    }
  };

  // MainActivity 发现用户正在离开专注页后会尽力把应用带回；回到本页时调用这里。
  window.__nativeOnFocusReturn = function () {
    try {
      if (typeof window.tick === 'function') window.tick();
      if (typeof window.isFocusLocked === 'function' && window.isFocusLocked()) {
        if (typeof window.openFocusLeaveGuard === 'function') window.openFocusLeaveGuard();
      }
    } catch (error) {
      console.warn('刷新专注离开确认失败', error);
    }
  };
})();
