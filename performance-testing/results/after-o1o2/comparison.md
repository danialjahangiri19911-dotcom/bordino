## Load (players held 100 s): API p95 ms / req/s / server errors (5xx + timeouts)
| Players | A (live today) | A + O1 (plain sign-in) | A + O1 + O2 (pool 10/process) |
|---|---|---|---|
| 10 | 363 ms · 47.4 req/s · 0.00% | 309 ms · 56.2 req/s · 0.00% | 297 ms · 58.8 req/s · 0.00% |
| 25 | 890 ms · 58.5 req/s · 0.00% | 862 ms · 65.1 req/s · 0.00% | 815 ms · 69.3 req/s · 0.00% |
| 50 | 1,738 ms · 59.3 req/s · 0.00% | 1,721 ms · 60.5 req/s · 0.00% | 1,549 ms · 69.1 req/s · 0.00% |
| 100 | 3,106 ms · 59.6 req/s · 0.00% | 3,436 ms · 60.3 req/s · 0.00% | 2,645 ms · 68.6 req/s · 0.00% |
| 200 | 6,975 ms · 50.4 req/s · 0.00% | 5,354 ms · 64.3 req/s · 0.00% | 5,090 ms · 66.5 req/s · 0.00% |

## Stress (ramp to 600): API p95 / req/s / server errors per band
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

## Whole runs
- A load: 33,185 requests, 54.5 req/s, errors 0.03%; CPU avg api 190 % pgbouncer 43 % db 32 %; mem max api 616 MiB db 269 MiB
- A stress: 37,445 requests, 43.9 req/s, errors 0.09%; CPU avg api 160 % pgbouncer 36 % db 26 %; mem max api 724 MiB db 268 MiB
- A race checks: A_same_request_id=pass, B_parallel_bets=pass, C_parallel_steps=pass, D_parallel_cashouts=pass
- A_O1 load: 36,807 requests, 60.4 req/s, errors 0.02%; CPU avg api 173 % pgbouncer 9 % db 36 %; mem max api 625 MiB db 261 MiB
- A_O1 stress: 44,237 requests, 51.9 req/s, errors 0.09%; CPU avg api 153 % pgbouncer 8 % db 31 %; mem max api 729 MiB db 260 MiB
- A_O1 race checks: A_same_request_id=pass, B_parallel_bets=pass, C_parallel_steps=pass, D_parallel_cashouts=pass
- A_O1_O2 load: 40,225 requests, 66.1 req/s, errors 0.02%; CPU avg api 195 % pgbouncer 7 % db 38 %; mem max api 660 MiB db 192 MiB
- A_O1_O2 stress: 57,101 requests, 67.1 req/s, errors 0.07%; CPU avg api 204 % pgbouncer 7 % db 38 %; mem max api 775 MiB db 195 MiB
- A_O1_O2 race checks: A_same_request_id=pass, B_parallel_bets=pass, C_parallel_steps=pass, D_parallel_cashouts=pass
