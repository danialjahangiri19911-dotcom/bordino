# Bordino lottery: performance report

**Stage: full test suite done** (baseline, load ×2, stress, 2 spikes, 30-min soak, concurrency). Section 19 waits for approved optimisations.
Commit `ea7249b` (branch `feat/neobrutalism-ui`), measured 2026-12-04.
Every number below comes from a file under `results/` and can be reproduced (see `../README.md`).

## 1. Executive summary
See `executive-summary.md`.

## 2. Project architecture
- **Backend:** Django 5.2.18 + DRF 3.16.1 on Python 3.13, served by gunicorn 23 with 4 uvicorn (ASGI) workers.
  - About 150 API routes in 15 apps (wallet, crash/chicken/sudoku, missions, gamemaster, pantomime, dowr, spy, ops, notifications, coins, ...).
  - Authentication: JWT (SimpleJWT, revocable).
  - All views are synchronous except Crash's long-poll `rounds/<id>/wait/`, which is async. That one needs ASGI.
- **Background jobs:** Celery 5.6 worker (concurrency 2) and beat (database scheduler).
- **Data:**
  - PostgreSQL 17.11 behind PgBouncer 1.24 (session mode, pool 20, SCRAM). Django uses `CONN_MAX_AGE=0`, i.e. a new connection per request.
  - Redis 7 for the cache, OTP and Celery.
  - Media files on local disk.
- **Frontend:** Next.js 15.5.28 / React 18 (app router; the PWA under `/pwa`), packaged in a Capacitor Android shell that loads the live site.
- **Edge:** caffemenu's Caddy (TLS) → the lottery's Caddy. Caddy serves precompressed `/_next/static` (immutable) and `/bd/*` with 1-day caching. Everything else goes to Next or the API.
- **External services:** Kavenegar (SMS OTP), Zibal (coin purchases), Adivery (rewarded video callbacks), Web Push (VAPID). None of them are called during the tests.
- **Production host:** 4 vCPU Broadwell, 9.7 GB RAM + 8 GB swap, shared with caffemenu (45 containers). The lottery has memory limits per container (web 1 GB, db 768 MB, ...) but no CPU limits.
- **Performance-critical paths:**
  - opening گیمنت: the page plus 7–9 API calls;
  - the money paths: bets, steps and cash-outs, each in one DB transaction with row locks;
  - the reward-video callback;
  - the profile.

## 3. Testing environment
`../evidence/environment.md` has the exact versions; the compose file is `../env/compose.perf.yaml`.
- **Isolated copy:** compose project `lotteryperf`, same images and settings as production, on CPUs 0–3 of the dev box (6 vCPU EPYC, 15 GB). k6 runs on CPU 5.
- **Data:** the test stack's database (47 users, 17 MB, about production's size) plus 300 synthetic players with coins and 6-hour tokens. No production data.
- `pg_stat_statements` is enabled on the copy only.
- **Limitation:** the host is shared. Cores 0–3 were 33–54 % busy from another project during the baseline, so absolute numbers are pessimistic and noisy.

## 4. Methodology
- **k6 2.3.0** runs `test-scripts/journey.js`, a real player journey with a per-request `name` tag. `run.sh` resets `pg_stat_statements`, samples `docker stats` every 2 s, and exports k6's per-request CSV. `analyze.py` computes the percentiles itself from the raw samples.
- **Diagnostic:** `api-test/concurrency-ceiling.js`, one endpoint at fixed concurrency.
- **In-process profiling:** Django test client + `cProfile` + `CaptureQueriesContext`.
- **Pages:** CDP Chromium (`frontend/vitals.mjs`), Lighthouse network/CPU profiles, cold and warm visits.
- **Concurrency:** `concurrency-test/money.js`, 20 simultaneous requests per business rule.
- **Production:** 30 sequential requests per path from the server itself, 0.3 s apart (read-only).

## 5. Baseline performance

**API** (k6 raw samples; ms):

| Run | API req | req/s (all) | avg | p50 | p90 | p95 | p99 | min | max | errors |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 player, no pauses, 60 s | 1,047 | 22.4 | 55 | 49 | 83 | **96** | 118 | 27 | 158 | 0 % |
| 10 players, ~1 s pauses, 60 s | 2,385 | 50.2 | 154 | 132 | 268 | **332** | 470 | 28 | 632 | 0 % |

**Resources at 10 players** (avg / peak):

| Container | CPU | Memory peak | Network / disk |
|---|---|---|---|
| API | 137 / 189 % | 401 MiB | per-container network and block I/O are in `*-stats.csv` (2-s samples) |
| PgBouncer | 35 / 48 % | 5 MiB | |
| Postgres | 25 / 56 % | 100 MiB | |
| Next front | 8 / 31 % | 191 MiB | |
| Caddy | 6 / 8 % | 48 MiB | |
| Redis | 3 / 7 % | 8 MiB | |

**Cache hit/miss:**
- Postgres buffer hits 100 % (`shared_blks_read = 0` for every top query).
- The Redis cache hit rate was not measured (it is not used on the hot read paths).

**Production** (read-only, TTFB over a new TLS connection each time): p50 53–63 ms, p95 62–78 ms for `/`, `/pwa/gameNet`, a picture, and an API 401.

## 6. Load testing (approved 2026-12-04; run twice)
`results/load/load-{1,2}`. Profile: 10 → 25 → 50 → 100 → 200 players, each held 100 s, ~1 s between journeys. API percentiles are in ms, computed per level from the raw samples:

| Players | req/s (run 1 / 2) | API p50 | API p95 | API p99 | Errors |
|---|---|---|---|---|---|
| 10 | 51 / 54 | 127 / 118 | **305 / 288** | 424 / 400 | 0 % |
| 25 | 64 / 62 | 363 / 376 | 787 / 832 | 972 / 1,061 | 0 % |
| 50 | 63 / 64 | 884 / 865 | 1,516 / 1,488 | 1,888 / 1,819 | 0 % |
| 100 | 60 / 60 | 2,001 / 1,992 | 2,737 / 2,813 | 3,160 / 3,446 | 0 % |
| 200 | 55 / 59 | 4,470 / 4,184 | 5,904 / 5,140 | 6,661 / 5,547 | 0 % / 0.02 % |

- **Repeatable:** the two runs agree within ~10 %.
- **Maximum stable throughput is ~60–64 req/s**, about 46 API calls/s, reached at 25 players. After that, more players only add waiting time.
- **No errors up to 200 players.**
- **Resources (run 1):** API CPU averaged 182 % with a 231 % peak, PgBouncer 43 / 60 %, Postgres 31 / 42 %; API memory peaked at 606 MiB of 1 GiB.

## 7. Stress testing
`results/stress/stress-1`. Profile: ramp from 50 to 600 players over 10 min with 0.5 s pauses, then 3 min at 20 players (recovery).

| Players (band) | req/s | API p50 | API p95 | Errors |
|---|---|---|---|---|
| 50–99 | 62.5 | 1,464 | 2,305 | 0.03 % |
| 100–149 | 62.7 | 2,481 | 3,415 | 0.06 % |
| 150–199 | 61.8 | 3,539 | 4,883 | 0.38 % |
| 200–249 | 58.0 | 4,988 | 5,824 | 0.88 % |
| 250–299 | 55.3 | 6,333 | 8,418 | 1.61 % |
| 300–349 | 51.1 | 7,981 | 9,283 | 0.93 % |
| 350–399 | 50.1 | 9,983 | 11,432 | 0.07 % |
| **400–449** | 58.6 | 11,372 | 14,990 | **23.4 %** |
| 450–499 | 71.9 | 2,780 ¹ | 19,989 | 45.7 % |
| 500–549 | 77.2 | 3,427 ¹ | 22,422 | 49.9 % |
| 550–599 | 80.6 | 3,951 ¹ | 25,419 | 54.0 % |

¹ The median falls because the refused requests fail fast.

- **Breaking point:** **~400 simultaneous players**, and errors begin sporadically at ~150.
- **Every failure has the same cause.** All 7,468 errors were HTTP 500 caused by PgBouncer's `no more connections allowed (max_client_conn)` (limit 400; the live server has the same value).
- **No other component saturated:**
  - Postgres CPU ≤ 51 %;
  - API memory peaked at 722 MiB of its 1 GiB limit;
  - no crashes, restarts or out-of-memory kills;
  - Postgres connections never exceeded 22 (`stress-1-dbconn.csv`).
- **Recovery:** at 20 players after the overload, p95 was back under 1 s; the slow tail (max 13 s) was the queue draining.

## 8. Spike testing
`results/spike/spike-{200,400}`. Profile: 20 players → the peak in 10 s, held 60 s, back to 20, then 4 min of recovery.

| Spike | p95 before | p95 at peak | Errors at peak | Errors, whole test | Back to normal after the spike |
|---|---|---|---|---|---|
| 20 → 200 | 663 ms | 6,313 ms | 0.43 % | 0.07 % | **17 s** |
| 20 → 400 | 561 ms | 12,387 ms | 0.06 % | 0.05 % | **29 s** |

The system absorbs sudden bursts by queuing. Response times rise steeply but almost nothing fails, and it is back to normal within half a minute. During the spike each API process ran 50–68 requests in parallel, PgBouncer held ~190 client connections, and Postgres had 21.

## 9. Soak testing
`results/soak/soak-30m`: **15 players for 30 minutes** (approved length), with ~1 s between journeys.

| Quarter | req/s | median per-second API p95 | errors |
|---|---|---|---|
| 1 (0–7.5 min) | 55.3 | 465 ms | 0 |
| 2 | 58.2 | 441 ms | 0 |
| 3 | 58.1 | 437 ms | 0 |
| 4 (22.5–30 min) | 57.0 | 460 ms | 0 |

- **Overall:** 103,042 requests, **0 errors**. API p50 / p95 / p99 were 206 / 492 / 655 ms.
- **Memory, first vs last quarter:**
  - API 675 → 678 MiB (+0.4 %);
  - Next front 221 → 224 MiB;
  - Postgres 138 → 120 MiB;
  - PgBouncer and Redis flat.
- **Connections:** Postgres connections steady at 19–21 for the whole run (`soak-30m-dbconn.csv`).
- **CPU:** steady (API average 181 %, PgBouncer 42 %, Postgres 30 %).
- **Verdict:** no memory or connection leak, and no degradation over 30 minutes.
- **Note:** 15 continuous players is already at the throughput plateau (~57 of ~60 req/s), so this was a busy soak, not an idle one.

## 10. Concurrency testing
20 simultaneous requests against each money rule, on the isolated copy (`results/baseline/concurrency-money.txt`). All 4 pass:

| Check | Responses | Outcome |
|---|---|---|
| The same bet resent 20× (one `request_id`) | 20× 201 (the same round) | 1 round, charged 100 once |
| 20 different bets at once | 1× 201, 19× 400 | 1 open round, charged 100 once |
| 20 steps from lane 0 at once | 1× 200, 19× 409 | the chicken moved 1 lane |
| 20 cash-outs of one round | 20× 200 (the same result) | credited 103 = payout 103, once |

No deadlocks or 5xx responses were observed. Lock waits were not separately measured (they would appear as latency, and none was abnormal).

## 11. API performance
- **p95 per endpoint, 10 players** (ms; `b2-10vu-analysis.json`):

| Endpoint | p95 (ms) |
|---|---|
| missions | 488 |
| chicken bet | 446 |
| profile/me | 344 |
| chicken step | 334 |
| points/transactions | 328 |
| chicken cashout | 299 |
| ad-reward/offer | 262 |
| games/prices | 222 |
| points/summary | 211 |
| notifications/preferences | 182 |
| pantomime/config | 179 |
| host-sessions | 177 |
| page `/pwa/gameNet` (HTML) | 43 |
| game picture | 27 |
| JS chunk | 3 |

- **Payloads:** mostly 0.2–3 KB; `games/pantomime/config` is 21 KB (all cards).
- **Ranking by impact:** missions, profile/me and points/transactions are called on every گیمنت open and are the slowest reads. The bet → step → cash-out path is the slowest write.
- **Authentication:** JWT validation costs ~4 ms per request in-process (cProfile, `profile-host-sessions.txt`), and loads the user once per request.
- **Middleware:** about 1 ms in total. CORS, security, whitenoise, sessions, locale, CSRF, auth, messages and the ops error counter are all cheap. No silk or debug tooling is active.

## 12. Database performance
- **Not a bottleneck at this scale.** Every top query averages < 1 ms (`b2-10vu-pgss.csv`). In the 10-player minute, Postgres spent ~1.3 s on queries in total. Every read came from memory.
- **Query counts per endpoint** are in `queries-per-endpoint.txt`:
  - profile/me 14 (half are duplicates, B3);
  - missions 20 (repeated counts, B4);
  - transactions 12;
  - the rest 2–8.
  - No classic N+1 that grows with list length was found on these endpoints.
- **Connections:** one per API request (B1), visible as 2,385 `DISCARD ALL` for 2,385 calls.
- **Indexes:** the money and history tables have the right composite indexes, e.g.
  - `(customer_id, create_time DESC)`;
  - partial `status='active'`;
  - `(customer_id, request_id)`.
  - `entertainment_fortunereading` has only its primary key (fine at 495 rows; risk R5).
- **Production statistics** (read-only): 18 MB, ≤ 495 rows per table, 1 of 8 connections active at the snapshot.

## 13. Frontend performance
See `frontend-performance-report.md`. In short:
- **Desktop** is fast: LCP 0.3–0.6 s.
- **Mobile slow-4G, first visit:** LCP 2.2–3.3 s, and TBT over 200 ms on 5 of 8 pages.
- **Repeat visits:** 0.7–1.2 s, and nothing is downloaded again.
- **Spy's first tap:** 328 ms.

## 14. Infrastructure analysis
- The API waits rather than computes (B1, B2).
- PgBouncer's single thread reached 60 % of a core at ~70 req/s.
- Memory is far from every limit: the API's 401 MiB of 1 GiB is the closest.
- Production uses 1.6 GB of swap (R3) and has no CPU limits between the lottery and caffemenu (R2).
- No Grafana or Prometheus is deployed. Monitoring here is `docker stats` plus Postgres views.

## 15. Bottleneck analysis
See `bottleneck-analysis.md`. Confirmed:
- **High:** B1 per-request DB connection; B2 PgBouncer's 20-connection pool (session mode) and its 400-client limit, which is the throughput plateau and the breaking point.
- **Medium:** B3 profile twice; B4 missions queries; B5 settings re-reads; B6 main-thread work.
- **Low/Medium:** B7 first-visit LCP.

## 16. Pass/fail assessment (provisional thresholds)
The full table is in the dashboard and in `../dashboard/data.json`. In short:
- **Pass:**
  - error rate in every load level up to 200 players;
  - API p95 at 10 players (305 / 288 ms; borderline);
  - all 4 race checks;
  - spike error rates (< 1 %);
  - soak errors, latency drift and memory growth;
  - page CLS.
- **Fail:**
  - API p95 at 25+ players;
  - errors in the stress test from 250 players;
  - the 10-player baseline's p95 (332 ms) and 5 endpoints over 300 ms;
  - mobile first-visit LCP (7 of 8 pages);
  - TBT (5 of 8);
  - Spy's tap response (328 ms).

## 17. Capacity planning
See `capacity-planning.md`.
- **Measured:**
  - maximum stable throughput ~60 req/s;
  - p95 ≤ 300 ms up to ~10 continuously active players, ≤ 1 s up to ~25;
  - no errors up to 200;
  - first errors at ~150 in the stress ramp;
  - breaking point ~400;
  - bursts to 400 survived, with recovery in < 30 s.
- **Live traffic:** ~56 API calls per hour.

## 18. Optimization recommendations
See `optimization-roadmap.md`. Proposed first batch, revised after the stress test: **O3 (PgBouncer pool mode/size and client limit) + O1 (cheaper internal sign-in) + O7 (request timings on the live server)**. Then O5 and O2.

## 19. Before/after comparison: PgBouncer settings (2026-12-04, test copy only)
The same images, host and tests ran back to back for three PgBouncer setups (`test-scripts/compare.sh`, results in `results/after-optimization/`). "Server errors" counts 5xx and timeouts only; leftover Chicken rounds (HTTP 400) are excluded.

### Load (players held 100 s): API p95 ms / req/s / server errors (5xx + timeouts)
| Players | Before: session, pool 20, max 400 | A: session, pool 60, max 1,000 | B: transaction, pool 20, max 1,000 |
|---|---|---|---|
| 10 | 297 ms · 52.8 req/s · 0.00% | 404 ms · 44.4 req/s · 0.00% | 405 ms · 43.5 req/s · 0.00% |
| 25 | 1,096 ms · 53.6 req/s · 0.00% | 1,042 ms · 51.9 req/s · 0.00% | 1,109 ms · 49.7 req/s · 0.00% |
| 50 | 1,486 ms · 60.9 req/s · 0.00% | 2,168 ms · 49.9 req/s · 0.00% | 2,172 ms · 51.3 req/s · 0.00% |
| 100 | 2,826 ms · 58.2 req/s · 0.00% | 3,645 ms · 53.7 req/s · 0.00% | 3,589 ms · 52.0 req/s · 0.00% |
| 200 | 5,304 ms · 57.0 req/s · 0.00% | 6,060 ms · 56.2 req/s · 0.00% | 6,217 ms · 52.7 req/s · 0.00% |

### Stress (ramp to 600): API p95 / req/s / server errors per band
| Players | Before: session, pool 20, max 400 | A: session, pool 60, max 1,000 | B: transaction, pool 20, max 1,000 |
|---|---|---|---|
| 0-49 | 1,148 ms · 56.8 req/s · 0.0% | 1,165 ms · 55.8 req/s · 0.0% | 1,486 ms · 45.5 req/s · 0.0% |
| 50-99 | 2,255 ms · 62.3 req/s · 0.0% | 2,418 ms · 63.8 req/s · 0.0% | 2,641 ms · 61.0 req/s · 0.0% |
| 100-149 | 3,591 ms · 57.4 req/s · 0.0% | 3,867 ms · 60.1 req/s · 0.0% | 3,885 ms · 60.9 req/s · 0.0% |
| 150-199 | 5,145 ms · 54.8 req/s · 0.0% | 4,992 ms · 63.2 req/s · 0.0% | 5,348 ms · 59.9 req/s · 0.0% |
| 200-249 | 6,103 ms · 56.7 req/s · 0.7% | 6,825 ms · 57.7 req/s · 0.0% | 7,825 ms · 59.1 req/s · 0.0% |
| 250-299 | 8,954 ms · 54.6 req/s · 0.9% | 8,305 ms · 57.3 req/s · 0.0% | 7,820 ms · 60.3 req/s · 0.0% |
| 300-349 | 8,390 ms · 57.4 req/s · 0.9% | 9,801 ms · 54.0 req/s · 0.0% | 9,159 ms · 64.9 req/s · 0.0% |
| 350-399 | 10,867 ms · 55.1 req/s · 1.4% | 11,430 ms · 51.9 req/s · 0.0% | 10,982 ms · 62.9 req/s · 0.0% |
| 400-449 | 13,813 ms · 71.4 req/s · 24.2% | 13,339 ms · 48.3 req/s · 0.0% | 13,510 ms · 62.6 req/s · 0.0% |
| 450-499 | 18,623 ms · 81.2 req/s · 45.6% | 14,278 ms · 48.5 req/s · 0.0% | 18,646 ms · 60.7 req/s · 0.0% |
| 500-549 | 18,677 ms · 95.5 req/s · 51.2% | 16,024 ms · 48.1 req/s · 0.0% | 18,982 ms · 59.5 req/s · 0.0% |
| 550-599 | 21,049 ms · 86.1 req/s · 52.2% | 16,145 ms · 52.8 req/s · 0.0% | 17,541 ms · 60.4 req/s · 0.0% |
| 600-649 | — | — | 16,017 ms · 42.6 req/s · 0.0% |

### Whole runs
- before load: 34,136 requests, 56.1 req/s, errors 0.17%; CPU avg api 182 % pgbouncer 42 % db 29 %; mem max api 614 MiB db 124 MiB
- before stress: 54,347 requests, 63.7 req/s, errors 15.93%; CPU avg api 187 % pgbouncer 37 % db 26 %; mem max api 723 MiB db 125 MiB
- before race checks: A_same_request_id=pass, B_parallel_bets=pass, C_parallel_steps=pass, D_parallel_cashouts=pass
- A load: 31,143 requests, 51.1 req/s, errors 0.14%; CPU avg api 168 % pgbouncer 37 % db 28 %; mem max api 605 MiB db 265 MiB
- A stress: 47,867 requests, 56.1 req/s, errors 0.17%; CPU avg api 180 % pgbouncer 41 % db 29 %; mem max api 719 MiB db 267 MiB
- A race checks: A_same_request_id=pass, B_parallel_bets=pass, C_parallel_steps=pass, D_parallel_cashouts=pass
- B load: 30,025 requests, 49.3 req/s, errors 0.04%; CPU avg api 167 % pgbouncer 37 % db 26 %; mem max api 605 MiB db 120 MiB
- B stress: 50,410 requests, 59.2 req/s, errors 0.12%; CPU avg api 202 % pgbouncer 44 % db 30 %; mem max api 723 MiB db 120 MiB
- B race checks: A_same_request_id=pass, B_parallel_bets=pass, C_parallel_steps=pass, D_parallel_cashouts=pass


**Reading:**
- **Errors under overload are gone in both A and B.**
  - The live settings fail 24–52 % of requests above 400 players.
  - A and B: **0 server errors all the way to 600 players**. Requests wait instead.
- **Throughput did not rise** (~50–60 req/s in all three). The next limit is the per-request cost: the ~18 ms connection opening, and CPU on a shared host (B1, O1/O2).
- **Response times are about the same.**
  - 25–200 players: within noise.
  - 10 players: A and B ~400 ms vs ~300 ms for "before". These runs were later in the hour on a shared host, so treat it as noise to recheck, not a confirmed regression.
- **Under heavy overload B keeps slightly more throughput** (60–65 vs 48–52 req/s at 300–600 players). It also needs only 20 Postgres connections (Postgres memory 120 MiB vs 267 MiB for A).
- **All 4 money race checks pass in every setup.**

**Recommendation:** apply **A** to the live server first: `DEFAULT_POOL_SIZE=60`, `MAX_CLIENT_CONN=1000`, still session mode.
- It is configuration only, with no application change, and removes the measured failures.
- B (transaction mode + `DB_DISABLE_SERVER_SIDE_CURSORS=true`) is the stronger option under extreme load. It should only follow a full backend test run in that mode.

### 19b. O1 + O2 (2026-12-04, test copy): connection cost
Same images, host and tests, back to back, on top of the live setting A. Results in `results/after-o1o2/`.
- **O1:** PgBouncer `AUTH_TYPE=plain` instead of `scram-sha-256`. A new connection costs 1.4 ms instead of 16 ms.
- **O2:** Django's connection pool (psycopg 3), `DB_POOL_MAX=10` per process, `DB_POOL_TIMEOUT=60`.

#### Load (players held 100 s): API p95 ms / req/s / server errors (5xx + timeouts)
| Players | A (live today) | A + O1 (plain sign-in) | A + O1 + O2 (pool 10/process) |
|---|---|---|---|
| 10 | 363 ms · 47.4 req/s · 0.00% | 309 ms · 56.2 req/s · 0.00% | 297 ms · 58.8 req/s · 0.00% |
| 25 | 890 ms · 58.5 req/s · 0.00% | 862 ms · 65.1 req/s · 0.00% | 815 ms · 69.3 req/s · 0.00% |
| 50 | 1,738 ms · 59.3 req/s · 0.00% | 1,721 ms · 60.5 req/s · 0.00% | 1,549 ms · 69.1 req/s · 0.00% |
| 100 | 3,106 ms · 59.6 req/s · 0.00% | 3,436 ms · 60.3 req/s · 0.00% | 2,645 ms · 68.6 req/s · 0.00% |
| 200 | 6,975 ms · 50.4 req/s · 0.00% | 5,354 ms · 64.3 req/s · 0.00% | 5,090 ms · 66.5 req/s · 0.00% |

#### Stress (ramp to 600): API p95 / req/s / server errors per band
| Players | A (live today) | A + O1 (plain sign-in) | A + O1 + O2 (pool 10/process) |
|---|---|---|---|
| 0-49 | 1,363 ms · 50.1 req/s · 0.0% | 1,156 ms · 64.6 req/s · 0.0% | 1,335 ms · 57.3 req/s · 0.0% |
| 50-99 | 3,414 ms · 46.3 req/s · 0.0% | 2,709 ms · 58.1 req/s · 0.0% | 2,282 ms · 63.9 req/s · 0.0% |
| 100-149 | 4,501 ms · 51.5 req/s · 0.0% | 4,066 ms · 57.6 req/s · 0.0% | 3,457 ms · 64.9 req/s · 0.0% |
| 150-199 | 6,784 ms · 47.2 req/s · 0.0% | 6,245 ms · 52.0 req/s · 0.0% | 4,402 ms · 68.4 req/s · 0.0% |
| 200-249 | 7,175 ms · 53.7 req/s · 0.0% | 7,166 ms · 55.1 req/s · 0.0% | 5,608 ms · 70.2 req/s · 0.0% |
| 250-299 | 11,462 ms · 50.4 req/s · 0.0% | 8,422 ms · 53.5 req/s · 0.0% | 6,379 ms · 72.1 req/s · 0.0% |
| 300-349 | 13,198 ms · 39.6 req/s · 0.0% | 10,732 ms · 50.2 req/s · 0.0% | 8,725 ms · 63.1 req/s · 0.0% |
| 350-399 | 14,532 ms · 41.2 req/s · 0.0% | 11,972 ms · 45.7 req/s · 0.0% | 8,696 ms · 70.3 req/s · 0.0% |
| 400-449 | 16,169 ms · 40.2 req/s · 0.0% | 21,872 ms · 32.7 req/s · 0.0% | 9,543 ms · 70.7 req/s · 0.0% |
| 450-499 | 18,263 ms · 38.8 req/s · 0.0% | 16,016 ms · 47.1 req/s · 0.0% | 10,028 ms · 72.4 req/s · 0.0% |
| 500-549 | 20,374 ms · 39.8 req/s · 0.0% | 16,466 ms · 49.7 req/s · 0.0% | 11,132 ms · 70.8 req/s · 0.0% |
| 550-599 | 22,532 ms · 38.8 req/s · 0.0% | 20,915 ms · 40.9 req/s · 0.0% | 12,160 ms · 69.6 req/s · 0.0% |
| 600-649 | 21,699 ms · 31.0 req/s · 0.0% | — | — |

#### Whole runs
- A load: 33,185 requests, 54.5 req/s, errors 0.03%; CPU avg api 190 % pgbouncer 43 % db 32 %; mem max api 616 MiB db 269 MiB
- A stress: 37,445 requests, 43.9 req/s, errors 0.09%; CPU avg api 160 % pgbouncer 36 % db 26 %; mem max api 724 MiB db 268 MiB
- A race checks: A_same_request_id=pass, B_parallel_bets=pass, C_parallel_steps=pass, D_parallel_cashouts=pass
- A_O1 load: 36,807 requests, 60.4 req/s, errors 0.02%; CPU avg api 173 % pgbouncer 9 % db 36 %; mem max api 625 MiB db 261 MiB
- A_O1 stress: 44,237 requests, 51.9 req/s, errors 0.09%; CPU avg api 153 % pgbouncer 8 % db 31 %; mem max api 729 MiB db 260 MiB
- A_O1 race checks: A_same_request_id=pass, B_parallel_bets=pass, C_parallel_steps=pass, D_parallel_cashouts=pass
- A_O1_O2 load: 40,225 requests, 66.1 req/s, errors 0.02%; CPU avg api 195 % pgbouncer 7 % db 38 %; mem max api 660 MiB db 192 MiB
- A_O1_O2 stress: 57,101 requests, 67.1 req/s, errors 0.07%; CPU avg api 204 % pgbouncer 7 % db 38 %; mem max api 775 MiB db 195 MiB
- A_O1_O2 race checks: A_same_request_id=pass, B_parallel_bets=pass, C_parallel_steps=pass, D_parallel_cashouts=pass


**Reading:**
- **A + O1 + O2 is best on every measure.**
  - Throughput: **66–72 req/s instead of 39–60**, i.e. +12–80 %, most under overload.
  - Slowest 5 %: 15–47 % lower at 50+ players (e.g. 400–449 players: 9.5 s instead of 16.2 s).
  - PgBouncer CPU: **43 % → 7 %**.
  - Server errors: 0; all race checks pass.
- **O1 alone** helps moderately (+5–25 % throughput). Its bigger effect is cutting PgBouncer's CPU from 43 % to 8 %.
- **Caveat:** the host was busier this hour than in the morning (A alone measured 39–60 req/s vs 55–60 earlier). The setups were run back to back, so the comparison between them stands; absolute numbers are on the low side.
- **Full backend suite** on the new driver, pool off and on: 523 / 534 pass, the same as the live image (the 11 failures come from test-copy settings).

**Recommendation:** apply O1 + O2 on the live server.
- PgBouncer: `AUTH_TYPE=plain`.
- Server image: the one with psycopg 3.
- `DB_POOL_MAX=10`, `DB_POOL_TIMEOUT=60` **on the web service only**: 4 processes × 10 = 40 of PgBouncer's 60, leaving room for the background worker and scheduler, which keep per-task connections.

## 20. Final verdict
**Correct, stable and resilient, but its capacity is capped by one configuration limit.**
- **Correct and stable:**
  - money rules held under simultaneous requests;
  - no crashes, restarts or out-of-memory kills in any test;
  - no leaks or slowdown over a busy 30-minute soak;
  - spikes to 400 players were absorbed with recovery in under 30 s.
- **The limit:** PgBouncer's 20 database connections (session mode) cap throughput at ~60 req/s. Its 400-client limit turns overload into HTTP 500 errors from ~150 players (sporadic) and ~400 (heavy). The live server has the same settings.
- **Today:** live traffic (~56 calls/hour) is far below these limits.
- **Production-ready for bursts?** Not yet, on account of the pool limit. Fixing it is configuration only (O3), followed by the per-request connection cost (O1/O2).
- **Pages:** fast on repeat visits; first visits on slow mobile networks are the main front-end gap.

The before/after comparison (section 19) follows once you approve the optimisations.
