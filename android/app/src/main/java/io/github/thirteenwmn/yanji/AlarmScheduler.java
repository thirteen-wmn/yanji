package io.github.thirteenwmn.yanji;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

/** 保存唯一一个待触发的原生倒计时，并在重启/升级后恢复它。 */
final class AlarmScheduler {
    static final String ACTION_COUNTDOWN_DUE = "io.github.thirteenwmn.yanji.action.COUNTDOWN_DUE";
    static final String EXTRA_TRIGGER_AT = "triggerAt";
    static final String EXTRA_TITLE = "title";
    static final String EXTRA_BODY = "body";

    private static final String PREFS = "yanji_native_alarm";
    private static final String KEY_TRIGGER = "triggerAt";
    private static final String KEY_TITLE = "title";
    private static final String KEY_BODY = "body";
    private static final String KEY_LAST_ALERT = "lastAlertAt";
    private static final String KEY_LAST_DELIVERED_AT = "lastDeliveredAt";
    private static final String KEY_LAST_SOURCE = "lastAlertSource";
    private static final String KEY_LAST_ERROR = "lastError";
    private static final int REQUEST_CODE = 47021;

    private AlarmScheduler() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static PendingIntent pendingIntent(Context context, long triggerAt, String title, String body, boolean updateExtras) {
        Intent intent = new Intent(context, AlarmReceiver.class).setAction(ACTION_COUNTDOWN_DUE);
        if (updateExtras) {
            intent.putExtra(EXTRA_TRIGGER_AT, triggerAt)
                    .putExtra(EXTRA_TITLE, title)
                    .putExtra(EXTRA_BODY, body);
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, REQUEST_CODE, intent, flags);
    }

    /**
     * 调度到点广播。返回 true 表示系统确认使用精确闹钟；false 表示退化为允许休眠的普通闹钟。
     * triggerAt 采用 wall-clock epoch milliseconds，与 JS Date.now() 一致。
     */
    static boolean schedule(Context context, long triggerAt, String title, String body) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return false;
        long now = System.currentTimeMillis();
        long at = Math.max(triggerAt, now + 300);
        PendingIntent operation = pendingIntent(context, at, title, body, true);
        boolean exact = true;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                exact = manager.canScheduleExactAlarms();
            }
            if (exact) {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, operation);
            } else {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, operation);
            }
        } catch (SecurityException e) {
            exact = false;
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, operation);
        }
        prefs(context).edit()
                .putLong(KEY_TRIGGER, at)
                .putString(KEY_TITLE, title)
                .putString(KEY_BODY, body)
                .remove(KEY_LAST_ALERT)
                .remove(KEY_LAST_ERROR)
                .apply();
        return exact;
    }

    /** 设备重启或应用更新后，从本地取回尚未到点的那一个闹钟。 */
    static void restoreAfterBoot(Context context) {
        SharedPreferences store = prefs(context);
        long triggerAt = store.getLong(KEY_TRIGGER, 0L);
        if (triggerAt <= System.currentTimeMillis()) {
            store.edit().remove(KEY_TRIGGER).remove(KEY_TITLE).remove(KEY_BODY).apply();
            return;
        }
        String title = store.getString(KEY_TITLE, "倒计时到点");
        String body = store.getString(KEY_BODY, "专注时间到了");
        schedule(context, triggerAt, title, body);
    }

    static boolean isActive(Context context, long triggerAt) {
        return triggerAt > 0 && prefs(context).getLong(KEY_TRIGGER, 0L) == triggerAt;
    }

    static long activeTriggerAt(Context context) {
        return prefs(context).getLong(KEY_TRIGGER, 0L);
    }

    static String activeTitle(Context context) {
        return prefs(context).getString(KEY_TITLE, "倒计时到点");
    }

    static String activeBody(Context context) {
        return prefs(context).getString(KEY_BODY, "专注时间到了");
    }

    /** 系统广播确实送达后，登记“来自后台提醒”，供页面完成时避免重复响铃。 */
    static void markDelivered(Context context, long triggerAt, String source) {
        if (!isActive(context, triggerAt)) return;
        long now = System.currentTimeMillis();
        prefs(context).edit()
                .putLong(KEY_LAST_ALERT, now)
                .putLong(KEY_LAST_DELIVERED_AT, now)
                .putString(KEY_LAST_SOURCE, source)
                .remove(KEY_TRIGGER)
                .remove(KEY_TITLE)
                .remove(KEY_BODY)
                .apply();
    }

    static long lastDeliveredAt(Context context) {
        return prefs(context).getLong(KEY_LAST_DELIVERED_AT, 0L);
    }

    static String lastDeliverySource(Context context) {
        return prefs(context).getString(KEY_LAST_SOURCE, "");
    }

    static void recordError(Context context, String message) {
        String safe = message == null ? "unknown" : message;
        if (safe.length() > 200) safe = safe.substring(0, 200);
        prefs(context).edit().putString(KEY_LAST_ERROR, safe).apply();
    }

    static void clearError(Context context) {
        prefs(context).edit().remove(KEY_LAST_ERROR).apply();
    }

    static String lastError(Context context) {
        return prefs(context).getString(KEY_LAST_ERROR, "");
    }

    static boolean consumeDeliveredAlert(Context context) {
        SharedPreferences store = prefs(context);
        boolean delivered = store.getLong(KEY_LAST_ALERT, 0L) > 0L;
        if (delivered) store.edit().remove(KEY_LAST_ALERT).apply();
        return delivered;
    }

    static void cancelAll(Context context) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        PendingIntent operation = pendingIntent(context, 0L, "", "", false);
        if (manager != null) manager.cancel(operation);
        operation.cancel();
        prefs(context).edit().remove(KEY_TRIGGER).remove(KEY_TITLE).remove(KEY_BODY).apply();
    }
}
