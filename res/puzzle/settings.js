// The settings: ONE list (`createSettings`), shown three ways — as printed options on the box (the piece
// count), on the picture side of the lid along its bottom edge (all of them), and in the 2D start card.
// To add a setting: one more entry below (key, a label key from i18n.js, options, get, set) — that is all.
//
// On the box and the lid an option is printed; the chosen one is written in gold 3D
// letters that zoom in (the finale's pop) while the one before zooms out. A fingertip touching a slot
// chooses it (like the wrist menu's buttons).
import * as THREE from 'three';
import { t, getLang, setLang } from 'puzzle/i18n';
import { sound } from 'puzzle/sound';
import { lineText, textWidth, fontReady, disposeLetters } from 'puzzle/letters';
import { isValid, joint, pinchDistance } from 'puzzle/hands';

export function createSettings({ getSize, setSize, start, browse, random, hint, getHints = () => 0, canHint = () => true, quit, sizes = [7, 10, 14] }) {
	let askUntil = 0;   // quit asks first: the stop button turns red with a tick for 4 s, a second press within that ends the puzzle
	return [
		{ key: 'size', label: 'pieceCount', options: sizes.map(n => ({ v: n, text: String(n * n) })), get: getSize, set: setSize },
		{ key: 'start', label: 'startBtn', kind: 'button', options: [{ v: 'go', text: () => t('startBtn') }], get: () => null, set: () => start && start() },
		{ key: 'browse', label: 'chooseBtn', kind: 'button', style: 'ghost', options: [{ v: 'browse', text: '' }], get: () => null, set: () => browse && browse() },
		{ key: 'random', label: 'randomBtn', kind: 'button', style: 'ghost', options: [{ v: 'random', text: '' }], get: () => null, set: () => random && random() },
		{ key: 'hint', label: 'hint', kind: 'button', style: 'pill', short: () => getHints(), options: [{ v: 'hint', text: () => `${t('hint')} · ${getHints()}` }], get: () => null, set: () => hint && hint(), disabled: () => !canHint() },
		{ key: 'quit', label: 'quit', kind: 'button', style: 'stop', options: [{ v: 'quit', text: '' }], get: () => null, asking: () => performance.now() < askUntil, set: () => { if (performance.now() < askUntil) { askUntil = 0; quit && quit(); } else askUntil = performance.now() + 4000; } },
		{ key: 'lang', label: 'language', kind: 'toggle', options: [{ v: 'de', text: 'DE' }, { v: 'en', text: 'EN' }], get: getLang, set: setLang },
		{ key: 'sound', label: 'sound', kind: 'toggle', icon: 'speaker', options: [{ v: true, text: () => t('on') }, { v: false, text: () => t('off') }], get: () => !sound.muted, set: v => sound.setMuted(!v) },
	];
}
export const isButton = s => s.kind === 'button';
// a dual option is one button that flips: the speaker (sound on / off), the language code
export const isToggle = s => s.kind === 'toggle';
// what a tap on this slot sets: the slot's own value, for a toggle the other one
export const pressValue = slot => (isToggle(slot.setting) ? slot.setting.options.find(o => o.v !== slot.setting.get()).v : slot.v);
export const optionText = o => (typeof o.text === 'function' ? o.text() : o.text);

const INK = '#f1ebe0', MUTE = '#cbc4b6', GOLD = '#ffcf5a';

// A row of printed options, laid out from the font's own advances. Options: em (letter height of the chosen
// one's 3D letters), inactive (the printed size of the others, × em), captions: print each setting's name in
// front of its options (small, muted), align: 'left' | 'center' | 'right', decor(g, k, { xEnd, yMid, em }): extra
// printing after layout (the puzzle-piece icon).
export class ChoicePanel {
	constructor({ settings, width, height, em, inactive = 0.46, captions = false, capEm = em * 0.5, align = 'left', decor = null, gapAfter = {}, vertical = false, round = false }) {
		this.round = round;
		this.gapAfter = gapAfter; this.vertical = vertical;   // vertical: the options one under the other
		this.f0 = settings.length === 1 && (settings[0].style === 'stop' || settings[0].style === 'ghost') ? 1 : 0;   // a lone round button fills its panel
		this.settings = settings; this.W = width; this.H = height; this.em0 = em; this.inactive = inactive; this.captions = captions;
		this.capEm0 = capEm; this.align = align; this.decor = decor;
		this.group = new THREE.Group();
		this.cv = document.createElement('canvas'); this.cv.width = 1024; this.cv.height = Math.round(1024 * height / width);
		this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
		this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map: this.tex, transparent: true, roughness: 0.9, metalness: 0 }));
		this.mesh.position.z = 0.0004; this.group.add(this.mesh);
		this.shown = {}; this.leaving = []; this.hover = null; this.pressT = 0;
		this.enabled = () => true;          // the owner can switch it off (a panel hidden under the lid)
		this.layout(); this.draw();
	}
	// where everything goes: widths from the font, shrunk to fit the panel, placed by `align`
	layout() {
		const { em0, capEm0, inactive } = this, tw = (str, e) => (fontReady() ? textWidth(str, e) : str.length * 0.62 * e);
		if (this.vertical) {                                    // one setting, its options stacked, the first on top
			const rows = [];                                    // a toggle or a button is one row, a plain setting a row per option
			for (const s of this.settings) {
				if (isToggle(s)) { const cur = s.options.find(o => o.v === s.get()) || s.options[0]; rows.push({ setting: s, v: null, o: cur, str: optionText(cur) }); }
				else for (const o of s.options) rows.push({ setting: s, v: o.v, o, str: optionText(o) });
			}
			const n = rows.length, pitch = Math.min(this.H / n, this.em0 * (this.round ? 5.6 : 2.1));
			this.slots = rows.map((r, i) => ({ ...r, cx: 0, cy: ((n - 1) / 2 - i) * pitch, w: this.W, h: pitch }));
			this.caps = []; this.edges = {}; this.f = 1; this.em = em0; this.capEm = capEm0; this.xEnd = this.W / 2; this.hover = null;
			return;
		}
		const slots = [], caps = [], edge = {}; let x = 0;
		this.settings.forEach((s, gi) => {
			if (gi) x += 1.1 * em0;
			if (this.captions && !isButton(s) && !isToggle(s)) { const label = t(s.label).toUpperCase(), w = tw(label, capEm0); caps.push({ label, x, w }); x += w + 0.8 * capEm0; }
			if (isToggle(s)) {                                   // one slot, showing the current state
				const cur = s.options.find(o => o.v === s.get()) || s.options[0], str = optionText(cur), w = (s.icon ? 2.3 : tw(str, em0 * 0.78) / em0 + 1.5) * em0;
				slots.push({ setting: s, v: null, o: cur, x0: x, w, str }); x += w;
				return;
			}
			if (s.style === 'stop' || s.style === 'ghost') { const w = this.f0 ? this.W : 1.8 * em0; slots.push({ setting: s, v: s.options[0].v, o: s.options[0], x0: x, w, str: '' }); x += w; return; }
			for (const o of s.options) {
				const str = optionText(o), w = Math.max(tw(str, em0), tw(str, em0 * inactive)) + (isButton(s) ? 0.9 : 0.45) * em0;
				slots.push({ setting: s, v: o.v, o, x0: x, w, str }); x += w;
			}
			if (this.gapAfter[s.key]) { edge[s.key] = x + this.gapAfter[s.key] * em0 / 2; x += this.gapAfter[s.key] * em0; }
		});
		const f = this.f0 ? 1 : Math.min(1, this.W * 0.98 / x), start = this.align === 'left' ? -this.W / 2 : this.align === 'right' ? this.W / 2 - x * f : -x * f / 2;
		for (const sl of slots) { sl.cx = start + (sl.x0 + sl.w / 2) * f; sl.w *= f; sl.cy = 0; }
		for (const c of caps) { c.cx = start + c.x * f; c.w *= f; }
		this.edges = {}; for (const key of Object.keys(edge)) this.edges[key] = start + edge[key] * f;
		this.slots = slots; this.caps = caps; this.f = f; this.em = em0 * f; this.capEm = capEm0 * f; this.xEnd = start + x * f; this.hover = null;
	}
	isActive(slot) { return slot.setting.get() === slot.v; }
	draw() {
		const { cv, W } = this, g = cv.getContext('2d'), k = cv.width / W, ym0 = cv.height / 2;
		g.clearRect(0, 0, cv.width, cv.height);
		g.textBaseline = 'middle';
		g.textAlign = 'left'; g.fillStyle = MUTE; g.font = `600 ${Math.round(this.capEm * k)}px system-ui, sans-serif`;
		for (const c of this.caps) g.fillText(c.label, (c.cx + W / 2) * k, ym0);
		g.textAlign = 'center';
		for (const s of this.slots) {
			const x = (s.cx + W / 2) * k, ym = ym0 - s.cy * k, active = this.isActive(s), hov = this.hover === s;
			if (this.round && (isToggle(s.setting) || s.setting.style === 'pill')) {   // a round button: language code, speaker, hint with its count
				const set = s.setting, r = Math.min(s.w, s.h, this.em0 * 3.4) * k * 0.46, off = set.disabled && set.disabled(), sound = set.icon === 'speaker';
				g.globalAlpha = off ? 0.4 : 1; g.strokeStyle = hov && !off ? GOLD : INK; g.fillStyle = hov && !off ? 'rgba(255,207,90,.28)' : 'rgba(255,255,255,.1)'; g.lineWidth = Math.max(2, r * 0.07);
				g.beginPath(); g.arc(x, ym, r, 0, Math.PI * 2); g.fill(); g.stroke();
				if (sound) drawSpeaker(g, x, ym, r * 0.5, set.get() ? GOLD : INK, set.get());
				else if (set.short) { g.fillStyle = MUTE; g.font = `600 ${Math.round(r * 0.34)}px system-ui, sans-serif`; g.fillText(t(set.label).toUpperCase(), x, ym - r * 0.42); g.fillStyle = GOLD; g.font = `700 ${Math.round(r * 0.9)}px system-ui, sans-serif`; g.fillText(String(set.short()), x, ym + r * 0.2); }
				else { g.fillStyle = GOLD; g.font = `700 ${Math.round(r * 0.8)}px system-ui, sans-serif`; g.fillText(s.str, x, ym); }
				g.globalAlpha = 1; continue;
			}
			if (isToggle(s.setting)) {                 // a dual option: one button, it shows its state
				const w = s.w * k * 0.96, h = this.em * 1.35 * k, sound = s.setting.icon === 'speaker', on = sound ? s.setting.get() : true;
				g.strokeStyle = hov ? GOLD : INK; g.fillStyle = hov ? 'rgba(255,207,90,.28)' : 'rgba(255,255,255,.1)'; g.lineWidth = Math.max(2, this.em * k * 0.07);
				g.beginPath(); g.roundRect(x - w / 2, ym - h / 2, w, h, h / 2); g.fill(); g.stroke();
				if (sound) drawSpeaker(g, x, ym, h * 0.46, on ? GOLD : INK, on); else { g.fillStyle = GOLD; g.font = `700 ${Math.round(this.em * 0.85 * k)}px system-ui, sans-serif`; g.fillText(s.str, x, ym); }
				continue;
			}
			if (isButton(s.setting) && s.setting.style === 'ghost') {   // an invisible hit area over the printed title: a gold underline when touched
				if (hov || this.pressT > 0) { g.fillStyle = GOLD; g.fillRect(x - s.w * k * 0.46, ym + this.H * k * 0.36, s.w * k * 0.92, Math.max(3, this.H * k * 0.06)); }
				continue;
			}
			if (isButton(s.setting) && s.setting.style === 'stop') {   // quit: a small dark circle with a stop square
				const r = Math.min(cv.width, cv.height) / 2 * 0.96;
				const ask = s.setting.asking && s.setting.asking();   // asked: red with a tick — press again to end the puzzle
				g.fillStyle = ask ? 'rgba(207,36,48,.9)' : hov ? 'rgba(70,70,78,.75)' : 'rgba(28,28,34,.75)'; g.strokeStyle = INK; g.lineWidth = Math.max(2, r * 0.07);
				g.beginPath(); g.arc(x, ym, r, 0, Math.PI * 2); g.fill(); g.stroke();
				if (ask) { g.strokeStyle = '#fff'; g.lineWidth = r * 0.2; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x - r * 0.38, ym + r * 0.02); g.lineTo(x - r * 0.1, ym + r * 0.3); g.lineTo(x + r * 0.42, ym - r * 0.3); g.stroke(); }
				else { g.fillStyle = '#fff'; g.fillRect(x - r * 0.3, ym - r * 0.3, r * 0.6, r * 0.6); }
				continue;
			}
			if (isButton(s.setting) && s.setting.style === 'pill') {   // a small printed button: a light-rimmed pill with text
				const off = s.setting.disabled && s.setting.disabled(), w = s.w * k * 0.96, h = this.em * 1.35 * k;
				g.globalAlpha = off ? 0.4 : 1; g.strokeStyle = hov && !off ? GOLD : INK; g.fillStyle = hov && !off ? 'rgba(255,207,90,.28)' : 'rgba(10,25,38,.72)'; g.lineWidth = Math.max(2, this.em * k * 0.07);
				g.beginPath(); g.roundRect(x - w / 2, ym - h / 2, w, h, h / 2); g.fill(); g.stroke();
				g.fillStyle = hov && !off ? GOLD : INK; g.font = `600 ${Math.round(this.em * 0.78 * k)}px system-ui, sans-serif`; g.fillText(s.str, x, ym); g.globalAlpha = 1;
				continue;
			}
			if (isButton(s.setting)) {                 // the button: white text in a red circle, 75 % opaque, flat (brighter while pressed or hovered)
				g.fillStyle = this.pressT > 0 || hov ? 'rgba(240,58,70,.75)' : 'rgba(207,36,48,.75)'; g.beginPath(); g.arc(x, ym, Math.min(cv.width, cv.height) / 2 * 0.98, 0, Math.PI * 2); g.fill();
				g.fillStyle = '#fff'; g.font = `800 ${Math.round(this.em * 1.05 * k)}px system-ui, sans-serif`; g.fillText(s.str, x, ym);
				continue;
			}
			if (active && fontReady()) continue;       // the chosen one stands in 3D instead (flat gold without the font)
			g.fillStyle = active ? GOLD : hov ? INK : MUTE; g.globalAlpha = active ? 1 : hov ? 1 : 0.92;   // the others: smaller, lighter, dim grey — only a hover lifts them
			g.font = `${active ? 700 : 500} ${Math.round(this.em * (active ? 1 : this.inactive) * k)}px system-ui, sans-serif`; g.fillText(s.str, x, ym);
			g.globalAlpha = 1;
		}
		if (this.decor) this.decor(g, k, { xEnd: (this.xEnd + W / 2) * k, yMid: ym0, em: this.em * k, at: key => (this.edges[key] + W / 2) * k });
		this.tex.needsUpdate = true;
	}
	// ---- the gold letters
	_entry(slot, instant) {
		const a = lineText(slot.str, this.em, slot.w * 0.95);
		a.group.position.set(slot.cx, slot.cy - 0.365 * a.em, 0.0007);   // the letters stand on the print (each is already half its depth up)
		this.group.add(a.group);
		return { group: a.group, letters: a.letters, t: 99, out: false, total: 0 };
	}
	_drop(e) { this.group.remove(e.group); disposeLetters(e.group); }
	setActive(key, v, animate = true) {
		const slot = this.slots.find(s => s.setting.key === key && s.v === v), old = this.shown[key];
		if (!slot || (old && old.v === v)) return;
		if (old) this._drop(old);                      // the printed letters just change: no animation
		delete this.shown[key];
		if (fontReady()) { const e = this._entry(slot, !animate); e.v = v; this.shown[key] = e; }
		this.draw();
	}
	sync(animate = true) { for (const s of this.settings) if (!isToggle(s)) this.setActive(s.key, s.get(), animate); this.draw(); }
	// the language (or a label) changed: everything printed again, the letters set again
	refresh() {
		this.layout();
		for (const k of Object.keys(this.shown)) { this._drop(this.shown[k]); delete this.shown[k]; }
		for (const e of this.leaving) this._drop(e); this.leaving = [];
		this.sync(false);
	}
	// a pressed button: lights up for a moment
	pulse() { this.pressT = 0.25; this.draw(); }
	setHover(slot) { if (slot !== this.hover) { this.hover = slot; this.draw(); } }
	slotAt(p) {
		if (Math.abs(p.y) > this.H / 2) return null;
		if (this.vertical) return this.slots.find(s => Math.abs(p.y - s.cy) <= s.h / 2) || null;
		return this.slots.find(s => Math.abs(p.x - s.cx) <= s.w / 2) || null;
	}
	update(dt) {
		const sig = this.slots.map(s => isToggle(s.setting) ? String(s.setting.get()) + getLang() : isButton(s.setting) && s.setting.style === 'pill' ? optionText(s.o) + (s.setting.disabled && s.setting.disabled() ? 'x' : '') : s.setting.asking ? String(s.setting.asking()) : '').join('|');
		if (sig !== this._sig) { if (this._sig !== undefined) this.layout(), this.draw(); this._sig = sig; }
		if (this.pressT > 0) { this.pressT = Math.max(0, this.pressT - dt); if (!this.pressT) this.draw(); }
	}
	dispose() {
		for (const e of [...Object.values(this.shown), ...this.leaving]) disposeLetters(e.group);
		this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.tex.dispose();
	}
}

// fingers choosing: an index fingertip whose surface touches a slot (after having been 0.8 cm away) picks it.
export const PRESS_NEAR = 0, PRESS_ARM = 0.008, HOVER_Z = 0.03, COOLDOWN = 0.4;
export function createPoker({ hands, getPanels, onChoose }) {
	const armed = [true, true], inv = new THREE.Matrix4(), v = new THREE.Vector3();
	let cool = 0;
	return {
		update(dt) {
			cool -= dt;
			const panels = getPanels(), hov = new Map();
			hands.forEach((h, i) => {
				if (!isValid(h) || pinchDistance(h) < 0.03) { armed[i] = true; return; }   // a pinch grabs, it does not press
				const tip = joint(h, 'index-finger-tip'), r = tip.jointRadius || 0.006;
				for (const p of panels) {
					if (!p.enabled()) continue;
					p.group.updateWorldMatrix(true, false); inv.copy(p.group.matrixWorld).invert();
					v.copy(tip.position).applyMatrix4(inv);
					const gap = v.z - r;
					if (Math.abs(v.x) > p.W / 2 || Math.abs(v.y) > p.H / 2 || gap > HOVER_Z || gap < -0.02) { if (gap > PRESS_ARM) armed[i] = true; continue; }
					const slot = p.slotAt(v);
					if (!slot) continue;
					hov.set(p, slot);
					if (gap > PRESS_ARM) armed[i] = true;
					else if (armed[i] && gap < PRESS_NEAR && cool <= 0 && (isToggle(slot.setting) || !p.isActive(slot)) && !(slot.setting.disabled && slot.setting.disabled())) {
						armed[i] = false; cool = COOLDOWN;
						sound.snap();
						slot.setting.set(pressValue(slot));
						if (isButton(slot.setting)) p.pulse(slot);
						onChoose && onChoose(slot);
					}
				}
			});
			for (const p of panels) p.setHover(hov.get(p) || null);
		},
	};
}

// the jigsaw-piece icon of a puzzle box: a square with a round-headed knob out on the top and right, a notch in on the bottom and left
export function drawPiece(g, cx, cy, size, color) {
	const L = size * 0.74, x0 = cx - L / 2 - L * 0.1, y0 = cy - L / 2 + L * 0.1, x1 = x0 + L, y1 = y0 + L;
	// an edge from (ax, ay) to (bx, by); (ox, oy) points outwards; k = +1 a knob, -1 a notch
	const edge = (ax, ay, bx, by, ox, oy, k) => {
		const P = (u, v) => [ax + (bx - ax) * u + ox * L * v * k, ay + (by - ay) * u + oy * L * v * k];
		const C = (u1, v1, u2, v2, u3, v3) => g.bezierCurveTo(...P(u1, v1), ...P(u2, v2), ...P(u3, v3));
		g.lineTo(...P(0.4, 0)); C(0.4, 0.07, 0.31, 0.11, 0.31, 0.2); C(0.31, 0.33, 0.69, 0.33, 0.69, 0.2); C(0.69, 0.11, 0.6, 0.07, 0.6, 0); g.lineTo(bx, by);
	};
	g.save(); g.fillStyle = color;
	g.beginPath(); g.moveTo(x0, y0);
	edge(x0, y0, x1, y0, 0, -1, 1); edge(x1, y0, x1, y1, 1, 0, 1); edge(x1, y1, x0, y1, 0, 1, -1); edge(x0, y1, x0, y0, -1, 0, -1);
	g.closePath(); g.fill(); g.restore();
}

// the speaker of a sound button: a body and cone, waves when on, a slash when off
function drawSpeaker(g, cx, cy, r, color, on) {
	cx -= r * (on ? 0.325 : 0.1);   // the whole glyph (speaker and waves, or the slash) is centred on the given point
	g.save(); g.fillStyle = g.strokeStyle = color; g.lineWidth = r * 0.22; g.lineCap = 'round';
	const x = cx - r * 0.7;
	g.beginPath(); g.moveTo(x, cy - r * 0.35); g.lineTo(x + r * 0.45, cy - r * 0.35); g.lineTo(x + r * 1.05, cy - r * 0.9); g.lineTo(x + r * 1.05, cy + r * 0.9); g.lineTo(x + r * 0.45, cy + r * 0.35); g.lineTo(x, cy + r * 0.35); g.closePath(); g.fill();
	if (on) { for (const k of [0.55, 1]) { g.beginPath(); g.arc(x + r * 1.05, cy, r * k, -0.8, 0.8); g.stroke(); } }
	else { g.globalAlpha = 0.9; g.beginPath(); g.moveTo(cx - r * 0.9, cy + r * 1.0); g.lineTo(cx + r * 1.1, cy - r * 1.0); g.stroke(); }
	g.restore();
}
