# 모의 실행

진짜 화면을 눌러 보는 점검. 이 컴퓨터 안의 임시 데이터베이스만 쓰고 실제 사이트에는 연결하지 않는다. 학생·시험은 모두 지어낸 것이다.

1. `SIM=/tmp/gbsim PGRST=/경로/postgrest bash tests/sim/start.sh` (PostgREST 12, Postgres 16, node 필요)
2. `node tests/sim/flow.js` (학생: 수업 한 번 + 인터넷 끊김) / 다시 1을 실행한 뒤 `node tests/sim/teacher.js` (교사). 나머지 점검 파일도 하나마다 1을 다시 실행한 뒤 돌린다(전체 목록은 `tools/check.sh`)
3. `SIM=/tmp/gbsim bash tests/sim/stop.sh`

배포 전: `SIM=… PGRST=… bash tools/check.sh && git push` (하나라도 실패하면 올라가지 않는다)

검사가 가끔 헛되이 실패하는지 볼 때: `SIM_JITTER=120`을 앞에 붙여 띄우면 모든 답이 0~120ms 무작위로 늦어진다(이 정도는 모두 통과해야 한다).
