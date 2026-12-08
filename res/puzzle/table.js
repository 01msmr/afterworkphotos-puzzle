// The table: in passthrough only a shadow catcher on the real table's height (what makes the
// pieces look like they lie there); in 2D and in a virtual room, a quiet dark surface as well.
import * as THREE from 'three';
import { isValid, palmFrame } from 'puzzle/hands';

function surfaceTexture() {
	const c = document.createElement('canvas'); c.width = c.height = 1024;
	const g = c.getContext('2d');
	const r = g.createRadialGradient(512, 512, 40, 512, 512, 512);
	r.addColorStop(0, '#34312d'); r.addColorStop(0.55, '#24221f'); r.addColorStop(1, '#0c0c0e');
	g.fillStyle = r; g.fillRect(0, 0, 1024, 1024);
	// a very fine grain, so the surface is not a flat colour
	const d = g.getImageData(0, 0, 1024, 1024), px = d.data;
	for (let i = 0; i < px.length; i += 4) { const n = (Math.random() - 0.5) * 7; px[i] += n; px[i + 1] += n; px[i + 2] += n; }
	g.putImageData(d, 0, 0);
	const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
	return t;
}

export function createTable(root) {
	const group = new THREE.Group();
	const shadow = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShadowMaterial({ opacity: 0.38 }));
	shadow.rotation.x = -Math.PI / 2; shadow.receiveShadow = true;
	const surface = new THREE.Mesh(new THREE.CircleGeometry(1.9, 96), new THREE.MeshStandardMaterial({ map: surfaceTexture(), roughness: 0.92, metalness: 0 }));
	surface.rotation.x = -Math.PI / 2; surface.position.y = -0.0006; surface.receiveShadow = true;
	// the frame the finished picture will fill: a hairline, nothing more
	const frame = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16 }));
	frame.position.y = 0.0004;
	group.add(surface, shadow, frame);
	root.add(group);
	return {
		group,
		setFrame(size) {
			const h = size / 2 + 0.002, p = [];
			for (const [x, z] of [[-h, -h], [h, -h], [h, h], [-h, h]]) p.push(x, 0, z);
			frame.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
		},
		// passthrough: the real table is the surface
		setPassthrough(on) { surface.visible = !on; },
	};
}

// ---- calibration: a hand laid flat on the table ------------------------------------------------
// A hand flat on the table, palm DOWN (required; if the headset's chirality turns out the other way round,
// `?flip` in the URL turns the palm's normal over), the four fingers and the palm within 2 cm in height
// (the wrist and the thumb are left out: they lift), all four fingers stretched (two fingers or a fist do not count), held still for 1 s → the table is the lower-quartile joint surface (y − radius) minus PAD.
// Its orientation is the way the fingers point.
export const FLAT_RANGE = 0.02, HOLD_S = 1, STILL = 0.012;
// The hand-tracking floats: a hand flat on the table was measured 2–3 cm too high on the Quest. The table is the lowest
// joint surface of the flat hand, minus this much more (default 0; `?pad=<cm>` in the URL to tune it in the headset).
const PAD = (() => { const v = typeof location !== 'undefined' && new URLSearchParams(location.search).get('pad'), n = v ? parseFloat(v.replace(',', '.')) : NaN; return isFinite(n) ? n / 100 : 0; })();   // 0,33 and 0.33 both read

// A finger counts as stretched when its joint chain is nearly a straight line (curled: well below).
export const STRAIGHT = 0.9;
const CHAIN = ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'];
export function stretched(h) {
	for (const f of ['index', 'middle', 'ring', 'pinky']) {
		const ps = CHAIN.map(c => h.joints[f + '-finger-' + c]).filter(Boolean).map(j => j.position);
		if (ps.length < 4) continue;   // joints not delivered: no verdict against it
		let len = 0; for (let i = 1; i < ps.length; i++) len += ps[i].distanceTo(ps[i - 1]);
		if (len < 1e-6 || ps[0].distanceTo(ps[ps.length - 1]) / len < STRAIGHT) return false;
	}
	return true;
}
export function flatHand(h, handedness = 'right') {
	if (!isValid(h) || !stretched(h)) return null;
	let lo = Infinity, hi = -Infinity, n = 0; const surf = [];
	for (const k in h.joints) {
		if (k === 'wrist' || k.startsWith('thumb')) continue;
		const j = h.joints[k], y = j.position.y;
		lo = Math.min(lo, y); hi = Math.max(hi, y); surf.push(y - (j.jointRadius || 0)); n++;
	}
	const f = palmFrame(h, handedness);
	if (!n || hi - lo > FLAT_RANGE || f.normal.y > -0.8) return null;
	surf.sort((a, b) => a - b);   // lower quartile: the median came out a touch high, the lowest would risk sinking under the real table
	return { y: surf[Math.floor(surf.length * 0.25)] - PAD, pos: f.pos.clone(), forward: f.forward };
}

// feed it every frame; `progress` runs 0 → 1, and `done` is called once with {x, y, z, yaw}
export function createCalibrator({ hands, handedness, need = 1, done, hold = () => HOLD_S, together = 0 }) {   // hold(): seconds; together: the two palms within this many metres of each other
	let t = 0, ref = null, progress = 0, ys = [];   // ys: the table height of every frame of the hold — the median is taken
	return {
		get progress() { return progress; },
		update(dt) {
			const flats = hands.map((h, i) => flatHand(h, handedness(h, i))).filter(Boolean);
			const apart = need >= 2 && together && flats.length >= 2 && flats[0].pos.distanceTo(flats[1].pos) > together;   // a deliberate gesture: the two flat hands side by side
			if (flats.length < need || apart) { t = 0; ref = null; progress = 0; ys = []; return; }
			const c = flats.reduce((a, f) => a.add(f.pos), new THREE.Vector3()).divideScalar(flats.length);
			if (!ref || c.distanceTo(ref) > STILL) { ref = c; t = 0; ys = []; }
			t += dt; const H = hold(); ys.push(flats.reduce((a, q) => a + q.y, 0) / flats.length); progress = Math.min(1, t / H);
			if (t >= H) {
				const f = flats[0], fw = flats.reduce((a, q) => a.add(q.forward), new THREE.Vector3()).setY(0).normalize();
				ys.sort((a, b) => a - b); const y = ys[Math.floor(ys.length / 2)];
				t = 0; ref = null; progress = 0; ys = [];
				done({ x: c.x, y, z: c.z, yaw: Math.atan2(-fw.x, -fw.z) });
			}
		},
	};
}
