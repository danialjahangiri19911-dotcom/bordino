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
    elif m == "http_req_failed" and float(r["metric_value"]) == 1: fail[name] += 1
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

# ── per-second timeline and per-level breakdown (load / stress / spike / soak) ──
import bisect
src = gzip.open(f"{run}.csv.gz", "rt") if not os.path.exists(f"{run}.csv") else open(f"{run}.csv")
vus_pts, reqs = [], []  # (ts, vus) ; (ts, ms, failed, is_api)
fails = {}
for r in csv.DictReader(src):
    m = r["metric_name"]
    if m == "vus": vus_pts.append((int(r["timestamp"]), int(float(r["metric_value"]))))
    elif m == "http_req_duration": reqs.append([int(r["timestamp"]), float(r["metric_value"]), 1 if (r.get("status") or "0")[0] in "05" else 0, (r.get("name") or "").startswith(("GET", "POST"))])
    elif m == "http_req_failed" and float(r["metric_value"]) == 1: fails[int(r["timestamp"])] = fails.get(int(r["timestamp"]), 0) + 1
vus_pts.sort(); vts = [t for t, _ in vus_pts]
def vus_at(t):
    i = bisect.bisect_right(vts, t) - 1
    return vus_pts[i][1] if i >= 0 else 0
sec = collections.defaultdict(lambda: {"n": 0, "api": []})
for t, ms, _f, api in reqs:
    s = sec[t]; s["n"] += 1
    if api: s["api"].append(ms)
timeline = []
for t in range(min(sec), max(sec) + 1) if sec else []:
    s = sec.get(t, {"n": 0, "api": []})
    timeline.append({"t": t - min(sec), "vus": vus_at(t), "rps": s["n"], "api_p95": round(pct(s["api"], 95)) if s["api"] else None, "errors": fails.get(t, 0)})
# levels: exact VU values held ≥ 30 s (load/spike holds); otherwise 50-VU bands (stress ramp)
held = collections.Counter(x["vus"] for x in timeline)
levels = collections.defaultdict(lambda: {"secs": 0, "req": 0, "api": [], "err": 0, "srv": 0})
for x in timeline:
    key = x["vus"] if held[x["vus"]] >= 30 else f"{(x['vus'] // 50) * 50}-{(x['vus'] // 50) * 50 + 49}"
    L = levels[key]; L["secs"] += 1; L["req"] += x["rps"]; L["err"] += x["errors"]
for t, ms, srv, api in reqs:
    x = timeline[t - min(sec)]
    key = x["vus"] if held[x["vus"]] >= 30 else f"{(x['vus'] // 50) * 50}-{(x['vus'] // 50) * 50 + 49}"
    if api: levels[key]["api"].append(ms)
    levels[key]["srv"] += srv
lv = []
for k, L in levels.items():
    if not L["api"] or L["secs"] < 5: continue
    lv.append({"level": k, "secs": L["secs"], "rps": round(L["req"] / L["secs"], 1), "err_rate": L["err"] / max(1, L["req"]), "srv_err_rate": L["srv"] / max(1, L["req"]),
               "p50": round(pct(L["api"], 50)), "p95": round(pct(L["api"], 95)), "p99": round(pct(L["api"], 99)), "max": round(max(L["api"]))})
lv.sort(key=lambda d: (d["level"] if isinstance(d["level"], int) else int(str(d["level"]).split("-")[0])))
out["timeline"] = timeline; out["levels"] = lv
json.dump(out, open(f"{run}-analysis.json", "w"), ensure_ascii=False, indent=1)
print(f"{'players':>9}{'secs':>6}{'req/s':>8}{'err %':>8}{'5xx %':>8}{'API p50':>9}{'p95':>7}{'p99':>7}{'max':>7}")
for d in lv: print(f"{str(d['level']):>9}{d['secs']:6}{d['rps']:8}{d['err_rate']*100:8.2f}{d['srv_err_rate']*100:8.2f}{d['p50']:9}{d['p95']:7}{d['p99']:7}{d['max']:7}")
