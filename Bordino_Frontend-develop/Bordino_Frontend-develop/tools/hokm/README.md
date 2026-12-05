# «حکم» game tests

The supplied game package's own tests (Bordino-Hokm-Claude.zip), run against the game as the app serves it:
`dist` is a link to `public/bd/hokm`.

```sh
cd tools/hokm
for t in opening opening-ui match-target bot endgame table-strategies mixed-strategies; do
  node --preserve-symlinks --preserve-symlinks-main test/$t.cjs || echo "FAILED: $t"
done
```

Bordino changes to the game, and the matching test edits:
- per-account save key (`?player=`);
- «سافت» renamed «اسمورفی»;
- bot names in Persian spelling only: `opening-ui.cjs` lines 56–57 expect 0 Latin and 500 Persian names;
- two-tap play (first tap lifts, second plays): `opening-ui.cjs` taps twice, and checks that one tap plays nothing;
- colours alternating in the hand;
- the win counters in their own layer (`.medal-layer`);
- (2026-12-05) no «میز حکم» header row: score and hand number in the top bar; one always-visible toolbar
  (راهنما · تنظیمات · بازگشت · خروج); the lifted card keeps its place under its neighbours; a tap on the table
  plays the lifted card; drag & drop (pointer events); a card sound (Web Audio, made in the browser) with a
  «صدای کارت‌ها» switch in the settings sheet; phones held sideways fit the screen. One play path
  (`tryPlay` → `playCard`) for every gesture. `opening-ui.cjs` checks table tap, buttons never playing,
  drag onto / beside the table, tap vs drag, illegal cards refused, and one sound per accepted play.

- (2026-12-05, round 2) inside the app (`?shell=app`) the app draws the game's header (the shared one: title;
  sound · settings · help · exit) and this page shows only the score line; `window.HokmApp` is the bridge
  (look, sound, next match length, you, help, lobby, info). The match is played to 3, 5 or 7 points
  (`state.target`, chosen on the lobby's three cards, kept in the save; saves without one are 7):
  `match-target.cjs` plays whole bot matches to each. Computer players use the app's avatars
  (public/bd/avatars, by the name's gender), your seat your profile picture and name. The hand's box reaches
  72 px up (padding, pointer-events off) so a lifted card is never cut; table taps only on the felt,
  never a portrait; a drop near the table (28 px) plays, over your hand it goes back. `opening-ui.cjs`
  checks these.

**Every game update:** change `VERSION` in `src/bd/hokm/HokmGame.tsx` **and** the `?v=` on style.css and the scripts in `public/bd/hokm/index.html`. Phones cache `/bd/*` for a day.
