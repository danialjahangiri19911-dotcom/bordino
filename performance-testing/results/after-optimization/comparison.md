## Load (players held 100 s): API p95 ms / req/s / server errors (5xx + timeouts)
| Players | Before: session, pool 20, max 400 | A: session, pool 60, max 1,000 | B: transaction, pool 20, max 1,000 |
|---|---|---|---|
| 10 | 297 ms · 52.8 req/s · 0.00% | 404 ms · 44.4 req/s · 0.00% | 405 ms · 43.5 req/s · 0.00% |
| 25 | 1,096 ms · 53.6 req/s · 0.00% | 1,042 ms · 51.9 req/s · 0.00% | 1,109 ms · 49.7 req/s · 0.00% |
| 50 | 1,486 ms · 60.9 req/s · 0.00% | 2,168 ms · 49.9 req/s · 0.00% | 2,172 ms · 51.3 req/s · 0.00% |
| 100 | 2,826 ms · 58.2 req/s · 0.00% | 3,645 ms · 53.7 req/s · 0.00% | 3,589 ms · 52.0 req/s · 0.00% |
| 200 | 5,304 ms · 57.0 req/s · 0.00% | 6,060 ms · 56.2 req/s · 0.00% | 6,217 ms · 52.7 req/s · 0.00% |

## Stress (ramp to 600): API p95 / req/s / server errors per band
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

## Whole runs
- before load: 34,136 requests, 56.1 req/s, errors 0.17%; CPU avg api 182 % pgbouncer 42 % db 29 %; mem max api 614 MiB db 124 MiB
- before stress: 54,347 requests, 63.7 req/s, errors 15.93%; CPU avg api 187 % pgbouncer 37 % db 26 %; mem max api 723 MiB db 125 MiB
- before race checks: A_same_request_id=pass, B_parallel_bets=pass, C_parallel_steps=pass, D_parallel_cashouts=pass
- A load: 31,143 requests, 51.1 req/s, errors 0.14%; CPU avg api 168 % pgbouncer 37 % db 28 %; mem max api 605 MiB db 265 MiB
- A stress: 47,867 requests, 56.1 req/s, errors 0.17%; CPU avg api 180 % pgbouncer 41 % db 29 %; mem max api 719 MiB db 267 MiB
- A race checks: A_same_request_id=pass, B_parallel_bets=pass, C_parallel_steps=pass, D_parallel_cashouts=pass
- B load: 30,025 requests, 49.3 req/s, errors 0.04%; CPU avg api 167 % pgbouncer 37 % db 26 %; mem max api 605 MiB db 120 MiB
- B stress: 50,410 requests, 59.2 req/s, errors 0.12%; CPU avg api 202 % pgbouncer 44 % db 30 %; mem max api 723 MiB db 120 MiB
- B race checks: A_same_request_id=pass, B_parallel_bets=pass, C_parallel_steps=pass, D_parallel_cashouts=pass
