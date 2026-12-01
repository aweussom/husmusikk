#!/usr/bin/env bash
# Copy the app to the Pi and restart it. From the repo root (Git Bash on Windows is fine):
#   deploy/deploy.sh            copy + restart
#   deploy/deploy.sh --install  also install the systemd unit and the tailscale serve route (once)
set -euo pipefail
HOST=${HM_DEPLOY_HOST:-radio-ai-9}
DIR=/home/pi/husmusikk
TS_PORT=${HM_TS_PORT:-8444}   # https://<pi>.<tailnet>.ts.net:8444 (tailnet only; 443 and 8443 are the radio's Funnel)

cd "$(dirname "$0")/.."
# the build's name, which open pages compare with theirs to reload themselves (main.js VERSION, app.js checkVersion)
v=$(git describe --always --dirty 2>/dev/null || echo dev)
[[ "$v" == *-dirty ]] && v="$v-$(date +%Y%m%d%H%M%S)"
echo "$v" > version.txt
tar czf - version.txt main.js yt.js music.js explore.js apple.js match.js search.js notify.js auth.js seed.js seed check.js deno.json public deploy test | ssh "$HOST" "mkdir -p $DIR && tar xzf - -C $DIR"

if [[ "${1:-}" == "--install" ]]; then
  ssh "$HOST" "sudo install -m 644 $DIR/deploy/husmusikk.service /etc/systemd/system/husmusikk.service \
    && sudo systemctl daemon-reload && sudo systemctl enable husmusikk \
    && sudo tailscale serve --bg --https=$TS_PORT http://127.0.0.1:8796"
fi
ssh "$HOST" "sudo systemctl restart husmusikk && sleep 2 && systemctl is-active husmusikk && curl -fsS http://127.0.0.1:8796/api/health && echo"
