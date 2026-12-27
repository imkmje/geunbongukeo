#!/usr/bin/env bash
# 배포 전 점검: 하나라도 실패하면 거기서 멈춘다(실패 코드로 끝남). 쓰는 법: SIM=… PGRST=… bash tools/check.sh && git push
set -euo pipefail
cd "$(dirname "$0")/.."
node tools/stamp.js
node --test tests/*.test.js >"$SIM/unit.log" 2>&1 || { grep -A8 "^not ok" "$SIM/unit.log"; exit 1; }
trap 'bash tests/sim/stop.sh' EXIT
for f in flow teacher two files calc session paste draft wait retry stale bulk again ime late; do bash tests/sim/start.sh >/dev/null; timeout 60 node "tests/sim/$f.js" >"$SIM/$f.log" 2>&1 || { grep -v "^  ok" "$SIM/$f.log"; exit 1; }; tail -1 "$SIM/$f.log"; done
echo "점검 통과"
