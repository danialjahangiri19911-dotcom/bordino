# Dependency and supply-chain security (OSV-Scanner 2.2.4, 2026-12-04)

Raw output:
- `results/dependency-scanning/osv-backend.json`: poetry.lock, 112 packages;
- `results/dependency-scanning/osv-frontend.json`: pnpm-lock.yaml.

Totals:
- **backend:** 127 advisories in 12 packages;
- **frontend:** 158 advisories in 42 packages.

Most are in tools that never run on the production server (linters, bundlers, virtualenv), so each package is triaged below by whether it **runs in production and is reachable**. Severity here is my judgement for this app, not the advisory's raw CVSS. Exploitability was **not** validated (no active tests yet). Nothing has been upgraded.

## Runtime and reachable: fix first

| ID | Package (now → fixed) | Why it matters here | Rating |
|---|---|---|---|
| D1 | **Pillow 12.1.1 → 13.0.0** (61 advisories: JPEG/TIFF/FlashPix decoder memory corruption, Ghostscript argument injection) | Every uploaded photo is decoded by Pillow (profile photo, mission proof, Game Master uploads). The decoders named in the advisories are reachable from an upload unless formats are restricted before decoding. | **High** (reachable; not validated) |
| D2 | **djangorestframework 3.16.1 → 3.18.2** | (a) An `Accept` header with many large quoted parameters costs ~19 s of CPU per request, and content negotiation runs before authentication, so a handful of unauthenticated requests can occupy all 4 API workers. (b) A `JSONParser` codec issue and a `DATA_UPLOAD_MAX_MEMORY_SIZE` bypass. | **High** (availability) |
| D3 | **PyJWT 2.11.0 → 2.15.0** | The algorithm-confusion and JWK issues mostly concern asymmetric keys and JWKS clients. This app signs HS256 with SimpleJWT, which pins the algorithm, so most of them do not apply. Upgrade anyway (minor version). | Medium → Low after review |
| D4 | **certifi 2026.1.4 → 2026.10.18** | An outdated CA bundle trusts compromised intermediates; it is used for outbound TLS to Zibal, Kavenegar and Adivery. | Medium |
| D5 | **urllib3 2.6.3 → 2.8.0**, requests 2.32.5 → 2.33.0 | Decompression-bomb / unbounded-read issues on responses. The responses come from the gateways only. | Low–Medium |
| D6 | **next 15.5.28** (3 advisories: SVG bypass in image optimisation, cross-client response injection when forwarding fetched responses, an Edge-runtime header leak) | Self-hosted Next.js with image optimisation in use. Check for a 15.5.x patch before considering 16.x. | Medium |
| D7 | **sharp 0.34.5 → 0.35.5** (libvips / libheif / librsvg CVEs) | Next's image optimiser decodes images with sharp. Reachable for any image the optimiser accepts. | Medium |
| D8 | **axios 1.13.4 → 1.20.0** (35 advisories: SSRF via NO_PROXY, prototype-pollution gadgets, DoS) | Used in the browser and in server rendering. The SSRF items need attacker-controlled URLs, which the app does not take. | Low–Medium |
| D9 | swiper 11.2.10 (prototype pollution), follow-redirects (auth header leak on cross-domain redirect), ws (memory DoS), @sentry/nextjs (tunnel middleware bypass) | Browser-side or dev-server components; limited reach. | Low |

## Build-time or development only (not in the production server image)
virtualenv, filelock, pylint, handlebars, rollup, minimatch, brace-expansion, babel, terser, glob, js-yaml, fast-uri, ajv, cross-spawn and the rest of the frontend list. They affect developers' machines and CI only. **Informational**; update them in a routine refresh.

## Supply-chain notes
- Lock files are committed and resolved: poetry.lock is consistent; today's psycopg addition changed nothing else.
- CI (`.github/workflows/develop.yml`) uses mutable action tags (`@v4`-style) instead of pinned commit SHAs (Semgrep). **Low.**
- No SBOM yet. It can be produced from the two lock files (`osv-scanner --format cyclonedx` / `syft`) in the remediation phase.
