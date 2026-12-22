package io.github.thirteenwmn.yanji;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 精确闹钟到点：和前台服务的内部兜底共用一次性交付，不依赖页面是否仍在前台。 */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !AlarmScheduler.ACTION_COUNTDOWN_DUE.equals(intent.getAction())) return;
        long triggerAt = intent.getLongExtra(AlarmScheduler.EXTRA_TRIGGER_AT, -1L);
        ReminderDelivery.deliverIfActive(context, triggerAt, "alarm");
    }
}
