package io.github.thirteenwmn.yanji;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 安卓重启或应用升级会清空闹钟，这里恢复仍在运行的那一个倒计时。 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            AlarmScheduler.restoreAfterBoot(context);
        }
    }
}
