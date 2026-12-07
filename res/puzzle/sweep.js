// Hands on the table. Two postures with all five fingertips touching it, told apart by the palm:
//   fingers only (the palm raised, a ring of fingertips) —
//     · the other hand holds a piece: turning the fingers about their centre turns the held piece (a dial)
//     · else: the pieces inside the ring are taken along as the hand slides (separate a heap, move it);
//       lifting the fingers lets them settle (and click, if they land in place)
//   hand flat (palm on the table too) —
//     · moved, it spreads the stacks inside the hand's footprint: pieces on top of each other are pushed
//       apart and sink to the table, so a heap becomes a flat scatter
// "Inside" is the convex outline of the fingertips (flat hand: also the knuckles); nothing outside is touched.
import * as THREE from 'three';
import { S, } from 'puzzle/board';
import { T } from 'puzzle/piece';

export const TIPS = ['thumb-tip', 'index-finger-tip', 'middle-finger-tip', 'ring-finger-tip', 'pinky-finger-tip'];
export const TOUCH = 0.012, TOUCH_OFF = 0.02;        // a fingertip's surface within 1.2 cm of the table (hysteresis to 2 cm)
export const DIAL_ON = 0.02, DIAL_OFF = 0.03;
export const FLAT_PALM = 0.015, FLAT_PALM_OFF = 0.022, RAISED_PALM = 0.03;  // palm surface height: flat below, a ring above
export const MARGIN = 0.005, SPREAD_SPEED = 0.01, OVERLAP = S * 0.88;

const hull = pts => { // convex hull, monotone chain; points [x, z]
	const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
	const lo = [], up = [];
	for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
	for (const q of p.slice().reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
	return lo.slice(0, -1).concat(up.slice(0, -1));
};
export const inside = (x, z, h, margin = MARGIN) => {   // h counter-clockwise
	if (h.length < 3) return false;
	for (let i = 0; i < h.length; i++) {
		const a = h[i], b = h[(i + 1) % h.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
		if (((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / l < -margin) return false;
	}
	return true;
};

export function createSweep({ getBoard, root }) {
	const inv = new THREE.Matrix4(), v = new THREE.Vector3();
	const st = [0, 1].map(() => ({ kind: null, prev: null, c: null, cap: null, speed: 0 }));
	const loc = (j, out = new THREE.Vector3()) => out.copy(j.position).applyMatrix4(inv);

	const release = (s, board) => {
		if (s.cap) for (const g of s.cap) if (board.groups.has(g)) board._startSettle(g);
		s.cap = null;
	};

	// where the groups would come to rest, not counting the ones being carried
	const restFor = (board, g, carried) => {
		let top = T / 2;
		for (const p of g.pieces) for (const q of board.pieces) {
			if (carried.has(q.group) || q.group.held || q.group.boxed) continue;
			if (Math.hypot(q.wpos.x - p.wpos.x, q.wpos.z - p.wpos.z) < S * 0.8) top = Math.max(top, q.wpos.y + T);
		}
		return top;
	};

	return {
		state: st,
		// hands: [{ h, valid, pinching, holding }]; returns { dial: radians, from: hand index } (0 when nobody dials)
		update(dt, hands) {
			const board = getBoard();
			let dial = 0, from = -1;
			if (!board) return { dial, from };
			root.updateWorldMatrix(true, false); inv.copy(root.matrixWorld).invert();
			hands.forEach((info, i) => {
				const s = st[i], h = info.h;
				const otherHolds = hands.some((o, j) => j !== i && o.holding);   // the dial: this hand turns what the other one holds
				const tips = info.valid && (!info.pinching || otherHolds) && h.joints && TIPS.every(n => h.joints[n]) && h.joints['middle-finger-metacarpal']
					? TIPS.map(n => ({ p: loc(h.joints[n]), r: h.joints[n].jointRadius || 0.006 })) : null;
				let kind = null;
				if (tips) {
					// as a dial it is forgiving: 2 cm (3 cm once on) from the table, one fingertip (the thumb's) may lift, the palm
					// at any height, a thumb close to the index finger is no pinch — so that turning again and again keeps working
					const lim = otherHolds ? (s.kind ? DIAL_OFF : DIAL_ON) : s.kind ? TOUCH_OFF : TOUCH;
					const down = tips.filter(t => t.p.y - t.r < lim).length;
					if (otherHolds ? down >= 4 : down === 5) {
						const m = h.joints['middle-finger-metacarpal'], pm = loc(m).y - (m.jointRadius || 0.006);
						kind = otherHolds ? 'circle' : pm < (s.kind === 'flat' ? FLAT_PALM_OFF : FLAT_PALM) ? 'flat' : pm > RAISED_PALM ? 'circle' : (s.kind || null);
					}
				}
				const entered = kind && kind !== s.kind;
				if (!kind || (s.kind && kind !== s.kind)) release(s, board);
				if (!kind) { s.kind = null; s.prev = null; s.c = null; s.speed = 0; return; }
				const xz = tips.map(t => [t.p.x, t.p.z]);
				const c = [xz.reduce((a, q) => a + q[0], 0) / 5, xz.reduce((a, q) => a + q[1], 0) / 5];
				const dc = s.c ? [c[0] - s.c[0], c[1] - s.c[1]] : [0, 0];
				s.speed += (Math.hypot(dc[0], dc[1]) / Math.max(dt, 1e-3) - s.speed) * (1 - Math.exp(-12 * dt));
				const rotated = s.prev && !entered ? (() => {          // the fingers' turn about their centre, this frame
					let sn = 0, cs = 0;
					for (let k = 0; k < 5; k++) {
						const a = [s.prev[k][0] - s.c[0], -(s.prev[k][1] - s.c[1])], b = [xz[k][0] - c[0], -(xz[k][1] - c[1])];
						sn += a[0] * b[1] - a[1] * b[0]; cs += a[0] * b[0] + a[1] * b[1];
					}
					return Math.atan2(sn, cs);
				})() : 0;
				s.kind = kind;

				if (kind === 'circle') {
					if (otherHolds) { dial += rotated; from = i; }
					else {
						if (entered) {                                    // take what the ring encloses
							const hl = hull(xz), got = [];
							for (const g of board.groups) {
								if (g.held || g.boxed) continue;
								if (g.pieces.some(p => inside(p.wpos.x, p.wpos.z, hl))) got.push(g);
							}
							s.cap = got.length ? new Set(got) : null;
							if (s.cap) for (const g of s.cap) { g.motion = null; }
						}
						if (s.cap) {
							for (const g of s.cap) {
								g.pos.x += dc[0]; g.pos.z += dc[1];
								const rest = restFor(board, g, s.cap);
								g.pos.y += (rest - g.pos.y) * (1 - Math.exp(-20 * dt));
								board._apply(g);
							}
						}
					}
				} else if (s.speed > SPREAD_SPEED && !entered) {
					spread(board, h, xz, s.speed * dt);
				}
				s.prev = xz; s.c = c;
			});
			return { dial, from };
		},
		dispose() { const b = getBoard(); st.forEach(s => b && release(s, b)); },
	};

	// the flat hand: what lies on top of something else inside the hand's outline is pushed off and sinks
	function spread(board, h, xz, move) {
		const pts = xz.concat(['index-finger-metacarpal', 'pinky-finger-metacarpal'].filter(n => h.joints[n]).map(n => { const p = loc(h.joints[n]); return [p.x, p.z]; }));
		const hl = hull(pts);
		const mov = [];
		for (const g of board.groups) {
			if (g.pieces.length > 1 || g.held || g.boxed) continue;
			const p = g.pieces[0];
			if (inside(p.wpos.x, p.wpos.z, hl)) mov.push(g);
		}
		const step = Math.min(OVERLAP, Math.max(move * 1.5, 0.0004));
		const disp = new Map();
		for (const g of mov) {
			const p = g.pieces[0];
			for (const q of board.pieces) {
				if (q === p || q.group.held || q.group.boxed) continue;
				const dx = p.wpos.x - q.wpos.x, dz = p.wpos.z - q.wpos.z, d = Math.hypot(dx, dz);
				if (d >= OVERLAP) continue;
				const qMovable = q.group.pieces.length === 1 && mov.includes(q.group), dy = p.wpos.y - q.wpos.y;
				if (qMovable && dy < -T * 0.5) continue;                 // the lower one stays; the upper one moves
				const k = qMovable && Math.abs(dy) <= T * 0.5 ? 0.5 : 1;
				let ux = dx / (d || 1), uz = dz / (d || 1);
				if (d < 1e-4) { const a = Math.random() * Math.PI * 2; ux = Math.cos(a); uz = Math.sin(a); }
				const m = Math.min(OVERLAP - d, step) * k, e = disp.get(g) || [0, 0];
				disp.set(g, [e[0] + ux * m, e[1] + uz * m]);
			}
		}
		for (const [g, [dx, dz]] of disp) { g.pos.x += dx; g.pos.z += dz; board._apply(g); board._startSettle(g); }
	}
}
