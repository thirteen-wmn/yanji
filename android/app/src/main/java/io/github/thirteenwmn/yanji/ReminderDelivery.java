package io.github.thirteenwmn.yanji;

import android.content.Context;

/** 后台闹钟和前台服务共用的一次性交付入口，保证同一段倒计时只提醒一次。 */
final class ReminderDelivery {
    private ReminderDelivery() {}

    static boolean deliverIfActive(Context context, long triggerAt, String source) {
        synchronized (ReminderDelivery.class) {
            if (!AlarmScheduler.isActive(context, triggerAt)) return false;
            if (System.currentTimeMillis() + 60L < triggerAt) return false;
            String title = AlarmScheduler.activeTitle(context);
            String body = AlarmScheduler.activeBody(context);
            AlarmScheduler.markDelivered(context, triggerAt, source);
            ReminderNotifications.showCountdownDue(context, title, body, triggerAt);
            // 「暂停到点」不是普通通知：复用严格专注的全屏屏障与回拉，直到计时页恢复。
            if (FocusGuardService.PAUSE_TITLE.equals(title)) {
                FocusGuardService.onPauseDeadline(context, triggerAt);
            }
            return true;
        }
    }
}
