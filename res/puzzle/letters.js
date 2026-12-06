// Gold 3D letters from the outlines in font.json (Inter Bold, capitals; made by scripts/font2json.py —
// AWP's three build has no font loader). Each letter is a mesh whose origin is the middle of its own
// solid, so it can zoom and turn about itself. Text is set on arcs (baseline on a circle, upright towards
// the outside, reading left to right over the top) or on a straight line.
import * as THREE from 'three';

let font = null, loading = null;
export const loadFont = () => loading ||= fetch(new URL('font.json' + new URL(import.meta.url).search, import.meta.url))
	.then(r => r.json()).then(j => { font = j; depth = stdWidth() / 3; return j; });
export const fontReady = () => font;

const BEVEL = 0.02, geos = new Map();   // in em
// every letter is as deep as a third of the standard width — an H's — so the depth is the same for all
let depth = 0;
export const depthEm = () => depth;
function stdWidth() {
	const t = font.glyphs['H'].o.split(' '); let lo = Infinity, hi = -Infinity;
	for (let i = 0, n = { M: 1, L: 1, Q: 2, C: 3 }, k = 0; i < t.length;) { const c = t[i++]; if (c === 'Z') continue; for (let j = 0; j < n[c]; j++) { const x = +t[i++]; i++; lo = Math.min(lo, x); hi = Math.max(hi, x); } }
	return (hi - lo) / font.upm;
}
function glyph(ch) {
	if (geos.has(ch)) return geos.get(ch);
	const gl = font.glyphs[ch] || font.glyphs['?'], k = 1 / font.upm, adv = gl.a * k;
	const r = { geo: null, adv, cx: 0, cy: 0 };
	if (gl.o) {
		const sp = new THREE.ShapePath(), t = gl.o.split(' ');
		for (let i = 0; i < t.length;) {
			const c = t[i++], n = () => +t[i++] * k;
			if (c === 'M') sp.moveTo(n(), n());
			else if (c === 'L') sp.lineTo(n(), n());
			else if (c === 'Q') { const cx = n(), cy = n(); sp.quadraticCurveTo(cx, cy, n(), n()); }
			else if (c === 'C') { const a = n(), b = n(), c2 = n(), d = n(); sp.bezierCurveTo(a, b, c2, d, n(), n()); }
		}
		const geo = new THREE.ExtrudeGeometry(sp.toShapes(font.ccw), { depth: depth - 2 * BEVEL, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: 0.015, bevelSegments: 2, curveSegments: 6 });
		geo.computeBoundingBox();
		const b = geo.boundingBox;
		r.cx = (b.min.x + b.max.x) / 2 - adv / 2;      // the solid's middle, from the middle of the advance on the baseline
		r.cy = (b.min.y + b.max.y) / 2;
		geo.translate(-(b.min.x + b.max.x) / 2, -r.cy, -(b.min.z + b.max.z) / 2);   // origin: the middle of the solid
		r.geo = geo;
	}
	geos.set(ch, r);
	return r;
}
export const gold = () => new THREE.MeshStandardMaterial({ color: 0xffc43d, metalness: 1, roughness: 0.27, envMapIntensity: 1.35, emissive: 0xff9a00, emissiveIntensity: 0 });

export const MAX_SPAN = 2.3;   // rad: no arc wraps further round than about 130°
const TRACK = 1.02;
export const textWidth = (text, em) => [...text.toUpperCase()].reduce((w, ch) => w + glyph(ch).adv * em * TRACK, 0);

function build(text, em, place) {   // place(centreOfAdvance m, i) → { pos, rotZ } of the baseline point
	const group = new THREE.Group(), letters = [];
	let acc = 0;
	for (const ch of [...text.toUpperCase()]) {
		const g = glyph(ch), a = g.adv * em * TRACK, mid = acc + a / 2;
		acc += a;
		if (!g.geo) continue;
		const { pos, rotZ } = place(mid), c = Math.cos(rotZ), s = Math.sin(rotZ);
		const mat = gold(), mesh = new THREE.Mesh(g.geo, mat);
		mesh.scale.setScalar(em); mesh.castShadow = true;
		// the solid's middle: the baseline point plus its offset, turned with the letter
		const base = new THREE.Vector3(pos.x + (g.cx * c - g.cy * s) * em, pos.y + (g.cx * s + g.cy * c) * em, depth * em / 2);
		mesh.position.copy(base); mesh.rotation.z = rotZ;
		letters.push({ mesh, mat, rot: rotZ, base, i: letters.length, em });
		group.add(mesh);
	}
	return { group, letters };
}
// letters of `text` on an arc of baseline radius r (m), em height em (m); shrinks to fit MAX_SPAN.
export function arcText(text, r, em) {
	let span = textWidth(text, em) / r;
	if (span > MAX_SPAN) { em *= MAX_SPAN / span; span = MAX_SPAN; }
	const out = build(text, em, mid => { const th = -span / 2 + mid / r; return { pos: new THREE.Vector3(r * Math.sin(th), r * Math.cos(th)), rotZ: -th }; });
	return { ...out, em, span, r };
}
// the same on a straight line, centred on x = 0, baseline y = 0; shrinks to fit maxWidth
export function lineText(text, em, maxWidth = Infinity) {
	const w = textWidth(text, em); if (w > maxWidth) em *= maxWidth / w;
	const width = textWidth(text, em);
	const out = build(text, em, mid => ({ pos: new THREE.Vector3(-width / 2 + mid, 0), rotZ: 0 }));
	return { ...out, em, width };
}
// two lines for a long text: split at the space that makes them most alike
export function splitLines(text) {
	const w = text.split(' ');
	if (w.length < 2) return [text];
	let best = 1, bd = Infinity;
	for (let i = 1; i < w.length; i++) { const d = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length); if (d < bd) { bd = d; best = i; } }
	return [w.slice(0, best).join(' '), w.slice(best).join(' ')];
}
export const disposeLetters = group => group.traverse(o => o.material && o.material.dispose());   // geometries are shared and cached
