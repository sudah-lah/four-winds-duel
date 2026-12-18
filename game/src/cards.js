// Card faces: one DOM builder used for hands, the clash arena, discards and
// the title fan, so a card looks identical wherever it appears. Element art
// is inline SVG — flame, leaf, bolt and wave — told apart by shape and
// colour, never by text alone, and legible at thumbnail size.

import { ELEMENTS, TRAITS } from './engine.js';

const ART = {
  ember: '<path d="M52 4 C56 18 72 26 76 44 C84 34 84 24 82 16 C92 30 94 46 88 62 C80 84 62 96 46 92 C28 88 16 72 20 54 C23 40 34 32 38 20 C41 30 46 34 50 36 C46 24 47 12 52 4 Z"/><path d="M50 58 C56 66 62 70 60 80 C58 88 50 92 44 88 C36 83 36 72 42 64 C45 60 48 56 50 58 Z" opacity=".55"/>',
  grove: '<path d="M84 10 C88 48 72 80 40 90 C28 94 16 92 12 90 C16 52 38 18 84 10 Z"/><path d="M18 86 C34 62 56 38 80 16" fill="none" stroke="#fdf6e0" stroke-width="5" stroke-linecap="round" opacity=".8"/>',
  storm: '<path d="M56 4 L22 54 L44 54 L36 96 L80 40 L56 40 Z"/>',
  tide: '<path d="M6 38 C20 22 34 22 48 38 C62 54 76 54 94 34 L94 52 C78 70 62 70 48 56 C34 42 20 42 6 56 Z"/><path d="M6 66 C20 52 34 52 48 66 C62 80 76 80 94 62 L94 78 C78 94 62 94 48 82 C34 70 20 70 6 82 Z" opacity=".65"/>',
};

export function elementArt(element) {
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><g fill="currentColor">${ART[element]}</g></svg>`;
}

const EPITHETS = {
  ember: ['Cinder', 'Ashfall', 'Pyre', 'Ember', 'Forge', 'Wildfire', 'Sunscar', 'Magma', 'Phoenix'],
  grove: ['Seedling', 'Fern', 'Briar', 'Oakheart', 'Thornwall', 'Elder', 'Canopy', 'Rootking', 'Worldtree'],
  storm: ['Spark', 'Zephyr', 'Squall', 'Thunder', 'Tempest', 'Cyclone', 'Skyrend', 'Maelstrom', 'Stormlord'],
  tide: ['Droplet', 'Ripple', 'Current', 'Undertow', 'Wavecrest', 'Deepcall', 'Tsunami', 'Abyss', 'Tidequeen'],
};

export function cardName(card) {
  return EPITHETS[card.element][card.rank - 2];
}

// Build a card element. opts: { faceDown, selected, playable, small, chain }
export function cardEl(card, opts = {}) {
  const el = document.createElement(opts.playable ? 'button' : 'div');
  el.className = 'card';
  if (opts.small) el.classList.add('card-small');
  if (opts.selected) el.classList.add('card-selected');
  if (opts.chain) el.classList.add('card-chain');
  if (opts.faceDown || !card) {
    el.classList.add('card-back');
    el.innerHTML = '<div class="back-sigil">✦</div><div class="back-ring"></div>';
    el.setAttribute('aria-label', 'Face-down card');
    return el;
  }
  const meta = ELEMENTS[card.element];
  el.dataset.element = card.element;
  el.style.setProperty('--el', meta.color);
  el.style.setProperty('--el-deep', meta.deep);
  const trait = card.trait ? TRAITS[card.trait] : null;
  el.innerHTML = `
    <div class="card-top">
      <span class="card-rank">${card.rank}</span>
      <span class="card-suit">${meta.glyph}</span>
    </div>
    <div class="card-art">${elementArt(card.element)}</div>
    <div class="card-name">${cardName(card)}</div>
    <div class="card-element">${meta.name}${opts.chain ? ' · CHAIN +2' : ''}</div>
    ${trait ? `<div class="card-trait" title="${trait.text}">◆ ${trait.name}</div>` : '<div class="card-trait card-trait-none">·</div>'}
    <div class="card-bottom"><span>${meta.glyph}</span><span class="card-rank">${card.rank}</span></div>`;
  el.setAttribute('aria-label',
    `${cardName(card)}, ${meta.name} ${card.rank}${trait ? `, ${trait.name}: ${trait.text}` : ''}`);
  return el;
}

// The four-element wheel shown beside the arena: each arrow reads
// "beats the next", the whole counter-game in one glance.
export function elementWheelEl(highlight = null) {
  const order = ['ember', 'grove', 'storm', 'tide'];
  const wrap = document.createElement('div');
  wrap.className = 'wheel';
  wrap.innerHTML = '<div class="wheel-title">ELEMENTS</div>' + order.map((id, i) => {
    const meta = ELEMENTS[id];
    const next = ELEMENTS[order[(i + 1) % 4]];
    const lit = highlight === id ? ' wheel-lit' : '';
    return `<div class="wheel-row${lit}" style="--el:${meta.color}">
      <span class="wheel-glyph">${meta.glyph}</span><span>${meta.name}</span>
      <span class="wheel-beats">beats</span><span style="color:${next.color}">${next.glyph} ${next.name}</span>
    </div>`;
  }).join('') + '<div class="wheel-note">Advantage = +3 power</div>';
  return wrap;
}
