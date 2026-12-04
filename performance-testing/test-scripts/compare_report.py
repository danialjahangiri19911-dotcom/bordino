"""Before / A / B side by side, from results/after-optimization/<cfg>/{load,stress}-analysis.json.
   python3 test-scripts/compare_report.py   → prints Markdown tables; writes results/after-optimization/comparison.json"""
import json, os
R = os.path.join(os.path.dirname(__file__), "..", "results", "after-optimization")
CFG = {"before": "Before: session, pool 20, max 400", "A": "A: session, pool 60, max 1,000", "B": "B: transaction, pool 20, max 1,000"}
out = {}
for c in CFG:
    d = {}
    for t in ("load", "stress"):
        f = os.path.join(R, c, f"{t}-analysis.json")
        if os.path.exists(f):
            a = json.load(open(f))
            d[t] = {"levels": a.get("levels", []), "total": a["total"]["all"] | {"api": a["total"]["api"]},
                    "res": {k: {"cpu_avg": round(v["cpu_avg"]), "cpu_max": round(v["cpu_max"]), "mem_max": round(v["mem_max_mib"])} for k, v in a["resources"].items()}}
    rf = os.path.join(R, c, "race.txt")
    if os.path.exists(rf) and "RESULTS" in open(rf).read():
        raw = open(rf).read().replace('\\"', '"')
        d["race"] = json.loads(raw[raw.index("{"):raw.rindex("}") + 1])
    out[c] = d
json.dump(out, open(os.path.join(R, "comparison.json"), "w"), indent=1)
def lv(c, t, key):
    return {x["level"]: x for x in out.get(c, {}).get(t, {}).get("levels", []) if x["level"] == key or str(x["level"]) == str(key)}.get(key)
print("## Load (players held 100 s): API p95 ms / req/s / server errors (5xx + timeouts)")
print("| Players | " + " | ".join(CFG.values()) + " |\n|---|" + "---|" * len(CFG))
for n in (10, 25, 50, 100, 200):
    cells = []
    for c in CFG:
        x = lv(c, "load", n)
        cells.append(f"{x['p95']:,} ms · {x['rps']} req/s · {x['srv_err_rate']:.2%}" if x else "—")
    print(f"| {n} | " + " | ".join(cells) + " |")
print("\n## Stress (ramp to 600): API p95 / req/s / server errors per band")
bands = []
for c in CFG:
    for x in out.get(c, {}).get("stress", {}).get("levels", []):
        if isinstance(x["level"], str) and x["level"] not in bands: bands.append(x["level"])
bands.sort(key=lambda b: int(b.split("-")[0]))
print("| Players | " + " | ".join(CFG.values()) + " |\n|---|" + "---|" * len(CFG))
for b in bands:
    cells = []
    for c in CFG:
        x = lv(c, "stress", b)
        cells.append(f"{x['p95']:,} ms · {x['rps']} req/s · {x['srv_err_rate']:.1%}" if x else "—")
    print(f"| {b} | " + " | ".join(cells) + " |")
print("\n## Whole runs")
for c in CFG:
    for t in ("load", "stress"):
        d = out.get(c, {}).get(t)
        if d:
            r = d["res"]
            print(f"- {c} {t}: {d['total']['n']:,} requests, {d['total']['rps']:.1f} req/s, errors {d['total']['error_rate']:.2%}; CPU avg api {r.get('web',{}).get('cpu_avg')} % pgbouncer {r.get('pgbouncer',{}).get('cpu_avg')} % db {r.get('db',{}).get('cpu_avg')} %; mem max api {r.get('web',{}).get('mem_max')} MiB db {r.get('db',{}).get('mem_max')} MiB")
    if out.get(c, {}).get("race"):
        print(f"- {c} race checks: " + ", ".join(f"{k}={'pass' if v['pass'] else 'FAIL'}" for k, v in out[c]["race"].items()))
