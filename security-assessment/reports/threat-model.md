# Threat model and test plan (initial)

## 1. Architecture (from the code)
- **Edge:**
  - caffemenu's Caddy (TLS, HSTS 1 year) → the lottery's Caddy;
  - Caddy routes `/api/*`, `/admin*`, `/media/*`, `/static/*` and the schema pages to Django; everything else to Next.js.
  - A second entry, **`http://194.60.230.57:8097`**, serves the same site over plain HTTP.
- **API:**
  - Django 5.2 + DRF, ~150 routes (player, Game Master, missions, wallet, coins, ops admin).
  - Default permission `IsAuthenticated`; 13 endpoints are deliberately open (sign-in, callbacks, venue screens).
- **Identity:**
  - Players sign in with an SMS code (Kavenegar, 4 digits, 60 s) and get JWT access (1 h) / refresh (14 days, rotated, blacklisted on rotation), revocable.
  - Ops admin app: SMS code, ops-scoped tokens, roles reviewer / finance / settings / support plus an owner list.
  - Django admin: SMS code to a 1-number whitelist.
- **Money:**
  - coin wallet (points);
  - coin purchases and Game Master fees via Zibal (redirect + server-side verify);
  - rewarded videos via an Adivery server callback (shared secret in the path);
  - cash withdrawals reviewed by finance;
  - game bets (Crash, Chicken) and entry fees.
- **Files:** profile photos, mission proofs, Game Master uploads; decoded with Pillow, stored under `/media` (public, served by Caddy with CSP `sandbox`).
- **Data stores:** PostgreSQL 17 (PgBouncer), Redis (cache, OTP counters, Celery); neither is published outside Docker.
- **Containers:** app containers run as non-root (django / node); none is privileged.

## 2. Assets (by business impact)
1. Wallet balances and money flows: coins, cash, bets, payouts, purchases, withdrawals and bank accounts (IBAN, holder name).
2. Accounts: phone numbers (PII), sessions, the ops roles, and the owner's power over staff and settings.
3. Platform settings (prices, rewards, limits), Game Master budgets, mission rewards.
4. Availability during peaks (see the performance report).

## 3. Attack surface
- 13 unauthenticated endpoints: sign-in ×5, ops sign-in ×4, the Adivery callback, the mission partner callback, the venue QR hold and screen.
- `/admin/` (Django admin, SMS-code login), and `/schema/` + `/swagger/` (API description).
- Every authenticated endpoint, reachable by any registered player (registration is open).
- File uploads (3 places) and the image decoder behind them.
- Third-party callbacks (Zibal return, Adivery, mission partners) and outbound calls to Zibal, Kavenegar, Adivery.

## 4. Threats considered (and where they were checked)

| # | Threat | Checked in this phase | Status |
|---|---|---|---|
| T1 | Sign in as someone else (guess codes, test code, token forgery) | code limits, live code generation, JWT settings | no bypass found; 4-digit code is the weak point (register F5) |
| T2 | Reach another player's objects (IDOR / BOLA) | all 32 id-taking routes traced to their lookups | ownership or role checked in every traced path |
| T3 | Reach admin functions as a player (BFLA) | ops role checks + tests; Django admin login | role-checked; admin login public but SMS-protected (F4) |
| T4 | Money manipulation (prices, double spend, replay) | earlier fraud audits (2026-11-02/03, fixed) + race tests today | 4 race checks pass under 20 simultaneous requests |
| T5 | Abuse of callbacks (Adivery, partners, Zibal) | code + logs | secrets checked server side; Adivery secret may reach the API log (F3) |
| T6 | Malicious uploads | upload code + dependency scan | Pillow decoders with known CVEs are reachable (D1) |
| T7 | Information disclosure | headers, schema, renderers | public API schema (F1), browsable API (F6) |
| T8 | Transport | TLS/HSTS at the edge | plain-HTTP port 8097 (F2) |
| T9 | Denial of service | performance suite | capacity limits documented; fixes in the performance report |

## 5. Not yet tested (needs the active phase)
- Live attempts at code-guessing limits.
- Cross-account access with two real test accounts.
- Upload fuzzing with harmless malformed images.
- Callback replay.
- Zibal sandbox purchase flows.
- OWASP ZAP baseline against the test stack.
- Header and CORS checks across all routes.

## 6. Scope questions (needed before any active test)
1. **Environment:** may active tests run only on the dev-box test stack (same code, test data), with production limited to passive checks? Or do you authorise light tests on production too?
2. **Accounts:** may I create synthetic test accounts on the test stack (players, plus ops staff with each role)? None on production?
3. **Payments:** Zibal sandbox only on the test stack, never real payments. Confirm.
4. **Third parties:** Kavenegar, Zibal, Adivery and Sentry are excluded from testing (no traffic to them).
5. **Window and intensity:** e.g. any time, low rate; stop immediately if the test stack misbehaves.
