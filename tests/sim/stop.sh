#!/usr/bin/env bash
# start.sh가 띄운 것만 끈다.
SIM="${SIM:?}"; BIN="$(ls -d /usr/lib/postgresql/*/bin | tail -1)"
for p in web pgrst; do [ -f "$SIM/$p.pid" ] && kill "$(cat "$SIM/$p.pid")" 2>/dev/null; rm -f "$SIM/$p.pid"; done
AS=(); [ "$(id -u)" = 0 ] && AS=(setpriv --reuid=postgres --regid=postgres --init-groups)
[ -f "$SIM/pg/postmaster.pid" ] && "${AS[@]}" "$BIN/pg_ctl" -D "$SIM/pg" -m immediate stop >/dev/null
exit 0
