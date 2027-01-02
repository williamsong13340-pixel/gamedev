package com.xiaolang.werewolf;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

/** 前台服务：挂一条常驻通知，让系统在用户切到别的应用时不要关掉我们。真正干活的是 Host。 */
public final class KeepAliveService extends Service {

    private static final String CHANNEL = "running";

    /** 可以重复调用。启动不了也不影响游戏，只是切走后更容易被系统关掉。 */
    static void start(Context context) {
        Intent intent = new Intent(context, KeepAliveService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) call(context, "startForegroundService", Intent.class, intent);
            else context.startService(intent);
        } catch (Exception e) {
            Log.w(Host.TAG, "前台服务没启动", e);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startForeground(1, notification());
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @SuppressWarnings("deprecation")
    private Notification notification() {
        Intent open = new Intent(this, MainActivity.class)
                .setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        Notification.Builder b = new Notification.Builder(this)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(getColor(R.color.brand))
                .setContentTitle(getString(R.string.running))
                .setContentText("点这里回到游戏")
                .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE))
                .setShowWhen(false)
                .setOngoing(true);
        try {
            if (Build.VERSION.SDK_INT >= 26) { // 通知必须属于一个"渠道"；2 = 不响铃
                NotificationChannel channel = new NotificationChannel(CHANNEL, "游戏进行中", 2);
                call(getSystemService(NOTIFICATION_SERVICE), "createNotificationChannel",
                        NotificationChannel.class, channel);
                call(b, "setChannelId", String.class, CHANNEL);
            }
            if (Build.VERSION.SDK_INT >= 31) call(b, "setForegroundServiceBehavior", int.class, 1); // 1 = 立刻显示
        } catch (Exception e) {
            Log.w(Host.TAG, "通知设置失败", e);
        }
        return b.build();
    }

    /** 调用编译用的开发包（Android 6）里还没有的方法。 */
    private static void call(Object target, String method, Class<?> type, Object value) throws Exception {
        target.getClass().getMethod(method, type).invoke(target, value);
    }
}
