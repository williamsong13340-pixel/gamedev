#!/usr/bin/env bash
# 一条命令打出安卓安装包：bash android/build.sh
# 只用 Ubuntu 自带的工具，不联网，也不需要 Google 的 SDK。可以反复运行。
#
# 可选的环境变量：
#   WEREWOLF_WEB            网页文件夹（默认 ../web），整个放进安装包
#   WEREWOLF_APK            安装包写到哪里（默认 android/out/werewolf.apk）
#   WEREWOLF_RES            名字、颜色、图标（默认 android/res）
#   WEREWOLF_AS             换成另一个应用："应用编号 versionCode versionName"，见 court/android/build.sh
#   WEREWOLF_BUILD_DIR      中间文件放哪里（默认系统临时目录）
#   WEREWOLF_KEYSTORE       签名钥匙（默认 ~/.werewolf/keystore.jks，没有就自动生成）
#   WEREWOLF_KEYSTORE_PASS  钥匙密码（默认 werewolf）
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEB="${WEREWOLF_WEB:-$HERE/../web}"
RES="${WEREWOLF_RES:-$HERE/res}"
OUT="${WEREWOLF_APK:-$HERE/out/werewolf.apk}"
WORK="${WEREWOLF_BUILD_DIR:-${TMPDIR:-/tmp}/werewolf-android}/build"
KEYSTORE="${WEREWOLF_KEYSTORE:-$HOME/.werewolf/keystore.jks}"
export WEREWOLF_KEYSTORE_PASS="${WEREWOLF_KEYSTORE_PASS:-werewolf}"
PLATFORM=/usr/lib/android-sdk/platforms/android-23/android.jar
MIN_SDK=23
unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS # 免得每个 Java 工具都多打印几行
export LC_ALL=C.UTF-8 # 中文文件名和提示

die() { echo "打包失败：$*" >&2; exit 1; }
step() { echo "· $*"; }
trap 'echo "打包失败：第 $LINENO 行的命令出错，原因见上面的输出。" >&2' ERR

# ---- 检查 ----
missing=()
for tool in aapt dalvik-exchange zipalign apksigner javac keytool zip; do
  command -v "$tool" >/dev/null || missing+=("$tool")
done
[ -f "$PLATFORM" ] || missing+=("$PLATFORM")
[ ${#missing[@]} -eq 0 ] || die "缺少 ${missing[*]}
先运行：sudo apt-get install -y aapt dalvik-exchange zipalign apksigner libandroid-23-java default-jdk-headless zip"
for page in index.html hub.html; do
  [ -s "$WEB/$page" ] || die "$WEB 里没有 $page"
done

rm -rf "$WORK"
mkdir -p "$WORK"/{assets,gen,stubs,classes} "$(dirname "$OUT")"

# ---- 打包 ----
step "复制网页"
cp -R "$WEB" "$WORK/assets/web"
find "$WORK/assets/web" -name '.*' -prune -exec rm -rf {} +

step "资源和网页"
as=()
if [ -n "${WEREWOLF_AS:-}" ]; then
  read -r id code name <<<"$WEREWOLF_AS"
  as=(--rename-manifest-package "$id" --replace-version --version-code "$code" --version-name "$name")
fi
aapt package -f -m --auto-add-overlay "${as[@]}" -M "$HERE/AndroidManifest.xml" -S "$RES" -A "$WORK/assets" \
  -I "$PLATFORM" -J "$WORK/gen" -F "$WORK/app.zip" --ignore-assets '!*~' \
  -0 woff2 -0 woff -0 webp -0 mp3 -0 m4a -0 ogg

step "编译 Java"
# 用 Android 6 的开发包编译：不小心用了更新的功能，这里就会报错
java8() { javac -source 8 -target 8 -encoding UTF-8 -Xlint:-options -bootclasspath "$PLATFORM" "$@"; }
java8 -d "$WORK/stubs" $(find "$HERE/stubs" -name '*.java')
java8 -d "$WORK/classes" -cp "$WORK/stubs" $(find "$HERE/src" "$WORK/gen" -name '*.java')
dalvik-exchange --dex --min-sdk-version=$MIN_SDK --output="$WORK/classes.dex" "$WORK/classes"
(cd "$WORK" && zip -q app.zip classes.dex)
zipalign -f -p 4 "$WORK/app.zip" "$WORK/aligned.apk"

# ---- 签名 ----
if [ ! -f "$KEYSTORE" ]; then
  step "生成签名钥匙 $KEYSTORE（请保管好：换了钥匙，手机上要先卸载旧版才能装新版）"
  mkdir -p "$(dirname "$KEYSTORE")"
  keytool -genkeypair -keystore "$KEYSTORE" -storetype PKCS12 -storepass:env WEREWOLF_KEYSTORE_PASS \
    -alias werewolf -keyalg RSA -keysize 2048 -validity 10950 -dname "CN=werewolf" 2>/dev/null \
    || die "签名钥匙生成不了：$KEYSTORE"
fi
step "签名"
apksigner sign --ks "$KEYSTORE" --ks-pass env:WEREWOLF_KEYSTORE_PASS --min-sdk-version $MIN_SDK \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --v4-signing-enabled false \
  --out "$OUT" "$WORK/aligned.apk"
apksigner verify --min-sdk-version $MIN_SDK "$OUT"
zipalign -c -p 4 "$OUT" >/dev/null

echo "完成：$OUT（$(du -h "$OUT" | cut -f1)，$(stat -c %s "$OUT") 字节）"
