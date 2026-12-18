// The Warden: an opponent whose choices can be read and countered.
// It commits its card before the player picks (no peeking at the player's
// hand), reasoning over the cards it has not seen yet — the same information
// a sharp human would count. Its stance leaks a tell the UI shows openly:
// Assault, Guarded or Trick. Reading the tell is half the game.

import {
  ELEMENT_IDS, RULES, beats, legalStances, powerBreakdown, tempestBonus,
} from './engine.js';

export const DIFFICULTIES = {
  novice: { id: 'novice', name: 'Novice Warden', blurb: 'Learning the winds. Forgiving.', noise: 6.5, memory: 0 },
  warden: { id: 'warden', name: 'The Warden', blurb: 'Counts cards. Punishes greed.', noise: 2.0, memory: 0.5 },
  archon: { id: 'archon', name: 'Archon of Winds', blurb: 'Near-perfect counting. Bring a plan.', noise: 0.1, memory: 1 },
};

// Every card the AI cannot account for: a full deck minus its own hand,
// both discard piles, and (fairly) nothing about the player's hand.
// Weighted by how often the player has favoured each element, if remembered.
function unseenDistribution(match, difficulty) {
  const seen = new Map();
  const mark = (card) => {
    const key = `${card.element}:${card.rank}`;
    seen.set(key, (seen.get(key) || 0) + 1);
  };
  match.foe.hand.forEach(mark);
  match.foe.discard.forEach(mark);
  match.player.discard.forEach(mark);

  const favour = { ember: 1, grove: 1, storm: 1, tide: 1 };
  if (difficulty.memory > 0) {
    for (const card of match.player.discard) {
      favour[card.element] += 0.35 * difficulty.memory;
    }
  }
  const pool = [];
  for (const element of ELEMENT_IDS) {
    for (let rank = 2; rank <= 10; rank += 1) {
      const left = 1 - (seen.get(`${element}:${rank}`) || 0);
      // The player's unseen hand and deck share what is left; weight what
      // remains, softened so late-game counting stays honest, not psychic.
      if (left > 0) pool.push({ element, rank, weight: favour[element] });
    }
  }
  return pool;
}

// Expected value of one committed move against the unseen pool: damage
// dealt minus damage taken, plus the value of traits, chains and Focus.
function scoreMove(match, move, pool) {
  const { player, foe } = match;
  const tempest = tempestBonus(match.clash + 1);
  let totalWeight = 0;
  let value = 0;
  for (const ghost of pool) {
    const ghostCard = { element: ghost.element, rank: ghost.rank, trait: null };
    const mine = powerBreakdown(foe, move.card, move.stance, ghostCard).total;
    // The player is assumed to strike plainly; their chain still counts.
    const theirs = powerBreakdown(player, ghostCard, 'strike', move.card).total;
    let v = 0;
    if (mine > theirs) {
      v += Math.min(RULES.damageCap, mine - theirs) + tempest;
      if (move.card.trait === 'mend') v += foe.hp < foe.maxHp - 2 ? 2.2 : 0.4;
      if (move.card.trait === 'siphon') v += 1.1;
      if (move.card.trait === 'pierce') v += 0.8;
      // Keeping a chain alive is worth future power.
      if (foe.chainElement === move.card.element) v += 1.4;
      else v += 0.5;
    } else if (mine < theirs) {
      let dmg = Math.min(RULES.damageCap, theirs - mine) + tempest;
      if (move.stance === 'guard') dmg = Math.ceil(dmg / 2);
      v -= dmg;
      if (move.card.trait === 'thorn') v += 1.6;
      v += 0.8; // comeback Focus
    } else {
      let dmg = RULES.tieDamage + tempest;
      if (move.stance === 'guard') dmg = Math.ceil(dmg / 2);
      v -= dmg * 0.4; // both bleed; a tie while ahead on HP is fine
      v += 0.6;
    }
    // Endgame pressure: value lethal and fear death far above raw damage.
    if (player.hp <= 7 && mine > theirs) v += (8 - player.hp) * 0.7;
    if (foe.hp <= 7 && mine < theirs) v -= (8 - foe.hp) * 0.7;
    value += v * ghost.weight;
    totalWeight += ghost.weight;
  }
  let score = totalWeight ? value / totalWeight : 0;
  // Opportunity cost: burning a 10 to win by 6 wastes the card, and Focus
  // spent now cannot Surge later. Saving strength is a real strategy here.
  score -= Math.max(0, move.card.rank - 7) * 0.16;
  if (move.stance === 'surge') score -= 1.15;
  if (move.stance === 'guard') score -= 0.25;
  return score;
}

// Choose and commit the AI's move. Returns { index, stance, tell } where
// index is into foe.hand. The tell is derived from the committed move, so
// it never lies — it just does not say everything.
export function chooseAiMove(match, difficultyId, rng) {
  const difficulty = DIFFICULTIES[difficultyId] || DIFFICULTIES.warden;
  const pool = unseenDistribution(match, difficulty);
  let best = null;
  match.foe.hand.forEach((card, index) => {
    for (const stance of legalStances(match.foe)) {
      const score = scoreMove(match, { card, stance }, pool)
        + (rng() - 0.5) * 2 * difficulty.noise;
      if (!best || score > best.score) best = { index, stance, score, card };
    }
  });
  return { index: best.index, stance: best.stance, tell: tellFor(match, best) };
}

// The readable intent shown to the player before they commit.
export function tellFor(match, move) {
  const card = move.card || match.foe.hand[move.index];
  if (move.stance === 'guard') {
    return { id: 'guarded', icon: '🛡', label: 'Guarded', hint: 'It braces — Pierce and raw power break through.' };
  }
  const huntsChain = match.player.chainElement && beats(card.element, match.player.chainElement);
  if (card.rank <= 5 || huntsChain) {
    return { id: 'trick', icon: '🌀', label: 'Trick', hint: 'A light card, or one hunting your chain element.' };
  }
  return { id: 'assault', icon: '⚔', label: 'Assault', hint: 'A heavy card is coming. Guard, or out-element it.' };
}
