# security-assessment/

Security assessment of the Bordino lottery platform (lottery.bordino.co). **Stage: passive phase (Steps 1–6):
source review, configuration review, dependency scanning and non-invasive checks.** No active penetration
testing has been run. It waits for the scope confirmation listed in `reports/threat-model.md` §6.

- `reports/executive-security-summary.md`: posture and priorities (initial)
- `reports/threat-model.md`: assets, attack surface, roles, threats, test plan, scope questions
- `reports/vulnerability-register.md`: every finding, labelled confirmed / potential / hardening / false positive
- `reports/dependency-security-report.md`: OSV scan triaged by whether the code runs in production
- `results/sast/semgrep.json`, `results/dependency-scanning/osv-*.json`: raw tool output (no secrets)

Tools: Semgrep 1.120.0 (p/django, p/python, p/secrets, p/javascript, p/react, p/typescript, p/owasp-top-ten),
OSV-Scanner 2.2.4, manual review. Checks against production were single GET/HEAD requests, sent from the server itself.
