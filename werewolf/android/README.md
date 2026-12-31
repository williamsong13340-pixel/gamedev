# 狼人杀法官：安卓外壳

把 `../web` 装进一个安卓应用。法官的手机打开它，就成了一台小网页服务器，朋友连上同一个 Wi-Fi 或热点，用浏览器扫码进来。不需要电脑，也不需要外网。

## 打包

```bash
bash android/build.sh
```

改了 `web/` 里的任何文件，重新运行一次就行。约 5 秒，不联网，结果在 `android/out/werewolf.apk`。

需要的工具都在 Ubuntu 里，不用 Google 的 SDK：

```bash
sudo apt-get install -y aapt dalvik-exchange zipalign apksigner libandroid-23-java default-jdk-headless zip
```

可以改的环境变量（网页文件夹、输出位置、钥匙位置）写在 `build.sh` 开头。

**签名钥匙要保管好。** 默认在 `~/.werewolf/keystore.jks`，没有就自动生成，不进仓库。换了钥匙，手机上要先卸载旧版才能装新版。发新版时记得把 `AndroidManifest.xml` 里的 `versionCode` 加 1。

装到手机：把 apk 发到手机上点开；或者 `adb install -r android/out/werewolf.apk`。
看日志：`adb logcat -s Werewolf`（网页里的 `console` 输出也在里面）。

## 怎么工作

```
朋友的浏览器 ─┐
              ├─ HttpServer ─┬─ 网页文件（安装包里的 web/）
法官的界面 ───┘   8080 端口   ├─ /api/net   NetInfo：手机的地址，用来做二维码
                             └─ /api/*     Hub：看不见的 hub.html，游戏逻辑都在里面
```

| 文件 | 作用 |
|---|---|
| `HttpServer` | 小型 HTTP 服务器，不依赖安卓，能在电脑上测试 |
| `NetInfo` | 挑出朋友连得上的地址：热点最前，移动数据和 VPN 不要 |
| `Hub` | 把请求递给 `hub.html`，再取回答案（约定写在类注释里） |
| `Host` | 整个进程唯一的主机：服务器、Hub、防休眠锁。界面离开 2 小时后自动关闭 |
| `KeepAliveService` | 常驻通知，切到别的应用时不容易被系统关掉 |
| `MainActivity` | 法官看到的界面，提供 `window.AppNative`。返回键先交给网页，网页没有上一步了才问要不要退出 |
| `LocalPageClient` | 两个网页窗口共用的规则：只许打开本机页面，崩溃了就重开 |

`hub.html` 只有本机能打开，朋友访问会得到 403。

## 改动时注意

- 用 Android 6（API 23）的开发包编译，所以不小心用了更新的功能会直接报错。更新的功能通过反射调用，或者在 `stubs/` 里放一个只供编译的空壳。
- 旧工具 `dx` 只认 Java 8 字节码，而且最低支持到 Android 6，所以不要用 lambda，用匿名类。
- `targetSdkVersion` 固定为 33。升到 34 以上要给前台服务声明类型，35 以上要处理全面屏，37 以上要申请 `ACCESS_LOCAL_NETWORK` 权限，否则朋友连不上。
- 网页用了更新的 CSS 时，记得同步改 `MainActivity` 里的 `OLDEST_CHROME`。

## 测试

```bash
bash android/test/run.sh                 # 服务器、地址规则、真浏览器里的 hub，再用真正的游戏打完一整局（约两分钟）
bash android/test/run.sh --robolectric   # 再在 Android 6 和 13 的系统代码上启动真正的界面和服务
```

第一条需要 Node 和 Playwright。第二条还需要 Maven 和 JDK 17 或 21，第一次会下载约 400 MB。
`hub.test.mjs` 用的是 `test/web-stub` 里的假网页，其余都用真正的 `../web`，所以改了游戏也值得再跑一遍。

## 图标

`node android/tools/make-icons.cjs` 重新生成 `res/` 里的图标。狼头来自 [game-icons.net](https://game-icons.net)，作者 Lorc，许可 CC BY 3.0，需要署名。
