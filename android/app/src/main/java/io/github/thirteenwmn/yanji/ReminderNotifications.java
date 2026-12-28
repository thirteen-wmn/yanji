package io.github.thirteenwmn.yanji;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.app.KeyguardManager;

/** 高优先级倒计时通知；必要时由系统以全屏通知启动 Activity。 */
final class ReminderNotifications {
    static final String CHANNEL_ID = "yanji_countdown_alerts";
    static final String ONGOING_CHANNEL_ID = "yanji_countdown_ongoing";
    private static final int NOTIFICATION_ID = 47023;
    private static final int OPEN_REQUEST_CODE = 47024;
    private static final int ONGOING_NOTIFICATION_ID = 47022;
    private static final int ONGOING_OPEN_REQUEST_CODE = 47025;

    private ReminderNotifications() {}

    static void ensureChannel(Context context) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        if (manager.getNotificationChannel(CHANNEL_ID) == null) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID, "倒计时到点提醒", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("专注或休息的倒计时结束时提醒");
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[]{0, 240, 140, 240});
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            AudioAttributes audioAttributes = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
            Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (sound == null) sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            if (sound != null) channel.setSound(sound, audioAttributes);
            manager.createNotificationChannel(channel);
        }
        if (manager.getNotificationChannel(ONGOING_CHANNEL_ID) == null) {
            NotificationChannel ongoing = new NotificationChannel(
                    ONGOING_CHANNEL_ID, "倒计时进行中", NotificationManager.IMPORTANCE_LOW);
            ongoing.setDescription("倒计时运行时显示的常驻进度，不响铃、不震动");
            ongoing.enableVibration(false);
            ongoing.setSound(null, null);
            ongoing.setShowBadge(false);
            ongoing.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            manager.createNotificationChannel(ongoing);
        }
    }

    /** 设备息屏或停在锁屏时，即使 Activity 生命周期还没来得及更新，也必须按后台提醒处理。 */
    static boolean isScreenOnAndUnlocked(Context context) {
        PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        KeyguardManager keyguard = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
        return power != null && power.isInteractive() && (keyguard == null || !keyguard.isKeyguardLocked());
    }

    private static PendingIntent openAppIntent(Context context, int requestCode, boolean fromAlarm, long triggerAt) {
        Intent open = new Intent(context, MainActivity.class)
                .setAction(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (fromAlarm) {
            open.putExtra(MainActivity.EXTRA_FROM_ALARM, true)
                    .putExtra(AlarmScheduler.EXTRA_TRIGGER_AT, triggerAt);
        }
        return PendingIntent.getActivity(
                context, requestCode, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** 倒计时运行中的低优先级常驻进度；由前台服务保活，到点后换成高优先级提醒。 */
    static Notification buildOngoing(Context context, long triggerAt, String dueTitle) {
        ensureChannel(context);
        boolean paused = "暂停时间到".equals(dueTitle) || "休息暂停时间到".equals(dueTitle);
        boolean rest = "休息结束".equals(dueTitle);
        String title = paused ? "暂停倒计时 · 到点自动继续" : (rest ? "休息倒计时" : "专注倒计时");
        String text = paused ? "暂停额度用完会强制返回计时页，点按立即继续" : "到点会提醒并尝试亮屏，点按查看计时";
        PendingIntent openIntent = openAppIntent(context, ONGOING_OPEN_REQUEST_CODE, false, triggerAt);
        Notification.Builder builder = new Notification.Builder(context, ONGOING_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_timer)
                .setContentTitle(title)
                .setContentText(text)
                .setCategory(Notification.CATEGORY_PROGRESS)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setWhen(triggerAt)
                .setShowWhen(true)
                .setUsesChronometer(true)
                .setChronometerCountDown(true)
                .setContentIntent(openIntent);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        }
        return builder.build();
    }

    static void publishOngoing(Context context, Notification notification) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) manager.notify(ONGOING_NOTIFICATION_ID, notification);
    }

    static void cancelOngoing(Context context) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) manager.cancel(ONGOING_NOTIFICATION_ID);
    }

    /** 在系统允许时唤醒屏幕；即使厂商拦截了全屏通知，也能让锁屏上的到点通知被看到。 */
    @SuppressWarnings("deprecation")
    static void wakeScreenForAlert(Context context) {
        try {
            PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (power == null || power.isInteractive()) return;
            PowerManager.WakeLock wake = power.newWakeLock(
                    PowerManager.FULL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP | PowerManager.ON_AFTER_RELEASE,
                    "yanji:reminder-screen");
            wake.acquire(12_000L);
        } catch (RuntimeException error) {
            AlarmScheduler.recordError(context, "wake-screen: " + error.getClass().getSimpleName());
        }
    }

    static void showCountdownDue(Context context, String title, String body, long triggerAt) {
        ensureChannel(context);
        wakeScreenForAlert(context);
        PendingIntent openIntent = openAppIntent(context, OPEN_REQUEST_CODE, true, triggerAt);
        Notification.Builder builder = new Notification.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_timer)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setCategory(Notification.CATEGORY_ALARM)
                .setPriority(Notification.PRIORITY_HIGH)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setWhen(System.currentTimeMillis())
                .setShowWhen(true)
                .setContentIntent(openIntent)
                .setFullScreenIntent(openIntent, true);
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            try {
                manager.notify(NOTIFICATION_ID, builder.build());
            } catch (SecurityException error) {
                // 通知权限被撤销时仍需让页面知道原生提醒没有送达，回到应用后由页面自行响铃。
                AlarmScheduler.recordError(context, "notify: " + error.getClass().getSimpleName());
            }
        }
    }

    static void cancel(Context context) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) manager.cancel(NOTIFICATION_ID);
    }
}
