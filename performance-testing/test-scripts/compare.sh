#!/bin/bash
# Before/after for the PgBouncer change (approved 2026-12-04, test copy only). Same images, same host,
# back to back: "before" = live settings; A = bigger session pool; B = transaction pooling.
#   test-scripts/compare.sh <chunk path>
cd "$(dirname "$0")/.."
CHUNK=$1
C="docker compose -f env/compose.perf.yaml"
LOAD='[{"duration":"20s","target":10},{"duration":"100s","target":10},{"duration":"20s","target":25},{"duration":"100s","target":25},{"duration":"20s","target":50},{"duration":"100s","target":50},{"duration":"20s","target":100},{"duration":"100s","target":100},{"duration":"20s","target":200},{"duration":"100s","target":200}]'
STRESS='[{"duration":"1m","target":50},{"duration":"10m","target":600},{"duration":"10s","target":20},{"duration":"3m","target":20}]'
for cfg in before A B; do
  case $cfg in
    before) export PGB_POOL_MODE=session PGB_POOL=20 PGB_MAX_CLIENT=400 DJ_NO_SSC=false ;;
    A) export PGB_POOL_MODE=session PGB_POOL=60 PGB_MAX_CLIENT=1000 DJ_NO_SSC=false ;;
    B) export PGB_POOL_MODE=transaction PGB_POOL=20 PGB_MAX_CLIENT=1000 DJ_NO_SSC=true ;;
  esac
  echo "$(date -u +%T) config $cfg: mode=$PGB_POOL_MODE pool=$PGB_POOL max_client=$PGB_MAX_CLIENT no_ssc=$DJ_NO_SSC"
  $C up -d --force-recreate pgbouncer web worker beat > /dev/null 2>&1; sleep 45
  $C exec -T pgbouncer sh -c 'grep -E "^(pool_mode|default_pool_size|max_client_conn)" /etc/pgbouncer/pgbouncer.ini' | tr '\n' ' '; echo
  O=results/after-optimization/$cfg; mkdir -p $O
  docker run --rm --user 0 --cpuset-cpus 5 --network lotteryperf_default -v $PWD/test-scripts:/scripts:ro -v $PWD/env:/env:ro grafana/k6:latest run --quiet /scripts/concurrency-test/money.js 2>&1 | grep -oE "RESULTS .*" | head -1 > $O/race.txt
  echo "  race: $(grep -o '"pass":[a-z]*' $O/race.txt | tr '\n' ' ')"
  ./test-scripts/run.sh $O load PROFILE=load STAGES="$LOAD" THINK=1 CHUNK=$CHUNK ABORT_ERR=0.5; sleep 60
  ./test-scripts/run.sh $O stress PROFILE=stress STAGES="$STRESS" THINK=0.5 CHUNK=$CHUNK ABORT_ERR=0.9; sleep 60
done
# back to the live settings
export PGB_POOL_MODE=session PGB_POOL=20 PGB_MAX_CLIENT=400 DJ_NO_SSC=false; $C up -d --force-recreate pgbouncer web worker beat > /dev/null 2>&1
echo "$(date -u +%T) compare done"
