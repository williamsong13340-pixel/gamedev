#!/usr/bin/env bash
# 在电脑上测试安卓应用：bash court/android/test/run.sh [--robolectric]
# 用的是狼人杀那套外壳测试（werewolf/android/test/run.sh），换成这个游戏的网页、名字和“打完一整局”
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/../app.sh"
export WEREWOLF_GAME_TEST="$HERE/web.test.mjs"
export WEREWOLF_BUILD_DIR="${WEREWOLF_BUILD_DIR:-${TMPDIR:-/tmp}/court-android}"
exec bash "$HERE/../../../werewolf/android/test/run.sh" "$@"
