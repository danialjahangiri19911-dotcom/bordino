import sys, json
for l in sys.stdin:
    l = l.strip()
    if not l.startswith('{'): print(l[:200]); continue
    r = json.loads(l)
    print(f"{r['path']:14}{r['visit']:5} ttfb {r['ttfb']} fcp {r['fcp']} lcp {r['lcp']} cls {r['cls']} tbt {r['tbt']} inp {r['inp']} req {r['requests']} kb {r['kbTotal']} js {r['kbJs']} img {r['kbImg']} font {r['kbFont']} api {r['api']} heap {r['heapMB']}MB err {r['errors']}")
