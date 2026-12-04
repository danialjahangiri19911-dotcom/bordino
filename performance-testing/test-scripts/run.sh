#!/bin/bash
# Runs one k6 scenario against the isolated perf stack and samples container CPU/memory every 2 s.
#   test-scripts/run.sh <result-dir> <label> [ENV=VALUE ...]     e.g. run.sh results/baseline b1 PROFILE=baseline VUS=1 THINK=0
# Writes <dir>/<label>.csv (k6 per-request), <label>-summary.json, <label>-stats.csv, <label>-pgss.csv, <label>.log.
set -u
cd "$(dirname "$0")/.."
OUT=$1; LABEL=$2; shift 2
mkdir -p "$OUT"
C="docker compose -f env/compose.perf.yaml"
$C exec -T db psql -q -U lottery -d lottery -c "select pg_stat_statements_reset();" >/dev/null
( while true; do docker stats --no-stream --format "{{.Name}},{{.CPUPerc}},{{.MemUsage}},{{.NetIO}},{{.BlockIO}}" $($C ps -q) | sed "s/^/$(date +%s),/"; sleep 2; done ) > "$OUT/$LABEL-stats.csv" 2>/dev/null &
SAMPLER=$!
# open PostgreSQL connections (all states) every 5 s
( while true; do echo "$(date +%s),$($C exec -T db psql -At -U lottery -d lottery -c "select count(*), count(*) filter (where state='active') from pg_stat_activity where datname='lottery'" | tr '|' ',')"; sleep 5; done ) > "$OUT/$LABEL-dbconn.csv" 2>/dev/null &
DBS=$!
ENVS=(); for kv in "$@"; do ENVS+=(-e "$kv"); done
docker run --rm --user 0 --name k6-$LABEL --cpuset-cpus 5 --network lotteryperf_default \
  -v "$PWD/test-scripts:/scripts:ro" -v "$PWD/env:/env:ro" -v "$PWD/$OUT:/out" "${ENVS[@]}" \
  grafana/k6:latest run --quiet --out csv=/out/$LABEL.csv --summary-export=/out/$LABEL-summary.json /scripts/journey.js > "$OUT/$LABEL.log" 2>&1
RC=$?
kill $SAMPLER $DBS 2>/dev/null
$C exec -T db psql -U lottery -d lottery --csv -c "select calls, round(total_exec_time::numeric,1) total_ms, round(mean_exec_time::numeric,2) mean_ms, round(max_exec_time::numeric,1) max_ms, rows, shared_blks_hit, shared_blks_read, left(regexp_replace(query, '\s+', ' ', 'g'), 300) query from pg_stat_statements where dbid=(select oid from pg_database where datname='lottery') order by total_exec_time desc limit 40;" > "$OUT/$LABEL-pgss.csv"
gzip -f "$OUT/$LABEL.csv"
echo "k6 exit=$RC"
