# Executive security summary (passive phase, 2026-12-04)

**Posture:** solid core, with a few exposures to close.
- **Strong:** the money logic (already audited and fixed in November, race-tested again today), ownership checks on every traced player route, sign-in limits, token handling, and container setup.
- **Weak:** what is exposed around the core: a plain-HTTP entry, a public API description, two outdated libraries reachable by attackers.

No critical vulnerability was found. **No active penetration test has been run yet:** this summary is based on source review, configuration review, dependency scanning and single read-only requests.

**Fix first:**
1. **D2: Django REST framework 3.16.1 → 3.18.2.** A known bug lets one unauthenticated request with a crafted header burn ~19 s of CPU; a few would stall the API (4 workers). Minor-version upgrade.
2. **D1: Pillow 12.1.1 → 13.0.0, and decode uploads only as JPEG/PNG/WebP/HEIC.** Uploaded photos reach image decoders with published memory-corruption bugs.
3. **F2: close the plain-HTTP port 8097** (or redirect it to HTTPS). Sign-in codes and tokens can travel unencrypted there.
4. **F1: hide `/schema/` and `/swagger/`.** They hand anyone a full map of the API, including the admin API.

**Then:** F3 (mask the callback secret in the API request log), F4 (restrict `/admin`), F5 (6-digit codes), F6, F8–F11, and the remaining dependency updates.

**Customer data:**
- Phone numbers, bank accounts (IBAN, holder) and wallet data are reachable only through owner- or role-checked paths in every traced route.
- Bank details are limited to the finance role in the admin app.
- To be confirmed in the active phase with two real test accounts.

**Not yet tested:** live cross-account access, upload fuzzing, callback replay, Zibal sandbox flows, an automated scan (OWASP ZAP baseline) of the test stack. See `threat-model.md` §5–6.

**Residual risk:** the 4-digit code (about 0.15 % per phone per day); the dependence on third-party callbacks' shared secrets; the single admin owner phone (a lost SIM means lost admin access, and a SIM swap means admin compromise); and, if performance fix O1 is applied, the database password inside the private Docker network.
