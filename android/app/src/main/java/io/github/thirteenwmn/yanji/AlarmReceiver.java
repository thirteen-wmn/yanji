package io.github.thirteenwmn.yanji;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 精确闹钟到点：只有应用不在前台时，才由原生系统发提醒并尝试唤醒屏幕。 */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !AlarmScheduler.ACTION_COUNTDOWN_DUE.equals(intent.getAction())) return;
        long triggerAt = intent.getLongExtra(AlarmScheduler.EXTRA_TRIGGER_AT, -1L);
        if (!AlarmScheduler.isActive(context, triggerAt)) return;
        if (MainActivity.isAppInForeground()) return;

        String title = intent.getStringExtra(AlarmScheduler.EXTRA_TITLE);
        String body = intent.getStringExtra(AlarmScheduler.EXTRA_BODY);
        if (title == null || title.trim().isEmpty()) title = "倒计时到点";
        if (body == null || body.trim().isEmpty()) body = "专注时间到了，回来看一看吧。";
        AlarmScheduler.markDelivered(context, triggerAt);
        ReminderNotifications.showCountdownDue(context, title, body, triggerAt);
    }
}
