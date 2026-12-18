// Synthesised sound: no audio files, just WebAudio oscillators shaped into
// card flicks, clashes and little fanfares. Starts on first user gesture.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensure() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

function tone(freq, { type = 'sine', dur = 0.15, gain = 0.12, slide = null, delay = 0 } = {}) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise({ dur = 0.12, gain = 0.08, delay = 0, freq = 1800 } = {}) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const amp = ac.createGain();
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

export const sfx = {
  pick() { noise({ dur: 0.06, gain: 0.05, freq: 2600 }); },
  deal() { noise({ dur: 0.09, gain: 0.06, freq: 2000 }); },
  flip() { noise({ dur: 0.14, gain: 0.09, freq: 1400 }); tone(520, { type: 'triangle', dur: 0.1, gain: 0.05 }); },
  clash(big = false) {
    noise({ dur: 0.22, gain: big ? 0.2 : 0.13, freq: 700 });
    tone(big ? 110 : 150, { type: 'sawtooth', dur: 0.28, gain: 0.1, slide: 55 });
    tone(880, { type: 'square', dur: 0.08, gain: 0.03 });
  },
  hurt() { tone(220, { type: 'sawtooth', dur: 0.2, gain: 0.08, slide: 110 }); },
  heal() { tone(660, { type: 'sine', dur: 0.18, gain: 0.07 }); tone(990, { type: 'sine', dur: 0.22, gain: 0.06, delay: 0.09 }); },
  tie() { tone(440, { type: 'triangle', dur: 0.2, gain: 0.09 }); tone(466, { type: 'triangle', dur: 0.24, gain: 0.09, delay: 0.05 }); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.32, gain: 0.1, delay: i * 0.13 })); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.36, gain: 0.1, delay: i * 0.16 })); },
};
