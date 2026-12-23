package io.github.thirteenwmn.yanji;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * 严格专注守护。
 *
 * Android 不允许普通应用禁用 Home 键。这个前台服务在 Chrome 式专注计时期间显示
 * 一个全屏的应用悬浮层，并反复请求把 MainActivity 拉回前台；辅助功能服务负责捕捉
 * 窗口切换后的再次离开。暂停、休息、结束或到点时由网页通知立即停止并撤下屏障。
 */
public final class FocusGuardService extends Service {
    private static final String ACTION_START = "io.github.thirteenwmn.yanji.action.START_FOCUS_GUARD";
    private static final int SERVICE_NOTIFICATION_ID = 47026;
    private static final int OPEN_REQUEST_CODE = 47027;
    private static final String CHANNEL_ID = "yanji_focus_guard";
    private static final long INITIAL_RETURN_DELAY_MS = 55L;
    private static final long[] RETURN_RETRY_DELAYS_MS = {180L, 360L, 720L, 1200L};
    private static final int SHIELD_BACKGROUND = Color.rgb(31, 52, 42);
    private static final int SHIELD_ACCENT = Color.rgb(232, 189, 120);
    private static final int SHIELD_TEXT = Color.rgb(255, 249, 234);
    private static final int SHIELD_MUTED = Color.rgb(207, 220, 205);

    private static volatile FocusGuardService active;
    private static volatile boolean running;

    private Handler mainHandler;
    private WindowManager windowManager;
    private View shieldView;
    private int returnAttempt = 0;
    private boolean screenReceiverRegistered = false;

    private final BroadcastReceiver screenReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || intent.getAction() == null || !running) return;
            if (Intent.ACTION_SCREEN_OFF.equals(intent.getAction())) {
                mainHandler.removeCallbacks(returnAttempts);
                hideShield();
            } else if (Intent.ACTION_SCREEN_ON.equals(intent.getAction())
                    || Intent.ACTION_USER_PRESENT.equals(intent.getAction())) {
                requestReturnInternal("screen-unlocked");
            }
        }
    };

    private final Runnable returnAttempts = new Runnable() {
        @Override
        public void run() {
            if (!running || active != FocusGuardService.this) return;
            // 锁屏和息屏属于休息，不把全屏屏障盖到系统锁屏上。
            if (!ReminderNotifications.isScreenOnAndUnlocked(FocusGuardService.this)) {
                hideShield();
                return;
            }
            showShield();
            bringFocusActivity();
            // 如果原 Activity 仍在顶部、没有再次收到 onResume，也不能让屏障留在自己页面上。
            mainHandler.postDelayed(() -> {
                if (running && active == FocusGuardService.this && MainActivity.isAppInForeground()) hideShield();
            }, 140L);
            if (returnAttempt < RETURN_RETRY_DELAYS_MS.length) {
                mainHandler.postDelayed(returnAttempts, RETURN_RETRY_DELAYS_MS[returnAttempt]);
                returnAttempt++;
            }
        }
    };

    /** 只在网页确认要进入/退出运行中的专注时调用。 */
    static void sync(Context context, boolean enabled) {
        if (enabled) {
            Intent start = new Intent(context, FocusGuardService.class).setAction(ACTION_START);
            try {
                context.startForegroundService(start);
            } catch (RuntimeException error) {
                AlarmScheduler.recordError(context, "focus-guard-start: " + error.getClass().getSimpleName());
            }
        } else {
            try {
                context.stopService(new Intent(context, FocusGuardService.class));
            } catch (RuntimeException ignored) {
                // 服务已经停止时不用额外处理。
            }
        }
    }

    static boolean isRunning() {
        return running;
    }

    static boolean hasOverlayPermission(Context context) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && Settings.canDrawOverlays(context);
    }

    /**
     * 任意窗口切走都可请求返回。Activity 的 onPause / onUserLeaveHint / 失焦以及
     * 辅助功能服务的窗口事件都会汇聚到这里，短时间内的重复请求合并为一轮拉回。
     */
    static void requestReturn(Context context, String source) {
        FocusGuardService service = active;
        if (service == null || !running) return;
        service.requestReturnInternal(source);
    }

    /** MainActivity 已在眼前，撤下屏障并取消尚未执行的拉回动作。 */
    static void onHostResumed() {
        FocusGuardService service = active;
        if (service == null) return;
        service.mainHandler.removeCallbacks(service.returnAttempts);
        service.hideShield();
    }

    private void requestReturnInternal(String source) {
        if (!running || mainHandler == null) return;
        mainHandler.removeCallbacks(returnAttempts);
        returnAttempt = 0;
        // 让当前 Home / 返回手势先完成 Activity 的暂停回调，再从屏障与拉回两者同时接管。
        mainHandler.postDelayed(returnAttempts, INITIAL_RETURN_DELAY_MS);
    }

    private void bringFocusActivity() {
        Intent intent = new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_SINGLE_TOP
                        | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        try {
            startActivity(intent);
        } catch (RuntimeException error) {
            // 厂商若限制后台启动，屏障上的「回到专注」按钮仍由用户点击带回。
            AlarmScheduler.recordError(this, "focus-guard-return: " + error.getClass().getSimpleName());
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        active = this;
        mainHandler = new Handler(Looper.getMainLooper());
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        ensureChannel();
        IntentFilter screenFilter = new IntentFilter();
        screenFilter.addAction(Intent.ACTION_SCREEN_OFF);
        screenFilter.addAction(Intent.ACTION_SCREEN_ON);
        screenFilter.addAction(Intent.ACTION_USER_PRESENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(screenReceiver, screenFilter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(screenReceiver, screenFilter);
        }
        screenReceiverRegistered = true;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || !ACTION_START.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            Notification notification = buildNotification();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(SERVICE_NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(SERVICE_NOTIFICATION_ID, notification);
            }
            running = true;
            return START_NOT_STICKY;
        } catch (RuntimeException error) {
            AlarmScheduler.recordError(this, "focus-guard-foreground: " + error.getClass().getSimpleName());
            running = false;
            stopSelf();
            return START_NOT_STICKY;
        }
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager == null || manager.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "严格专注守护", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("严格专注运行时显示常驻状态，不响铃、不震动");
        channel.enableVibration(false);
        channel.setSound(null, null);
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openIntent = PendingIntent.getActivity(
                this, OPEN_REQUEST_CODE, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_timer)
                .setContentTitle("严格专注守护中")
                .setContentText("切到其他应用会被拦下并带回计时页")
                .setCategory(Notification.CATEGORY_SERVICE)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(openIntent)
                .build();
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }

    @SuppressLint({"SetTextI18n", "ClickableViewAccessibility"})
    private View buildShieldView() {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(SHIELD_BACKGROUND);
        root.setContentDescription("严格专注屏障");

        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_HORIZONTAL);
        column.setPadding(dp(28), dp(36), dp(28), dp(36));

        TextView brand = new TextView(this);
        brand.setText("温沐宁  ·  严格专注");
        brand.setTextColor(SHIELD_ACCENT);
        brand.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        brand.setGravity(Gravity.CENTER);
        brand.setLetterSpacing(0.08f);
        brand.setTypeface(Typeface.DEFAULT_BOLD);
        column.addView(brand);

        TextView title = new TextView(this);
        title.setText("这一轮，\n还没结束。");
        title.setTextColor(SHIELD_TEXT);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 38);
        title.setGravity(Gravity.CENTER);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setLineSpacing(dp(5), 1f);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        titleParams.topMargin = dp(32);
        column.addView(title, titleParams);

        View rule = new View(this);
        rule.setBackgroundColor(SHIELD_ACCENT);
        LinearLayout.LayoutParams ruleParams = new LinearLayout.LayoutParams(dp(42), dp(3));
        ruleParams.topMargin = dp(28);
        ruleParams.bottomMargin = dp(26);
        column.addView(rule, ruleParams);

        TextView message = new TextView(this);
        message.setText("计时还在继续。\n先回到书桌，把这一小段走完。");
        message.setTextColor(SHIELD_MUTED);
        message.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        message.setGravity(Gravity.CENTER);
        message.setLineSpacing(dp(7), 1f);
        column.addView(message);

        Button back = new Button(this);
        back.setText("回到专注");
        back.setAllCaps(false);
        back.setTextColor(Color.rgb(45, 59, 47));
        back.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        back.setTypeface(Typeface.DEFAULT_BOLD);
        back.setBackgroundTintList(ColorStateList.valueOf(SHIELD_ACCENT));
        back.setMinHeight(dp(58));
        back.setOnClickListener(view -> {
            // 用户的这次点击本身就是明确的返回意愿：先撤屏障，再立即尝试带回。
            // 即使厂商禁止后台拉起，点击也能退出屏障，不会把人困在遮罩上。
            mainHandler.removeCallbacks(returnAttempts);
            returnAttempt = 0;
            hideShield();
            bringFocusActivity();
        });
        GradientDrawable buttonShape = new GradientDrawable();
        buttonShape.setColor(SHIELD_ACCENT);
        buttonShape.setCornerRadius(dp(20));
        back.setBackground(buttonShape);
        LinearLayout.LayoutParams buttonParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, dp(60));
        buttonParams.topMargin = dp(38);
        column.addView(back, buttonParams);

        FrameLayout.LayoutParams columnParams = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        root.addView(column, columnParams);
        return root;
    }

    private void showShield() {
        if (shieldView != null || !hasOverlayPermission(this) || windowManager == null) return;
        try {
            View view = buildShieldView();
            WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                    WindowManager.LayoutParams.MATCH_PARENT,
                    WindowManager.LayoutParams.MATCH_PARENT,
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                            : WindowManager.LayoutParams.TYPE_PHONE,
                    WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                            | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                            | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                    android.graphics.PixelFormat.OPAQUE);
            params.gravity = Gravity.START | Gravity.TOP;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            }
            windowManager.addView(view, params);
            shieldView = view;
        } catch (RuntimeException error) {
            shieldView = null;
            AlarmScheduler.recordError(this, "focus-guard-overlay: " + error.getClass().getSimpleName());
        }
    }

    private void hideShield() {
        if (shieldView == null || windowManager == null) return;
        try {
            windowManager.removeViewImmediate(shieldView);
        } catch (RuntimeException ignored) {
            // 系统可能在息屏时已移除附属窗口，移除失败不会影响其它状态。
        }
        shieldView = null;
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacks(returnAttempts);
        hideShield();
        if (screenReceiverRegistered) {
            try {
                unregisterReceiver(screenReceiver);
            } catch (IllegalArgumentException ignored) {
                // 系统已经清理了接收器。
            }
            screenReceiverRegistered = false;
        }
        running = false;
        if (active == this) active = null;
        super.onDestroy();
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // 从最近任务划掉也不放行：前台守护仍要求把计时页带回来。
        if (running) requestReturnInternal("task-removed");
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
