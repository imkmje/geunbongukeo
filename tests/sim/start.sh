#!/usr/bin/env bash
# 모의 실행 환경: 이 컴퓨터 안에만 임시 Postgres + PostgREST + 정적 서버를 띄운다. 실제 Supabase에는 절대 연결하지 않는다.
# 필요한 것: postgres 16, node, PostgREST 실행 파일(PGRST=경로). 임시 폴더: SIM=경로
# 쓰는 법: SIM=/tmp/gbsim PGRST=/path/postgrest bash tests/sim/start.sh   → http://127.0.0.1:8099/
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"
SIM="${SIM:?임시 폴더를 SIM에 적으세요}"; PGRST="${PGRST:?PostgREST 경로를 PGRST에 적으세요}"
BIN="$(ls -d /usr/lib/postgresql/*/bin | tail -1)"; PORT=54329
AS=(); [ "$(id -u)" = 0 ] && AS=(setpriv --reuid=postgres --regid=postgres --init-groups)
bash "$HERE/stop.sh" || true
rm -rf "$SIM/pg"; mkdir -p "$SIM/pg"; [ "$(id -u)" = 0 ] && chown postgres "$SIM/pg"
"${AS[@]}" "$BIN/initdb" -D "$SIM/pg" -A trust -U postgres -E UTF8 --locale=C.UTF-8 >/dev/null
"${AS[@]}" "$BIN/pg_ctl" -D "$SIM/pg" -o "-p $PORT -c listen_addresses=127.0.0.1 -c unix_socket_directories=" -l "$SIM/pg/log" -w start >/dev/null
Q=(psql -q -h 127.0.0.1 -p $PORT -U postgres -v ON_ERROR_STOP=1)
"${Q[@]}" -f "$HERE/base.sql" -f "$ROOT/supabase/schema.sql" -f "$HERE/seed.sql" 2>&1 | grep -v NOTICE || true
cat > "$SIM/pgrst.conf" <<C
db-uri = "postgres://authenticator@127.0.0.1:$PORT/postgres"
db-schemas = "public"
db-anon-role = "anon"
db-max-rows = 1000
db-pool = 20
jwt-secret = "local-simulation-only-not-a-real-secret-000"
server-host = "127.0.0.1"
server-port = 54330
C
nohup "$PGRST" "$SIM/pgrst.conf" >"$SIM/pgrst.log" 2>&1 & echo $! >"$SIM/pgrst.pid"
nohup node "$HERE/server.js" >"$SIM/web.log" 2>&1 & echo $! >"$SIM/web.pid"
# 데이터 서버(PostgREST)가 표 구조까지 다 읽어 답할 때까지 기다린다(2초만 기다리면 가끔 로그인 시험이 헛되이 실패했다)
for i in $(seq 1 60); do [ "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{}' http://127.0.0.1:54330/rpc/is_teacher)" != 503 ] && curl -s -o /dev/null http://127.0.0.1:54330/ && curl -s -o /dev/null http://127.0.0.1:8099/ && break; sleep .25; done
[ "$i" = 60 ] && { echo "데이터 서버가 준비되지 않았습니다"; tail -5 "$SIM/pgrst.log"; exit 1; }
curl -s -o /dev/null -w 'web %{http_code}\n' http://127.0.0.1:8099/
