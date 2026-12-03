#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then echo 'Install Node.js 24 to open Enigma.';read -k1;exit 1;fi
url=http://127.0.0.1:4481
if curl -fsS "$url" | grep -q 'Enigma — The Cipher Room';then open "$url";exit 0;fi
if [ ! -f dist/index.html ];then npm ci && npm run build;fi
(sleep 1;open "$url") &
exec node enigma/server.mjs
