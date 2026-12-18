# ✦ FOUR WINDS DUEL — an elemental card clash

![make.fun bounty](https://make.fun/badge/best-card-game-20261218-0000.svg)
![rank](https://make.fun/badge/best-card-game-20261218-0000/sudah-lah/four-winds-duel/rank.svg)
![reward](https://make.fun/badge/best-card-game-20261218-0000/sudah-lah/four-winds-duel/reward.svg)

Entry for the [make.fun "Make the best card game" bounty](https://make.fun/bounty/best-card-game-20261218-0000).

Out-read the Warden. Every clash, both duelists secretly commit one card and a
stance; the Warden's **tell** (⚔ Assault, 🛡 Guarded, 🌀 Trick) is shown openly,
so every hand is a decision: guard the giant, pierce the brace, feed your
same-element chain, or sacrifice a low card and bank Focus for a Surge.

- **Elements:** Ember ▲ beats Grove ◆ beats Storm ✦ beats Tide ● beats Ember — advantage is +3 power.
- **Power = rank + advantage + chain (+2) + stance** (Guard −2 and halves damage taken; Surge spends Focus for +3).
- **Traits** bend clashes: Pierce ignores Guard, Mend heals, Siphon feeds Focus, Thorn bites back.
- **The tempest rises** every 6 clashes (+1 damage), so duels always end in ~12 clashes.
- **Three Wardens:** Novice (forgiving), The Warden (counts unseen cards), Archon of Winds (near-perfect).
- Synthesised sound, keyboard (1–5, G, S, Enter) and mouse, fully offline static files.

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

## Balance playtest

The AI and rules are pure modules shared by the browser game and a Node
simulator — thousands of AI-vs-AI and strong-reader-vs-Warden duels:

```sh
node tools/simulate.mjs 600
# strong reader vs novice  win 57.5%   vs warden 49.2%   vs archon 48.5%
# average duel: ~11.7 clashes, chains and tie-bursts in every match
```

## Layout

- `game/` — the playable game (`index.html`, `style.css`, `src/engine.js` rules,
  `src/ai.js` opponent, `src/cards.js` card faces, `src/audio.js` synth sound,
  `src/main.js` table flow, `src/shots.js` screenshot scenes)
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to `/output`, writes `dossier.json`
- `screenshots/` — real renders: mid-duel table, title, victory, defeat
- `tools/simulate.mjs` — balance simulator

MIT licensed.
