package com.xiaolang.werewolf;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ComponentName;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 法官手机的界面：全屏显示本机服务器上的游戏页面。 */
public final class MainActivity extends Activity implements Host.Listener {

    private static final int NIGHT = 0xff0f2147;
    private static final int OLDEST_CHROME = 88; // 页面排版用到的 inset 和 aspect-ratio 从这一版才有
    private static final String NOTIFY = "android.permission.POST_NOTIFICATIONS";

    private FrameLayout root;
    private WebView web;
    private String origin;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        root = new FrameLayout(this);
        root.setBackgroundColor(NIGHT);
        setContentView(root);
        Host.start(this, this);
    }

    @Override
    public void onHostReady(String origin) {
        if (isFinishing() || isDestroyed()) return;
        if (origin == null) {
            giveUp("没能启动：手机上 8080 到 8090 端口都被别的应用占用了。请重启手机再试。");
            return;
        }
        this.origin = origin;
        openPage();
        if (web == null) return;
        warnIfTooOld();
        KeepAliveService.start(this); // 放在最后：系统要求服务启动后几秒内就位，先把费时间的事做完
        askToNotify();
    }

    @Override
    protected void onStart() {
        super.onStart();
        Host.back();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) KeepAliveService.start(this); // 万一上次没启动成功；刚允许通知时也会重新显示
    }

    @Override
    protected void onStop() {
        super.onStop();
        Host.away();
    }

    @Override
    protected void onDestroy() {
        closePage();
        super.onDestroy();
    }

    // ---- 网页 ----

    private void openPage() {
        closePage();
        try {
            web = new WebView(this);
        } catch (RuntimeException e) {
            Log.e(Host.TAG, "界面打不开", e);
            giveUp("手机的网页组件不可用或正在更新。请在应用商店更新“Android System WebView”和“Chrome”，过一会儿再打开。");
            return;
        }
        String home = origin + "/?app=1";
        web.setBackgroundColor(NIGHT);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        s.setUseWideViewPort(true); // 听页面里 <meta viewport> 的
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new AppNative(), "AppNative");
        web.setWebChromeClient(new Hub.Console("app"));
        web.setWebViewClient(new LocalPageClient(origin, home) {
            @Override
            void discard() {
                closePage();
            }

            @Override
            void reopen() {
                if (web == null && !isFinishing() && !isDestroyed()) openPage();
            }

            @Override
            void onExternalLink(Uri link) {
                if (link.getScheme() != null && link.getScheme().startsWith("http")) {
                    open("没有能打开这个链接的应用", new Intent(Intent.ACTION_VIEW, link));
                }
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        web.loadUrl(home);
    }

    private void closePage() {
        root.removeAllViews();
        if (web != null) web.destroy();
        web = null;
    }

    private void warnIfTooOld() {
        int version = chromeVersion(web.getSettings().getUserAgentString());
        if (version >= OLDEST_CHROME) return;
        new AlertDialog.Builder(this)
                .setMessage("手机的网页组件太旧（版本 " + version + "），游戏可能显示不正常。"
                        + "请在应用商店更新“Android System WebView”和“Chrome”，再重新打开。")
                .setPositiveButton("知道了", null)
                .show();
    }

    /** 从浏览器标识里取出版本号，例如 "… Chrome/120.0.6099.144 …" 得到 120；看不出来就当它够新。 */
    static int chromeVersion(String userAgent) {
        Matcher m = Pattern.compile("Chrome/([0-9]{1,6})").matcher(userAgent);
        return m.find() ? Integer.parseInt(m.group(1)) : Integer.MAX_VALUE;
    }

    /** 页面里的 window.AppNative。这些方法不在主线程上被调用。 */
    private final class AppNative {

        @JavascriptInterface
        public void openHotspotSettings() {
            open("请从屏幕顶部往下拉，长按“热点”图标进入设置",
                    new Intent("android.settings.TETHER_SETTINGS"),
                    new Intent().setComponent(new ComponentName(
                            "com.android.settings", "com.android.settings.TetherSettings")),
                    new Intent(Settings.ACTION_WIRELESS_SETTINGS));
        }

        @JavascriptInterface
        public void openWifiSettings() {
            open("请从屏幕顶部往下拉，长按 Wi-Fi 图标进入设置",
                    new Intent(Settings.ACTION_WIFI_SETTINGS),
                    new Intent(Settings.ACTION_WIRELESS_SETTINGS));
        }

        @JavascriptInterface
        public void share(String text) {
            Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
            open("没有可以分享的应用", Intent.createChooser(send, "发给朋友"));
        }

        @JavascriptInterface
        public String version() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (PackageManager.NameNotFoundException e) {
                return "";
            }
        }
    }

    /** 依次尝试，打开第一个手机上有的界面；都没有就提示 sorry。 */
    private void open(final String sorry, final Intent... choices) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                for (Intent i : choices) {
                    try {
                        startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                        return;
                    } catch (RuntimeException e) { // 没有这个界面，或者不让我们打开
                        Log.i(Host.TAG, "打不开 " + i);
                    }
                }
                Toast.makeText(MainActivity.this, sorry, Toast.LENGTH_LONG).show();
            }
        });
    }

    // ---- 权限和退出 ----

    /** Android 13 起显示通知要先问用户。只问一次，不允许也照样能玩。 */
    private void askToNotify() {
        SharedPreferences memory = getPreferences(MODE_PRIVATE);
        if (Build.VERSION.SDK_INT < 33 || memory.getBoolean("askedToNotify", false)
                || checkSelfPermission(NOTIFY) == PackageManager.PERMISSION_GRANTED) return;
        memory.edit().putBoolean("askedToNotify", true).apply();
        requestPermissions(new String[] {NOTIFY}, 1);
    }

    /** 返回键先交给网页：在房间里它会提示怎么离开。网页没有上一步了，才问要不要退出。 */
    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
            return;
        }
        new AlertDialog.Builder(this)
                .setMessage("退出后这局游戏会结束，确定退出吗？")
                .setNegativeButton("退出", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        exit();
                    }
                })
                .setPositiveButton("继续玩", null)
                .show();
    }

    private void giveUp(String message) {
        new AlertDialog.Builder(this)
                .setMessage(message)
                .setCancelable(false)
                .setPositiveButton("退出", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        exit();
                    }
                })
                .show();
    }

    private void exit() {
        stopService(new Intent(this, KeepAliveService.class));
        closePage();
        Host.stop();
        finishAndRemoveTask();
    }
}
