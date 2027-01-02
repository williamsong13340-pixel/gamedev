package com.xiaolang.werewolf;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.Process;
import android.util.Log;

import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * 整局游戏的"主机"：HTTP 服务器 + 看不见的 hub 网页 + 防休眠锁。
 * 整个进程只有一个，界面被系统重建时它不受影响。除了 handle，都在主线程上调用。
 */
final class Host implements HttpServer.ApiHandler {

    static final String TAG = "Werewolf";
    private static final int MORE_PORTS = 10; // 第一个端口被占用了，再往后试几个
    private static final long AWAY_LIMIT_MS = 2 * 60 * 60 * 1000L;

    interface Listener {
        /** 主机好了。origin 例如 "http://127.0.0.1:8080"；启动失败时是 null。 */
        void onHostReady(String origin);
    }

    private static Host current;

    private final Context app;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<Listener> listeners = new ArrayList<Listener>();
    private final HttpServer server;
    private final Hub hub;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private String origin;
    private boolean stopped;

    /** 启动主机；已经在运行就直接通知。 */
    static void start(Context context, Listener listener) {
        if (current == null) {
            current = new Host(context.getApplicationContext());
            current.open();
        }
        if (current.origin != null) listener.onHostReady(current.origin);
        else current.listeners.add(listener);
    }

    static void stop() {
        if (current != null) current.close();
        current = null;
    }

    /** 界面看不见了。两小时没回来就自动收摊，免得忘了关、白白耗一夜的电。 */
    static void away() {
        if (current != null) current.main.postDelayed(current.giveUp, AWAY_LIMIT_MS);
    }

    static void back() {
        if (current != null) current.main.removeCallbacks(current.giveUp);
    }

    private final Runnable giveUp = new Runnable() {
        @Override
        public void run() {
            Host.stop();
            app.stopService(new Intent(app, KeepAliveService.class));
            Process.killProcess(Process.myPid()); // 下次打开就是全新的开始
        }
    };

    private Host(Context app) {
        this.app = app;
        hub = new Hub(app);
        server = new HttpServer(webFiles(app.getAssets()), this, installedVersion(app));
    }

    private void open() {
        final int port = app.getResources().getInteger(R.integer.first_port);
        new Thread("host-start") { // 网络操作不能放在主线程
            @Override
            public void run() {
                boolean ok = true;
                try {
                    server.start(port, port + MORE_PORTS);
                } catch (IOException e) {
                    Log.e(TAG, "端口都被占用了", e);
                    ok = false;
                }
                final boolean started = ok;
                main.post(new Runnable() {
                    @Override
                    public void run() {
                        opened(started);
                    }
                });
            }
        }.start();
    }

    private void opened(boolean ok) {
        if (stopped) { // 还没启动完用户就退出了
            server.stop();
            return;
        }
        if (ok) {
            origin = "http://127.0.0.1:" + server.port();
            hub.open(origin);
            stayAwake();
        } else {
            current = null;
        }
        for (Listener l : listeners) l.onHostReady(origin);
        listeners.clear();
    }

    private void close() {
        stopped = true;
        main.removeCallbacks(giveUp);
        server.stop();
        hub.close();
        if (wakeLock != null) wakeLock.release();
        if (wifiLock != null) wifiLock.release();
    }

    @SuppressWarnings("deprecation") // 新系统会自动换成等效的模式
    private void stayAwake() {
        PowerManager power = (PowerManager) app.getSystemService(Context.POWER_SERVICE);
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "werewolf:host");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire();
        WifiManager wifi = (WifiManager) app.getSystemService(Context.WIFI_SERVICE);
        if (wifi == null) return;
        wifiLock = wifi.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "werewolf:host");
        wifiLock.setReferenceCounted(false);
        wifiLock.acquire();
    }

    /** 在连接线程里调用。 */
    @Override
    public HttpServer.Reply handle(HttpServer.Request request) throws Exception {
        if (!request.path.equals("/api/net")) return hub.handle(request);
        Set<String> joined = new HashSet<String>();
        Set<String> skip = new HashSet<String>();
        boolean known = askSystem(joined, skip);
        List<NetInfo.Address> addresses = NetInfo.pick(NetInfo.read(), known ? joined : null, skip);
        return new HttpServer.Reply(200, NetInfo.json(server.port(), addresses));
    }

    /** 问系统：哪些网卡正连着别人的 Wi-Fi，哪些是移动数据或 VPN。问不到就返回 false。 */
    @SuppressWarnings("deprecation")
    private boolean askSystem(Set<String> joined, Set<String> skip) {
        try {
            ConnectivityManager cm = (ConnectivityManager) app.getSystemService(Context.CONNECTIVITY_SERVICE);
            for (Network network : cm.getAllNetworks()) {
                LinkProperties link = cm.getLinkProperties(network);
                NetworkCapabilities can = cm.getNetworkCapabilities(network);
                if (link == null || can == null || link.getInterfaceName() == null) continue;
                if (can.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                        || can.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
                    skip.add(link.getInterfaceName());
                } else if (can.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                        && !can.hasCapability(36)) { // 36 = LOCAL_NETWORK：新系统会把自己开的热点也列出来
                    joined.add(link.getInterfaceName());
                }
            }
            return true;
        } catch (RuntimeException e) {
            Log.w(TAG, "查不到网络状态", e);
            return false;
        }
    }

    private static HttpServer.AssetSource webFiles(final AssetManager assets) {
        return new HttpServer.AssetSource() {
            @Override
            public HttpServer.Asset open(String path) throws IOException {
                try {
                    InputStream in = assets.open("web/" + path, AssetManager.ACCESS_STREAMING);
                    return new HttpServer.Asset(in, in.available()); // 对安装包里的文件，available 就是完整长度
                } catch (FileNotFoundException e) {
                    return null;
                }
            }
        };
    }

    /** 每次安装都不同，浏览器靠它判断缓存还能不能用。 */
    private static String installedVersion(Context app) {
        try {
            return Long.toHexString(app.getPackageManager().getPackageInfo(app.getPackageName(), 0).lastUpdateTime);
        } catch (PackageManager.NameNotFoundException e) {
            return null;
        }
    }
}
