#!/usr/bin/env bash
# Copy the app to the Pi and restart it. From the repo root (Git Bash on Windows is fine):
#   deploy/deploy.sh            copy + restart
#   deploy/deploy.sh --install  also install the systemd unit and the tailscale serve route (once)
set -euo pipefail
HOST=${HM_DEPLOY_HOST:-radio-ai-9}
DIR=/home/pi/husmusikk
TS_PORT=${HM_TS_PORT:-8444}   # https://<pi>.<tailnet>.ts.net:8444 (tailnet only; 443 and 8443 are the radio's Funnel)

cd "$(dirname "$0")/.."
tar czf - main.js yt.js music.js explore.js apple.js match.js search.js notify.js seed.js seed check.js deno.json public deploy test | ssh "$HOST" "mkdir -p $DIR && tar xzf - -C $DIR"

if [[ "${1:-}" == "--install" ]]; then
  ssh "$HOST" "sudo install -m 644 $DIR/deploy/husmusikk.service /etc/systemd/system/husmusikk.service \
    && sudo systemctl daemon-reload && sudo systemctl enable husmusikk \
    && sudo tailscale serve --bg --https=$TS_PORT http://127.0.0.1:8796"
fi
ssh "$HOST" "sudo systemctl restart husmusikk && sleep 2 && systemctl is-active husmusikk && curl -fsS http://127.0.0.1:8796/api/health && echo"
