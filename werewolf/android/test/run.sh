#!/usr/bin/env bash
# 在电脑上测试安卓外壳：bash android/test/run.sh
#   默认            用 ../web 打一次包；测试 HTTP 服务器、网卡挑选规则、真浏览器里的 hub.html；
#                   再让 12 部"手机"连上真正的游戏，打完一整局（一共约一分钟）
#   --robolectric   再用 Robolectric 在 Android 6 和 13 的系统代码上启动真正的界面和服务（第一次要下载约 400 MB）
# 别的游戏也能用这套外壳和测试：court/android/test/run.sh 换掉网页、名字和最后那个“打完一整局”的测试。
# 下载的东西放在 WEREWOLF_CACHE（默认 ~/.werewolf/cache），不放进仓库。
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CACHE="${WEREWOLF_CACHE:-$HOME/.werewolf/cache}"
export WEREWOLF_BUILD_DIR="${WEREWOLF_BUILD_DIR:-${TMPDIR:-/tmp}/werewolf-android}/test"
APP="$WEREWOLF_BUILD_DIR/build"       # build.sh 的中间文件：测试用的就是要进安装包的那份代码
CLASSES="$WEREWOLF_BUILD_DIR/classes"
PLATFORM=/usr/lib/android-sdk/platforms/android-23/android.jar
MAVEN=https://repo.maven.apache.org/maven2
PROXY="${JAVA_TOOL_OPTIONS:-}" # 有的电脑在这里设置上网代理，只有 Maven 用得到
unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS
export LC_ALL=C.UTF-8

# fetch 文件夹 Maven路径：下载一次，之后都用缓存
fetch() {
  local file="$1/$(basename "$2")"
  if [ ! -s "$file" ]; then
    mkdir -p "$1"
    curl -fsSL --retry 8 -o "$file.part" "$MAVEN/$2" \
      || { echo "下载失败：$2（Maven 有时会限流，过几分钟再试）" >&2; exit 1; }
    mv "$file.part" "$file"
  fi
}

rm -rf "$CLASSES"; mkdir -p "$CLASSES"
WEREWOLF_APK="$WEREWOLF_BUILD_DIR/test.apk" WEREWOLF_KEYSTORE="$WEREWOLF_BUILD_DIR/test.jks" \
  "$HERE/../build.sh"

JSON=android-json-0.0.20131108.vaadin1 # 和安卓系统里相同的 org.json
fetch "$CACHE" "com/vaadin/external/google/android-json/${JSON#android-json-}/$JSON.jar"
javac -nowarn -encoding UTF-8 -d "$CLASSES" -cp "$APP/classes" "$HERE"/*.java
JAVA=(java -cp "$CLASSES:$APP/classes:$APP/stubs:$CACHE/$JSON.jar:$PLATFORM")
"${JAVA[@]}" com.xiaolang.werewolf.NetInfoTest
# 三套测试互不相干（端口也不一样），一起跑，省一半时间；结果按顺序打印
OUT="$WEREWOLF_BUILD_DIR/out"; mkdir -p "$OUT"
node "$HERE/http.test.mjs" "${JAVA[@]}" com.xiaolang.werewolf.DesktopServer > "$OUT/http" 2>&1 & http=$!
node "$HERE/hub.test.mjs" "$HERE/web-stub" "${JAVA[@]}" com.xiaolang.werewolf.DesktopServer > "$OUT/hub" 2>&1 & hub=$!
node "${WEREWOLF_GAME_TEST:-$HERE/web.test.mjs}" "$APP/assets/web" "${JAVA[@]}" com.xiaolang.werewolf.DesktopServer > "$OUT/web" 2>&1 & web=$!
bad=0
wait $http || bad=1; cat "$OUT/http"
wait $hub || bad=1; cat "$OUT/hub"
wait $web || bad=1; cat "$OUT/web"
[ $bad = 0 ] || { echo "有测试没通过" >&2; exit 1; }

[ "${1:-}" = --robolectric ] || exit 0

LIBS="$CACHE/robolectric"
[ -f "$LIBS/junit-4.13.2.jar" ] || JAVA_TOOL_OPTIONS="$PROXY" mvn -q -B -f "$HERE/robolectric/pom.xml" \
  -Dmaven.repo.local="$CACHE/m2" dependency:copy-dependencies -DoutputDirectory="$LIBS"
for version in 6.0.1_r3-robolectric-r1-i7 13-robolectric-9030017-i7; do
  fetch "$CACHE/android-all" "org/robolectric/android-all-instrumented/$version/android-all-instrumented-$version.jar"
done
R="$WEREWOLF_BUILD_DIR/robolectric"
rm -rf "$R"; mkdir -p "$R/classes/com/android/tools" "$R/placeholders"
python3 -I "$HERE/robolectric/placeholders.py" "$R/placeholders" "$PLATFORM" "$LIBS"/{robolectric,shadows-framework,shadowapi}-*.jar
read -r id _ <<<"${WEREWOLF_AS:-com.xiaolang.werewolf}" # 换了应用编号的话，清单里的类名要写全，和 aapt 做的一样
sed -e 's/android:name="\./android:name="com.xiaolang.werewolf./' -e "s/package=\"com.xiaolang.werewolf\"/package=\"$id\"/" "$HERE/../AndroidManifest.xml" > "$R/AndroidManifest.xml"
cat > "$R/classes/com/android/tools/test_config.properties" <<PROPERTIES
android_merged_manifest=$R/AndroidManifest.xml
android_resource_apk=$APP/app.zip
android_merged_assets=$APP/assets
android_custom_package=com.xiaolang.werewolf
PROPERTIES
CP="$R/classes:$APP/classes:$(printf '%s:' "$LIBS"/*.jar)$PLATFORM:$APP/stubs:$R/placeholders"
javac -nowarn -Xlint:-deprecation -encoding UTF-8 -d "$R/classes" -cp "$CP" $(find "$HERE/robolectric" -name '*.java')
opens=(); for p in lang lang.reflect util io net nio text; do opens+=(--add-opens "java.base/java.$p=ALL-UNNAMED"); done
java -Dweb="$APP/assets/web" -Drobolectric.offline=true -Drobolectric.dependency.dir="$CACHE/android-all" "${opens[@]}" -cp "$CP" \
  org.junit.runner.JUnitCore com.xiaolang.werewolf.AppTest > "$R/log.txt" 2>&1 \
  && echo "Robolectric：$(grep '^OK' "$R/log.txt")" \
  || { grep -E '^[0-9]+\) |^[a-z.]+(Error|Exception)|^Tests run' "$R/log.txt"; echo "完整日志：$R/log.txt"; exit 1; }
