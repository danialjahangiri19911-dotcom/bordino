// Diagnostic: one cheap endpoint at fixed concurrency (no think time). If req/s stops growing while
// the API's CPU is far below its 4 cores, requests are queuing for something other than CPU.
//   CONC=<n> DURATION=15s EP=/api/v1/...  (not PATH: that is the container's own variable)
import http from 'k6/http';
import { check } from 'k6';
import { SharedArray } from 'k6/data';
import exec from 'k6/execution';
const TOKENS = new SharedArray('tokens', () => JSON.parse(open('/env/tokens.json')));
export const options = { scenarios: { c: { executor: 'constant-vus', vus: Number(__ENV.CONC || 1), duration: __ENV.DURATION || '15s' } }, summaryTrendStats: ['med', 'p(95)'] };
export default function () {
  const r = http.get(`http://proxy${__ENV.EP || '/api/v1/wallet/host-sessions/dowr/'}`, { headers: { Authorization: `Bearer ${TOKENS[exec.vu.idInTest % 300]}` } });
  check(r, { '200': (x) => x.status === 200 });
}
