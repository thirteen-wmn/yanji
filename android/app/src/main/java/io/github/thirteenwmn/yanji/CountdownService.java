package io.github.thirteenwmn.yanji;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

/**
 * 倒计时运行期间的保活与到点兜底。
 *
 * 主路径仍是 setExactAndAllowWhileIdle；这个服务让进程连同 CPU 一起保持到点，
 * 不依赖 WebView 的 JS 定时器。到点后优先由 AlarmReceiver 或这里的内部时钟交付一次提醒。
 */
public final class CountdownService extends Service {
    static final String ACTION_ENSURE = "io.github.thirteenwmn.yanji.action.ENSURE_COUNTDOWN";
    static final String ACTION_STOP = "io.github.thirteenwmn.yanji.action.STOP_COUNTDOWN";
    private static final String EXTRA_TRIGGER_AT = "triggerAt";
    private static final int SERVICE_NOTIFICATION_ID = 47022;
    private static final long RETRY_MS = 350L;
    private static volatile boolean running;
    private static volatile long runningUntil;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock cpuWakeLock;
    private long activeTriggerAt;
    private boolean dueDeliveryAttempted;

    private final Runnable dueCheck = new Runnable() {
        @Override
        public void run() {
            if (activeTriggerAt <= 0) return;
            if (!AlarmScheduler.isActive(CountdownService.this, activeTriggerAt)) {
                stopSelf();
                return;
            }
            long now = System.currentTimeMillis();
            if (now + 60L < activeTriggerAt) {
                handler.postDelayed(this, Math.max(25L, activeTriggerAt - now + 45L));
                return;
            }
            dueDeliveryAttempted = true;
            ReminderDelivery.deliverIfActive(CountdownService.this, activeTriggerAt, "service");
            // 闹钟广播可能已经在毫秒级并发送达；统一由 AlarmScheduler 的登记判断是否完成。
            if (!AlarmScheduler.isActive(CountdownService.this, activeTriggerAt)) {
                stopSelf();
            } else {
                handler.postDelayed(this, RETRY_MS);
            }
        }
    };

    static void ensureRunning(Context context, long triggerAt) {
        if (triggerAt <= 0) return;
        Intent intent = new Intent(context, CountdownService.class)
                .setAction(ACTION_ENSURE)
                .putExtra(EXTRA_TRIGGER_AT, triggerAt);
        try {
            context.startForegroundService(intent);
        } catch (RuntimeException error) {
            AlarmScheduler.recordError(context, "service-start: " + error.getClass().getSimpleName());
        }
    }

    static void stopRunning(Context context) {
        try {
            context.stopService(new Intent(context, CountdownService.class));
        } catch (RuntimeException ignored) {
            // 服务未运行时 stopService 失败不影响计时的取消。
        }
    }

    static boolean isRunning() {
        return running;
    }

    static long runningUntil() {
        return running ? runningUntil : 0L;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (power != null) {
            cpuWakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "yanji:countdown-cpu");
            cpuWakeLock.setReferenceCounted(false);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        long triggerAt = intent == null
                ? AlarmScheduler.activeTriggerAt(this)
                : intent.getLongExtra(EXTRA_TRIGGER_AT, 0L);
        if (triggerAt <= 0) {
            stopSelf();
            return START_NOT_STICKY;
        }
        boolean isNewCountdown = triggerAt != activeTriggerAt;
        activeTriggerAt = triggerAt;
        dueDeliveryAttempted = false;
        handler.removeCallbacks(dueCheck);
        if (isNewCountdown || cpuWakeLock == null || !cpuWakeLock.isHeld()) holdCpuAwake();

        try {
            ReminderNotifications.ensureChannel(this);
            Notification notification = ReminderNotifications.buildOngoing(
                    this, triggerAt, AlarmScheduler.activeTitle(this));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(SERVICE_NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(SERVICE_NOTIFICATION_ID, notification);
            }
            ReminderNotifications.publishOngoing(this, notification);
            AlarmScheduler.clearError(this);
            running = true;
            runningUntil = triggerAt;
        } catch (RuntimeException error) {
            // 前台服务启动失败时仍保留精确闹钟，并记录原因供提醒诊断展示。
            AlarmScheduler.recordError(this, "service-foreground: " + error.getClass().getSimpleName());
            releaseCpuWakeLock();
            stopSelf();
            return START_NOT_STICKY;
        }

        long delay = Math.max(25L, triggerAt - System.currentTimeMillis() + 45L);
        handler.postDelayed(dueCheck, delay);
        return START_STICKY;
    }

    @SuppressLint("WakelockTimeout")
    private void holdCpuAwake() {
        if (cpuWakeLock == null) return;
        cpuWakeLock.acquire();
    }

    private void releaseCpuWakeLock() {
        if (cpuWakeLock != null && cpuWakeLock.isHeld()) cpuWakeLock.release();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(dueCheck);
        activeTriggerAt = 0;
        running = false;
        runningUntil = 0L;
        releaseCpuWakeLock();
        ReminderNotifications.cancelOngoing(this);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
