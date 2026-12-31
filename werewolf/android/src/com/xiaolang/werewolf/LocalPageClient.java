package com.xiaolang.werewolf;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.util.Collections;

/**
 * 两个网页窗口（看得见的界面、看不见的 hub）共用的规则：只许打开本机服务器上的页面。
 * 这样 Native 和 AppNative 永远不会暴露给外面的网站。
 */
abstract class LocalPageClient extends WebViewClient {

    private final String origin; // 例如 http://127.0.0.1:8080
    private final String home;

    LocalPageClient(String origin, String home) {
        this.origin = origin;
        this.home = home;
    }

    /** 渲染网页的进程没了（崩溃，或系统回收内存）。旧的 WebView 已经作废，要马上丢掉。 */
    abstract void discard();

    /** 丢掉之后过一小会儿调用：换一个新的 WebView。 */
    abstract void reopen();

    /** 页面想跳到外面的网址。默认不理会。 */
    void onExternalLink(Uri link) { }

    private boolean isLocal(String url) {
        return url.startsWith(origin + "/");
    }

    @Override
    @SuppressWarnings("deprecation") // 新版的同名方法默认会转到这里
    public boolean shouldOverrideUrlLoading(WebView view, String url) {
        if (isLocal(url)) return false;
        onExternalLink(Uri.parse(url));
        return true;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String url = request.getUrl().toString();
        if (isLocal(url) || !url.startsWith("http")) return null; // null = 照常加载
        return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked",
                Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    @Override
    public void onReceivedError(final WebView view, WebResourceRequest request, WebResourceError error) {
        if (!request.isForMainFrame()) return;
        Log.w(Host.TAG, "页面打不开，一秒后重试：" + error.getDescription());
        later(1000, new Runnable() {
            @Override
            public void run() {
                view.loadUrl(home);
            }
        });
    }

    /** Android 8 起系统会调用（编译用的开发包较旧，所以没有 @Override）。返回 true 表示我们自己处理，否则整个应用会被关掉。 */
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        Log.e(Host.TAG, "网页进程没了，重新打开 " + home);
        discard();
        later(500, new Runnable() {
            @Override
            public void run() {
                reopen();
            }
        });
        return true;
    }

    /** 不能用 view.postDelayed：hub 没有挂在窗口上，那样永远不会执行。 */
    private static void later(int ms, Runnable task) {
        new Handler(Looper.getMainLooper()).postDelayed(task, ms);
    }
}
