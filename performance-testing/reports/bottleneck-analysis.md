# Bottleneck analysis (baseline stage)

Everything here was measured on the isolated copy at commit ea7249b (see `../evidence/environment.md`).

Two labels are used:
- **Confirmed** means a measurement shows it.
- **Risk** means the code or configuration suggests it, but no test has shown an effect yet.

Severity is based on measured impact today.

---

## B1 · A new database connection for every API request — **High, confirmed**

1. **Component:** API (Django, `CONN_MAX_AGE=0`) → PgBouncer (session mode, SCRAM-SHA-256 client authentication).
2. **Evidence:**
   - Opening a connection through PgBouncer takes **18.2 ms median, 29.5 ms max** (20 samples, `results/baseline/profile-host-sessions.txt`).
   - The cheapest endpoint, `wallet/host-sessions/dowr`, takes 9 ms in-process with an open connection but **34 ms** over HTTP with one request at a time (`concurrency-ceiling.txt`).
   - `DISCARD ALL` ran **2,385 times for 2,385 API calls** in the 10-player minute, i.e. one connection per request (`b2-10vu-pgss.csv`).
   - PgBouncer used **25 % of a core at 28 req/s and 60 % at 69 req/s**. It is single-threaded, so it would saturate near ~115 connections/s.
3. **Root cause:**
   - Each request opens and closes its own connection.
   - The SCRAM password exchange (4,096 PBKDF2 rounds) costs CPU on both the API side (libpq) and the PgBouncer side.
   - Persistent connections were turned off deliberately, because under ASGI they leaked (note of 2026-11-06).
4. **Reproduce:** `docker compose -f env/compose.perf.yaml exec web python manage.py shell` → `connection.close(); connection.ensure_connection()` timed in a loop; or `test-scripts/api-test/concurrency-ceiling.js` with CONC=1.
5. **Impact:** about 18–25 ms added to every API call, plus about half of the API's CPU per request at low concurrency. It is the largest fixed cost on 11 of the 12 measured endpoints.
6. **Recommended solution:** see roadmap O1 (cheaper authentication on the internal hop, configuration only) and O2 (a real connection pool in Django).
7. **Expected improvement (estimate):** −15 to −25 ms per API call, and lower API and PgBouncer CPU. The cheapest endpoint should approach its 9 ms in-process time.
8. **Verify:** rerun `concurrency-ceiling.js` and baseline b1/b2, then compare p50 and CPU.

## B2 · Each API worker effectively runs one request at a time — **High, confirmed**

1. **Component:** gunicorn + uvicorn worker (ASGI), 4 workers; all views except Crash's wait are synchronous.
2. **Evidence:** fixed concurrency on one cheap endpoint (`concurrency-ceiling.txt`):

| concurrent | req/s | median | p95 | API CPU | PgBouncer | Postgres |
|---|---|---|---|---|---|---|
| 1 | 27.9 | 34 ms | 48 ms | 52 % | 25 % | 6 % |
| 2 | 44.4 | 43 ms | 60 ms | 91 % | 41 % | 11 % |
| 4 | 54.9 | 70 ms | 108 ms | 115 % | 51 % | 12 % |
| 8 | 67.7 | 117 ms | 164 ms | 128 % | 49 % | 13 % |
| 16 | 70.3 | 228 ms | 332 ms | 183 % | 59 % | 16 % |
| 32 | 69.0 | 453 ms | 721 ms | 193 % | 60 % | 13 % |

   Throughput stops at ~70 req/s from 8 concurrent upward. Latency then grows in proportion to the queue, while the API uses under half of its 4 cores and Postgres ~15 %.
3. **Root cause (strongly indicated, not yet isolated):**
   - Under ASGI, Django runs synchronous middleware and views through `sync_to_async(thread_sensitive=True)`, i.e. on a single thread per worker process.
   - Each worker therefore handles one request at a time, including the ~18 ms it waits for the database connection (B1), so waiting time is not overlapped.
   - Contention from the shared host (other projects on these cores) also lowers the ceiling.
4. **Reproduce:** `CONC=1…32` runs of `test-scripts/api-test/concurrency-ceiling.js`.
5. **Impact:** sets the API's capacity. With the real player journey, 10 players with pauses already push p95 to **332 ms** (5 endpoints over 300 ms).
6. **Recommended solution:** roadmap O3 (more parallelism per worker, or serve the sync API through WSGI threads and keep ASGI only for Crash's wait).
7. **Expected improvement (estimate):** throughput would then be bounded by CPU rather than by waiting, plausibly 2–3× on the same 4 cores. To be measured.
8. **Verify:** the same `concurrency-ceiling.js` table must show req/s still rising beyond 4–8 concurrent requests.

## B3 · `customer/profile/me` builds its answer twice — **Medium, confirmed**

- **Evidence:** 14 queries; queries 8–13 repeat 1–7 (customer, user, signup reasons, categories, invite count, ticket count). 28.7 ms in-process; p95 344 ms with 10 players (`queries-missions-profile.txt`).
- **Root cause:** the profile is serialised twice in one request (likely a nested or second serializer call). The code path has not been isolated yet.
- **Fix:** serialise once and reuse the result. **Expected:** about 14 → 7 queries and −10 ms. **Verify:** query count.

## B4 · `missions` runs repeated queries — **Medium, confirmed**

- **Evidence:** 20 queries and 47.6 ms in-process, the slowest measured endpoint. It contains:
  - 4 near-identical `COUNT(missions_missionattempt) GROUP BY mission_id` queries;
  - 4 `configuration_systemconfiguration` reads;
  - 3 mystery aggregates.

  p95 is **488 ms** with 10 players.
- **Fix:** one grouped query for the attempt counts, with the settings read once (see B5). **Expected:** about 20 → 10 queries and −15 to −20 ms.

## B5 · Settings re-read from the database on many requests — **Medium, confirmed**

- **Evidence:** in the 10-player minute, `SystemConfiguration` was read **1,936×**, about 8 per journey (ad offer 4×, prices, missions 4×, ...), and `GameConfiguration` 968×. Each read is fast (0.05 ms) but costs one round trip through PgBouncer.
- **Fix:** a per-request or short-lived (e.g. 30 s) cache of these settings rows. **Expected:** −5 to −8 queries per journey.

## B6 · Main thread busy during the first mobile load — **Medium, confirmed**

- **Evidence (slow-4G profile, 4× CPU slow-down, first visit):**
  - TBT: گیمنت 391 ms, Spy 315, landing 303, 2048 270, wallet 226. The target is ≤ 200.
  - Spy's first tap («شروع عملیات») takes **328 ms** to respond (INP probe), and 240 ms on a warm visit.
  - Source: `results/baseline/frontend/mobile4g.json`.
- **Root cause (to profile):** hydration of the React tree plus the shared ~330 KB of compressed JavaScript per page. For Spy, the vendored module renders the whole screen synchronously on tap.
- **Fix:** see roadmap O6.

## B7 · First-visit LCP above 2.5 s on slow 4G — **Low/Medium, confirmed**

- **Evidence:**
  - All 8 pages take **2.2–3.3 s** on a first visit and 0.7–1.2 s on repeat visits.
  - On 3G the first visit takes 4.5–10.8 s.
  - Each page loads about 330 KB of compressed JavaScript.
  - The 3 MB HEIC decoder chunk loads only when a HEIC photo is picked, so it is not part of this.
- **Impact:** only the first open, or the first after an app update. The repeat-visit caching added on 2026-12-04 works: 0 KB of JS on warm visits.

## Risks (not measured as problems yet)

- **R1 · PgBouncer pool size 20 vs 4 workers.** Fine today because each worker holds one connection at a time. If O3 adds threads, the pool size must be raised with it.
- **R2 · Production shares 4 vCPU with caffemenu.** The lottery has no CPU limit of its own (only memory limits), so a caffemenu build or spike competes directly with it.
- **R3 · Production swap in use (1.6 GB).** Under memory pressure, latency can jump. Watch it during any production verification.
- **R4 · No latency data from production.** The access log lacks durations and timestamps, so a slowdown on the live site would be invisible.
- **R5 · Index coverage.** Not a problem at today's sizes (largest table 495 rows, all reads from memory).
  - `entertainment_fortunereading` has only its primary key.
  - Production statistics show 60,961 sequential scans on `crash_crashround`. That is normal for 92 rows, but the per-customer history indexes need checking once tables grow.
