// FOUR WINDS DUEL — table UI and duel flow.
// The Warden commits first and shows its tell; the player answers with a
// card and a stance; the arena reveals, shakes and settles the clash.
// Rules live in engine.js, the opponent in ai.js, card faces in cards.js.

import {
  ELEMENTS, RULES, STANCES, beats, commitFromHand, createMatch,
  legalStances, makeRng, powerBreakdown, resolveClash, tempestBonus,
} from './engine.js';
import { DIFFICULTIES, chooseAiMove } from './ai.js';
import { cardEl, cardName, elementWheelEl } from './cards.js';
import { isMuted, setMuted, sfx } from './audio.js';
import { stageShot } from './shots.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

const state = {
  screen: 'title',
  difficulty: 'warden',
  match: null,
  aiCommit: null, // { index, stance, tell } — committed before the player picks
  selected: -1,
  stance: 'strike',
  busy: false,
  lastReport: null,
  rng: makeRng(1),
};

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// ---------------------------------------------------------------- screens
function showScreen(name) {
  state.screen = name;
  $('title-screen').classList.toggle('hidden', name !== 'title');
  $('end-screen').classList.toggle('hidden', name !== 'end');
}

function buildTitle() {
  const fan = $('title-fan');
  fan.innerHTML = '';
  const showcase = [
    { element: 'ember', rank: 10, trait: 'pierce' },
    { element: 'tide', rank: 9, trait: 'mend' },
    { element: 'storm', rank: 8, trait: 'siphon' },
    { element: 'grove', rank: 7, trait: 'thorn' },
  ];
  showcase.forEach((card, i) => {
    const el = cardEl(card);
    el.style.setProperty('--tilt', `${(i - 1.5) * 7}deg`);
    el.style.setProperty('--lift', `${Math.abs(i - 1.5) * 9}px`);
    fan.appendChild(el);
  });
  const row = document.querySelector('.difficulty-row');
  row.innerHTML = '';
  for (const diff of Object.values(DIFFICULTIES)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'diff-btn' + (diff.id === state.difficulty ? ' active' : '');
    btn.innerHTML = `${diff.name}<small>${diff.blurb}</small>`;
    btn.addEventListener('click', () => {
      state.difficulty = diff.id;
      sfx.pick();
      buildTitle();
    });
    row.appendChild(btn);
  }
}

// ---------------------------------------------------------------- duellists
function duelistHtml(duelist, side) {
  const pct = Math.max(0, (duelist.hp / duelist.maxHp) * 100);
  const pips = '◆'.repeat(duelist.focus) + '◇'.repeat(RULES.maxFocus - duelist.focus);
  const chain = duelist.chainCount > 0
    ? `<span class="chain-tag">🔥 ${ELEMENTS[duelist.chainElement].name} chain ×${duelist.chainCount}</span>`
    : '<span>no chain</span>';
  return `
    <div class="duelist-name"><span class="avatar">${side === 'foe' ? '🧙' : '🦸'}</span>${duelist.name}</div>
    <div class="hp-bar"><div class="hp-fill ${side}" style="width:${pct}%"></div>
      <div class="hp-text">♥ ${duelist.hp} / ${duelist.maxHp} HP</div></div>
    <div class="duelist-meta"><span>Focus <span class="focus-pips">${pips}</span></span>${chain}</div>
    <div class="duelist-meta"><span>🂠 Deck <b>${duelist.deck.length}</b></span><span>🗑 Discard <b>${duelist.discard.length}</b></span><span>Last: <b>${lastPlayed(duelist)}</b></span></div>`;
}

function lastPlayed(duelist) {
  const top = duelist.discard[duelist.discard.length - 1];
  return top ? `${ELEMENTS[top.element].glyph} ${cardName(top)} ${top.rank}` : '—';
}

function renderDuelists() {
  const { player, foe } = state.match;
  $('player-card').innerHTML = duelistHtml(player, 'player');
  $('foe-card').innerHTML = duelistHtml(foe, 'foe');
  $('clash-info').textContent = `Clash ${state.match.clash + (state.match.over ? 0 : 1)}`;
  const tempest = tempestBonus(state.match.clash + 1);
  const pill = $('tempest-info');
  pill.textContent = `🌪 Tempest +${tempest}`;
  pill.classList.toggle('hot', tempest > 0);
}

// ---------------------------------------------------------------- hands
function renderHands(dealAnim = false) {
  const { player, foe } = state.match;
  const foeHand = $('foe-hand');
  foeHand.innerHTML = '';
  foe.hand.forEach((card, i) => {
    const el = cardEl(card, { faceDown: true });
    el.style.setProperty('--tilt', `${(i - (foe.hand.length - 1) / 2) * 4}deg`);
    if (dealAnim) { el.classList.add('anim-deal'); el.style.animationDelay = `${i * 70}ms`; }
    foeHand.appendChild(el);
  });
  const hand = $('player-hand');
  hand.innerHTML = '';
  player.hand.forEach((card, i) => {
    const el = cardEl(card, {
      playable: true,
      selected: i === state.selected,
      chain: player.chainElement === card.element && player.chainCount > 0,
    });
    if (dealAnim) { el.classList.add('anim-deal'); el.style.animationDelay = `${i * 70}ms`; }
    el.addEventListener('click', () => pickCard(i));
    el.addEventListener('dblclick', () => { pickCard(i); doClash(); });
    hand.appendChild(el);
  });
}

function pickCard(index) {
  if (state.busy || state.screen !== 'table') return;
  state.selected = index;
  sfx.pick();
  renderHands();
  renderPreview();
  updateClashButton();
}

// ---------------------------------------------------------------- stance
function renderStances() {
  const box = $('stance-buttons');
  box.innerHTML = '';
  const legal = legalStances(state.match.player);
  if (!legal.includes(state.stance)) state.stance = 'strike';
  for (const stance of Object.values(STANCES)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'stance-btn' + (stance.id === state.stance ? ' active' : '');
    btn.disabled = !legal.includes(stance.id) || state.busy;
    const icon = { strike: '⚔', guard: '🛡', surge: '✨' }[stance.id];
    btn.innerHTML = `${icon} ${stance.name}${stance.id === 'surge' ? ` (${state.match.player.focus}◆)` : ''}<small>${stance.text}</small>`;
    btn.addEventListener('click', () => {
      if (state.busy) return;
      state.stance = stance.id;
      sfx.pick();
      renderStances();
      renderPreview();
    });
    box.appendChild(btn);
  }
}

function renderPreview() {
  const box = $('preview');
  const { player } = state.match;
  if (state.selected < 0 || !player.hand[state.selected]) {
    box.innerHTML = 'Pick a card below — its power breakdown appears here.';
    return;
  }
  const card = player.hand[state.selected];
  const power = powerBreakdown(player, card, state.stance, null);
  const parts = power.parts.map((p) => `${p.label} ${p.value > 0 ? '+' : ''}${p.value}`).join(' · ');
  const beatsWhat = ELEMENTS[card.element].beats;
  box.innerHTML = `<b>${cardName(card)}</b> fights at <b>${power.total}</b>`
    + ` <span style="color:var(--ink-dim)">(${parts})</span><br>`
    + `+3 more if the Warden plays ${ELEMENTS[beatsWhat].glyph} ${ELEMENTS[beatsWhat].name}.`;
}

function updateClashButton() {
  $('btn-clash').disabled = state.busy || state.selected < 0 || state.screen !== 'table';
}

// ---------------------------------------------------------------- arena
function setSlot(side, node, powerHtml = '') {
  const slot = $(side === 'foe' ? 'arena-foe' : 'arena-player');
  const body = slot.querySelector('.slot-body');
  body.innerHTML = '';
  body.appendChild(node);
  slot.querySelector('.slot-power').innerHTML = powerHtml;
  return body.firstChild;
}

function emptySlot(glyph) {
  const el = document.createElement('div');
  el.className = 'slot-empty';
  el.textContent = glyph;
  return el;
}

function renderArenaIdle() {
  const tell = state.aiCommit.tell;
  $('tell-badge').textContent = `${tell.icon} Warden: ${tell.label}`;
  setSlot('foe', cardEl(null, { faceDown: true }));
  const card = state.selected >= 0 ? state.match.player.hand[state.selected] : null;
  setSlot('player', card ? cardEl(card) : emptySlot('?'));
  $('arena-banner').innerHTML = 'The Warden has committed.<br>Answer it.';
  $('wheel-slot').innerHTML = '';
  $('wheel-slot').appendChild(elementWheelEl());
}

function powerHtml(power) {
  const parts = power.parts.map((p) => `${p.label} ${p.value > 0 ? '+' : ''}${p.value}`).join(' · ');
  return `Power ${power.total}<span class="breakdown">${parts}</span>`;
}

function floatNumber(anchorEl, text, kind) {
  const layer = $('fx-layer');
  const rect = anchorEl.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = `float-num ${kind}`;
  el.textContent = text;
  el.style.left = `${rect.left + rect.width / 2}px`;
  el.style.top = `${rect.top + rect.height / 2}px`;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 1250);
}

function burst(anchorEl, color) {
  const layer = $('fx-layer');
  const rect = anchorEl.getBoundingClientRect();
  for (let i = 0; i < 22; i += 1) {
    const spark = document.createElement('div');
    spark.className = 'spark';
    spark.style.background = color;
    spark.style.left = `${rect.left + rect.width / 2}px`;
    spark.style.top = `${rect.top + rect.height / 2}px`;
    const angle = Math.random() * Math.PI * 2;
    const dist = 55 + Math.random() * 95;
    spark.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    spark.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
    layer.appendChild(spark);
    setTimeout(() => spark.remove(), 800);
  }
}

// ---------------------------------------------------------------- log/coach
function addLog(html) {
  const li = document.createElement('li');
  li.innerHTML = html;
  const log = $('log');
  log.prepend(li);
  while (log.children.length > 14) log.lastChild.remove();
}

function coachForTell() {
  const tell = state.aiCommit.tell;
  const { player } = state.match;
  const chainNote = player.chainCount > 0
    ? ` Your <b>${ELEMENTS[player.chainElement].name} chain</b> adds +2 — feeding it keeps the fire lit.`
    : '';
  const advice = {
    assault: `A heavy card is coming. <b>Guard</b> to halve the wound, play the element that beats its likely suit, or sacrifice a low card and bank Focus.`,
    guarded: `It braces: damage it takes is halved. <b>Pierce</b> ignores Guard — or play light, keep your giants, and let it waste the stance.`,
    trick: `A light card, or one hunting your chain. This is when a <b>giant</b> earns its keep — or win cheaply with element advantage.`,
  }[tell.id];
  $('coach').innerHTML = advice + chainNote;
  $('status').textContent = `Warden tell: ${tell.label}. ${tell.hint}`;
}

// ---------------------------------------------------------------- flow
function startDuel(seed) {
  state.match = createMatch(seed, 'You', DIFFICULTIES[state.difficulty].name);
  state.rng = makeRng(seed * 7919 + 13);
  state.selected = -1;
  state.stance = 'strike';
  state.lastReport = null;
  $('log').innerHTML = '';
  addLog(`The duel begins. <b>${DIFFICULTIES[state.difficulty].name}</b> shuffles a 36-card deck, same as yours.`);
  showScreen('table');
  beginClash(true);
}

function beginClash(first = false) {
  const { match } = state;
  state.aiCommit = chooseAiMove(match, state.difficulty, state.rng);
  state.selected = -1;
  state.stance = 'strike';
  state.busy = false;
  renderDuelists();
  renderHands(first);
  renderStances();
  renderPreview();
  renderArenaIdle();
  coachForTell();
  updateClashButton();
  if (first) sfx.deal();
}

async function doClash() {
  if (state.busy || state.selected < 0 || state.screen !== 'table') return;
  state.busy = true;
  updateClashButton();
  renderStances();
  const { match } = state;
  const playerMove = commitFromHand(match.player, state.selected, state.stance);
  const foeMove = commitFromHand(match.foe, state.aiCommit.index, state.aiCommit.stance);
  state.selected = -1;
  renderHands();

  // Reveal: player's card slaps down, then the Warden's flips over.
  const pEl = setSlot('player', cardEl(playerMove.card));
  pEl.classList.add('anim-flip');
  sfx.flip();
  await wait(420);
  const fEl = setSlot('foe', cardEl(foeMove.card));
  fEl.classList.add('anim-flip');
  sfx.flip();
  await wait(520);

  const report = resolveClash(match, playerMove, foeMove);
  state.lastReport = report;
  setSlot('player', cardEl(playerMove.card), powerHtml(report.pPower));
  setSlot('foe', cardEl(foeMove.card), powerHtml(report.fPower));
  const pCard = $('arena-player').querySelector('.card');
  const fCard = $('arena-foe').querySelector('.card');

  const pName = `${ELEMENTS[playerMove.card.element].glyph} ${cardName(playerMove.card)} ${playerMove.card.rank}`;
  const fName = `${ELEMENTS[foeMove.card.element].glyph} ${cardName(foeMove.card)} ${foeMove.card.rank}`;
  if (report.winner === 'tie') {
    $('arena-banner').innerHTML = `<b>Dead even — the clash bursts!</b><br>Both take ${report.damageToPlayer}.`;
    pCard.classList.add('anim-shake'); fCard.classList.add('anim-shake');
    sfx.tie();
    addLog(`Clash ${report.clash}: ${pName} (${report.pPower.total}) ties ${fName} (${report.fPower.total}). <span class="bad">Both bleed.</span>`);
  } else if (report.winner === 'player') {
    $('arena-banner').innerHTML = `<span class="good"><b>You win the clash!</b></span><br>Warden takes ${report.damageToFoe} damage.`;
    fCard.classList.add('anim-shake'); pCard.classList.add('anim-winner');
    burst(fCard, ELEMENTS[playerMove.card.element].color);
    sfx.clash(report.damageToFoe >= 6);
    addLog(`Clash ${report.clash}: ${pName} (${report.pPower.total}) beats ${fName} (${report.fPower.total}). <span class="good">Warden −${report.damageToFoe} HP.</span>`);
  } else {
    $('arena-banner').innerHTML = `<span class="bad"><b>The Warden wins.</b></span><br>You take ${report.damageToPlayer} damage.`;
    pCard.classList.add('anim-shake'); fCard.classList.add('anim-winner');
    burst(pCard, ELEMENTS[foeMove.card.element].color);
    sfx.clash(report.damageToPlayer >= 6);
    addLog(`Clash ${report.clash}: ${fName} (${report.fPower.total}) beats ${pName} (${report.pPower.total}). <span class="bad">You −${report.damageToPlayer} HP.</span>`);
  }
  for (const event of report.events) {
    if (event.type === 'heal') { addLog(`${event.who} mends <span class="good">+${event.amount} HP</span>.`); sfx.heal(); }
    if (event.type === 'pierce') addLog(`<b>Pierce!</b> Guard is ignored.`);
    if (event.type === 'siphon') addLog(`${event.who} siphons +1 Focus.`);
  }
  if (report.damageToFoe > 0) floatNumber($('foe-card'), `−${report.damageToFoe}`, 'dmg');
  if (report.damageToPlayer > 0) floatNumber($('player-card'), `−${report.damageToPlayer}`, 'dmg');
  renderDuelists();
  $('status').textContent = $('arena-banner').textContent;
  await wait(1500);

  if (match.over) { showEnd(); return; }
  beginClash();
}

function showEnd() {
  const { match } = state;
  const won = match.winner === 'player';
  const tied = match.winner === 'tie';
  const title = $('end-title');
  title.textContent = tied ? 'MUTUAL RUIN' : won ? 'VICTORY' : 'DEFEAT';
  title.classList.toggle('defeat', !won);
  $('end-text').innerHTML = tied
    ? 'Both duelists fall in the same burst of wind. The table demands a rematch.'
    : won
      ? `The ${DIFFICULTIES[state.difficulty].name} bows over a scattered deck. You read every tell that mattered and the four winds answer to you — for now.`
      : `The ${DIFFICULTIES[state.difficulty].name} gathers its cards in silence. Study its tells, guard the assaults, and come back for the rematch.`;
  $('end-stats').innerHTML = `
    <div><b>${match.clash}</b><span>Clashes</span></div>
    <div><b>${match.player.clashesWon}</b><span>Clashes won</span></div>
    <div><b>×${match.player.bestChain}</b><span>Best chain</span></div>
    <div><b>${match.player.damageDealt}</b><span>Damage dealt</span></div>
    <div><b>${Math.max(0, match.player.hp)}</b><span>HP left</span></div>`;
  showScreen('end');
  if (won) sfx.win(); else sfx.lose();
}

// ---------------------------------------------------------------- wiring
$('btn-play').addEventListener('click', () => { sfx.deal(); startDuel((Math.random() * 1e9) | 0); });
$('btn-rematch').addEventListener('click', () => { sfx.deal(); startDuel((Math.random() * 1e9) | 0); });
$('btn-menu').addEventListener('click', () => { buildTitle(); showScreen('title'); });
$('btn-end-menu').addEventListener('click', () => { buildTitle(); showScreen('title'); });
$('btn-clash').addEventListener('click', doClash);
$('btn-rules').addEventListener('click', () => $('rules-modal').classList.remove('hidden'));
$('btn-rules-close').addEventListener('click', () => $('rules-modal').classList.add('hidden'));
$('btn-mute').addEventListener('click', () => {
  setMuted(!isMuted());
  $('btn-mute').textContent = isMuted() ? '🔇' : '🔊';
});

document.addEventListener('keydown', (event) => {
  if (state.screen === 'title' && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    startDuel((Math.random() * 1e9) | 0);
    return;
  }
  if (state.screen !== 'table' || state.busy) return;
  const num = Number(event.key);
  if (num >= 1 && num <= state.match.player.hand.length) pickCard(num - 1);
  else if (event.key === 'ArrowRight') pickCard(Math.min(state.match.player.hand.length - 1, state.selected + 1));
  else if (event.key === 'ArrowLeft') pickCard(Math.max(0, state.selected - 1));
  else if (event.key.toLowerCase() === 'g') { state.stance = state.stance === 'guard' ? 'strike' : 'guard'; renderStances(); renderPreview(); }
  else if (event.key.toLowerCase() === 's' && state.match.player.focus > 0) { state.stance = state.stance === 'surge' ? 'strike' : 'surge'; renderStances(); renderPreview(); }
  else if (event.key === 'Enter') doClash();
});

// Exposed for the screenshot scenes in shots.js: the same state and render
// functions a real game uses, staged deterministically.
export const ui = {
  state, showScreen, buildTitle, startDuel, beginClash, renderDuelists,
  renderHands, renderStances, renderPreview, setSlot, powerHtml, addLog,
  coachForTell, showEnd, updateClashButton,
};

buildTitle();
const shot = params.get('shot');
if (shot) {
  stageShot(shot, Number(params.get('seed') || 7), ui);
  requestAnimationFrame(() => requestAnimationFrame(() => { window.__shotReady = true; }));
} else {
  // A live table waits behind the title, so the first paint is already a game.
  startDuel(20261218);
  showScreen('title');
}
