package com.xiaolang.werewolf;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;

import org.json.JSONObject;

import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 看不见的网页 hub.html，游戏逻辑全在里面。这里把 HTTP 请求递进去，再把回答取出来。
 *
 * 约定：网页定义 window.hubRequest(id, method, path, queryJson, bodyJson) 和 window.hubTick()；
 * 加载好后调用 Native.ready()，每个请求调用一次 Native.reply(id, status, jsonText)。
 */
final class Hub implements HttpServer.ApiHandler {

    private static final int READY_WAIT_MS = 15000;
    private static final int REPLY_WAIT_MS = 35000;
    private static final int TICK_MS = 200;
    private static final String RESTARTING = "游戏刚刚重新载入，请再试一次";

    private final Context app;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, BlockingQueue<HttpServer.Reply>> waiting =
            new ConcurrentHashMap<String, BlockingQueue<HttpServer.Reply>>();
    private final AtomicLong lastId = new AtomicLong();
    private volatile CountDownLatch ready = new CountDownLatch(1);
    private String origin; // null = 没在运行
    private WebView web; // 只在主线程用

    Hub(Context app) {
        this.app = app;
    }

    /** 主线程调用。 */
    void open(String origin) {
        this.origin = origin;
        load();
        main.post(tick);
    }

    /** 主线程调用。 */
    void close() {
        origin = null;
        main.removeCallbacks(tick);
        discardPage();
    }

    private void load() {
        final String home = origin + "/hub.html";
        try {
            web = new WebView(app); // 不挂到任何窗口上：系统会当它一直可见，不会让它休眠
        } catch (RuntimeException e) { // 网页组件被停用或正在更新。界面也打不开，由 MainActivity 告诉用户
            Log.e(Host.TAG, "hub 打不开", e);
            return;
        }
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Native(ready), "Native");
        web.setWebChromeClient(new Console("hub"));
        web.setWebViewClient(new LocalPageClient(origin, home) {
            @Override
            void discard() {
                discardPage();
            }

            @Override
            void reopen() {
                if (Hub.this.origin != null && web == null) load();
            }
        });
        web.loadUrl(home);
    }

    private void discardPage() {
        ready = new CountDownLatch(1);
        for (BlockingQueue<HttpServer.Reply> box : waiting.values()) box.offer(error(503, RESTARTING));
        if (web != null) web.destroy();
        web = null;
    }

    private boolean isReady() {
        return web != null && ready.getCount() == 0;
    }

    /** 后台网页自己的定时器会被系统放慢，所以由这里来报时。 */
    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (isReady()) web.evaluateJavascript("window.hubTick()", null);
            main.postDelayed(this, TICK_MS);
        }
    };

    /** 在连接线程里调用，等到网页回答为止。 */
    @Override
    public HttpServer.Reply handle(HttpServer.Request request) throws InterruptedException {
        if (!ready.await(READY_WAIT_MS, TimeUnit.MILLISECONDS)) return error(503, "开房间的手机还在启动，请等几秒");
        String id = Long.toString(lastId.incrementAndGet());
        final BlockingQueue<HttpServer.Reply> box = new ArrayBlockingQueue<HttpServer.Reply>(1);
        waiting.put(id, box);
        try {
            final String js = script(id, request);
            main.post(new Runnable() {
                @Override
                public void run() {
                    if (isReady()) web.evaluateJavascript(js, null);
                    else box.offer(error(503, RESTARTING));
                }
            });
            HttpServer.Reply reply = box.poll(REPLY_WAIT_MS, TimeUnit.MILLISECONDS);
            return reply != null ? reply : error(504, "开房间的手机没有回应，请再试一次");
        } finally {
            waiting.remove(id);
        }
    }

    static String script(String id, HttpServer.Request rq) {
        return "try{window.hubRequest(" + quote(id) + "," + quote(rq.method) + "," + quote(rq.path) + ","
                + quote(new JSONObject(rq.query).toString()) + "," + quote(rq.body.isEmpty() ? "{}" : rq.body)
                + ")}catch(e){console.error(e);Native.reply(" + quote(id) + ",500,'{\"err\":\"程序出错了，请刷新页面\"}')}";
    }

    private static String quote(String s) {
        return JSONObject.quote(s).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }

    private static HttpServer.Reply error(int status, String message) {
        return new HttpServer.Reply(status, "{\"err\":\"" + message + "\"}"); // 页面会把 err 显示出来
    }

    /** 网页里的 window.Native。这些方法不在主线程上被调用。 */
    private final class Native {
        private final CountDownLatch loaded;

        Native(CountDownLatch loaded) {
            this.loaded = loaded;
        }

        @JavascriptInterface
        public void ready() {
            loaded.countDown();
        }

        @JavascriptInterface
        public void reply(String id, int status, String json) {
            BlockingQueue<HttpServer.Reply> box = waiting.get(id);
            if (box != null) box.offer(new HttpServer.Reply(status, json == null ? "{}" : json)); // 重复的回答会被忽略
        }
    }

    /** 把网页里的 console 输出写进系统日志（adb logcat -s Werewolf）。 */
    static final class Console extends WebChromeClient {
        private final String page;

        Console(String page) {
            this.page = page;
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage m) {
            boolean bad = m.messageLevel() == ConsoleMessage.MessageLevel.ERROR;
            Log.println(bad ? Log.ERROR : Log.INFO, Host.TAG,
                    "[" + page + "] " + m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
            return true;
        }
    }
}
