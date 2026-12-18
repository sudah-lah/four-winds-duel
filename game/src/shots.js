// Screenshot scenes behind ?shot=title|table|win|loss&seed=N.
// Each scene plays the real rules forward with the real AI until the table
// shows what the scene promises — a mid-duel clash, a victory, a defeat —
// then hands the state to the same renderers a live game uses. Nothing is
// painted that the game itself could not reach.

import { commitFromHand, createMatch, makeRng, resolveClash } from './engine.js';
import { chooseAiMove } from './ai.js';
import { cardEl } from './cards.js';

// A fair, decent player: spends giants on Tricks, guards Assaults, feeds
// chains, surges to close. It reads the tell, never the Warden's card.
function fairPlayerMove(match, tell) {
  const { player } = match;
  let best = null;
  player.hand.forEach((card, index) => {
    const chain = player.chainElement === card.element && player.chainCount > 0 ? 2 : 0;
    let score = card.rank + chain;
    if (tell.id === 'trick') score += card.rank * 0.35; // punish light cards
    if (tell.id === 'assault') score -= card.rank * 0.3; // do not feed giants
    if (tell.id === 'guarded') score += card.trait === 'pierce' ? 4 : -card.rank * 0.15;
    if (!best || score > best.score) best = { index, score, card };
  });
  let stance = 'strike';
  if (tell.id === 'assault' && best.card.rank <= 6) stance = 'guard';
  if (player.focus > 0 && tell.id === 'trick' && best.card.rank >= 7) stance = 'surge';
  return { index: best.index, stance };
}

function playClashes(seed, difficulty, count, policy = fairPlayerMove) {
  const match = createMatch(seed, 'You', 'The Warden');
  const rng = makeRng(seed * 7919 + 13);
  let last = null;
  for (let i = 0; i < count && !match.over; i += 1) {
    const ai = chooseAiMove(match, difficulty, rng);
    const mine = policy(match, ai.tell);
    last = resolveClash(
      match,
      commitFromHand(match.player, mine.index, mine.stance),
      commitFromHand(match.foe, ai.index, ai.stance),
    );
  }
  return { match, rng, last };
}

function playToEnd(seed, difficulty, policy) {
  const match = createMatch(seed, 'You', 'The Warden');
  const rng = makeRng(seed * 7919 + 13);
  let guard = 0;
  while (!match.over && guard < 80) {
    guard += 1;
    const ai = chooseAiMove(match, difficulty, rng);
    const mine = policy(match, ai.tell);
    resolveClash(
      match,
      commitFromHand(match.player, mine.index, mine.stance),
      commitFromHand(match.foe, ai.index, ai.stance),
    );
  }
  return match;
}

function stageTable(seed, ui) {
  // Find a seed whose fifth clash is decisive with both duelists bloodied
  // but alive: the cover shot should sell a duel in full swing.
  let staged = null;
  for (let s = seed; s < seed + 400 && !staged; s += 1) {
    const attempt = playClashes(s, 'warden', 5);
    const { match, last } = attempt;
    if (!match.over && last && last.winner !== 'tie'
      && match.player.hp >= 12 && match.player.hp <= 23
      && match.foe.hp >= 9 && match.foe.hp <= 21) {
      staged = attempt;
    }
  }
  const { match, rng, last } = staged || playClashes(seed, 'warden', 5);
  ui.state.match = match;
  ui.state.rng = rng;
  ui.state.difficulty = 'warden';
  ui.showScreen('table');
  ui.beginClash();
  // Re-stage the just-resolved clash in the arena, over the fresh tell.
  ui.setSlot('player', cardEl(last.playerMove.card), ui.powerHtml(last.pPower));
  ui.setSlot('foe', cardEl(last.foeMove.card), ui.powerHtml(last.fPower));
  const banner = document.getElementById('arena-banner');
  banner.innerHTML = last.winner === 'player'
    ? `<span class="good"><b>You win the clash!</b></span><br>Warden takes ${last.damageToFoe} damage.`
    : `<span class="bad"><b>The Warden wins.</b></span><br>You take ${last.damageToPlayer} damage.`;
  const winnerCard = document.querySelector(
    last.winner === 'player' ? '#arena-player .card' : '#arena-foe .card',
  );
  if (winnerCard) winnerCard.classList.add('anim-winner');
  // Select the player's most exciting card so the preview panel is alive.
  let pick = 0;
  match.player.hand.forEach((card, i) => {
    if (card.rank > match.player.hand[pick].rank) pick = i;
  });
  ui.state.selected = pick;
  ui.state.stance = match.player.focus > 0 ? 'surge' : 'strike';
  ui.renderHands();
  ui.renderStances();
  ui.renderPreview();
  ui.updateClashButton();
  ui.addLog(`Clash ${last.clash} settled. The Warden commits again — read the tell.`);
  ui.addLog('Chains, Focus and the rising tempest decide long duels.');
}

function stageEnd(seed, ui, wantWin) {
  let match = null;
  for (let s = seed; s < seed + 600 && !match; s += 1) {
    const attempt = wantWin
      ? playToEnd(s, 'novice', fairPlayerMove)
      : playToEnd(s, 'archon', fairPlayerMove);
    // A defeat worth showing: the player fought, won clashes, still fell.
    const foughtWell = wantWin || (attempt.player.clashesWon >= 3 && attempt.clash >= 9);
    if (attempt.over && attempt.winner === (wantWin ? 'player' : 'foe') && foughtWell) match = attempt;
  }
  ui.state.match = match || playToEnd(seed, 'warden', fairPlayerMove);
  ui.state.difficulty = wantWin ? 'novice' : 'archon';
  ui.state.aiCommit = { index: 0, stance: 'strike', tell: { id: 'assault', icon: '⚔', label: 'Assault', hint: '' } };
  ui.renderDuelists();
  ui.renderHands();
  ui.renderStances();
  ui.showEnd();
}

export function stageShot(shot, seed, ui) {
  if (shot === 'title') {
    ui.startDuel(seed);
    ui.buildTitle();
    ui.showScreen('title');
  } else if (shot === 'win') {
    stageEnd(seed, ui, true);
  } else if (shot === 'loss') {
    stageEnd(seed, ui, false);
  } else {
    stageTable(seed, ui);
  }
}
