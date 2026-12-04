# Environment evidence (captured 2026-12-04T09:27:22Z)

## Git
commit ea7249b2402df147e69aab06d175c8dbfb4b3c37 (ea7249b) on HEAD -> feat/neobrutalism-ui — Spy: one tap from the card to the next player, no «دوباره ببین»

## Dev box (test host)
CPU: AMD EPYC Processor (with IBPB), 6 vCPU
RAM: 15Gi total
OS: Ubuntu 24.04.4 LTS, kernel 6.8.0-134-generic
Docker version 29.6.1, build 8900f1d

## Versions in the perf stack
Python 3.13.10
Django 5.2.18
djangorestframework 3.16.1
gunicorn 23.0.0
uvicorn 0.34.3
psycopg2-binary 2.9.11
celery 5.6.2
redis 7.2.0
django-redis 6.0.0
djangorestframework-simplejwt 5.5.1
whitenoise 6.11.0
postgres (PostgreSQL) 17.11
Redis server v=7.4.9
caddy v2.11.4
node v22.23.4
next 15.5.28
pgbouncer edoburu/pgbouncer:v1.24.1-p1
k6 v2.3.0 (commit/e088784614, go1.27.1, linux/amd64)
Chromium (CDP harness): Chrome/149.0.7827.196

## Production (read-only snapshot)
CPU: Intel Core Processor (Broadwell, IBRS), 4 vCPU
RAM: 9.7Gi total, 5.4Gi available
Swap: 8.0Gi total, 1.6Gi used
OS: Ubuntu 24.04 LTS, kernel 6.8.0-31-generic
Load average: 2.58 2.35 2.33
Containers running on the box: 45 (lottery stack + caffemenu + others)
