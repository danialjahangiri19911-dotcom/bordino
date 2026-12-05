# «حکم» game tests

The supplied game package's own tests (Bordino-Hokm-Claude.zip), run against the game as the app serves it:
`dist` is a link to `public/bd/hokm`.

```sh
cd tools/hokm
for t in opening opening-ui bot endgame table-strategies mixed-strategies; do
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

**Every game update:** change `VERSION` in `src/bd/hokm/HokmGame.tsx` **and** the `?v=` on style.css and the scripts in `public/bd/hokm/index.html`. Phones cache `/bd/*` for a day.
