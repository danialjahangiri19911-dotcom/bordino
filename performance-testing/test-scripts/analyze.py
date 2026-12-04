"""Summarise one k6 run: per-endpoint latency percentiles, RPS, errors, payload; container CPU/memory.
   python3 test-scripts/analyze.py results/baseline/b1-1vu   →  writes <run>-analysis.json and prints a table."""
import csv, json, sys, statistics, collections, re

run = sys.argv[1]
dur, fail, size, status = collections.defaultdict(list), collections.Counter(), collections.defaultdict(list), collections.defaultdict(collections.Counter)
t0 = t1 = None
per_sec = collections.Counter()
import gzip, os
src = gzip.open(f"{run}.csv.gz", "rt") if not os.path.exists(f"{run}.csv") else open(f"{run}.csv")
for r in csv.DictReader(src):
    m, name = r["metric_name"], r.get("name") or ""
    ts = int(r["timestamp"])
    if m == "http_req_duration":
        dur[name].append(float(r["metric_value"])); status[name][r.get("status", "")] += 1
        per_sec[ts] += 1
        t0 = ts if t0 is None else min(t0, ts); t1 = ts if t1 is None else max(t1, ts)
    elif m == "http_req_failed" and r["metric_value"] == "1": fail[name] += 1
    elif m == "data_received": size[name].append(float(r["metric_value"]))

def pct(v, p):
    v = sorted(v); k = (len(v) - 1) * p / 100; f = int(k); c = min(f + 1, len(v) - 1)
    return v[f] + (v[c] - v[f]) * (k - f)

span = max(1, (t1 - t0 + 1)) if t0 is not None else 1
def stats(v):
    return {"n": len(v), "avg": statistics.fmean(v), "min": min(v), "p50": pct(v, 50), "p90": pct(v, 90), "p95": pct(v, 95), "p99": pct(v, 99), "max": max(v)}
endpoints = {}
for name, v in dur.items():
    s = stats(v); s.update(rps=len(v) / span, errors=fail[name], error_rate=fail[name] / len(v),
                           bytes_avg=statistics.fmean(size[name]) if size[name] else None, status=dict(status[name]))
    endpoints[name] = s
allv = [x for v in dur.values() for x in v]
api = [x for n, v in dur.items() if n.startswith(("GET", "POST")) for x in v]
total = {"all": {**stats(allv), "rps": len(allv) / span, "errors": sum(fail.values()), "error_rate": sum(fail.values()) / len(allv)},
         "api": {**stats(api), "rps": len(api) / span}, "duration_s": span,
         "rps_timeline": [per_sec.get(t, 0) for t in range(t0, t1 + 1)] if t0 is not None else []}

# docker stats samples: ts,name,cpu%,mem "a / b",net,block
def mib(x):
    x = x.strip(); n = float(re.match(r"[\d.]+", x).group())
    return n * {"KiB": 1 / 1024, "MiB": 1, "GiB": 1024, "kB": 1 / 1024, "MB": 1, "GB": 1024, "B": 1 / 1048576}.get(re.sub(r"[\d.]", "", x), 1)
res = collections.defaultdict(lambda: {"cpu": [], "mem": [], "ts": []})
try:
    for row in csv.reader(open(f"{run}-stats.csv")):
        if len(row) < 6: continue
        svc = re.sub(r"^lotteryperf-|-1$", "", row[1])
        res[svc]["cpu"].append(float(row[2].rstrip("%"))); res[svc]["mem"].append(mib(row[3].split("/")[0])); res[svc]["ts"].append(int(row[0]))
except FileNotFoundError:
    pass
resources = {s: {"cpu_avg": statistics.fmean(d["cpu"]), "cpu_max": max(d["cpu"]), "mem_avg_mib": statistics.fmean(d["mem"]), "mem_max_mib": max(d["mem"]),
                 "cpu_series": d["cpu"], "mem_series": d["mem"]} for s, d in res.items() if d["cpu"]}
pg = list(csv.DictReader(open(f"{run}-pgss.csv"))) if __import__("os").path.exists(f"{run}-pgss.csv") else []
out = {"run": run, "total": total, "endpoints": endpoints, "resources": resources, "db_top": pg[:15]}
json.dump(out, open(f"{run}-analysis.json", "w"), ensure_ascii=False, indent=1)

print(f"{run}: {total['all']['n']} req in {span}s = {total['all']['rps']:.1f} req/s, errors {total['all']['error_rate']:.2%}")
print(f"{'endpoint':34}{'n':>6}{'avg':>8}{'p50':>8}{'p90':>8}{'p95':>8}{'p99':>8}{'max':>8}{'err':>6}{'KB':>7}")
for n, s in sorted(endpoints.items(), key=lambda kv: -kv[1]["p95"]):
    print(f"{n:34}{s['n']:6}{s['avg']:8.1f}{s['p50']:8.1f}{s['p90']:8.1f}{s['p95']:8.1f}{s['p99']:8.1f}{s['max']:8.1f}{s['errors']:6}{(s['bytes_avg'] or 0)/1024:7.1f}")
print("resources:", ", ".join(f"{s} cpu {d['cpu_avg']:.0f}%/{d['cpu_max']:.0f}% mem {d['mem_max_mib']:.0f}MiB" for s, d in sorted(resources.items())))
