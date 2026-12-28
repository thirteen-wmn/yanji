package io.github.thirteenwmn.yanji;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.content.Context;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityManager;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;

import java.util.List;
import java.util.Locale;

/**
 * 严格专注专用的窗口切换观察器。
 *
 * 不读取窗口文本，不获取窗口内容，不执行点击，也不收集任何数据。只观察
 * 「前台窗口变了」这一事件，并把可能的切走请求交给 FocusGuardService。
 */
public final class FocusAccessibilityService extends AccessibilityService {
    static boolean isEnabled(Context context) {
        AccessibilityManager manager =
                (AccessibilityManager) context.getSystemService(Context.ACCESSIBILITY_SERVICE);
        if (manager == null || !manager.isEnabled()) return false;
        List<AccessibilityServiceInfo> services =
                manager.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK);
        if (services == null) return false;
        for (AccessibilityServiceInfo info : services) {
            if (info == null || info.getResolveInfo() == null || info.getResolveInfo().serviceInfo == null) continue;
            String packageName = info.getResolveInfo().serviceInfo.packageName;
            String className = info.getResolveInfo().serviceInfo.name;
            if (context.getPackageName().equals(packageName)
                    && FocusAccessibilityService.class.getName().equals(className)) {
                return true;
            }
        }
        return false;
    }

    private boolean isInputMethodPackage(String packageName) {
        try {
            InputMethodManager manager = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
            if (manager == null) return false;
            List<InputMethodInfo> methods = manager.getEnabledInputMethodList();
            for (InputMethodInfo method : methods) {
                if (method != null && packageName.equals(method.getPackageName())) return true;
            }
        } catch (RuntimeException ignored) {
            // 读取输入法列表失败不影响其它窗口的检测。
        }
        return false;
    }

    private boolean isTransientSystemWindow(String packageName, String className) {
        String pkg = packageName.toLowerCase(Locale.ROOT);
        // 锁屏、来电和闹钟是系统级的重要界面；严格专注也不能让用户错过电话或闹钟。
        if (pkg.startsWith("com.android.incallui") || pkg.equals("com.android.phone")
                || pkg.equals("com.android.server.telecom") || pkg.contains("dialer")
                || pkg.contains("deskclock") || pkg.contains("clockpackage")) return true;
        if (!packageName.equals("com.android.systemui")) return false;
        String lower = className.toLowerCase(Locale.ROOT);
        return lower.contains("volume") || lower.contains("keyguard")
                || lower.contains("screenshot") || lower.contains("rotation")
                || lower.contains("inputmethod") || lower.contains("keyboard");
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        if (!FocusGuardService.isBlocking()) return;
        CharSequence packageValue = event.getPackageName();
        if (packageValue == null) return;
        String packageName = packageValue.toString();
        if (packageName.isEmpty() || packageName.equals(getPackageName())) return;
        if (isInputMethodPackage(packageName)) return;
        CharSequence classValue = event.getClassName();
        String className = classValue == null ? "" : classValue.toString();
        if (className.toLowerCase(Locale.ROOT).contains("inputmethod")) return;
        if (isTransientSystemWindow(packageName, className)) return;
        // 包括系统桌面、最近任务、设置以及状态栏/通知栏所在 SystemUI。是否真的返回、
        // 要不要画画，由 FocusGuardService 再检查运行状态、亮屏与锁屏状态。
        FocusGuardService.requestReturn(this, "accessibility-window");
    }

    @Override
    public void onInterrupt() {
        // 没有正在朗读的反馈内容。
    }
}
