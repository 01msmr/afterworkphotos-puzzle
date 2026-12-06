// Sounds made on the spot — no files. Without haptics in hand tracking, these are the touch.
let ctx = null, muted = false;
try { muted = localStorage.getItem('awp-puzzle-sound') === 'off'; } catch { /* private mode */ }
const ac = () => {
	if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ctx = new A(); }
	if (ctx.state === 'suspended') ctx.resume();
	return ctx;
};
function tone(f, d, { type = 'sine', gain = 0.12, slide = 0, at = 0 } = {}) {
	if (muted) return;
	const c = ac(); if (!c) return;
	const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
	o.type = type; o.frequency.setValueAtTime(f, t);
	if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
	g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
	o.connect(g).connect(c.destination); o.start(t); o.stop(t + d + 0.02);
}
function noise(d, { gain = 0.05, f = 3000, at = 0 } = {}) {
	if (muted) return;
	const c = ac(); if (!c) return;
	const n = c.sampleRate * d | 0, b = c.createBuffer(1, n, c.sampleRate), x = b.getChannelData(0);
	for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
	const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
	s.buffer = b; fl.type = 'bandpass'; fl.frequency.value = f; g.gain.value = gain;
	s.connect(fl).connect(g).connect(c.destination); s.start(c.currentTime + at);
}
export const sound = {
	unlock: ac,
	get muted() { return muted; },
	setMuted(v) { muted = !!v; try { localStorage.setItem('awp-puzzle-sound', muted ? 'off' : 'on'); } catch { /* private mode */ } },
	grab() { tone(1500, 0.05, { type: 'triangle', gain: 0.06, slide: -400 }); },
	drop() { noise(0.06, { gain: 0.05, f: 2200 }); tone(240, 0.06, { gain: 0.05, slide: -80 }); },
	flip() { noise(0.1, { gain: 0.04, f: 4000 }); tone(520, 0.12, { type: 'triangle', gain: 0.05, slide: 220 }); },
	snap() { tone(880, 0.09, { type: 'triangle', gain: 0.12 }); tone(1320, 0.16, { type: 'sine', gain: 0.08, at: 0.045 }); noise(0.03, { gain: 0.06, f: 5000 }); },
	hint() { tone(660, 0.25, { gain: 0.07 }); tone(990, 0.3, { gain: 0.05, at: 0.1 }); },
	win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.7, { gain: 0.09, at: i * 0.11 })); },
};
