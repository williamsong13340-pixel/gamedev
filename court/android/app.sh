# 「谁是奸相」安卓应用的编号和版本。build.sh 和 test/run.sh 都读这里
# 发新版的时候：中间的数字（versionCode）加 1，后面是给人看的版本号
export WEREWOLF_AS="com.xiaolang.court 1 1.0"

COURT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export WEREWOLF_WEB="$COURT/web"
export WEREWOLF_RES="$COURT/android/res"
