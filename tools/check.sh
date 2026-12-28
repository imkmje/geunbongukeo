#!/usr/bin/env bash
# 배포 전 점검: 하나라도 실패하면 실패 코드로 끝난다. 쓰는 법: SIM=… PGRST=… bash tools/check.sh && git push
# 모의 실행은 파일마다 따로 떨어진 네트워크 공간(unshare -n)과 폴더에서 몇 개씩 함께 돌린다. 그 공간을 만들 수 없는 컴퓨터에서는 하나씩 돌린다.
set -euo pipefail
cd "$(dirname "$0")/.."
FILES="session paste flow wait retry teacher again draft two stale bulk files calc late ime"  # 오래 걸리는 것부터
LO='import fcntl,socket,struct;s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);r=fcntl.ioctl(s,0x8913,struct.pack("16sH14x",b"lo",0));fcntl.ioctl(s,0x8914,struct.pack("16sH14x",b"lo",struct.unpack("16sH14x",r)[1]|1))'
if [ "${1:-}" = --one ]; then # 모의 실행 하나
  f=$2; OUT=$SIM; [ "${3:-}" = ns ] && { python3 -c "$LO"; export SIM="$OUT/run-$f"; mkdir -p "$SIM"; }
  trap 'bash tests/sim/stop.sh' EXIT
  bash tests/sim/start.sh >"$OUT/$f.log" 2>&1 && timeout 90 node "tests/sim/$f.js" >"$OUT/$f.log" 2>&1 || { echo "[$f] 실패"; grep -v "^  ok" "$OUT/$f.log"; exit 1; }
  echo "[$f] $(tail -1 "$OUT/$f.log") (${SECONDS}초)"; exit 0
fi
node tools/stamp.js
node --test tests/*.test.js >"$SIM/unit.log" 2>&1 || { grep -A8 "^not ok" "$SIM/unit.log"; exit 1; }
if unshare -n python3 -c "$LO" 2>/dev/null; then
  N=$(( $(nproc) + 2 ))  # 대부분 기다리는 시간이라 코어 수보다 조금 많이
  printf '%s\n' $FILES | xargs -P "$N" -I{} unshare -n bash tools/check.sh --one {} ns
else for f in $FILES; do bash tools/check.sh --one "$f"; done; fi
echo "점검 통과"
