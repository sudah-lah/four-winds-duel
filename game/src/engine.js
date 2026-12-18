// FOUR WINDS DUEL — pure clash rules. No DOM in here: the browser UI and the
// Node balance simulator (tools/simulate.mjs) both play by these functions,
// so what the simulator measures is exactly what a player faces.
//
// A duel in one breath: both duelists secretly commit one card and a stance,
// the cards clash, the stronger effective power wounds the other duelist.
// Element advantage, same-element chains and spent Focus bend the numbers,
// so a low card in the right element can fell a giant — and every hand is
// a decision about what to spend now and what to keep for the next clash.

export const ELEMENTS = {
  ember: { id: 'ember', name: 'Ember', glyph: '▲', beats: 'grove', color: '#ff7a3c', deep: '#8a2b12' },
  grove: { id: 'grove', name: 'Grove', glyph: '◆', beats: 'storm', color: '#7ed957', deep: '#1e5c2e' },
  storm: { id: 'storm', name: 'Storm', glyph: '✦', beats: 'tide', color: '#ffd94d', deep: '#7a5a00' },
  tide: { id: 'tide', name: 'Tide', glyph: '●', beats: 'ember', color: '#4dc3ff', deep: '#124a7a' },
};
export const ELEMENT_IDS = Object.keys(ELEMENTS);

// Card traits, printed on the card face. Each one bends a clash differently.
export const TRAITS = {
  pierce: { id: 'pierce', name: 'Pierce', text: 'Ignores Guard' },
  mend: { id: 'mend', name: 'Mend', text: 'Heal 3 on a win' },
  siphon: { id: 'siphon', name: 'Siphon', text: '+1 Focus on a win' },
  thorn: { id: 'thorn', name: 'Thorn', text: 'Foe takes 2 even if you lose' },
};

export const STANCES = {
  strike: { id: 'strike', name: 'Strike', text: 'No modifier' },
  guard: { id: 'guard', name: 'Guard', text: '−2 power, halve damage taken' },
  surge: { id: 'surge', name: 'Surge', text: 'Spend 1 Focus for +3 power' },
};

export const RULES = {
  startHp: 26,
  handSize: 5,
  startFocus: 1,
  maxFocus: 3,
  advantageBonus: 3,
  chainBonus: 2,
  surgeBonus: 3,
  guardPenalty: 2,
  damageCap: 7,
  tieDamage: 2,
  tempestEvery: 6, // every 6th clash the tempest adds +1 damage, forever
};

export function beats(a, b) {
  return ELEMENTS[a].beats === b;
}

// Deterministic RNG (mulberry32) so seeded games and screenshot scenes repeat.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cardSeq = 0;
export function makeCard(element, rank, trait = null) {
  cardSeq += 1;
  return { uid: cardSeq, element, rank, trait };
}

// One duelist's deck: every element at ranks 2–10 (36 cards). Traits ride on
// a seeded quarter of the deck, never on the two lowest ranks, so a trait
// card is always a real choice between its number and its trick.
export function buildDeck(rng) {
  const traitIds = Object.keys(TRAITS);
  const deck = [];
  for (const element of ELEMENT_IDS) {
    for (let rank = 2; rank <= 10; rank += 1) {
      const trait = rank >= 4 && rng() < 0.3
        ? traitIds[Math.floor(rng() * traitIds.length)]
        : null;
      deck.push(makeCard(element, rank, trait));
    }
  }
  return shuffle(deck, rng);
}

export function shuffle(cards, rng) {
  const out = cards.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function makeDuelist(name, rng) {
  return {
    name,
    hp: RULES.startHp,
    maxHp: RULES.startHp,
    focus: RULES.startFocus,
    hand: [],
    deck: buildDeck(rng),
    discard: [],
    chainElement: null, // element of the last clash this duelist won
    chainCount: 0,
    clashesWon: 0,
    bestChain: 0,
    damageDealt: 0,
  };
}

export function createMatch(seed, playerName = 'You', foeName = 'The Warden') {
  const rng = makeRng(seed);
  const match = {
    seed,
    rng,
    clash: 0,
    player: makeDuelist(playerName, rng),
    foe: makeDuelist(foeName, rng),
    log: [],
    over: false,
    winner: null,
  };
  drawUp(match.player, rng);
  drawUp(match.foe, rng);
  return match;
}

export function drawUp(duelist, rng) {
  while (duelist.hand.length < RULES.handSize) {
    if (duelist.deck.length === 0) {
      if (duelist.discard.length === 0) return;
      duelist.deck = shuffle(duelist.discard, rng);
      duelist.discard = [];
    }
    duelist.hand.push(duelist.deck.pop());
  }
}

// The number a committed card fights with, itemised so the UI can show the
// arithmetic and the AI can reason about the same total.
export function powerBreakdown(duelist, card, stance, foeCard) {
  const parts = [{ label: `Rank ${card.rank}`, value: card.rank }];
  if (foeCard && beats(card.element, foeCard.element)) {
    parts.push({ label: `${ELEMENTS[card.element].name} beats ${ELEMENTS[foeCard.element].name}`, value: RULES.advantageBonus });
  }
  if (duelist.chainElement === card.element && duelist.chainCount > 0) {
    parts.push({ label: `Chain ×${duelist.chainCount}`, value: RULES.chainBonus });
  }
  if (stance === 'surge') parts.push({ label: 'Surge', value: RULES.surgeBonus });
  if (stance === 'guard') parts.push({ label: 'Guard', value: -RULES.guardPenalty });
  return { parts, total: parts.reduce((sum, p) => sum + p.value, 0) };
}

export function tempestBonus(clashNumber) {
  return Math.floor(clashNumber / RULES.tempestEvery);
}

function applyDamage(target, amount, events, why) {
  const dealt = Math.max(0, Math.min(amount, target.hp));
  target.hp -= dealt;
  events.push({ type: 'damage', who: target.name, amount: dealt, why });
  return dealt;
}

// Resolve one committed clash. Both moves are { card, stance }; the cards
// must already be out of their owners' hands. Mutates the match and returns
// a report the UI animates and the simulator tallies.
export function resolveClash(match, playerMove, foeMove) {
  match.clash += 1;
  const { player, foe } = match;
  const events = [];
  for (const [duelist, move] of [[player, playerMove], [foe, foeMove]]) {
    if (move.stance === 'surge') {
      duelist.focus = Math.max(0, duelist.focus - 1);
      events.push({ type: 'surge', who: duelist.name });
    }
  }
  const pPower = powerBreakdown(player, playerMove.card, playerMove.stance, foeMove.card);
  const fPower = powerBreakdown(foe, foeMove.card, foeMove.stance, playerMove.card);
  const tempest = tempestBonus(match.clash);
  const report = {
    clash: match.clash,
    playerMove, foeMove, pPower, fPower, tempest,
    winner: null, damageToPlayer: 0, damageToFoe: 0, events,
  };

  if (pPower.total === fPower.total) {
    // A dead-even clash bursts: both duelists bleed, both gather Focus.
    report.winner = 'tie';
    for (const [duelist, move, key] of [
      [player, playerMove, 'damageToPlayer'],
      [foe, foeMove, 'damageToFoe'],
    ]) {
      let dmg = RULES.tieDamage + tempest;
      if (move.stance === 'guard') dmg = Math.ceil(dmg / 2);
      report[key] = applyDamage(duelist, dmg, events, 'clash burst');
      duelist.focus = Math.min(RULES.maxFocus, duelist.focus + 1);
      duelist.chainElement = null;
      duelist.chainCount = 0;
    }
  } else {
    const playerWon = pPower.total > fPower.total;
    const winner = playerWon ? player : foe;
    const loser = playerWon ? foe : player;
    const winMove = playerWon ? playerMove : foeMove;
    const loseMove = playerWon ? foeMove : playerMove;
    report.winner = playerWon ? 'player' : 'foe';
    let dmg = Math.min(RULES.damageCap, Math.abs(pPower.total - fPower.total)) + tempest;
    const pierces = winMove.card.trait === 'pierce';
    if (loseMove.stance === 'guard' && !pierces) dmg = Math.ceil(dmg / 2);
    if (pierces && loseMove.stance === 'guard') events.push({ type: 'pierce', who: winner.name });
    const dealt = applyDamage(loser, dmg, events, 'clash');
    winner.damageDealt += dealt;
    if (playerWon) report.damageToFoe = dealt; else report.damageToPlayer = dealt;

    // Chain: winning again with the same element keeps the fire lit.
    if (winner.chainElement === winMove.card.element) winner.chainCount += 1;
    else { winner.chainElement = winMove.card.element; winner.chainCount = 1; }
    winner.bestChain = Math.max(winner.bestChain, winner.chainCount);
    winner.clashesWon += 1;
    loser.chainElement = null;
    loser.chainCount = 0;
    // Comeback Focus for the loser keeps a runaway duel tense.
    loser.focus = Math.min(RULES.maxFocus, loser.focus + 1);

    if (winMove.card.trait === 'mend' && winner.hp > 0) {
      const healed = Math.min(3, winner.maxHp - winner.hp);
      winner.hp += healed;
      if (healed > 0) events.push({ type: 'heal', who: winner.name, amount: healed });
    }
    if (winMove.card.trait === 'siphon') {
      winner.focus = Math.min(RULES.maxFocus, winner.focus + 1);
      events.push({ type: 'siphon', who: winner.name });
    }
    if (loseMove.card.trait === 'thorn' && winner.hp > 0) {
      const thorn = applyDamage(winner, 2, events, 'thorn');
      if (playerWon) report.damageToPlayer += thorn; else report.damageToFoe += thorn;
    }
  }

  player.discard.push(playerMove.card);
  foe.discard.push(foeMove.card);
  drawUp(player, match.rng);
  drawUp(foe, match.rng);

  if (player.hp <= 0 || foe.hp <= 0) {
    match.over = true;
    match.winner = player.hp === foe.hp ? 'tie' : player.hp > foe.hp ? 'player' : 'foe';
  }
  match.log.push(report);
  return report;
}

// Take a card out of a hand by index, returning the committed move.
export function commitFromHand(duelist, index, stance) {
  const [card] = duelist.hand.splice(index, 1);
  return { card, stance };
}

export function legalStances(duelist) {
  const stances = ['strike', 'guard'];
  if (duelist.focus > 0) stances.push('surge');
  return stances;
}
