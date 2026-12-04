// Bordino lottery — a player's session, as the app makes it (measured per request with the `name` tag).
// Used by every scenario (baseline / load / stress / spike / soak); the profile comes from env vars:
//   PROFILE=baseline|load|stress|spike|soak  VUS  DURATION  THINK (seconds between journeys)
// Runs against the ISOLATED perf stack only (http://proxy inside lotteryperf_default).
import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import exec from 'k6/execution';

const BASE = __ENV.BASE || 'http://proxy';
const TOKENS = new SharedArray('tokens', () => JSON.parse(open('/env/tokens.json')));
const THINK = Number(__ENV.THINK ?? 1);
const CHUNK = __ENV.CHUNK || '/_next/static/chunks/1348-5aa5fb2d98af71e5.js';
const WRITE_SHARE = Number(__ENV.WRITE_SHARE ?? 0.3);

const PROFILES = {
  baseline: { executor: 'constant-vus', vus: Number(__ENV.VUS || 1), duration: __ENV.DURATION || '60s' },
  load: { executor: 'ramping-vus', startVUs: 0, stages: JSON.parse(__ENV.STAGES || '[]') },
  stress: { executor: 'ramping-vus', startVUs: 0, stages: JSON.parse(__ENV.STAGES || '[]') },
  spike: { executor: 'ramping-vus', startVUs: 0, stages: JSON.parse(__ENV.STAGES || '[]') },
  soak: { executor: 'constant-vus', vus: Number(__ENV.VUS || 50), duration: __ENV.DURATION || '30m' },
};
export const options = {
  scenarios: { players: { ...PROFILES[__ENV.PROFILE || 'baseline'], gracefulStop: '10s', ...(__ENV.PROFILE === 'baseline' || __ENV.PROFILE === 'soak' ? {} : { gracefulRampDown: '5s' }) } },
  // Safety stop (test plan): abort when the system is clearly broken, after a 30 s grace.
  thresholds: __ENV.ABORT_ERR ? {
    http_req_failed: [{ threshold: `rate<${__ENV.ABORT_ERR}`, abortOnFail: true, delayAbortEval: '30s' }],
    ...(__ENV.ABORT_P95 ? { http_req_duration: [{ threshold: `p(95)<${__ENV.ABORT_P95}`, abortOnFail: true, delayAbortEval: '30s' }] } : {}),
  } : {},
  discardResponseBodies: false,
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  noConnectionReuse: false,
  userAgent: 'bordino-perf-k6',
};

const api = (token) => ({ headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
const get = (path, token, name) => http.get(`${BASE}${path}`, { ...(token ? api(token) : {}), tags: { name } });

export default function () {
  const token = TOKENS[(exec.vu.idInTest - 1) % TOKENS.length];
  // Opening گیمنت: the page, a script chunk, a card picture, then the calls the page makes.
  const page = get('/pwa/gameNet', null, 'PAGE /pwa/gameNet');
  check(page, { 'page 200': (r) => r.status === 200 });
  get(CHUNK, null, 'STATIC js chunk');
  get('/bd/games/art/neu/dowr.webp', null, 'STATIC game picture');
  for (const [path, name] of [
    ['/api/v1/customer/profile/me/', 'GET profile/me'],
    ['/api/v1/wallet/points/summary/', 'GET wallet/points/summary'],
    ['/api/v1/wallet/games/prices/', 'GET wallet/games/prices'],
    ['/api/v1/missions/', 'GET missions'],
    ['/api/v1/wallet/ad-reward/offer/', 'GET wallet/ad-reward/offer'],
    ['/api/v1/notifications/preferences/', 'GET notifications/preferences'],
    ['/api/v1/wallet/host-sessions/dowr/', 'GET wallet/host-sessions/dowr'],
    ['/api/v1/games/pantomime/config/', 'GET games/pantomime/config'],
    ['/api/v1/wallet/points/transactions/', 'GET wallet/points/transactions'],
  ]) {
    const r = get(path, token, name);
    check(r, { 'api 2xx': (x) => x.status >= 200 && x.status < 300 });
  }
  // A share of journeys play one Chicken round (the money path: bet → step → cash out, in one DB transaction each).
  if (Math.random() < WRITE_SHARE) {
    const bet = http.post(`${BASE}/api/v1/games/chicken/rounds/`,
      JSON.stringify({ bet: 100, difficulty: 'easy', request_id: `k6-${exec.vu.idInTest}-${exec.scenario.iterationInTest}-${Date.now()}` }),
      { ...api(token), tags: { name: 'POST chicken/rounds (bet)' } });
    check(bet, { 'bet 201': (r) => r.status === 201 });
    if (bet.status === 400) {
      // A round left open (an interrupted run): finish it, as the app does on reopening the game.
      const open = get('/api/v1/games/chicken/rounds/', token, 'GET chicken/rounds');
      const active = (open.json('result.results') || []).find((r) => r.status === 'active');
      if (active) {
        let st = active;
        if (!st.step) st = http.post(`${BASE}/api/v1/games/chicken/rounds/${active.id}/step/`, JSON.stringify({ from_step: 0 }), { ...api(token), tags: { name: 'POST chicken/step' } }).json('result.round') || {};
        if (st.status === 'active') http.post(`${BASE}/api/v1/games/chicken/rounds/${active.id}/cashout/`, '{}', { ...api(token), tags: { name: 'POST chicken/cashout' } });
      }
    }
    const id = bet.status === 201 ? bet.json('result.round.id') : null;
    if (id) {
      const step = http.post(`${BASE}/api/v1/games/chicken/rounds/${id}/step/`, JSON.stringify({ from_step: 0 }),
        { ...api(token), tags: { name: 'POST chicken/step' } });
      check(step, { 'step 200': (r) => r.status === 200 });
      if (step.status === 200 && step.json('result.round.status') === 'active') {
        const out = http.post(`${BASE}/api/v1/games/chicken/rounds/${id}/cashout/`, '{}', { ...api(token), tags: { name: 'POST chicken/cashout' } });
        check(out, { 'cashout 200': (r) => r.status === 200 });
      }
    }
  }
  if (THINK > 0) sleep(THINK * (0.5 + Math.random()));
}
