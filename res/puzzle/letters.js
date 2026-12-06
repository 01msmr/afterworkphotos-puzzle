// Gold 3D letters from the outlines in font.json (Permanent Marker, made by scripts/font2json.py — no
// font loader in AWP's three build). Text is set on arcs: baseline on a circle, each letter upright
// towards the outside, reading left to right over the top. Letters stand in the x/y plane, depth along +z.
import * as THREE from 'three';

let font = null, loading = null;
export const loadFont = () => loading ||= fetch(new URL('font.json' + new URL(import.meta.url).search, import.meta.url))
	.then(r => r.json()).then(j => (font = j));
export const fontReady = () => font;

const DEPTH = 0.2, geos = new Map();   // in em
function glyph(ch) {
	if (geos.has(ch)) return geos.get(ch);
	const gl = font.glyphs[ch] || font.glyphs['?'], k = 1 / font.upm, adv = gl.a * k;
	let geo = null;
	if (gl.o) {
		const sp = new THREE.ShapePath(), t = gl.o.split(' ');
		for (let i = 0; i < t.length;) {
			const c = t[i++], n = () => +t[i++] * k;
			if (c === 'M') sp.moveTo(n(), n());
			else if (c === 'L') sp.lineTo(n(), n());
			else if (c === 'Q') { const cx = n(), cy = n(); sp.quadraticCurveTo(cx, cy, n(), n()); }
			else if (c === 'C') { const a = n(), b = n(), c2 = n(), d = n(); sp.bezierCurveTo(a, b, c2, d, n(), n()); }
		}
		geo = new THREE.ExtrudeGeometry(sp.toShapes(), { depth: DEPTH, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.015, bevelSegments: 2, curveSegments: 3 });
		geo.translate(-adv / 2, 0, 0);   // origin: middle of the advance, on the baseline
	}
	const r = { geo, adv };
	geos.set(ch, r);
	return r;
}
export const gold = () => new THREE.MeshStandardMaterial({ color: 0xffc43d, metalness: 1, roughness: 0.27, envMapIntensity: 1.35, emissive: 0xff9a00, emissiveIntensity: 0 });

export const MAX_SPAN = 2.3;   // rad: no arc wraps further round than about 130°
// letters of `text` on an arc of baseline radius r (m) and em height em (m); shrinks to fit MAX_SPAN.
// returns { group, letters: [{ mesh, mat, theta, base, i }], em, span }
export function arcText(text, r, em, { track = 1.03 } = {}) {
	const chars = [...text];
	const width = e => chars.reduce((w, ch) => w + glyph(ch).adv * e * track, 0);
	let span = width(em) / r;
	if (span > MAX_SPAN) { em *= MAX_SPAN / span; span = MAX_SPAN; }
	const group = new THREE.Group(), letters = [];
	let acc = 0;
	chars.forEach(ch => {
		const g = glyph(ch), a = g.adv * em * track, th = -span / 2 + (acc + a / 2) / r;
		acc += a;
		if (!g.geo) return;
		const mat = gold(), mesh = new THREE.Mesh(g.geo, mat);
		mesh.scale.setScalar(em); mesh.castShadow = true; mesh.rotation.order = 'ZYX';
		const base = new THREE.Vector3(r * Math.sin(th), r * Math.cos(th), 0);
		mesh.position.copy(base); mesh.rotation.z = -th;
		letters.push({ mesh, mat, theta: th, base, i: letters.length });
		group.add(mesh);
	});
	return { group, letters, em, span };
}
export const disposeLetters = group => group.traverse(o => o.material && o.material.dispose());   // geometries are shared and cached
