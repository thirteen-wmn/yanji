package io.github.thirteenwmn.yanji;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * 温沐宁 · 安卓自用壳。
 *
 * 页面与数据都在本机：WebView 从 APK 的 assets/www 加载现有前端，localStorage 保存记录。
 * 原生层只负责普通浏览器/网页版做不到的部分：后台倒计时、提醒与全屏通知、文件保存。
 */
public class MainActivity extends Activity {
    static final String EXTRA_FROM_ALARM = "yanji.fromAlarm";

    private static final int REQUEST_FILE_CHOOSER = 47101;
    private static final int REQUEST_NOTIFICATION_PERMISSION = 47102;
    private static final int REQUEST_EXPORT_DOCUMENT = 47103;
    private static final String START_URL = "file:///android_asset/www/index.html";
    private static final long DOUBLE_BACK_INTERVAL_MS = 2000L;
    private static final long FOCUS_RETURN_DEBOUNCE_MS = 500L;

    private static volatile boolean foreground = false;

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private String pendingExportText;
    private long lastExitTapAt = 0L;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private boolean focusGuardRequested = false;
    private boolean pauseGuardRequested = false;
    private long pauseGuardDeadline = 0L;
    private boolean focusReturnPending = false;
    private long lastFocusReturnRequestAt = 0L;

    private void bringBackForFocusGuard() {
        Intent returnIntent = new Intent(MainActivity.this, MainActivity.class);
        returnIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        try {
            startActivity(returnIntent);
        } catch (RuntimeException ignored) {
            // 系统可能拦截后台拉起；保留 pending，下次用户回到本页时仍会弹出离开确认。
        }
    }

    private final Runnable focusReturnAction = new Runnable() {
        @Override
        public void run() {
            if (!focusGuardRequested || !focusReturnPending || isFinishing() || isDestroyed()) return;
            if (!foreground) {
                bringBackForFocusGuard();
                return;
            }
            // 有些系统会把切走的页面留在原处；即使没有被暂停，也立即弹出离开确认。
            focusReturnPending = false;
            notifyFocusReturn();
        }
    };

    static boolean isAppInForeground() {
        return foreground;
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface", "SetTextI18n"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        ReminderNotifications.ensureChannel(this);
        applyAlarmWindowMode(getIntent());

        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(247, 243, 233));
        webView.setOverScrollMode(WebView.OVER_SCROLL_NEVER);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        // 不启用 file URL 跨域访问；应用不需要任何远程脚本或网络权限。

        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        webView.addJavascriptInterface(new AndroidHost(), "AndroidHost");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                try {
                    Intent chooser = params.createIntent();
                    chooser.addCategory(Intent.CATEGORY_OPENABLE);
                    startActivityForResult(chooser, REQUEST_FILE_CHOOSER);
                    return true;
                } catch (Exception error) {
                    filePathCallback = null;
                    callback.onReceiveValue(null);
                    toast("无法打开文件选择器：" + error.getMessage());
                    return false;
                }
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleNavigation(request.getUrl());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleNavigation(Uri.parse(url));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                refreshWebState();
            }
        });

        setContentView(webView);
        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(START_URL);
        }
    }

    private boolean handleNavigation(Uri uri) {
        if (uri == null) return true;
        String scheme = uri.getScheme();
        String path = uri.getPath();
        if ("file".equals(scheme) && path != null && path.startsWith("/android_asset/www/")) return false;
        if ("https".equals(scheme) || "http".equals(scheme)) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException ignored) {
                toast("没有可用的浏览器");
            }
        }
        return true;
    }

    private void applyAlarmWindowMode(Intent intent) {
        boolean fromAlarm = intent != null && intent.getBooleanExtra(EXTRA_FROM_ALARM, false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(fromAlarm);
            setTurnScreenOn(fromAlarm);
        } else if (fromAlarm) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
    }

    /** 通知页面：应用已回到前台，刷新权限状态并让计时按当前时间结账。 */
    private void refreshWebState() {
        if (webView == null) return;
        webView.post(() -> {
            if (webView == null) return;
            webView.evaluateJavascript(
                    "(function(){try{if(typeof window.__nativeOnResume==='function')window.__nativeOnResume();}catch(e){}})();",
                    null);
        });
    }

    /** 网页只在专注计时（非暂停、非休息）时启用离开确认。 */
    private void setNativeFocusGuard(boolean enabled) {
        focusGuardRequested = enabled;
        pauseGuardRequested = false;
        pauseGuardDeadline = 0L;
        if (!enabled) {
            focusReturnPending = false;
            ui.removeCallbacks(focusReturnAction);
            FocusGuardService.sync(this, false);
        } else if (strictFocusPermissionsReady()) {
            FocusGuardService.sync(this, true);
        } else {
            // 权限在计时途中被撤销时，立即撤下旧的守护，避免留下已失效的前台通知。
            FocusGuardService.sync(this, false);
        }
    }

    /**
     * 暂停期间不拦截切走，但保留前台守护；额度到点的原生闹钟由 FocusGuardService
     * 切回严格屏障并带回页面。JS 接着自动恢复计时，再同步为普通严格专注状态。
     */
    private void setNativePauseGuard(long deadlineAt) {
        boolean armed = deadlineAt > System.currentTimeMillis();
        focusGuardRequested = false;
        focusReturnPending = false;
        ui.removeCallbacks(focusReturnAction);
        pauseGuardRequested = armed;
        pauseGuardDeadline = armed ? deadlineAt : 0L;
        if (!armed) {
            FocusGuardService.sync(this, false);
        } else {
            // 暂停守护先保证活着；即使某个权限被临时撤销，到点仍尽力拉回计时页。
            FocusGuardService.armPause(this, deadlineAt);
        }
    }

    private boolean strictFocusPermissionsReady() {
        return FocusGuardService.hasOverlayPermission(this) && FocusAccessibilityService.isEnabled(this);
    }

    /** 从系统设置授权或后台返回时重新接入守护；暂停时只恢复到期守护，不立即拦截。 */
    private void resumeStrictFocusGuard() {
        if (focusGuardRequested) {
            if (!strictFocusPermissionsReady()) return;
            if (!FocusGuardService.isRunning()) FocusGuardService.sync(this, true);
            return;
        }
        if (pauseGuardRequested && pauseGuardDeadline > System.currentTimeMillis()
                && !FocusGuardService.isBlocking()) {
            FocusGuardService.armPause(this, pauseGuardDeadline);
        }
    }

    /** 回到本页后立即用网页现有弹窗询问「是否结束这一轮专注」。 */
    private void notifyFocusReturn() {
        if (webView == null) return;
        webView.post(() -> {
            if (webView == null) return;
            webView.evaluateJavascript(
                    "(function(){try{if(typeof window.__nativeOnFocusReturn==='function')window.__nativeOnFocusReturn();}catch(e){}})();",
                    null);
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        foreground = true;
        ReminderNotifications.ensureChannel(this);
        if (webView != null) webView.onResume();
        FocusGuardService.onHostResumed();
        resumeStrictFocusGuard();
        refreshWebState();
        if (focusReturnPending) {
            focusReturnPending = false;
            notifyFocusReturn();
        }
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (!focusGuardRequested || !foreground || isFinishing() || isDestroyed()) return;
        if (FocusGuardService.isRunning()) {
            FocusGuardService.requestReturn(this, "user-leave");
            return;
        }
        long now = SystemClock.uptimeMillis();
        if (focusReturnPending || now - lastFocusReturnRequestAt < FOCUS_RETURN_DEBOUNCE_MS) return;
        focusReturnPending = true;
        lastFocusReturnRequestAt = now;
        ui.removeCallbacks(focusReturnAction);
        // 离开提示先趁应用仍有前台窗口时请求带回，避免错过系统的后台启动限制。
        bringBackForFocusGuard();
        ui.postDelayed(focusReturnAction, 80L);
    }

    @Override
    protected void onPause() {
        foreground = false;
        if (webView != null) webView.onPause();
        if (focusGuardRequested && FocusGuardService.isRunning()) {
            FocusGuardService.requestReturn(this, "activity-paused");
        }
        super.onPause();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) FocusGuardService.onHostResumed();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        applyAlarmWindowMode(intent);
        refreshWebState();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(function(){try{return window.__nativeHandleBack?String(window.__nativeHandleBack()):'exit';}catch(e){return 'exit';}})();",
                value -> {
                    boolean handled = value != null && value.contains("handled");
                    if (!handled) handleExitTap();
                });
    }

    private void handleExitTap() {
        long now = SystemClock.uptimeMillis();
        if (now - lastExitTapAt <= DOUBLE_BACK_INTERVAL_MS) {
            lastExitTapAt = 0L;
            finish();
        } else {
            lastExitTapAt = now;
            toast("再按一次退出 · 后台倒计时仍会提醒");
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        foreground = false;
        focusGuardRequested = false;
        focusReturnPending = false;
        ui.removeCallbacks(focusReturnAction);
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidHost");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_NOTIFICATION_PERMISSION) refreshWebState();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_FILE_CHOOSER) {
            if (filePathCallback == null) return;
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                    int count = data.getClipData().getItemCount();
                    result = new Uri[count];
                    for (int i = 0; i < count; i++) result[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) {
                    result = new Uri[]{data.getData()};
                }
            }
            filePathCallback.onReceiveValue(result);
            filePathCallback = null;
        } else if (requestCode == REQUEST_EXPORT_DOCUMENT) {
            finishExport(resultCode, data);
        } else if (requestCode == REQUEST_NOTIFICATION_PERMISSION) {
            refreshWebState();
        }
    }

    private void startExport(String fileName, String text) {
        pendingExportText = text;
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/json")
                .putExtra(Intent.EXTRA_TITLE, fileName);
        try {
            startActivityForResult(create, REQUEST_EXPORT_DOCUMENT);
        } catch (Exception error) {
            pendingExportText = null;
            toast("无法打开保存位置：" + error.getMessage());
        }
    }

    private void finishExport(int resultCode, Intent data) {
        String text = pendingExportText;
        pendingExportText = null;
        if (resultCode != RESULT_OK || data == null || data.getData() == null || text == null) return;
        Uri target = data.getData();
        new Thread(() -> {
            try (OutputStream out = getContentResolver().openOutputStream(target, "wt")) {
                if (out == null) throw new IllegalStateException("无法写入所选位置");
                out.write(text.getBytes(StandardCharsets.UTF_8));
                out.flush();
                ui.post(() -> toast("备份已保存"));
            } catch (Exception error) {
                ui.post(() -> toast("保存备份失败：" + error.getMessage()));
            }
        }, "yanji-export").start();
    }

    private void openSystemScreen(Intent intent) {
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException | SecurityException error) {
            toast("这台手机没有对应的系统设置页，请在系统设置 → 应用管理 → 温沐宁 中手动开启");
        }
    }

    private void openAppDetailsScreen() {
        openSystemScreen(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + getPackageName())));
    }

    private void openNotificationSettingsScreen() {
        Intent intent;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        } else {
            intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getPackageName()));
        }
        openSystemScreen(intent);
    }

    private void toast(String message) {
        runOnUiThread(() -> Toast.makeText(this, message, Toast.LENGTH_LONG).show());
    }

    /** JS 通过 window.AndroidHost.<method>() 调用；所有方法名和返回值保持稳定。 */
    private final class AndroidHost {
        @JavascriptInterface
        public String getReminderStatus() {
            try {
                ensureChannel();
                NotificationManager notificationManager =
                        (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                AlarmManager alarmManager = (AlarmManager) getSystemService(ALARM_SERVICE);
                PowerManager powerManager = (PowerManager) getSystemService(POWER_SERVICE);
                boolean notificationPermission = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                        || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
                boolean notifications = notificationPermission
                        && notificationManager != null
                        && notificationManager.areNotificationsEnabled();
                boolean channelEnabled = true;
                int channelImportance = -1;
                if (notificationManager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    android.app.NotificationChannel channel = notificationManager.getNotificationChannel(ReminderNotifications.CHANNEL_ID);
                    channelEnabled = channel != null && channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
                    if (channel != null) channelImportance = channel.getImportance();
                }
                boolean exactAlarm = Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                        || (alarmManager != null && alarmManager.canScheduleExactAlarms());
                boolean fullScreen = Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE
                        || (notificationManager != null && notificationManager.canUseFullScreenIntent());
                boolean batteryUnrestricted = powerManager != null
                        && powerManager.isIgnoringBatteryOptimizations(getPackageName());
                String manufacturer = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER;
                boolean xiaomi = manufacturer.toLowerCase().contains("xiaomi") || manufacturer.toLowerCase().contains("redmi");
                AudioManager audioManager = (AudioManager) getSystemService(AUDIO_SERVICE);
                return new JSONObject()
                        .put("platform", "android")
                        .put("sdkInt", Build.VERSION.SDK_INT)
                        .put("notifications", notifications)
                        .put("notificationPermission", notificationPermission)
                        .put("channelEnabled", channelEnabled)
                        .put("exactAlarm", exactAlarm)
                        .put("fullScreen", fullScreen)
                        .put("batteryUnrestricted", batteryUnrestricted)
                        .put("xiaomi", xiaomi)
                        .put("channelImportance", channelImportance)
                        .put("ringerMode", audioManager == null ? -1 : audioManager.getRingerMode())
                        .put("foregroundService", CountdownService.isRunning())
                        .put("focusGuard", FocusGuardService.isRunning())
                        .put("overlay", FocusGuardService.hasOverlayPermission(MainActivity.this))
                        .put("accessibility", FocusAccessibilityService.isEnabled(MainActivity.this))
                        .put("serviceUntil", CountdownService.runningUntil())
                        .put("alarmRegisteredAt", AlarmScheduler.activeTriggerAt(MainActivity.this))
                        .put("lastDeliveredAt", AlarmScheduler.lastDeliveredAt(MainActivity.this))
                        .put("lastDeliverySource", AlarmScheduler.lastDeliverySource(MainActivity.this))
                        .put("lastError", AlarmScheduler.lastError(MainActivity.this))
                        .toString();
            } catch (Exception error) {
                return "{\"platform\":\"android\",\"error\":\"" + String.valueOf(error.getMessage()).replace("\"", "'") + "\"}";
            }
        }

        private void ensureChannel() {
            ReminderNotifications.ensureChannel(MainActivity.this);
        }

        @JavascriptInterface
        public String scheduleCountdown(final String triggerAtValue, final String title, final String body) {
            try {
                long triggerAt = Long.parseLong(triggerAtValue);
                String safeTitle = title == null ? "" : title.trim();
                String safeBody = body == null ? "" : body.trim();
                if (safeTitle.length() > 80) safeTitle = safeTitle.substring(0, 80);
                if (safeBody.length() > 220) safeBody = safeBody.substring(0, 220);
                boolean exact = AlarmScheduler.schedule(MainActivity.this, triggerAt, safeTitle, safeBody);
                CountdownService.ensureRunning(MainActivity.this, triggerAt);
                return new JSONObject()
                        .put("ok", true)
                        .put("exact", exact)
                        .put("mode", exact ? "exact" : "inexact")
                        .put("triggerAt", triggerAt)
                        .toString();
            } catch (Exception error) {
                AlarmScheduler.recordError(MainActivity.this, "schedule: " + error.getClass().getSimpleName());
                return "{\"ok\":false,\"error\":\"" + String.valueOf(error.getMessage()).replace("\"", "'") + "\"}";
            }
        }

        @JavascriptInterface
        public void cancelCountdown() {
            CountdownService.stopRunning(MainActivity.this);
            AlarmScheduler.cancelAll(MainActivity.this);
            ReminderNotifications.cancel(MainActivity.this);
        }

        @JavascriptInterface
        public boolean consumeDeliveredAlert() {
            return AlarmScheduler.consumeDeliveredAlert(MainActivity.this);
        }

        @JavascriptInterface
        public boolean isAppInForeground() {
            return foreground;
        }

        @JavascriptInterface
        public void setFocusGuard(final boolean enabled) {
            runOnUiThread(() -> setNativeFocusGuard(enabled));
        }

        @JavascriptInterface
        public void setPauseGuard(final String triggerAtRaw) {
            final long triggerAt;
            try {
                triggerAt = Long.parseLong(triggerAtRaw);
            } catch (NumberFormatException error) {
                return;
            }
            runOnUiThread(() -> setNativePauseGuard(triggerAt));
        }

        @JavascriptInterface
        public void openStrictOverlaySettings() {
            runOnUiThread(() -> {
                Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:" + getPackageName()));
                openSystemScreen(intent);
            });
        }

        @JavascriptInterface
        public void openStrictAccessibilitySettings() {
            runOnUiThread(() -> openSystemScreen(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                        && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFICATION_PERMISSION);
                } else {
                    openNotificationSettingsScreen();
                }
            });
        }

        @JavascriptInterface
        public void openNotificationSettings() {
            runOnUiThread(MainActivity.this::openNotificationSettingsScreen);
        }

        @JavascriptInterface
        public void openExactAlarmSettings() {
            runOnUiThread(() -> {
                Intent intent;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                            Uri.parse("package:" + getPackageName()));
                } else {
                    intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.parse("package:" + getPackageName()));
                }
                openSystemScreen(intent);
            });
        }

        @JavascriptInterface
        public void openFullScreenIntentSettings() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    openSystemScreen(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                            Uri.parse("package:" + getPackageName())));
                } else {
                    openNotificationSettingsScreen();
                }
            });
        }

        @JavascriptInterface
        public void openBatteryOptimizationSettings() {
            runOnUiThread(() -> {
                PowerManager powerManager = (PowerManager) getSystemService(POWER_SERVICE);
                if (powerManager != null && powerManager.isIgnoringBatteryOptimizations(getPackageName())) {
                    openAppDetailsScreen();
                    return;
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    Intent request = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                            Uri.parse("package:" + getPackageName()));
                    try {
                        startActivity(request);
                        return;
                    } catch (ActivityNotFoundException | SecurityException ignored) {
                        // 部分系统不允许应用直接弹出白名单确认框，退回系统列表。
                    }
                }
                openSystemScreen(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            });
        }

        @JavascriptInterface
        public void openAutoStartSettings() {
            runOnUiThread(() -> {
                // 小米/红米常见入口；若 HyperOS 版本改了页面，就退回本应用详情页。
                Intent miui = new Intent().setComponent(new ComponentName(
                        "com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"));
                try {
                    startActivity(miui);
                } catch (ActivityNotFoundException | SecurityException ignored) {
                    openAppDetailsScreen();
                }
            });
        }

        @JavascriptInterface
        public void openAppDetails() {
            runOnUiThread(MainActivity.this::openAppDetailsScreen);
        }

        @JavascriptInterface
        public boolean saveBackup(final String fileName, final String text) {
            runOnUiThread(() -> startExport(fileName == null || fileName.trim().isEmpty() ? "温沐宁备份.json" : fileName, text == null ? "" : text));
            return true;
        }
    }
}
