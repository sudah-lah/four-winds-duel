// Balance playtest for FOUR WINDS DUEL: thousands of AI-vs-AI duels through
// the exact engine and opponent the browser game ships. Run: node tools/simulate.mjs
// A healthy duel: the stronger reader wins more, matches end in 9–16 clashes,
// ties and chains actually happen, and no difficulty is a coin flip or a wall.

import { commitFromHand, createMatch, makeRng, resolveClash } from '../game/src/engine.js';
import { chooseAiMove } from '../game/src/ai.js';

// The "player" side is the same Warden brain at a chosen difficulty, but it
// must commit without seeing the foe's card: chooseAiMove reads match.foe
// as the mover, so swap the seats, ask, then swap back.
function playerMove(match, difficulty, rng) {
  const { player, foe } = match;
  match.player = foe;
  match.foe = player;
  const move = chooseAiMove(match, difficulty, rng);
  match.player = player;
  match.foe = foe;
  return move;
}

function playDuel(seed, playerDiff, foeDiff) {
  const match = createMatch(seed, 'Player', 'Warden');
  const rng = makeRng(seed * 104729 + 7);
  let ties = 0;
  let guard = 0;
  while (!match.over && guard < 100) {
    guard += 1;
    const mine = playerMove(match, playerDiff, rng);
    const theirs = chooseAiMove(match, foeDiff, rng);
    const report = resolveClash(
      match,
      commitFromHand(match.player, mine.index, mine.stance),
      commitFromHand(match.foe, theirs.index, theirs.stance),
    );
    if (report.winner === 'tie') ties += 1;
  }
  return { match, ties };
}

function runPair(playerDiff, foeDiff, games) {
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let clashes = 0;
  let ties = 0;
  let bestChain = 0;
  let hpLeft = 0;
  for (let i = 0; i < games; i += 1) {
    const { match, ties: t } = playDuel(100000 + i * 31, playerDiff, foeDiff);
    if (match.winner === 'player') wins += 1;
    else if (match.winner === 'foe') losses += 1;
    else draws += 1;
    clashes += match.clash;
    ties += t;
    bestChain += match.player.bestChain;
    hpLeft += Math.max(0, match.player.hp);
  }
  const pct = (n) => `${((n / games) * 100).toFixed(1)}%`;
  console.log(
    `${playerDiff.padEnd(7)} vs ${foeDiff.padEnd(7)}  win ${pct(wins)}  lose ${pct(losses)}  draw ${pct(draws)}`
    + `  avg clashes ${(clashes / games).toFixed(1)}  tie-clashes/game ${(ties / games).toFixed(2)}`
    + `  avg best chain ${(bestChain / games).toFixed(2)}  avg HP left ${(hpLeft / games).toFixed(1)}`,
  );
}

// A strong human reader: expected value over the foe cards consistent with
// the tell. This is the experience a good player should have per difficulty.
import { ELEMENT_IDS, legalStances, powerBreakdown } from '../game/src/engine.js';

function strongReaderMove(match, tell) {
  const p = match.player;
  const f = match.foe;
  const seen = new Set([...p.hand, ...p.discard, ...f.discard].map((c) => `${c.element}:${c.rank}`));
  const pool = [];
  for (const element of ELEMENT_IDS) {
    for (let rank = 2; rank <= 10; rank += 1) {
      if (seen.has(`${element}:${rank}`)) continue;
      if (tell.id === 'trick' && rank > 5) continue;
      if (tell.id === 'assault' && rank < 6) continue;
      pool.push({ element, rank, trait: null });
    }
  }
  let best = null;
  p.hand.forEach((card, index) => {
    for (const stance of legalStances(p)) {
      let value = 0;
      for (const ghost of pool) {
        const mine = powerBreakdown(p, card, stance, ghost).total;
        const theirs = powerBreakdown(f, ghost, tell.id === 'guarded' ? 'guard' : 'strike', card).total;
        if (mine > theirs) value += Math.min(7, mine - theirs);
        else if (mine < theirs) {
          let dmg = Math.min(7, theirs - mine);
          if (stance === 'guard') dmg = Math.ceil(dmg / 2);
          value -= dmg;
        } else value -= 0.8;
      }
      value /= Math.max(1, pool.length);
      value -= Math.max(0, card.rank - 7) * 0.16;
      if (stance === 'surge') value -= 1.15;
      if (!best || value > best.value) best = { index, stance, value };
    }
  });
  return best;
}

function runReader(foeDiff, games) {
  let wins = 0;
  let losses = 0;
  let clashes = 0;
  for (let i = 0; i < games; i += 1) {
    const match = createMatch(500000 + i * 17, 'Reader', 'Warden');
    const rng = makeRng(i * 7919 + 13);
    while (!match.over) {
      const ai = chooseAiMove(match, foeDiff, rng);
      const mine = strongReaderMove(match, ai.tell);
      resolveClash(
        match,
        commitFromHand(match.player, mine.index, mine.stance),
        commitFromHand(match.foe, ai.index, ai.stance),
      );
    }
    if (match.winner === 'player') wins += 1;
    else if (match.winner === 'foe') losses += 1;
    clashes += match.clash;
  }
  console.log(
    `strong reader vs ${foeDiff.padEnd(7)} win ${((wins / games) * 100).toFixed(1)}%`
    + `  lose ${((losses / games) * 100).toFixed(1)}%  avg clashes ${(clashes / games).toFixed(1)}`,
  );
}

const games = Number(process.argv[2] || 1500);
console.log(`FOUR WINDS DUEL balance simulation — ${games} duels per pairing`);
runPair('warden', 'novice', games);
runPair('warden', 'warden', games);
runPair('warden', 'archon', games);
runReader('novice', games);
runReader('warden', games);
runReader('archon', games);
