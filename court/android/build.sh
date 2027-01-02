#!/usr/bin/env bash
# 打出「谁是奸相」的安卓安装包：bash court/android/build.sh  →  court/android/out/court.apk
# 外壳（服务器、常驻通知、打开热点……）和狼人杀是同一份：werewolf/android。这里只有名字、颜色、图标和版本号。
# 两个应用的编号不一样，手机上可以都装；端口也不一样，可以同时开着。
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/app.sh"
export WEREWOLF_APK="${WEREWOLF_APK:-$HERE/out/court.apk}"
export WEREWOLF_BUILD_DIR="${WEREWOLF_BUILD_DIR:-${TMPDIR:-/tmp}/court-android}"
exec bash "$HERE/../../werewolf/android/build.sh"
