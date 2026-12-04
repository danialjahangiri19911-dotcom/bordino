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

## B2 · Requests queue for PgBouncer's 20 database connections; above 400 waiting, they fail — **High, confirmed (corrected 2026-12-04 after the stress test)**

1. **Component:** PgBouncer in *session* mode, `DEFAULT_POOL_SIZE=20`, `MAX_CLIENT_CONN=400` (the same values as production), in front of the 4 ASGI API workers.
2. **Evidence:**
   - **Inside the API, requests run in parallel.** During the 200-player spike each API process had **50–68 threads** (one per request in flight). PgBouncer held **~190 client connections**, but Postgres had only **21** (the pool of 20 + one).
   - **Session mode ties up a connection for the whole request.** Each request keeps one of the 20 server connections from start to end, including all its Python work. Everyone else waits inside PgBouncer.
   - **Throughput stops near 60–70 req/s** (`concurrency-ceiling.txt`, both load runs) while Postgres uses ≤ 50 % of a core.
   - **Above 400 waiting requests, PgBouncer refuses new ones.** It answers `FATAL: no more connections allowed (max_client_conn)`, which the API returns as **HTTP 500**. In the stress run:
     - error rate 0.4–1.6 % at 150–350 players (occasional bursts above 400);
     - **23 % at 400–449 players, 46–54 % above 450**;
     - 7,468 HTTP 500s in total, every one of them this refusal (API log).
   - **The shared host compounds it.** The other project on the same cores leaves the API about 230 % of CPU at most.
3. **Root cause:**
   - session pooling, with the pool sized for far fewer simultaneous requests than the API accepts;
   - each request's connection costs ~18 ms to open (B1), lengthening the time it holds a pool slot;
   - the client limit (400) is lower than what the API will accept, and the overflow surfaces as a 500 instead of a short queue.
   - (My first explanation, "one request at a time per worker", was wrong: the thread counts show requests run concurrently.)
4. **Reproduce:** `results/stress/stress-1` (ramp to 600 players); thread and connection counts with `/proc/<pid>/task` and `pg_stat_activity` during `results/spike/spike-200`.
5. **Impact:**
   - this is the system's **capacity limit and breaking point**;
   - slowest 5 % of API calls over 300 ms from ~10–15 continuously active players;
   - about 2.7 s at 100 players;
   - **first errors near 150 players, heavy failure above 400.**
6. **Recommended solution** (roadmap O3, revised):
   - *transaction* pooling (connection held only during each query or transaction; Django needs `DISABLE_SERVER_SIDE_CURSORS=True`), and/or a larger pool, within Postgres' 100 connections;
   - `MAX_CLIENT_CONN` raised so overload means waiting rather than errors;
   - plus B1's fix, which shortens every hold.
7. **Expected improvement (estimate):** throughput then bounded by API CPU instead of the 20 slots, and no 500s until much later. To be measured.
8. **Verify:** rerun `stress-1`; the error onset must move well above 400 players and req/s must keep rising past 25 players.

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
