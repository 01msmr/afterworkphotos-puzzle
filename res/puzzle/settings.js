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

export function createSettings({ getSize, setSize, start, sizes = [8, 12, 16] }) {
	return [
		{ key: 'size', label: 'pieceCount', options: sizes.map(n => ({ v: n, text: String(n * n) })), get: getSize, set: setSize },
		{ key: 'start', label: 'startBtn', kind: 'button', options: [{ v: 'go', text: () => t('startBtn') }], get: () => null, set: () => start && start() },
		{ key: 'lang', label: 'language', options: [{ v: 'de', text: 'DE' }, { v: 'en', text: 'EN' }], get: getLang, set: setLang },
		{ key: 'sound', label: 'sound', options: [{ v: true, text: () => t('on') }, { v: false, text: () => t('off') }], get: () => !sound.muted, set: v => sound.setMuted(!v) },
	];
}
export const isButton = s => s.kind === 'button';
export const optionText = o => (typeof o.text === 'function' ? o.text() : o.text);

const D = 0.35, STEP = D / 6, ease = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const INK = '#f1ebe0', MUTE = '#a9a296', GOLD = '#ffcf5a';

// A row of printed options, laid out from the font's own advances. Options: em (letter height of the chosen
// one's 3D letters), inactive (the printed size of the others, × em), captions: print each setting's name in
// front of its options (small, muted), align: 'left' | 'center' | 'right', decor(g, k, { xEnd, yMid, em }): extra
// printing after layout (the puzzle-piece icon).
export class ChoicePanel {
	constructor({ settings, width, height, em, inactive = 0.62, captions = false, capEm = em * 0.5, align = 'left', decor = null, gapAfter = {} }) {
		this.gapAfter = gapAfter;
		this.settings = settings; this.W = width; this.H = height; this.em0 = em; this.inactive = inactive; this.captions = captions;
		this.capEm0 = capEm; this.align = align; this.decor = decor;
		this.group = new THREE.Group();
		this.cv = document.createElement('canvas'); this.cv.width = 1024; this.cv.height = Math.round(1024 * height / width);
		this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
		this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map: this.tex, transparent: true, roughness: 0.9, metalness: 0 }));
		this.mesh.position.z = 0.0004; this.group.add(this.mesh);
		this.shown = {}; this.leaving = []; this.hover = null;
		this.enabled = () => true;          // the owner can switch it off (a panel hidden under the lid)
		this.layout(); this.draw();
	}
	// where everything goes: widths from the font, shrunk to fit the panel, placed by `align`
	layout() {
		const { em0, capEm0, inactive } = this, tw = (str, e) => (fontReady() ? textWidth(str, e) : str.length * 0.62 * e);
		const slots = [], caps = [], edge = {}; let x = 0;
		this.settings.forEach((s, gi) => {
			if (gi) x += 1.1 * em0;
			if (this.captions) { const label = t(s.label).toUpperCase(), w = tw(label, capEm0); caps.push({ label, x, w }); x += w + 0.8 * capEm0; }
			for (const o of s.options) {
				const str = optionText(o), w = Math.max(tw(str, em0), tw(str, em0 * inactive)) + (isButton(s) ? 0.9 : 0.45) * em0;
				slots.push({ setting: s, v: o.v, o, x0: x, w, str }); x += w;
			}
			if (this.gapAfter[s.key]) { edge[s.key] = x + this.gapAfter[s.key] * em0 / 2; x += this.gapAfter[s.key] * em0; }
		});
		const f = Math.min(1, this.W * 0.98 / x), start = this.align === 'left' ? -this.W / 2 : this.align === 'right' ? this.W / 2 - x * f : -x * f / 2;
		for (const sl of slots) { sl.cx = start + (sl.x0 + sl.w / 2) * f; sl.w *= f; }
		for (const c of caps) { c.cx = start + c.x * f; c.w *= f; }
		this.edges = {}; for (const key of Object.keys(edge)) this.edges[key] = start + edge[key] * f;
		this.slots = slots; this.caps = caps; this.f = f; this.em = em0 * f; this.capEm = capEm0 * f; this.xEnd = start + x * f; this.hover = null;
	}
	isActive(slot) { return slot.setting.get() === slot.v; }
	draw() {
		const { cv, W } = this, g = cv.getContext('2d'), k = cv.width / W, ym = cv.height / 2;
		g.clearRect(0, 0, cv.width, cv.height);
		g.textBaseline = 'middle';
		g.textAlign = 'left'; g.fillStyle = MUTE; g.font = `600 ${Math.round(this.capEm * k)}px system-ui, sans-serif`;
		for (const c of this.caps) g.fillText(c.label, (c.cx + W / 2) * k, ym);
		g.textAlign = 'center';
		for (const s of this.slots) {
			const x = (s.cx + W / 2) * k, active = this.isActive(s), hov = this.hover === s;
			if (isButton(s.setting)) {                 // a printed button: a gold-rimmed pill, flat (it pops in 3D when pressed)
				const w = s.w * k * 0.96, h = this.em * 1.5 * k;
				g.fillStyle = hov ? 'rgba(255,207,90,.34)' : 'rgba(255,207,90,.16)'; g.strokeStyle = GOLD; g.lineWidth = Math.max(2, this.em * k * 0.08);
				g.beginPath(); g.roundRect(x - w / 2, ym - h / 2, w, h, h / 2); g.fill(); g.stroke();
				g.fillStyle = GOLD; g.font = `700 ${Math.round(this.em * 0.8 * k)}px system-ui, sans-serif`; g.fillText(s.str, x, ym);
				continue;
			}
			if (active && fontReady()) continue;       // the chosen one stands in 3D instead (flat gold without the font)
			g.fillStyle = active || hov ? GOLD : INK; g.globalAlpha = active ? 1 : 0.8;
			g.font = `700 ${Math.round(this.em * (active ? 1 : this.inactive) * k)}px system-ui, sans-serif`; g.fillText(s.str, x, ym);
			g.globalAlpha = 1;
		}
		if (this.decor) this.decor(g, k, { xEnd: (this.xEnd + W / 2) * k, yMid: ym, em: this.em * k, at: key => (this.edges[key] + W / 2) * k });
		this.tex.needsUpdate = true;
	}
	// ---- the gold letters
	_entry(slot, instant) {
		const a = lineText(slot.str, this.em, slot.w * 0.95);
		a.group.position.set(slot.cx, -0.365 * a.em, 0);
		this.group.add(a.group);
		a.letters.forEach((L, i) => { L.delay = i * STEP; });
		return { group: a.group, letters: a.letters, t: instant ? 99 : 0, out: false, total: (a.letters.length ? (a.letters.length - 1) * STEP : 0) + D };
	}
	_drop(e) { this.group.remove(e.group); disposeLetters(e.group); }
	setActive(key, v, animate = true) {
		const slot = this.slots.find(s => s.setting.key === key && s.v === v), old = this.shown[key];
		if (!slot || (old && old.v === v)) return;
		if (old) { if (animate) { old.out = true; old.t = 0; this.leaving.push(old); } else this._drop(old); }
		delete this.shown[key];
		if (fontReady()) { const e = this._entry(slot, !animate); e.v = v; this.shown[key] = e; }
		this.draw();
	}
	sync(animate = true) { for (const s of this.settings) this.setActive(s.key, s.get(), animate); this.draw(); }
	// the language (or a label) changed: everything printed again, the letters set again
	refresh() {
		this.layout();
		for (const k of Object.keys(this.shown)) { this._drop(this.shown[k]); delete this.shown[k]; }
		for (const e of this.leaving) this._drop(e); this.leaving = [];
		this.sync(false);
	}
	// a pressed button: its letters pop in gold above the pill and go again
	pulse(slot) {
		if (!fontReady()) return;
		const e = this._entry(slot, false); e.pulse = true; this.leaving.push(e);
	}
	setHover(slot) { if (slot !== this.hover) { this.hover = slot; this.draw(); } }
	slotAt(p) {
		if (Math.abs(p.y) > this.H / 2) return null;
		return this.slots.find(s => Math.abs(p.x - s.cx) <= s.w / 2) || null;
	}
	update(dt) {
		const run = (e, i) => {
			e.t += dt;
			for (const L of e.letters) {
				const p = (e.t - L.delay) / D, m = L.mesh, q = ease(p);
				if (e.out) { m.visible = p < 1; m.scale.setScalar(L.em * (1 - 0.9 * q)); m.rotation.z = L.rot - q * Math.PI * 2; L.mat.emissiveIntensity = 0.5; }
				else { m.visible = p > 0; m.scale.setScalar(L.em * (0.1 + 0.9 * q)); m.rotation.z = L.rot + (1 - q) * Math.PI * 2; L.mat.emissiveIntensity = p < 1 ? 0.5 : 0.4 + 0.12 * Math.sin(e.t * 2.4 + i); }
			}
		};
		Object.values(this.shown).forEach(run);
		for (const e of this.leaving) { if (e.pulse && !e.out && e.t > e.total + 0.3) { e.out = true; e.t = 0; } run(e, 0); }
		this.leaving = this.leaving.filter(e => { if (e.t > e.total && (e.out || !e.pulse)) { this._drop(e); return false; } return true; });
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
					else if (armed[i] && gap < PRESS_NEAR && cool <= 0 && !p.isActive(slot)) {
						armed[i] = false; cool = COOLDOWN;
						sound.snap();
						slot.setting.set(slot.v);
						if (isButton(slot.setting)) p.pulse(slot);
						onChoose && onChoose(slot);
					}
				}
			});
			for (const p of panels) p.setHover(hov.get(p) || null);
		},
	};
}

// the jigsaw-piece icon of a puzzle box: a square with a knob out on the top and right, a notch in on the left and bottom
export function drawPiece(g, cx, cy, size, color) {
	const h = size / 2, r = size * 0.19;
	g.save(); g.fillStyle = color;
	g.fillRect(cx - h, cy - h, size, size);
	g.beginPath(); g.arc(cx, cy - h - r * 0.55, r, 0, Math.PI * 2); g.arc(cx + h + r * 0.55, cy, r, 0, Math.PI * 2); g.fill();
	g.globalCompositeOperation = 'destination-out';
	g.beginPath(); g.arc(cx - h, cy, r, 0, Math.PI * 2); g.arc(cx, cy + h, r, 0, Math.PI * 2); g.fill();
	g.restore();
}
