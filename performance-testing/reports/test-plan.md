# Performance test plan (Step 4) — for approval

Status: **baseline done; everything below the line "Needs approval" has NOT been run.**
All thresholds are **provisional** (no SLA/SLO exists in the project); the owner should confirm or change them.

## Where tests run

| Environment | Use | Why |
|---|---|---|
| **Isolated copy on the dev box** (`env/compose.perf.yaml`, project `lotteryperf`) | everything with load | Same images (commit ea7249b), same compose settings as production (4 uvicorn workers, PgBouncer session pool 20, Postgres 17.11, Redis 7, Caddy with the production Caddyfile, same memory limits). Test data only (47 test-stack users + 300 synthetic players). No SMS, no payments, dummy secrets. |
| Production (194.60.230.57) | read-only, sequential checks only | No load, stress, spike or soak against production. |

Known limits of the test host (stated in every result):
- The 4 test cores (CPUs 0–3) are pinned but **not exclusive**: another project's dev API was using 33–54 % of each core during the baseline. Absolute capacity numbers are therefore **pessimistic and noisy**. Each key level is to be run twice and reported as a range.
- Production's CPUs are a different model (Intel Broadwell vs AMD EPYC 2.0 GHz), and production shares its 4 vCPU with caffemenu (45 containers). Dev → prod capacity is an **estimate**, never a measurement.
- k6 runs on CPU 5, outside the system under test.

## Workload model

`test-scripts/journey.js`: one player opening گیمنت as the app does.
- The page `/pwa/gameNet`, one JS chunk, and one game picture.
- 9 API calls: profile/me, points summary, game prices, missions, ad offer, notification prefs, host session, Pantomime config, points transactions.
- In 30 % of journeys, one Chicken round (bet → step → cash-out), which is the money path.
- About 1 s between journeys (0.5–1.5 s random).

What production really sees (read-only, from the API access log): **787 API calls in 14 h** (2026-12-03 19:16 → 2026-12-04 09:18 UTC), about 56 per hour. The busiest calls are the points summary, chicken config, ad offer, missions, gm profile, charge and prices. The access log has no timestamps or durations, so production's peak minute and latency are not measurable yet (see optimisation O7).

## Provisional thresholds

| Metric | Threshold | Basis |
|---|---|---|
| API p95 / p99 | ≤ 300 ms / ≤ 800 ms | a mobile game should answer a tap well under half a second at the server |
| Error rate | < 0.1 % (load), < 1 % (stress until the breaking point is defined) | |
| API CPU | ≤ 70 % of its 4 cores (280 %) at the "safe capacity" level | headroom for spikes |
| Memory | no growth trend over the soak (> 10 % / hour = fail) | leak detection |
| Pages (mobile, slow 4G, first visit) | LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms, INP ≤ 200 ms | Google's "good" Core Web Vitals |
| Money rules | 0 violations | one charge, one payout, one open round, one step per request |

---
## Needs approval (Step 7)

| # | Test | Profile | Duration | Stops early if |
|---|---|---|---|---|
| L | **Load** | ramp 10 → 25 → 50 → 100 → 200 players, 2 min per level, 1 s think | ~12 min, run twice | error rate > 5 % or p95 > 5 s |
| S | **Stress** | ramp 50 → 600 players over 10 min with 0.5 s think, then 3 min at 0 (recovery) | ~13 min | the same, after recording the breaking point |
| P | **Spike** | 20 players → 200 in 10 s, 1 min hold, back to 20 for 4 min (recovery); then the same to 400 | ~12 min | — |
| K | **Soak** | 40 players (≈ the safe level, to be set from L), constant | **30 min** (60 min if you prefer) | memory > 90 % of a limit |
| C | Concurrency | already run (20 simultaneous requests ×4 money rules): all pass | — | — |

While they run, the following are recorded:
- container CPU and memory every 2 s;
- PostgreSQL `pg_stat_statements`;
- PgBouncer pool stats;
- the API's open connections.

Total: about **1 hour of heavy CPU on dev-box cores 0–3**. This slows the other dev projects on the box (the rewards/AD dev stack is the busiest) while it runs. A quiet hour is better if you have one.

Tools: k6 2.3.0 (already present, no install), the existing CDP Chromium for pages, `docker stats` and Postgres views for monitoring. Grafana/Prometheus are not installed, and I propose not adding them for this. Raw CSVs and the HTML dashboard cover the same ground.
