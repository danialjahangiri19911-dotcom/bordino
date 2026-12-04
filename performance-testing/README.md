# performance-testing/

Performance assessment of the Bordino lottery platform. **Stage: baseline + test plan.** The load, stress, spike and soak tests await approval.

Start with:
- `reports/executive-summary.md`
- `reports/test-plan.md`
- `dashboard/performance-dashboard.html` (open it in a browser; it needs no network)

```
env/            isolated production-like stack: compose.perf.yaml, Caddyfile (copy of deploy/prod),
                perf.env (dummy secrets; gitignored), tokens.json (gitignored), data/ (gitignored)
test-scripts/   journey.js (k6 player journey, all load profiles) · run.sh (k6 + docker stats + pg_stat_statements)
                analyze.py (percentiles from raw samples) · build_dashboard.py · seed_users.py
                api-test/concurrency-ceiling.js · concurrency-test/money.js · frontend/vitals.mjs
results/        baseline/ (raw k6 CSV as .csv.gz, *-summary.json, *-stats.csv, *-pgss.csv, *-analysis.json, frontend/*.json)
                load/ stress/ spike/ soak/ after-optimization/ (empty until approved)
reports/        executive-summary · performance-report (20 sections) · test-plan · bottleneck-analysis
                capacity-planning · optimization-roadmap · frontend-performance-report
evidence/       environment.md (versions, hardware, both servers)
logs/           run logs
```

## Reproduce
```bash
cd performance-testing
# 1. images from the commit under test
docker build -f ../deploy/prod/backend.Dockerfile --target runtime --build-arg ENVIRONMENT=prod -t bordino-lottery-backend:perf ../Bordino_Backend-develop/Bordino_Backend-develop
docker build -f ../deploy/prod/front.Dockerfile -t bordino-lottery-front:perf ../Bordino_Frontend-develop/Bordino_Frontend-develop
cid=$(docker create bordino-lottery-front:perf); mkdir -p env/data/next/_next/static; docker cp $cid:/app/.next/static/. env/data/next/_next/static/; docker rm $cid
# 2. stack + data (write env/perf.env from deploy/prod/backend.env.example with local dummy values)
docker compose -f env/compose.perf.yaml up -d db redis
docker exec uitest-db pg_dump -U lottery -d lottery --no-owner --no-privileges | docker compose -f env/compose.perf.yaml exec -T db psql -q -U lottery -d lottery
docker compose -f env/compose.perf.yaml exec -T db psql -U lottery -d lottery -c "create extension if not exists pg_stat_statements"
docker compose -f env/compose.perf.yaml up -d
docker compose -f env/compose.perf.yaml exec -T web python manage.py shell < test-scripts/seed_users.py | grep -o 'TOKENS=.*' | cut -c8- > env/tokens.json
# 3. tests
./test-scripts/run.sh results/baseline b1-1vu PROFILE=baseline VUS=1 DURATION=60s THINK=0
./test-scripts/run.sh results/baseline b2-10vu PROFILE=baseline VUS=10 DURATION=60s THINK=1
python3 test-scripts/analyze.py results/baseline/b2-10vu
python3 test-scripts/build_dashboard.py
```
Load example (after approval): `./test-scripts/run.sh results/load l1 PROFILE=load STAGES='[{"duration":"2m","target":10},{"duration":"2m","target":50}]'`.

## Safety rules followed
- No load against production; only 30 sequential read requests per path, sent from the server itself.
- No production data or secrets in the copy; SMS, payments and push are not reachable from it.
- No application code, schema, infrastructure or production configuration was changed.
- The dev box is shared: heavy runs slow other projects, so they need the owner's go-ahead.
