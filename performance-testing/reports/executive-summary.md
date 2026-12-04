# Executive summary

**Overall:** **correct and resilient, with a low ceiling for simultaneous activity.**
- Over the whole suite, money rules held under simultaneous requests, and no component crashed or ran out of memory.
- Throughput tops out at ~60 requests/s, and errors appear when ~150–400 players act at once.
- The cause is a configuration limit (PgBouncer's 20 database connections and 400 waiting slots), not hardware. The live server has the same configuration.

**Measured** (isolated copy of the live stack, 2026-12-04):
1. **Load, run twice:**

| Continuously active players | Slowest 5 % of API calls |
|---|---|
| 10 | ~300 ms |
| 25 | ~0.8 s |
| 50 | ~1.5 s |
| 100 | ~2.8 s |
| 200 | ~5.5 s |

   No errors up to 200 players. Throughput stops growing at ~60 req/s from 25 players on.
2. **Stress:** the first errors appear at ~150 players and the **breaking point is ~400**, with 23 % and then ~50 % of requests failing. All 7,468 failures were PgBouncer refusing new connections ("max_client_conn", limit 400).
3. **Spikes:**
   - a jump to 200 players in 10 s: slowest 5 % at 6 s, 0.4 % errors;
   - a jump to 400: slowest 5 % at 12 s, 0.06 % errors;
   - **back to normal within 17 and 29 s**.
4. **Soak, 15 players for 30 min:** 103,042 requests with 0 errors, steady response times (slowest 5 % ~460 ms throughout) and flat memory (+0.4 %). No leaks.
5. **Per-request overhead:** every API call opens a new database connection, costing ~18 ms. `profile/me` and `missions` do redundant database work.
6. **Database:** not a bottleneck. Queries take under 1 ms, everything is served from memory, and Postgres CPU stayed ≤ 51 % at the breaking point.
7. **Pages:**
   - first visit on a slow-4G phone: 2.2–3.3 s (target 2.5);
   - repeat visits: 0.7–1.2 s;
   - Spy's first tap: 328 ms (target 200).
8. **Live traffic** is ~56 API calls an hour, far below every limit. Peak minutes are unknown because the live server logs no timings.

**Top recommendations** (not applied; each needs your approval):
- **O3 · PgBouncer:** transaction pooling or a bigger pool, plus a higher client limit (configuration only). This targets the measured breaking point directly.
- **O1 · Cheaper internal database sign-in** (configuration only): about −10 to −20 ms per call.
- **O7 · Request timings in the live server's log**, so real peaks become visible.
- **Then O5** (redundant queries in profile/missions) **and O2** (connection reuse in Django), followed by a rerun of the same tests for the before/after comparison.

Details: `performance-report.md`, `bottleneck-analysis.md`, `capacity-planning.md`, `optimization-roadmap.md`. Dashboard: «بردینو ادمین» › «گزارش کارایی» (after deploy).
