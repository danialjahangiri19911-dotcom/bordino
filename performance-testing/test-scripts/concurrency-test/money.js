// Concurrency / race checks on the money paths (Chicken), each a burst of 20 SIMULTANEOUS requests
// from one player (http.batch = parallel connections). Isolated perf stack only. Pass = the business
// rule holds: one charge, one payout, one step, one open round — whatever the timing.
import http from 'k6/http';
import { check, fail } from 'k6';
import { SharedArray } from 'k6/data';

const BASE = 'http://proxy';
const TOKENS = new SharedArray('tokens', () => JSON.parse(open('/env/tokens.json')));
const N = 20;
export const options = { vus: 1, iterations: 1, batchPerHost: 0 };
const H = (t) => ({ headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' } });
const balance = (t) => http.get(`${BASE}/api/v1/wallet/points/summary/`, H(t)).json('result.token_wallet_accounts.0.amount');
const tally = (rs) => rs.reduce((m, r) => ((m[r.status] = (m[r.status] || 0) + 1), m), {});
const finishOpen = (t) => {
  const open = (http.get(`${BASE}/api/v1/games/chicken/rounds/`, H(t)).json('result.results') || []).find((r) => r.status === 'active');
  if (!open) return;
  if (!open.step) http.post(`${BASE}/api/v1/games/chicken/rounds/${open.id}/step/`, JSON.stringify({ from_step: 0 }), H(t));
  http.post(`${BASE}/api/v1/games/chicken/rounds/${open.id}/cashout/`, '{}', H(t));
};
const results = {};

export default function () {
  // A — the same bet resent 20× at once (same request_id): one round, charged once.
  let t = TOKENS[200]; finishOpen(t);
  let b0 = balance(t);
  const rid = `race-A-${Date.now()}`;
  let rs = http.batch(Array.from({ length: N }, () => ['POST', `${BASE}/api/v1/games/chicken/rounds/`, JSON.stringify({ bet: 100, difficulty: 'easy', request_id: rid }), H(t)]));
  const ids = new Set(rs.filter((r) => r.status === 201).map((r) => r.json('result.round.id')));
  let b1 = balance(t);
  results.A_same_request_id = { statuses: tally(rs), distinct_rounds: ids.size, charged: b0 - b1, pass: ids.size === 1 && b0 - b1 === 100 };
  finishOpen(t);

  // B — 20 different bets at once from one player: the one-open-round rule holds, one charge.
  t = TOKENS[201]; finishOpen(t); b0 = balance(t);
  rs = http.batch(Array.from({ length: N }, (_, i) => ['POST', `${BASE}/api/v1/games/chicken/rounds/`, JSON.stringify({ bet: 100, difficulty: 'easy', request_id: `race-B-${Date.now()}-${i}` }), H(t)]));
  b1 = balance(t);
  const created = rs.filter((r) => r.status === 201).length;
  results.B_parallel_bets = { statuses: tally(rs), rounds_created: created, charged: b0 - b1, pass: created === 1 && b0 - b1 === 100 };
  finishOpen(t);

  // C — 20 simultaneous steps from lane 0: the chicken moves one lane, not 20.
  t = TOKENS[202]; finishOpen(t);
  let bet = http.post(`${BASE}/api/v1/games/chicken/rounds/`, JSON.stringify({ bet: 100, difficulty: 'easy', request_id: `race-C-${Date.now()}` }), H(t));
  let id = bet.json('result.round.id');
  rs = http.batch(Array.from({ length: N }, () => ['POST', `${BASE}/api/v1/games/chicken/rounds/${id}/step/`, JSON.stringify({ from_step: 0 }), H(t)]));
  const after = (http.get(`${BASE}/api/v1/games/chicken/rounds/`, H(t)).json('result.results') || []).find((r) => r.id === id);
  results.C_parallel_steps = { statuses: tally(rs), final_step: after?.step, status: after?.status, pass: after?.step === 1 };
  finishOpen(t);

  // D — 20 simultaneous cash-outs of one round: paid once.
  t = TOKENS[203]; finishOpen(t);
  let st;
  for (let k = 0; k < 10; k++) {
    bet = http.post(`${BASE}/api/v1/games/chicken/rounds/`, JSON.stringify({ bet: 100, difficulty: 'easy', request_id: `race-D-${Date.now()}-${k}` }), H(t));
    id = bet.json('result.round.id');
    st = http.post(`${BASE}/api/v1/games/chicken/rounds/${id}/step/`, JSON.stringify({ from_step: 0 }), H(t)).json('result.round');
    if (st && st.status === 'active') break; // (the chicken survived lane 1)
  }
  b0 = balance(t);
  rs = http.batch(Array.from({ length: N }, () => ['POST', `${BASE}/api/v1/games/chicken/rounds/${id}/cashout/`, '{}', H(t)]));
  b1 = balance(t);
  const payout = rs.find((r) => r.status === 200)?.json('result.round.payout');
  results.D_parallel_cashouts = { statuses: tally(rs), credited: b1 - b0, payout, pass: rs.filter((r) => r.status === 200).length >= 1 && b1 - b0 === payout };

  for (const [k, v] of Object.entries(results)) check(v, { [k]: (x) => x.pass });
  console.log('RESULTS ' + JSON.stringify(results));
}
