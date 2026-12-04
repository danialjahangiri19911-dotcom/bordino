# Capacity planning (preliminary)

> Only the **measured** rows below are measurements. Everything else is an **extrapolation** and is labelled as such. The load and stress tests (not yet approved) will replace the estimates.

## Measured

| What | Value | Where |
|---|---|---|
| Real production traffic | **787 API calls in 14 h** (≈ 56/hour, ≈ 0.016/s average) | production access log, 2026-12-03 19:16 → 12-04 09:18 UTC |
| Production peak minute | unknown | the log has no timestamps (O7) |
| API ceiling, cheapest endpoint, isolated copy | **~70 req/s** from 8 to 32 concurrent | `concurrency-ceiling.txt` |
| Realistic journey, 10 players with ~1 s pauses | 50 req/s total, of which 38.5 API req/s; API p95 332 ms; 0 errors; API CPU avg 137 % / peak 189 % | `b2-10vu` |
| Realistic journey, 1 player with no pauses | 22 req/s total; API p95 96 ms | `b1-1vu` |

## Estimates (to be confirmed by the load test)

- **Safe level, isolated copy (estimate):** about **10–15 players acting continuously**, meaning players who open a screen every ~2 s. Above that, the API's p95 passes the provisional 300 ms.
  - "Players acting continuously" is far more than "people with the app open". Real players pause for minutes inside a game such as Dowr, Spy or Pantomime, which make few or no API calls.
- **Average-traffic headroom:** today's average (0.016 API calls/s) is roughly **2,000–4,000× below** the measured ceiling of 38–70 API calls/s. Peaks are unknown, so this says nothing about a launch-day burst.
- **2× / 5× / 10× today's traffic:** at averages of 0.03 / 0.08 / 0.16 calls/s, there would be no measurable effect on this infrastructure. The real question is burst concurrency (e.g. a push notification that brings hundreds of people in the same minute). That is what the spike test is for.
- **Production vs the isolated copy:** production has 4 Broadwell vCPU shared with caffemenu (mostly idle at the time of the snapshot: lottery and caffemenu containers ~1 % CPU, load average 2.3–2.6). No production load is planned, so the dev → prod factor stays an estimate.

## Scaling notes (to confirm after the load test)

- **Vertical before horizontal.** The current limit is waiting (B1/B2), not cores. O1–O3 should raise capacity on the same hardware, so there is no reason to buy CPU yet.
- **Horizontal scaling is possible with little change.** A second API container behind Caddy would work, because the API keeps its state in Postgres and Redis. PgBouncer's pool of 20 would need raising.
- **PostgreSQL is not near its limits.** It used ≤ 16 % CPU in every test, 100 MB of memory, and every read came from memory (17 MB database).
