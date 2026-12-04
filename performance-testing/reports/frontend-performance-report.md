# Frontend performance (baseline)

Measured with the real Chromium 149 over CDP (`test-scripts/frontend/vitals.mjs`) against the isolated copy (Next 15.5.28, production build, Caddy serving precompressed `/_next/static` like production).
- Every page is opened twice: **cold** (cache disabled) and **warm** (cache on).
- After the page settles, the INP probe taps the first visible non-navigating button.

| Profile | Viewport | CPU | Network |
|---|---|---|---|
| desktop | 1366×768 | 1× | none |
| mobile4g | 390×844 | 4× slower | 150 ms RTT, 1.6 Mb/s down, 750 kb/s up (Lighthouse "slow 4G") |
| mobile3g | 390×844 | 4× slower | 400 ms RTT, 400 kb/s |

## Results: first visit (cold)

| Page | Desktop LCP | 4G FCP | 4G LCP | 4G TBT | 4G CLS | 4G INP probe | 3G LCP | JS KB | Requests |
|---|---|---|---|---|---|---|---|---|---|
| / | 320 | 676 | 3,192 | 303 | 0 | – | 4,536 | 248 | 35 |
| /pwa/gameNet | 584 | 628 | 3,296 | 391 | 0.076 | 32 | 10,828 | 329 | 61 |
| /pwa/wallet | 492 | 616 | 2,744 | 226 | 0.024 | – | 8,352 | 331 | 51 |
| /pwa/profile | 4,036 ¹ | 616 | 2,716 | 92 | 0.046 | 72 | (1,684 ²) | 343 | 61 |
| /pwa/earn | 496 | 600 | 2,568 | 55 | 0.011 | 64 | 7,952 | 329 | 49 |
| /pwa/tarot | 312 | 624 | 2,212 | 102 | 0 | 104 | 7,300 | 328 | 45 |
| /pwa/spy | 404 | 640 | 3,104 | 315 | 0 | **328** | 9,332 | 262 | 28 |
| /pwa/2048 | 460 | 728 | 2,692 | 270 | 0.005 | 32 | 8,664 | 274 | 32 |

All times are in ms.
- ¹ A one-off desktop outlier: the profile picture was painted late. On 4G the same page took 2.7 s. To be rechecked.
- ² Not reliable: the 3G run judged this page "settled" between two script downloads (24 of ~61 requests, no API calls yet).
- The 3G first visit of `/pwa/earn` also showed **CLS 0.239** (on 4G it was 0.011). Something shifts the layout when content arrives late; worth a look.

## Repeat visits (warm, slow 4G)

| Page | LCP ms | Downloaded |
|---|---|---|
| / | 844 | 4 KB |
| gameNet | 1,212 | 23 KB |
| wallet | 1,148 | 25 KB |
| profile | 1,120 | 40 KB |
| earn | 968 | 22 KB |
| tarot | 744 | 18 KB |
| spy | 1,080 | 3 KB |
| 2048 | 792 | 2 KB |

On repeat visits no JavaScript is downloaded again, so the asset caching works.

## Bundles

| Item | Raw | Compressed (brotli) | Notes |
|---|---|---|---|
| All 136 JS files | 5.4 MB | 1.2 MB | — |
| `fdb08b7b` (HEIC decoder) | 3.0 MB | 501 KB | loaded **only** when a HEIC photo is chosen |
| framework + react-dom + main | — | ~38 + 45 + 35 KB | on every page |
| `5153` (axios) | — | 25 KB | — |
| `7471` (MUI) | — | 22 KB | — |
| `b27dc69b` (moment) | — | 16 KB | — |
| Largest CSS file | 113 KB | 16 KB | — |

## Pass/fail (provisional, slow 4G, first visit)

| Metric | Result | Pages over the limit |
|---|---|---|
| LCP ≤ 2.5 s | **FAIL** | 7 of 8 (tarot passes at 2.2 s) |
| CLS ≤ 0.1 | **PASS** | none (worst is gameNet at 0.076) |
| TBT ≤ 200 ms | **FAIL** | 5 of 8 |
| INP ≤ 200 ms (one-tap probe) | **FAIL** | Spy only (328 ms) |

## Not measured

- **Real-user INP.** The probe measures a single tap, not real interaction data.
- **Memory over a long session.** The JS heap stays at 4–24 MB per page, sampled after load only. Soak-style browser memory is not covered.
- **The Android app shell.** It loads the same pages over the network, so these numbers apply, plus the app's own start-up time.
