#!/bin/bash
find_chrome() { command -v google-chrome || command -v chromium || command -v chromium-browser || find "${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}" /root/.cache/ms-playwright /ms-playwright /opt "$HOME" -maxdepth 6 -type f \( -name chrome -o -name chrome-headless-shell -o -name headless_shell \) 2>/dev/null | head -1; }
CHROME=$(find_chrome)
if [ -z "$CHROME" ]; then npx -y playwright@1.57.0 install --with-deps chromium > /tmp/pw.log 2>&1; echo "browser exit $?"; tail -5 /tmp/pw.log; CHROME=$(find_chrome); fi
echo "browser $CHROME"
node film/serve.mjs dist 5199 > /tmp/serve.log 2>&1 &
serve=$!
sleep 2
PHONE=1 CHROME="$CHROME" ANGLE="${ANGLE:-gl-egl}" timeout 500 node film/mem.mjs "http://localhost:5199/?mute=1" phone 2>&1 | cut -c1-900
echo "memory exit $?"
kill $serve
