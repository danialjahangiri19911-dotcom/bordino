# Capacity planning

> **Measured** = from the tests on the isolated copy (4 shared cores). **Estimate** = extrapolation, labelled. Nothing was load-tested on the live server.

## Measured on the isolated copy

| What | Value | Source |
|---|---|---|
| Maximum stable throughput | **~60–64 req/s** (~46 API calls/s), reached at 25 players | load ×2 |
| Players continuously active, API p95 ≤ 300 ms | **~10** (p95 305 / 288 ms) | load ×2 |
| Players with p95 ≤ 1 s | **~25** (p95 787 / 832 ms) | load ×2 |
| Players with no errors | **200** (0 / 0.02 %) | load ×2 |
| First errors | **~150 players** (0.4 %) | stress |
| Breaking point | **~400 players**: 23 % errors at 400–449, ~50 % above 450 | stress |
| Burst to 200 / 400 players in 10 s | survived; p95 6.3 / 12.4 s; back to normal in 17 / 29 s | spikes |
| Sustained 15 players for 30 min | see soak (section 9 of the report) | soak |
| Resource at the limit | PgBouncer's 20 database connections (session mode). CPU, memory and Postgres all had headroom. | stress, spike |

"Players" here are **continuously active**: each opens a screen with 9 API calls about every 2 s. A real person in a game such as Dowr, Spy or Pantomime makes almost no calls for minutes.

## Live traffic (measured, read-only)

About **787 API calls in 14 h**, i.e. **~56 per hour** (0.016/s on average). The peak minute is unknown, because the live server does not log request times (roadmap O7).

## Estimates

| Traffic | Average API calls/s | Effect on the current setup (estimate) |
|---|---|---|
| today | 0.016 | none: ~3,000× below the measured ceiling |
| 2× | 0.03 | none |
| 5× | 0.08 | none |
| 10× | 0.16 | none on average |
| a push notification bringing 200–400 people in the same minute | bursts like the spike tests | slow (6–12 s) but working; back to normal in < 30 s |
| > 400 people acting at once | — | errors (PgBouncer refuses) |

- **Safe operating capacity (estimate):**
  - about **10–25 continuously active players** for good or acceptable response times;
  - **~150 before errors appear**.
  - Converted to real users with normal pauses, that is likely several hundred people online at once. This needs a production peak measurement (O7) to confirm.
- **Live server vs the isolated copy:** a different CPU (4 × Broadwell vs EPYC), shared with caffemenu instead of another dev project. **The PgBouncer limits are identical (pool 20, max 400), so the breaking-point mechanism is the same on the live server.** Throughput figures may differ by an unknown factor.

## Scaling recommendations

1. **Before any hardware: fix the pool** (roadmap O3).
   - The limit is 20 database connections held for each request's full duration, not CPU (Postgres ≤ 51 %, API ≤ ~230 % of 400 % on a shared host).
   - Transaction pooling or a larger pool, plus a higher client limit, should move both the throughput plateau and the error point. To be measured.
2. **Then the per-request connection cost** (O1/O2): ~18 ms and CPU on every call.
3. **Horizontal scaling is possible later.** The API is stateless (state lives in Postgres and Redis), so a second API container behind Caddy works once the pool allows it.
4. **Vertical scaling is not justified yet.** Cores were not the first limit reached.
