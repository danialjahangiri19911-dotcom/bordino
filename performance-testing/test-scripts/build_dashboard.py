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
    "ceiling": ceil, "race": race, "queries": qrows, "prod": prod, "passfail": PF,
    "frontend": {k: [{x: r[x] for x in ("path", "visit", "fcp", "lcp", "cls", "tbt", "inp", "requests", "kbTotal", "kbJs", "kbImg", "api")} for r in v["rows"]] for k, v in fe.items()},
}
json.dump(data, open(os.path.join(R, "dashboard/data.json"), "w"), ensure_ascii=False, indent=1)
html = open(os.path.join(R, "dashboard/template.html")).read().replace("/*__DATA__*/null", json.dumps(data, ensure_ascii=False))
open(os.path.join(R, "dashboard/performance-dashboard.html"), "w").write(html)
print("dashboard written;", sum(1 for x in PF if x["result"] == "PASS"), "pass /", len(PF), "checks")
