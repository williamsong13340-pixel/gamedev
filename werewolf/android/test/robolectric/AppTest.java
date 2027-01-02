package com.xiaolang.werewolf;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNotSame;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.AlertDialog;
import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.drawable.Drawable;
import android.media.AudioManager;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Looper;
import android.provider.Settings;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadows.ShadowAlertDialog;
import org.robolectric.shadows.ShadowApplication;
import org.robolectric.shadows.ShadowPowerManager;
import org.robolectric.shadows.ShadowProcess;
import org.robolectric.shadows.ShadowToast;
import org.robolectric.shadows.ShadowWebView;
import org.robolectric.util.ReflectionHelpers;
import org.robolectric.util.ReflectionHelpers.ClassParameter;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.ServerSocket;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.Stream;

/**
 * 在电脑上启动真正的 MainActivity、Host、KeepAliveService（系统代码是真的，WebView 是假的）。
 * 最低版本 Android 6（23）和目标版本 Android 13（33）各跑一遍。
 */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {23, 33})
public class AppTest {

    private final ExecutorService background = Executors.newCachedThreadPool();
    private ActivityController<MainActivity> controller;
    private MainActivity activity;

    @Before
    public void open() throws Exception {
        controller = Robolectric.buildActivity(MainActivity.class).setup();
        activity = controller.get();
        until("页面出现", new Callable<Boolean>() {
            @Override
            public Boolean call() {
                return page() != null || ShadowAlertDialog.getLatestAlertDialog() != null;
            }
        });
        while (shadowOf(activity).getNextStartedActivity() != null) { } // Android 13 的通知权限询问也算一个界面
    }

    @After
    public void close() {
        Host.stop();
        background.shutdownNow();
    }

    // ---- 界面 ----

    @Test
    public void showsTheJudgePage() {
        int first = activity.getResources().getInteger(R.integer.first_port);
        int port = Uri.parse(shadowOf(page()).getLastLoadedUrl()).getPort();
        assertTrue("端口 " + port, port >= first && port <= first + 10);
        assertEquals("http://127.0.0.1:" + port + "/?app=1", shadowOf(page()).getLastLoadedUrl());
        WebSettings s = page().getSettings();
        assertTrue(s.getJavaScriptEnabled());
        assertTrue(s.getDomStorageEnabled());
        assertFalse(s.getMediaPlaybackRequiresUserGesture());
        assertEquals(100, s.getTextZoom());
        assertFalse(s.supportZoom());
        assertEquals(AudioManager.STREAM_MUSIC, activity.getVolumeControlStream());
        int flags = activity.getWindow().getAttributes().flags;
        assertTrue((flags & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) != 0);
        assertEquals(activity.getColor(R.color.ground), activity.getWindow().getStatusBarColor());
        assertEquals(activity.getColor(R.color.ground), activity.getWindow().getNavigationBarColor());
        assertNull("不该弹出警告", ShadowAlertDialog.getLatestAlertDialog());
    }

    @Test
    public void manifestIsRight() throws Exception {
        ActivityInfo info = activity.getPackageManager().getActivityInfo(activity.getComponentName(), 0);
        assertEquals(ActivityInfo.LAUNCH_SINGLE_TASK, info.launchMode);
        assertEquals(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT, info.screenOrientation);
        int handled = ActivityInfo.CONFIG_ORIENTATION | ActivityInfo.CONFIG_SCREEN_SIZE | ActivityInfo.CONFIG_KEYBOARD_HIDDEN
                | ActivityInfo.CONFIG_UI_MODE | ActivityInfo.CONFIG_LOCALE | ActivityInfo.CONFIG_FONT_SCALE;
        assertEquals(handled, info.configChanges & handled);
        assertEquals(activity.getString(R.string.app_name), activity.getApplicationInfo().loadLabel(activity.getPackageManager()).toString());
        assertEquals(33, activity.getApplicationInfo().targetSdkVersion);
        Drawable icon = activity.getDrawable(R.mipmap.ic_launcher);
        assertEquals(Build.VERSION.SDK_INT >= 26 ? "AdaptiveIconDrawable" : "BitmapDrawable", icon.getClass().getSimpleName());
        assertNotNull(activity.getDrawable(R.drawable.ic_stat));
    }

    @Test
    public void outsideLinksNeverOpenInside() {
        String origin = origin();
        assertFalse(client(page()).shouldOverrideUrlLoading(page(), origin + "/other.html"));
        assertTrue(client(page()).shouldOverrideUrlLoading(page(), "https://example.com/a"));
        idle();
        Intent opened = shadowOf(activity).getNextStartedActivity();
        assertEquals(Intent.ACTION_VIEW, opened.getAction());
        assertEquals("https://example.com/a", opened.getDataString());
        assertTrue(client(page()).shouldOverrideUrlLoading(page(), origin + "@evil.example/"));
        assertTrue(client(page()).shouldOverrideUrlLoading(page(), "intent://x#Intent;end"));
        idle();
        assertEquals(origin + "@evil.example/", shadowOf(activity).getNextStartedActivity().getDataString());
        assertNull("intent: 链接不该打开任何东西", shadowOf(activity).getNextStartedActivity());

        assertNull(client(page()).shouldInterceptRequest(page(), request(origin + "/app.js")));
        assertNull(client(page()).shouldInterceptRequest(page(), request("data:text/plain,1")));
        assertEquals(403, client(page()).shouldInterceptRequest(page(), request("https://example.com/x.js")).getStatusCode());
    }

    @Test
    public void nativeButtonsWork() throws Exception {
        Object app = shadowOf(page()).getJavascriptInterface("AppNative");
        assertEquals(activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionName, ReflectionHelpers.callInstanceMethod(app, "version"));

        ReflectionHelpers.callInstanceMethod(app, "openHotspotSettings");
        idle();
        assertEquals("android.settings.TETHER_SETTINGS", shadowOf(activity).getNextStartedActivity().getAction());
        ReflectionHelpers.callInstanceMethod(app, "openWifiSettings");
        idle();
        assertEquals(Settings.ACTION_WIFI_SETTINGS, shadowOf(activity).getNextStartedActivity().getAction());
        ReflectionHelpers.callInstanceMethod(app, "share", ClassParameter.from(String.class, "来玩 http://192.168.43.1:8080"));
        idle();
        Intent chooser = shadowOf(activity).getNextStartedActivity();
        assertEquals(Intent.ACTION_CHOOSER, chooser.getAction());
        assertEquals("来玩 http://192.168.43.1:8080",
                ((Intent) chooser.getParcelableExtra(Intent.EXTRA_INTENT)).getStringExtra(Intent.EXTRA_TEXT));

        // 手机上一个设置界面都找不到时：只是提示，不会崩溃
        ShadowApplication shadow = shadowOf(RuntimeEnvironment.getApplication());
        shadow.checkActivities(true);
        ReflectionHelpers.callInstanceMethod(app, "openHotspotSettings");
        idle();
        assertNull(shadowOf(activity).getNextStartedActivity());
        assertTrue(ShadowToast.getTextOfLatestToast().contains("热点"));
        shadow.checkActivities(false);
    }

    @Test
    public void backGoesToThePageFirst() throws Exception {
        shadowOf(page()).setCanGoBack(true); // 在房间里：网页自己加了一步
        activity.onBackPressed();
        assertEquals(1, shadowOf(page()).getGoBackInvocations());
        assertNull(ShadowAlertDialog.getLatestAlertDialog());
        assertEquals("房间还在", 200, fetch(origin() + "/", null).get().status);
    }

    @Test
    public void backAsksBeforeClosing() throws Exception {
        String origin = origin();
        activity.onBackPressed();
        AlertDialog dialog = ShadowAlertDialog.getLatestAlertDialog();
        assertEquals("退出后这局游戏会结束，确定退出吗？", shadowOf(dialog).getMessage());
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).performClick(); // 继续玩
        idle();
        assertFalse(activity.isFinishing());
        assertEquals(200, fetch(origin + "/", null).get().status);

        WebView page = page();
        WebView hub = hub();
        activity.onBackPressed();
        ShadowAlertDialog.getLatestAlertDialog().getButton(AlertDialog.BUTTON_NEGATIVE).performClick(); // 退出
        idle();
        assertTrue(activity.isFinishing());
        assertTrue(shadowOf(page).wasDestroyCalled());
        assertTrue(shadowOf(hub).wasDestroyCalled());
        assertFalse(ShadowPowerManager.getLatestWakeLock().isHeld());
        assertEquals(KeepAliveService.class.getName(),
                shadowOf(RuntimeEnvironment.getApplication()).getNextStoppedService().getComponent().getClassName());
        try {
            fetch(origin + "/", null).get();
            throw new AssertionError("服务器应该已经关了");
        } catch (java.util.concurrent.ExecutionException e) {
            assertTrue(e.getCause() instanceof java.net.ConnectException);
        }
        controller.pause().stop().destroy();
    }

    @Test
    public void survivesActivityRecreation() throws Exception {
        WebView hub = hub();
        controller.pause().stop().destroy();
        assertFalse("界面没了，hub 还在", shadowOf(hub).wasDestroyCalled());
        controller = Robolectric.buildActivity(MainActivity.class).setup();
        activity = controller.get();
        idle();
        assertNotNull(page());
        assertEquals(hub, hub());
    }

    @Test
    public void newPageAfterRendererDies() throws Exception {
        final WebView oldPage = page();
        final WebView oldHub = hub();
        ready(oldHub);
        Future<Response> pending = fetch(origin() + "/api/poll", null);
        nextRequest(oldHub);
        assertTrue(client(oldPage).onRenderProcessGone(oldPage, null));
        assertTrue(client(oldHub).onRenderProcessGone(oldHub, null));
        assertTrue(shadowOf(oldPage).wasDestroyCalled());
        assertTrue(shadowOf(oldHub).wasDestroyCalled());
        assertEquals("正在等的请求马上得到回答", 503, pending.get().status);
        assertNull(page());
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(1));
        assertNotSame(oldPage, page());
        assertEquals(shadowOf(oldPage).getLastLoadedUrl(), shadowOf(page()).getLastLoadedUrl());
        assertNotSame(oldHub, hub());

        Future<Response> next = fetch(origin() + "/api/poll", null); // 新的 hub 接着干活
        ready(hub());
        JSONArray call = nextRequest(hub());
        reply(hub(), call.getString(0), 200, "{\"back\":1}");
        assertEquals("{\"back\":1}", next.get().body);
    }

    @Test
    @Config(shadows = BrokenWebView.class)
    public void explainsWhenWebViewIsMissing() throws Exception {
        assertNull(page());
        assertTrue(shadowOf(ShadowAlertDialog.getLatestAlertDialog()).getMessage().toString().contains("Android System WebView"));
        ShadowAlertDialog.getLatestAlertDialog().getButton(AlertDialog.BUTTON_POSITIVE).performClick();
        idle();
        assertTrue(activity.isFinishing());
    }

    /** 假装手机的网页组件被停用了。 */
    @Implements(WebView.class)
    public static class BrokenWebView extends ShadowWebView {
        @Implementation
        protected void __constructor__(Context context) {
            throw new android.util.AndroidRuntimeException("MissingWebViewPackageException");
        }
    }

    // ---- 服务器和 hub ----

    @Test
    public void servesFilesFromTheApk() throws Exception {
        Response index = fetch(origin() + "/", null).get();
        assertEquals(200, index.status);
        assertEquals("text/html; charset=utf-8", index.type);
        assertNotNull(index.etag);
        Path web = Paths.get(System.getProperty("web"));
        int count = 0;
        try (Stream<Path> all = Files.walk(web)) { // 每个网页文件都要从安装包里原样送出来
            for (Path file : (Iterable<Path>) all.filter(Files::isRegularFile)::iterator) {
                String name = web.relativize(file).toString();
                Response r = fetch(origin() + "/" + name, null).get();
                assertEquals(name, 200, r.status);
                assertArrayEquals(name, Files.readAllBytes(file), r.bytes);
                assertEquals(name, r.bytes.length, r.length);
                assertEquals(name, index.etag, r.etag);
                count++;
            }
        }
        assertTrue("网页文件只有 " + count + " 个？", count > 3);
        assertEquals(404, fetch(origin() + "/core", null).get().status);
        assertEquals(404, fetch(origin() + "/nothing.js", null).get().status);
    }

    @Test
    public void passesRequestsToTheHub() throws Exception {
        final WebView hub = hub();
        assertEquals(origin() + "/hub.html", shadowOf(hub).getLastLoadedUrl());
        String body = "{\"说\":\"狼人 🐺 \\\"请\\\" \u2028睁眼\\n</script>\"}";
        Future<Response> answer = fetch(origin() + "/api/do?r=1234&name=%E5%B0%8F%E6%98%8E", body);
        Thread.sleep(300);
        idle();
        assertNull("还没准备好，先不要递请求", shadowOf(hub).getLastEvaluatedJavascript());

        ready(hub);
        JSONArray call = nextRequest(hub);
        assertFalse(shadowOf(hub).getLastEvaluatedJavascript().contains("\u2028"));
        assertEquals("POST", call.getString(1));
        assertEquals("/api/do", call.getString(2));
        assertEquals("小明", new JSONObject(call.getString(3)).getString("name"));
        assertEquals(body, call.getString(4));
        assertEquals("参数个数和约定一致", 5, call.length());

        reply(hub, call.getString(0), 409, "{\"err\":\"还没轮到你 🐺\"}");
        reply(hub, call.getString(0), 200, "重复的回答会被忽略");
        assertEquals(409, answer.get().status);
        assertEquals("{\"err\":\"还没轮到你 🐺\"}", answer.get().body);

        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(200));
        assertEquals("window.hubTick()", shadowOf(hub).getLastEvaluatedJavascript());
    }

    @Test
    public void tellsWhichAddressesToUse() throws Exception {
        JSONObject net = new JSONObject(fetch(origin() + "/api/net", null).get().body);
        assertTrue(net.getBoolean("app"));
        assertEquals(new URL(origin()).getPort(), net.getInt("port"));
        assertEquals(net.getJSONArray("urls").length(), net.getJSONArray("names").length());
    }

    @Test
    public void usesNextPortWhenBusy() throws Exception {
        final int port = new URL(origin()).getPort();
        controller.pause().stop().destroy();
        Host.stop();
        try (ServerSocket other = new ServerSocket()) {
            until("端口空出来", new Callable<Boolean>() { // 电脑上的 Java 关闭端口要慢半拍
                @Override
                public Boolean call() {
                    try {
                        other.bind(new java.net.InetSocketAddress(port));
                        return true;
                    } catch (IOException e) {
                        return false;
                    }
                }
            });
            controller = Robolectric.buildActivity(MainActivity.class).setup();
            activity = controller.get();
            until("页面出现", new Callable<Boolean>() {
                @Override
                public Boolean call() {
                    return page() != null;
                }
            });
            assertTrue(new URL(origin()).getPort() > port);
            assertEquals(200, fetch(origin() + "/", null).get().status);
        }
    }

    // ---- 前台服务和权限 ----

    @Test
    public void keepsRunningInBackground() {
        assertTrue(ShadowPowerManager.getLatestWakeLock().isHeld());
        WifiManager wifi = (WifiManager) activity.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        assertEquals(1, shadowOf(wifi).getActiveLockCount());

        Intent start = shadowOf(RuntimeEnvironment.getApplication()).getNextStartedService();
        assertEquals(KeepAliveService.class.getName(), start.getComponent().getClassName());
        KeepAliveService service = Robolectric.buildService(KeepAliveService.class, start).create().get();
        assertEquals(Service.START_NOT_STICKY, service.onStartCommand(start, 0, 1));
        Notification n = shadowOf(service).getLastForegroundNotification();
        assertEquals(activity.getString(R.string.running), n.extras.getString(Notification.EXTRA_TITLE));
        assertTrue((n.flags & Notification.FLAG_ONGOING_EVENT) != 0);
        assertEquals(MainActivity.class.getName(), shadowOf(n.contentIntent).getSavedIntent().getComponent().getClassName());
        if (Build.VERSION.SDK_INT >= 26) assertEquals("running", ReflectionHelpers.callInstanceMethod(n, "getChannelId"));
    }

    @Test
    public void closesItselfAfterTwoHoursAway() {
        controller.pause().stop();
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMinutes(119));
        assertFalse(ShadowProcess.wasKilled(android.os.Process.myPid()));
        controller.start().resume(); // 回来了，重新计时
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMinutes(300));
        assertFalse("界面开着就一直运行", ShadowProcess.wasKilled(android.os.Process.myPid()));
        controller.pause().stop();
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMinutes(121));
        assertTrue(ShadowProcess.wasKilled(android.os.Process.myPid()));
        assertFalse(ShadowPowerManager.getLatestWakeLock().isHeld());
        assertNull(ReflectionHelpers.getStaticField(Host.class, "current"));
    }

    @Test
    public void recognizesOldWebView() {
        assertEquals(120, MainActivity.chromeVersion("Mozilla/5.0 (Linux; Android 13; SM-S918B Build/TP1A.220624.014; wv) "
                + "AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.144 Mobile Safari/537.36"));
        assertEquals(44, MainActivity.chromeVersion("Version/4.0 Chrome/44.0.2403.119 Mobile Safari/537.36"));
        assertEquals(Integer.MAX_VALUE, MainActivity.chromeVersion("别的浏览器"));
    }

    @Test
    @Config(sdk = 33)
    public void asksToNotifyOnlyOnce() {
        String[] asked = shadowOf(activity).getLastRequestedPermission().requestedPermissions;
        assertEquals("android.permission.POST_NOTIFICATIONS", asked[0]);
        controller.pause().stop().destroy();
        controller = Robolectric.buildActivity(MainActivity.class).setup();
        activity = controller.get();
        idle();
        assertNotNull(page());
        assertNull(shadowOf(activity).getLastRequestedPermission());
    }

    // ---- 小工具 ----

    private WebView page() {
        ViewGroup root = ReflectionHelpers.getField(activity, "root");
        return root.getChildCount() == 0 ? null : (WebView) root.getChildAt(0);
    }

    private static WebView hub() {
        Object host = ReflectionHelpers.getStaticField(Host.class, "current");
        return ReflectionHelpers.getField(ReflectionHelpers.getField(host, "hub"), "web");
    }

    private static String origin() {
        return ReflectionHelpers.getField(ReflectionHelpers.getStaticField(Host.class, "current"), "origin");
    }

    private static LocalPageClient client(WebView web) {
        return (LocalPageClient) ((ShadowWebView) shadowOf(web)).getWebViewClient();
    }

    private static void ready(WebView hub) {
        ReflectionHelpers.callInstanceMethod(shadowOf(hub).getJavascriptInterface("Native"), "ready");
    }

    private static void reply(WebView hub, String id, int status, String json) {
        ReflectionHelpers.callInstanceMethod(shadowOf(hub).getJavascriptInterface("Native"), "reply",
                ClassParameter.from(String.class, id), ClassParameter.from(int.class, status), ClassParameter.from(String.class, json));
    }

    /** 等到有请求递进 hub，返回 hubRequest 的参数。 */
    private static JSONArray nextRequest(final WebView hub) throws Exception {
        until("请求递进 hub", new Callable<Boolean>() {
            @Override
            public Boolean call() {
                String js = shadowOf(hub).getLastEvaluatedJavascript();
                return js != null && js.contains("hubRequest(");
            }
        });
        String js = shadowOf(hub).getLastEvaluatedJavascript();
        return new JSONArray("[" + js.substring(js.indexOf("hubRequest(") + 11, js.indexOf(")}catch(")) + "]");
    }

    private static WebResourceRequest request(final String url) {
        return ReflectionHelpers.createDelegatingProxy(WebResourceRequest.class, new Object() {
            @SuppressWarnings("unused")
            public Uri getUrl() {
                return Uri.parse(url);
            }
        });
    }

    private static void idle() {
        shadowOf(Looper.getMainLooper()).idle();
    }

    private static void until(String what, Callable<Boolean> condition) throws Exception {
        for (int i = 0; i < 500; i++) {
            idle();
            if (condition.call()) return;
            Thread.sleep(10);
        }
        throw new AssertionError("等了 5 秒没等到：" + what);
    }

    private static final class Response {
        int status;
        String type;
        String etag;
        long length;
        byte[] bytes;
        String body;
    }

    private Future<Response> fetch(final String url, final String post) {
        return background.submit(new Callable<Response>() {
            @Override
            public Response call() throws Exception {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection(java.net.Proxy.NO_PROXY);
                c.setReadTimeout(20000);
                if (post != null) {
                    c.setDoOutput(true);
                    c.getOutputStream().write(post.getBytes("UTF-8"));
                }
                Response r = new Response();
                r.status = c.getResponseCode();
                r.type = c.getContentType();
                r.etag = c.getHeaderField("ETag");
                InputStream in = r.status < 400 ? c.getInputStream() : c.getErrorStream();
                r.length = c.getContentLengthLong();
                r.bytes = in == null ? new byte[0] : in.readAllBytes();
                r.body = new String(r.bytes, "UTF-8");
                return r;
            }
        });
    }
}
