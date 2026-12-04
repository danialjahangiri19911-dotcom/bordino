"""Builds dashboard/performance-dashboard.html from the saved results only (no invented numbers).
   python3 test-scripts/build_dashboard.py"""
import json, re, os, glob

R = os.path.join(os.path.dirname(__file__), "..")
J = lambda p: json.load(open(os.path.join(R, p)))
b1, b2 = J("results/baseline/b1-1vu-analysis.json"), J("results/baseline/b2-10vu-analysis.json")
fe = {k: J(f"results/baseline/frontend/{k}.json") for k in ("desktop", "mobile4g", "mobile3g")}

# thresholds (PROVISIONAL — not yet approved by the owner)
TH = {"api_p95": 300, "api_p99": 800, "err": 0.001, "lcp": 2500, "cls": 0.1, "tbt": 200, "inp": 200, "cpu": 280}

ceil = []
for line in open(os.path.join(R, "results/baseline/concurrency-ceiling.txt")):
    m = re.search(r"conc=(\d+).*?med=([\d.]+)ms p\(95\)=([\d.]+)ms.*?http_reqs\.+: \d+ ([\d.]+)/s.*?web (\d+)% pgbouncer (\d+)% db (\d+)%", line)
    if m: ceil.append(dict(zip(["conc", "p50", "p95", "rps", "web", "pgb", "db"], map(float, m.groups()))))
race = json.loads(re.search(r"RESULTS (\{.*\})", open(os.path.join(R, "results/baseline/concurrency-money.txt")).read()).group(1))
qrows = []
for line in open(os.path.join(R, "results/baseline/queries-per-endpoint.txt")).read().splitlines()[1:]:
    m = re.match(r"(\S+)\s+(\d+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)", line)
    if m: qrows.append({"endpoint": m[1].replace("/api/v1/", ""), "queries": int(m[2]), "db_ms": float(m[3]), "total_ms": float(m[4]), "bytes": int(m[5])})
prod = []
for line in open(os.path.join(R, "results/baseline/prod-readonly-latency.txt")):
    m = re.match(r"(\S+)\s+n=(\d+) status=(\d+) ttfb p50=(\d+)ms p90=(\d+)ms p95=(\d+)ms max=(\d+)ms", line)
    if m: prod.append({"path": m[1], "n": int(m[2]), "status": int(m[3]), "p50": int(m[4]), "p90": int(m[5]), "p95": int(m[6]), "max": int(m[7])})

def ep(a):
    return {k: {x: round(v[x], 1) for x in ("n", "avg", "p50", "p90", "p95", "p99", "max", "rps")} | {"errors": v["errors"]} for k, v in a["endpoints"].items()}
def tot(a):
    return {k: round(v, 2) for k, v in a["total"]["api"].items()} | {"all_rps": round(a["total"]["all"]["rps"], 1), "error_rate": a["total"]["all"]["error_rate"], "requests": a["total"]["all"]["n"]}
def res(a):
    return {k: {"cpu_avg": round(v["cpu_avg"]), "cpu_max": round(v["cpu_max"]), "mem_max": round(v["mem_max_mib"])} for k, v in a["resources"].items()}

# heavy suite (approved 2026-12-04): per-level tables and per-second timelines
def heavy(path):
    f = os.path.join(R, path + "-analysis.json")
    if not os.path.exists(f): return None
    a = json.load(open(f))
    res_ = {k: {"cpu_avg": round(v["cpu_avg"]), "cpu_max": round(v["cpu_max"]), "mem_max": round(v["mem_max_mib"]), "mem_series": v["mem_series"][::5]} for k, v in a["resources"].items()}
    return {"total": tot(a), "levels": a.get("levels", []), "timeline": [{k: x[k] for k in ("t", "vus", "rps", "api_p95", "errors")} for x in a.get("timeline", [])], "resources": res_}
HEAVY = {k: heavy(v) for k, v in {"load1": "results/load/load-1", "load2": "results/load/load-2", "stress": "results/stress/stress-1",
                                    "spike200": "results/spike/spike-200", "spike400": "results/spike/spike-400", "soak": "results/soak/soak-30m"}.items()}

for k in ("spike200", "spike400"):
    h = HEAVY.get(k)
    if not h: continue
    tl = h["timeline"]; peak = max(x["vus"] for x in tl)
    end = max(i for i, x in enumerate(tl) if x["vus"] == peak)
    base = sorted(x["api_p95"] for x in tl[5:55] if x["api_p95"]); b = base[len(base) // 2]
    rec = next((i - end for i in range(end, len(tl) - 10) if [x["api_p95"] for x in tl[i:i + 10] if x["api_p95"]] and max(x["api_p95"] for x in tl[i:i + 10] if x["api_p95"]) <= max(b * 1.5, 400)), None)
    held = [x for x in h["levels"] if x["level"] == peak]
    h["spike"] = {"peak": peak, "before_p95": b, "peak_p95": held[0]["p95"] if held else None, "peak_err": held[0]["err_rate"] if held else None, "recovery_s": rec}

# before / after (2026-12-04): PgBouncer settings, then O1 + O2, each run back to back on the test copy
def comparison(path, labels):
    f = os.path.join(R, path)
    if not os.path.exists(f): return None
    d = json.load(open(f))
    out = {"labels": labels, "load": {}, "stress": {}, "race": {}}
    for cfg in labels:
        c = d.get(cfg, {})
        for t in ("load", "stress"):
            out[t][cfg] = [{k: x[k] for k in ("level", "rps", "p95", "srv_err_rate") if k in x} for x in c.get(t, {}).get("levels", [])]
        out["race"][cfg] = all(v.get("pass") for v in c.get("race", {}).values()) if c.get("race") else None
    return out
COMPARE = {
    "pool": comparison("results/after-optimization/comparison.json", {"before": "Before (pool 20 / 400)", "A": "A: pool 60 / 1,000", "B": "B: transaction mode"}),
    "o1o2": comparison("results/after-o1o2/comparison.json", {"A": "A (pool 60 / 1,000)", "A_O1": "A + O1", "A_O1_O2": "A + O1 + O2"}),
}

# pass / fail
PF = []
def pf(scenario, metric, threshold, actual, ok, note=""):
    PF.append({"scenario": scenario, "metric": metric, "threshold": threshold, "actual": actual, "result": "PASS" if ok else "FAIL", "note": note})
for lab, a in (("Baseline · 1 player", b1), ("Baseline · 10 players", b2)):
    t = a["total"]["api"]
    pf(lab, "API p95", f"≤ {TH['api_p95']} ms", f"{t['p95']:.0f} ms", t["p95"] <= TH["api_p95"])
    pf(lab, "API p99", f"≤ {TH['api_p99']} ms", f"{t['p99']:.0f} ms", t["p99"] <= TH["api_p99"])
    pf(lab, "Error rate", "< 0.1 %", f"{a['total']['all']['error_rate']:.2%}", a["total"]["all"]["error_rate"] < TH["err"])
    slow = [k for k, v in a["endpoints"].items() if k.startswith(("GET", "POST")) and v["p95"] > TH["api_p95"]]
    pf(lab, "Endpoints with p95 > 300 ms", "0", str(len(slow)), not slow, ", ".join(slow))
    pf(lab, "API CPU (max of 400 %)", f"≤ {TH['cpu']} %", f"{a['resources']['web']['cpu_max']:.0f} %", a["resources"]["web"]["cpu_max"] <= TH["cpu"])
def lvl(run, n):
    return next((x for x in (HEAVY.get(run) or {}).get("levels", []) if x["level"] == n), None)
for run in ("load1", "load2"):
    for n in (10, 25, 50, 100, 200):
        x = lvl(run, n)
        if x: pf(f"Load {run[-1]} · {n} players", "API p95 / errors", f"≤ {TH['api_p95']} ms / < 0.1 %", f"{x['p95']} ms / {x['err_rate']:.2%}", x["p95"] <= TH["api_p95"] and x["err_rate"] < TH["err"])
if HEAVY.get("stress"):
    first = next((x for x in HEAVY["stress"]["levels"] if x["err_rate"] >= 0.01), None)
    pf("Stress · ramp to 600 players", "No errors before 400 players", "error rate < 1 % per 50-player band", f"first band ≥ 1 %: {first['level'] if first else 'none'}", not first or int(str(first["level"]).split("-")[0]) >= 400,
       "; ".join(f"{x['level']}: {x['err_rate']:.1%}" for x in HEAVY["stress"]["levels"] if x["err_rate"] > 0.005))
for k in ("spike200", "spike400"):
    h = HEAVY.get(k)
    if h: pf(f"Spike · 20 → {k[5:]} players in 10 s", "Errors over the whole test", "< 1 %", f"{h['total']['error_rate']:.2%}", h["total"]["error_rate"] < 0.01)
if HEAVY.get("soak"):
    h = HEAVY["soak"]; web = h["resources"].get("web", {}); mem = web.get("mem_series") or [0]
    q = max(1, len(mem) // 4); first, last = sum(mem[:q]) / q, sum(mem[-q:]) / q
    p95s = [x["api_p95"] for x in h["timeline"] if x["api_p95"]]
    qq = max(1, len(p95s) // 4); a0, a1 = sorted(p95s[:qq])[qq // 2], sorted(p95s[-qq:])[qq // 2]
    pf("Soak · 15 players × 30 min", "Errors", "< 0.1 %", f"{h['total']['error_rate']:.3%}", h["total"]["error_rate"] < TH["err"])
    pf("Soak · 15 players × 30 min", "Latency drift (median per-second p95, first vs last quarter)", "< +20 %", f"{a0} → {a1} ms ({(a1 - a0) / max(a0, 1):+.0%})", (a1 - a0) / max(a0, 1) < 0.20)
    pf("Soak · 15 players × 30 min", "API memory growth (first vs last quarter)", "< 10 % / 30 min", f"{first:.0f} → {last:.0f} MiB ({(last - first) / max(first, 1):+.1%})", (last - first) / max(first, 1) < 0.10)
for k, v in race.items():
    pf("Concurrency (20 simultaneous)", k.split("_", 1)[1].replace("_", " "), "rule holds", json.dumps(v["statuses"]), v["pass"])
cold4 = [r for r in fe["mobile4g"]["rows"] if r["visit"] == "cold"]
for metric, key, lim, fmt in (("LCP", "lcp", TH["lcp"], "{} ms"), ("CLS", "cls", TH["cls"], "{}"), ("TBT", "tbt", TH["tbt"], "{} ms"), ("INP probe", "inp", TH["inp"], "{} ms")):
    bad = [f"{r['path']} {fmt.format(r[key])}" for r in cold4 if r[key] > lim]
    worst = max(cold4, key=lambda r: r[key])
    pf("Mobile 4G · first visit (8 pages)", metric, f"≤ {fmt.format(lim)}", f"worst {fmt.format(worst[key])} ({worst['path']})", not bad, "; ".join(bad))

data = {
    "meta": {"commit": "ea7249b", "branch": "feat/neobrutalism-ui", "measured": "2026-12-04", "env": "Isolated production-like copy on the dev box (4 cores pinned, shared host)"},
    "thresholds": TH, "b1": {"total": tot(b1), "endpoints": ep(b1), "resources": res(b1), "timeline": b1["total"]["rps_timeline"]},
    "b2": {"total": tot(b2), "endpoints": ep(b2), "resources": res(b2), "timeline": b2["total"]["rps_timeline"]},
    "ceiling": ceil, "heavy": HEAVY, "compare": COMPARE, "race": race, "queries": qrows, "prod": prod, "passfail": PF,
    "frontend": {k: [{x: r[x] for x in ("path", "visit", "fcp", "lcp", "cls", "tbt", "inp", "requests", "kbTotal", "kbJs", "kbImg", "api")} for r in v["rows"]] for k, v in fe.items()},
}
json.dump(data, open(os.path.join(R, "dashboard/data.json"), "w"), ensure_ascii=False, indent=1)
html = open(os.path.join(R, "dashboard/template.html")).read().replace("/*__DATA__*/null", json.dumps(data, ensure_ascii=False))
open(os.path.join(R, "dashboard/performance-dashboard.html"), "w").write(html)
# the copy the admin app's «گزارش کارایی» serves (owners only)
open(os.path.join(R, "../Bordino_Backend-develop/Bordino_Backend-develop/apps/ops/reports/performance-dashboard.html"), "w").write(html)
print("dashboard written;", sum(1 for x in PF if x["result"] == "PASS"), "pass /", len(PF), "checks")
