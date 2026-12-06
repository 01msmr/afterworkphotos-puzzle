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
import { lineText, fontReady, disposeLetters } from 'puzzle/letters';
import { isValid, joint, pinchDistance } from 'puzzle/hands';

export function createSettings({ getSize, setSize, sizes = [8, 12, 16] }) {
	return [
		{ key: 'size', label: 'pieceCount', options: sizes.map(n => ({ v: n, text: String(n * n) })), get: getSize, set: setSize },
		{ key: 'lang', label: 'language', options: [{ v: 'de', text: 'DE' }, { v: 'en', text: 'EN' }], get: getLang, set: setLang },
		{ key: 'sound', label: 'sound', options: [{ v: true, text: () => t('on') }, { v: false, text: () => t('off') }], get: () => !sound.muted, set: v => sound.setMuted(!v) },
	];
}
export const optionText = o => (typeof o.text === 'function' ? o.text() : o.text);

const D = 0.35, STEP = D / 6, ease = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const INK = '#f1ebe0', MUTE = '#a9a296', GOLD = '#ffcf5a';

export class ChoicePanel {
	// settings: the entries shown; width/height in m; em: letter height of the 3D text; bg: a dark strip behind
	constructor({ settings, width, height, em, bg = false }) {
		this.settings = settings; this.W = width; this.H = height; this.em = em; this.bg = bg;
		this.group = new THREE.Group();
		const n = settings.reduce((a, s) => a + s.options.length, 0), g = settings.length;
		const sw = width / (n + 0.5 * (g - 1)), gap = 0.5 * sw;
		this.slots = []; this.groups = []; let x = -width / 2;
		for (const s of settings) {
			const x0 = x;
			for (const o of s.options) { this.slots.push({ setting: s, v: o.v, o, cx: x + sw / 2, w: sw }); x += sw; }
			this.groups.push({ setting: s, cx: (x0 + x) / 2 });
			x += gap;
		}
		this.cv = document.createElement('canvas'); this.cv.width = 1024; this.cv.height = Math.round(1024 * height / width);
		this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
		this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map: this.tex, transparent: true, roughness: 0.9, metalness: 0 }));
		this.mesh.position.z = 0.0004; this.group.add(this.mesh);
		this.shown = {}; this.leaving = []; this.hover = null;
		this.enabled = () => true;          // the owner can switch it off (a panel hidden under the lid)
		this.draw();
	}
	isActive(slot) { return slot.setting.get() === slot.v; }
	draw() {
		const { cv, W, H } = this, g = cv.getContext('2d'), k = cv.width / W;
		g.clearRect(0, 0, cv.width, cv.height);
		if (this.bg) { g.fillStyle = 'rgba(22,20,18,.82)'; g.beginPath(); g.roundRect(0, 0, cv.width, cv.height, cv.height * 0.18); g.fill(); }
		g.textAlign = 'center'; g.textBaseline = 'middle';
		g.fillStyle = MUTE; g.font = `600 ${Math.round(H * 0.105 * k)}px system-ui, sans-serif`;
		for (const gr of this.groups) g.fillText(t(gr.setting.label).toUpperCase(), (gr.cx + W / 2) * k, cv.height * 0.17);
		const fs = Math.round(this.em * k * 0.98);
		for (const s of this.slots) {
			const x = (s.cx + W / 2) * k, active = this.isActive(s), hov = this.hover === s;
			if (!active || !fontReady()) {          // printed; the chosen one stands in 3D instead (flat gold without the font)
				g.fillStyle = active ? GOLD : hov ? GOLD : INK; g.globalAlpha = active ? 1 : 0.82;
				g.font = `700 ${fs}px system-ui, sans-serif`; g.fillText(optionText(s.o), x, cv.height * 0.56);
				g.globalAlpha = 1;
			}
		}
		this.tex.needsUpdate = true;
	}
	// ---- the gold letters
	_entry(slot, instant) {
		const a = lineText(optionText(slot.o), this.em, slot.w * 0.9);
		a.group.position.set(slot.cx, -0.365 * a.em - 0.06 * this.H, 0);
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
		for (const k of Object.keys(this.shown)) { this._drop(this.shown[k]); delete this.shown[k]; }
		for (const e of this.leaving) this._drop(e); this.leaving = [];
		this.sync(false);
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
		for (const e of this.leaving) run(e, 0);
		this.leaving = this.leaving.filter(e => { if (e.t > e.total) { this._drop(e); return false; } return true; });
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
						onChoose && onChoose(slot);
					}
				}
			});
			for (const p of panels) p.setHover(hov.get(p) || null);
		},
	};
}
