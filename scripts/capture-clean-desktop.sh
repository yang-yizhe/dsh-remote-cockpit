#!/usr/bin/env bash
# Capture a full DSH Desktop window from a clean, separate DSH_HOME.
# Run this from Terminal, not from inside the DSH you are capturing.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CAPTURE_HOME="${TMPDIR:-/tmp}/dsh-capture-home"
APP="/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness"
SOURCE_PROFILE="${DSH_SOURCE_PROFILE:-$HOME/.dsh/profiles/desktop}"
OUT="$ROOT/assets/screenshots/right-sidebar-full.png"

if [[ ! -d "$SOURCE_PROFILE" ]]; then
  echo "找不到源 desktop profile：$SOURCE_PROFILE" >&2
  exit 1
fi

echo "这个脚本会："
echo "1. 退出当前 DSH；"
echo "2. 用独立 DSH_HOME 启动一个干净的 DSH Desktop；"
echo "3. 启动本地 demo SSH server；"
echo "4. 你手动打开右侧驾驶舱后，脚本截完整窗口。"
echo
read -r -p "请先完全退出当前 DSH（Cmd+Q），然后按 Enter 继续..."

rm -rf "$CAPTURE_HOME"
mkdir -p "$CAPTURE_HOME/profiles" "$CAPTURE_HOME/storages"
# 复制 profile 的配置与依赖；不复制 ~/.dsh/sessions，所以没有私人会话。
cp -R "$SOURCE_PROFILE" "$CAPTURE_HOME/profiles/desktop"

# 稳定的 demo host key（只在本机测试用）
mkdir -p "$ROOT/.demo"
if [[ ! -f "$ROOT/.demo/demo-hostkey" ]]; then
  ssh-keygen -q -t rsa -b 2048 -N '' -f "$ROOT/.demo/demo-hostkey"
fi
FINGERPRINT="$(ssh-keygen -lf "$ROOT/.demo/demo-hostkey.pub" | awk '{print $2}')"
CLIENT_KEY="$CAPTURE_HOME/demo-client-key"
ssh-keygen -q -t ed25519 -N '' -f "$CLIENT_KEY"

# 启动 demo SSH server
DEMO_PORT=2225 node "$ROOT/scripts/demo-ssh.mjs" >"$CAPTURE_HOME/demo-ssh.log" 2>&1 &
DEMO_PID=$!
trap 'kill "$DEMO_PID" 2>/dev/null || true' EXIT
sleep 1

# 只写 demo 服务器；没有复制任何真实服务器或凭据。
python3 - "$CAPTURE_HOME" "$CLIENT_KEY" "$FINGERPRINT" <<'PY'
import json, sys
home, key, fingerprint = sys.argv[1:4]
servers = {
  "srv-demo": {
    "id": "srv-demo", "alias": "demo-gpu", "host": "127.0.0.1", "port": 2225,
    "username": "demo", "auth": {"kind": "key", "keyPath": key},
    "tags": [], "securityMode": "safe-guard",
    "createdAt": "2026-01-01T00:00:00.000Z"
  }
}
known = {
  "127.0.0.1:2225": {
    "host": "127.0.0.1", "port": 2225, "fingerprint": fingerprint,
    "keyType": "ssh-rsa", "addedAt": "2026-01-01T00:00:00.000Z"
  }
}
with open(f"{home}/storages/cockpit.json", "w") as f:
    json.dump({"unit": {"name": "cockpit", "version": 1}, "global": None,
               "tables": {"servers": servers, "known_hosts": known}}, f, indent=2)
PY

# 独立 DSH_HOME + 独立 Electron user-data-dir，避免复用当前实例。
DSH_HOME="$CAPTURE_HOME" "$APP" --user-data-dir="$CAPTURE_HOME/electron" \
  >"$CAPTURE_HOME/app.log" 2>&1 &
APP_PID=$!
echo "$APP_PID" > "$CAPTURE_HOME/app.pid"
sleep 8

cat <<'MSG'

现在在打开的 clean DSH 中操作：

1. 新会话 → 右侧展开“驾驶舱”；
2. 选择 demo-gpu，点击连接；
3. 打开要截图的右侧面板（监控/任务/规划/文件/隧道）；
4. 保持 DSH 在前台。

完成后回到 Terminal 按 Enter，脚本会截当前整屏。
MSG
read -r -p "右侧驾驶舱显示后按 Enter 截图..."

if ! screencapture -x "$OUT"; then
  echo >&2
  echo "截图失败：Terminal 没有“屏幕录制”权限。" >&2
  echo "打开 系统设置 → 隐私与安全性 → 屏幕录制，勾选 Terminal，完全退出 Terminal 后重试。" >&2
  echo "（DSH 的权限不等于 Terminal 的权限。）" >&2
  exit 1
fi
echo "已保存：$OUT"
echo "clean 实例仍在运行，PID 在 $CAPTURE_HOME/app.pid。"
echo "截图后请手动 Cmd+Q 退出 clean DSH，再重新打开你原来的 DSH。"
