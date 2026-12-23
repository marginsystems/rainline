#!/bin/bash
mkdir -p out
npx tsc -p tsconfig.json > /tmp/types.log 2>&1; echo "types exit $?"; head -40 /tmp/types.log
(node --test 'sim/**/*.test.ts' 'src/**/*.test.ts' 'test/**/*.test.ts' 'tools/**/*.test.ts' > /tmp/test.log 2>&1; echo "tests exit $?"; grep -E "^# (tests|pass|fail)" /tmp/test.log; grep -E "^ *not ok" /tmp/test.log | head -40; grep -B2 -A14 -E "^ *not ok" /tmp/test.log | grep -E "not ok|error:|expected|actual|location" | head -80) &
node node_modules/vite/bin/vite.js build > /tmp/build.log 2>&1; echo "build exit $?"; tail -2 /tmp/build.log
wait
[ "$SHOTS" = none ] && exit 0
CHROME=$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)
if [ -z "$CHROME" ]; then npx -y playwright@1.57.0 install --with-deps chromium > /tmp/pw.log 2>&1; echo "browser exit $?"; tail -2 /tmp/pw.log; CHROME=$(ls -d ~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | head -1); fi
echo "browser $CHROME"; nproc; free -g | sed -n 2p
node film/serve.mjs dist 5199 > /tmp/serve.log 2>&1 &
serve=$!
sleep 2
CHROME="$CHROME" ANGLE=${ANGLE:-gl-egl} W=${W:-960} H=${H:-540} WARM=${WARM:-5} node film/stills.mjs http://localhost:5199/ film/round.json "$SHOTS" out
kill $serve
ls -la out
