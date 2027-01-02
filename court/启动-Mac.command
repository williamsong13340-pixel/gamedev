#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null; then
  echo
  echo "  这台电脑还没有装 Node.js。"
  echo "  马上会打开下载页，装好以后再双击这个文件。"
  echo
  open https://nodejs.org/en/download
  read -r -p "  按回车关闭"
  exit
fi
(sleep 2; open http://localhost:8180) &
node server.mjs
read -r -p "按回车关闭"
