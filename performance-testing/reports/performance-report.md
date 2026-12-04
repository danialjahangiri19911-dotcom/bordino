# Bordino lottery: performance report

**Stage: baseline.** Sections 6–9 and 19 are pending your approval.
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

## 6. Load testing: pending approval (plan in `test-plan.md`)
## 7. Stress testing: pending approval
## 8. Spike testing: pending approval
## 9. Soak testing: pending approval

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
- **High:** B1 per-request DB connection; B2 one request at a time per worker.
- **Medium:** B3 profile twice; B4 missions queries; B5 settings re-reads; B6 main-thread work.
- **Low/Medium:** B7 first-visit LCP.

## 16. Pass/fail assessment (provisional thresholds)
13 of 18 checks pass. The failures are:
- API p95 with 10 players (332 ms);
- 5 endpoints over 300 ms;
- mobile LCP (7 of 8 pages);
- mobile TBT (5 of 8);
- Spy INP (328 ms).

The full table is in the dashboard and in `../dashboard/data.json`.

## 17. Capacity planning
See `capacity-planning.md`. Measured: an API ceiling of ~70 req/s for the cheapest endpoint, and 10 continuous players already at p95 332 ms. Production traffic is about 56 API calls an hour.

## 18. Optimization recommendations
See `optimization-roadmap.md`. Proposed first batch: O7 (production timing) + O1 (cheaper internal authentication) + O5 (profile/missions queries).

## 19. Before/after comparison: after approved changes

## 20. Final verdict (preliminary)
**Stable and correct, but not yet scalable for bursts.**
- **Stable and correct:**
  - 0 errors in every run;
  - money rules hold under simultaneous requests;
  - the database is barely used;
  - production traffic today is tiny compared with capacity.
- **The limit:** a fixed ~18 ms connection cost per request, plus one request at a time per worker. Throughput stops near 70 req/s on 4 cores while the CPUs are still half idle.
- **Pages:** fast on repeat visits and on desktop; first visits on slow mobile networks are slow.

The load, stress, spike and soak tests will turn the estimates here into measured limits.
