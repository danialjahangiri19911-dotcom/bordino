#!/bin/bash
# The approved heavy suite (owner, 2026-12-04): load ×2, stress, spike ×2 — isolated copy only.
cd "$(dirname "$0")/.."
LOAD='[{"duration":"20s","target":10},{"duration":"100s","target":10},{"duration":"20s","target":25},{"duration":"100s","target":25},{"duration":"20s","target":50},{"duration":"100s","target":50},{"duration":"20s","target":100},{"duration":"100s","target":100},{"duration":"20s","target":200},{"duration":"100s","target":200}]'
STRESS='[{"duration":"1m","target":50},{"duration":"10m","target":600},{"duration":"10s","target":20},{"duration":"3m","target":20}]'
spike() { echo "[{\"duration\":\"10s\",\"target\":20},{\"duration\":\"50s\",\"target\":20},{\"duration\":\"10s\",\"target\":$1},{\"duration\":\"60s\",\"target\":$1},{\"duration\":\"10s\",\"target\":20},{\"duration\":\"4m\",\"target\":20}]"; }
rest() { sleep 60; }
echo "$(date -u +%T) load-1";  ./test-scripts/run.sh results/load load-1 PROFILE=load STAGES="$LOAD" THINK=1 ABORT_ERR=0.05 ABORT_P95=5000; rest
echo "$(date -u +%T) load-2";  ./test-scripts/run.sh results/load load-2 PROFILE=load STAGES="$LOAD" THINK=1 ABORT_ERR=0.05 ABORT_P95=5000; rest
echo "$(date -u +%T) stress";  ./test-scripts/run.sh results/stress stress-1 PROFILE=stress STAGES="$STRESS" THINK=0.5 ABORT_ERR=0.5; rest
echo "$(date -u +%T) spike-200"; ./test-scripts/run.sh results/spike spike-200 PROFILE=spike STAGES="$(spike 200)" THINK=1; rest
echo "$(date -u +%T) spike-400"; ./test-scripts/run.sh results/spike spike-400 PROFILE=spike STAGES="$(spike 400)" THINK=1
echo "$(date -u +%T) batch done"
