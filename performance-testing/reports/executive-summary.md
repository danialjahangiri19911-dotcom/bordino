# Executive summary (baseline stage)

**Overall:** the system is **correct and stable at today's traffic, with a low ceiling for bursts.**
- Measured baseline: 0 errors, API p95 96 ms for one player, money rules intact under simultaneous requests.
- The load, stress, spike and soak tests have **not run yet**; they need your approval.

**Major findings (all measured):**
1. **Every API call opens a new database connection, which costs ~18 ms** before any work happens. The cheapest endpoint does 9 ms of work but takes 34 ms.
2. **Each of the 4 API workers serves one request at a time.** Throughput stops at **~70 requests/s** from 8 concurrent requests upward, while the API uses under half of its CPU. With the real player journey, **10 continuously active players already push p95 to 332 ms**.
3. **Two endpoints do redundant database work:**
   - `profile/me` builds its answer twice (14 queries);
   - `missions` repeats counts and settings reads (20 queries; p95 488 ms with 10 players).
4. **The database is not a bottleneck:** < 1 ms per query, everything from memory, ≤ 16 % CPU.
5. **Pages:** first visits on a slow-4G phone take 2.2–3.3 s to show the main content (target 2.5 s); repeat visits take 0.7–1.2 s. Spy's first tap takes 328 ms (target 200).
6. **Production traffic is ~56 API calls per hour**, so current capacity is far above the average. Peak minutes are unknown because production logs no timings.

**Highest-priority recommendations** (not applied; each needs approval):
- **O7:** log request duration on production.
- **O1:** make the internal API→pool connection cheaper (configuration only).
- **O5:** remove the duplicate queries in profile/missions.
- **Then O2/O3,** a real connection pool and more parallelism per worker. These are the ones that raise the 70 req/s ceiling.

Details: `performance-report.md`, `bottleneck-analysis.md`, `../dashboard/performance-dashboard.html`.
