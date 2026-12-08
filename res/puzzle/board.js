// The pieces and their groups. A group is a rigid body: one pose (pos, quat, in the board's
// frame, y up, the table at y = 0) and each piece's fixed offset `rel` inside it. Everything that
// moves — a hand, a mouse, a fall, a flip — moves a group; the pieces follow.
import * as THREE from 'three';
import { cut, mulberry32 } from 'puzzle/cut';
import { pieceGeometry, T } from 'puzzle/piece';

export const S = 0.03;                 // a piece's edge: 3 cm, whatever the grid
export const GRAB_SLACK = 0.03;   // a pinch up to 3 cm above (or below) a piece still takes it, if it is over its middle
export const SNAP_MM = 5, SNAP_DEG = 5; // where a piece clicks home
const FLIPPED_SHARE = 0;                // loose pieces that start face down (all face up)
const UP = new THREE.Vector3(0, 1, 0);

const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);
const _q2 = new THREE.Quaternion();

export class Board {
	constructor(root, { N, seed, material }) {
		this.root = root;
		this.N = N; this.seed = seed;
		this.size = N * S;
		this.cut = cut(N, S, seed);
		this.material = material;
		this.pieces = []; this.groups = new Set(); this.meshes = [];
		this.time = 0; this.hints = 3; this.won = false; this.touched = false;
		this.onSnap = null; this.onWin = null; this.onChange = null; this.onGrab = null; this.onLand = null;
		this._glows = []; this._gid = 0;
		const wob = mulberry32(this.seed ^ 0x9e3779b9);
		for (const d of this.cut.pieces) {
			const mesh = new THREE.Mesh(pieceGeometry(d, N, S), material);
			mesh.castShadow = mesh.receiveShadow = true;
			mesh.matrixAutoUpdate = false;
			const piece = { ...d, mesh, group: null, rel: new THREE.Matrix4(), wpos: new THREE.Vector3(),
				// no two pieces cut exactly alike: ±0.1 mm in height, ±0.4° about their own axis (the picture's edges stay true, only the display shifts)
				wob: new THREE.Matrix4().makeRotationY((wob() * 2 - 1) * 0.007).setPosition(0, (wob() * 2 - 1) * 0.0001, 0) };
			mesh.userData.piece = piece;
			this.pieces.push(piece); this.meshes.push(mesh); root.add(mesh);
		}
		for (const p of this.pieces) this._solo(p, new THREE.Vector3(), new THREE.Quaternion());
	}

	dispose() {
		for (const p of this.pieces) { this.root.remove(p.mesh); p.mesh.geometry.dispose(); }
		for (const g of this._glows) { this.root.remove(g.mesh); g.mat.dispose(); }
		this._glows = [];
	}

	// ---- groups ------------------------------------------------------------------------
	_solo(p, pos, quat) {
		const g = { id: this._gid++, pos: pos.clone(), quat: quat.clone(), pieces: [p], motion: null, held: false, boxed: false, vy: 0 };
		p.rel.identity(); p.group = g; this.groups.add(g);
		this._apply(g);
		return g;
	}
	_gm(g, out = new THREE.Matrix4()) { return out.compose(g.pos, g.quat, _s); }
	_apply(g) {
		this._gm(g, _m);
		for (const p of g.pieces) {
			_m2.multiplyMatrices(_m, p.rel);
			p.wpos.setFromMatrixPosition(_m2);
			p.mesh.matrix.copy(_m2).multiply(p.wob); p.mesh.matrixWorldNeedsUpdate = true;
		}
	}
	// world (board frame) pose of a piece
	pose(p, pos = new THREE.Vector3(), quat = new THREE.Quaternion()) {
		this._gm(p.group, _m); _m2.multiplyMatrices(_m, p.rel); _m2.decompose(pos, quat, _v.set(1, 1, 1)); return { pos, quat };
	}
	up(g) { return _v.copy(UP).applyQuaternion(g.quat).y; }  // +1 face up, −1 face down

	// ---- laying out ---------------------------------------------------------------------
	// rainH > 0 (the headset, START pressed): the pieces fall from that height above the table, then land as ever
	scatter(rainH = 0) {
		const rnd = mulberry32(this.seed ^ 0x5bd1e995);
		const hx = this.size / 2 + 0.24, hz = this.size / 2 + 0.18, hole = this.size / 2 + 0.03, minD = 0.021;
		const placed = [];
		for (const g of this.groups) {
			let x = 0, z = 0;
			for (let k = 0; k < 40; k++) {
				x = (rnd() * 2 - 1) * hx; z = (rnd() * 2 - 1) * hz;
				if (Math.abs(x) < hole && Math.abs(z) < hole) continue;
				if (placed.every(q => Math.hypot(q[0] - x, q[1] - z) > minD)) break;
			}
			placed.push([x, z]);
			const yaw = rnd() * Math.PI * 2, down = rnd() < FLIPPED_SHARE;
			g.quat.setFromAxisAngle(UP, yaw);
			if (down) g.quat.multiply(_q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI));
			g.pos.set(x, T / 2 + (placed.length % 7) * 0.00035, z);
			g.motion = null; g.held = false; g.boxed = false;
			if (rainH) { g.pos.y = rainH + rnd() * 0.02; g.motion = { type: 'ballistic', v: new THREE.Vector3() }; }
			this._apply(g);
		}
		this.rained = rainH > 0;
		this.hints = 3; this.time = 0; this.won = false; this.touched = false; this._changed();
	}
	// every piece on its home spot (the debug key, and the test of the cut)
	gather() {
		this._split();
		for (const g of this.groups) { g.pos.set(g.pieces[0].home.x, T / 2, -g.pieces[0].home.y); g.quat.identity(); g.motion = null; this._apply(g); }
		this.trySnap([...this.groups][0]);
		for (const g of [...this.groups]) if (this.groups.has(g)) this.trySnap(g);
	}
	_split() { // back to one group per piece, poses kept
		const ps = this.pieces.map(p => ({ p, ...this.pose(p) }));
		this.groups.clear();
		for (const { p, pos, quat } of ps) this._solo(p, pos, quat);
	}

	// ---- picking -------------------------------------------------------------------------
	// the piece nearest to a point (board frame), by distance to its box, the topmost on a tie
	// centre: the distance to the piece's middle (a small circle round it), not to its whole body
	nearest(pt, max = 0.02, centre = false) {
		let best = null, bd = max;
		for (const p of this.pieces) {
			if (p.group.held || p.group.boxed) continue;
			const d = this.distance(p, pt, centre);
			if (d >= max) continue;
			// among overlapping ones (a grab): the smaller group first — a single piece before a joined cluster —, then the nearer, then the topmost
			const better = !best || (centre && p.group.pieces.length !== best.group.pieces.length ? p.group.pieces.length < best.group.pieces.length
				: d < bd - 1e-5 || (Math.abs(d - bd) < 1e-5 && p.wpos.y > best.wpos.y));
			if (better) { bd = d; best = p; }
		}
		return best ? { piece: best, dist: bd } : null;
	}
	distance(p, pt, centre = false) {
		this._gm(p.group, _m); _m2.multiplyMatrices(_m, p.rel).invert();
		_v.copy(pt).applyMatrix4(_m2);
		if (centre) return Math.hypot(_v.x, _v.z, Math.max(Math.abs(_v.y) - T / 2 - GRAB_SLACK, 0));   // a grab is forgiving in height: the table may be a little off the real one
		const dx = Math.max(Math.abs(_v.x) - S * 0.5, 0), dz = Math.max(Math.abs(_v.z) - S * 0.5, 0), dy = Math.max(Math.abs(_v.y) - T / 2, 0);
		return Math.hypot(dx, dy, dz);
	}

	// ---- holding, dropping, flipping -----------------------------------------------------
	grab(g) { g.motion = null; g.held = true; g.vy = 0; this.touched = true; this.onGrab && this.onGrab(g); }
	hold(g, pos, quat) {
		g.pos.copy(pos); g.quat.copy(quat);
		this._clampTable(g);
		this._apply(g);
	}
	// nothing goes through the table, however it is tilted
	_clampTable(g) {
		const tilt = Math.acos(Math.min(1, Math.abs(this.up(g)))), r = S * 0.62 * Math.sin(tilt);
		let lift = 0;
		this._gm(g, _m);
		for (const p of g.pieces) { _m2.multiplyMatrices(_m, p.rel); _v.setFromMatrixPosition(_m2); lift = Math.max(lift, T / 2 + r - _v.y); }
		g.pos.y += lift;
	}
	release(g) {
		g.held = false;
		this._startSettle(g);
	}
	_flatTarget(g) {
		const down = this.up(g) < 0;
		_v.set(1, 0, 0).applyQuaternion(g.quat);
		const yaw = Math.atan2(-_v.z, _v.x) * (1);
		const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
		if (down) q.multiply(_q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI));
		return q;
	}
	// where a flat group comes to rest: on the table, or on whatever pieces lie under it
	_restY(g) {
		let top = T / 2;
		const mine = new Set(g.pieces);
		for (const p of g.pieces) for (const q of this.pieces) {
			if (mine.has(q) || q.group.held || q.group.boxed || (q.group.motion && q.group.motion.type === 'ballistic')) continue; // only what lies still counts
			if (Math.hypot(q.wpos.x - p.wpos.x, q.wpos.z - p.wpos.z) < S * 0.8) top = Math.max(top, q.wpos.y + T);
		}
		return top; // flat, every member of a group shares the origin's height
	}
	_startSettle(g, onTable = false) {
		g.vy = 0;
		g.motion = { type: 'settle', q: this._flatTarget(g), rest: onTable ? T / 2 : this._restY(g) };
	}
	// out of the box: a thrown piece, gravity only; it lands, then settles like any dropped piece
	spill(g, v) { g.boxed = false; g.held = false; g.motion = { type: 'ballistic', v: v.clone() }; }
	flip(g) {
		if (g.held) return;
		const c = new THREE.Vector3();
		for (const p of g.pieces) c.add(p.wpos);
		c.divideScalar(g.pieces.length);
		const axis = _v.set(1, 0, 0).applyQuaternion(g.quat).setY(0).normalize().clone();
		g.motion = { type: 'flip', t: 0, c, axis, pos0: g.pos.clone(), q0: g.quat.clone(), rest: this._restY(g) };
	}

	update(dt) {
		if (!this.won) this.time += dt;
		for (const g of this.groups) {
			const m = g.motion;
			if (!m) continue;
			if (m.type === 'settle') {
				const hgt = g.pos.y - m.rest, fast = hgt < 0.03;
				if (fast) {
					const k = 1 - Math.exp(-25 * dt);
					g.pos.y += (m.rest - g.pos.y) * k;
					g.quat.slerp(m.q, k).normalize();
				} else {
					g.vy = Math.min(g.vy + 5 * dt, 0.35);   // falls slowly
					g.pos.y = Math.max(m.rest, g.pos.y - g.vy * dt);
					g.quat.slerp(m.q, 1 - Math.exp(-6 * dt)).normalize();
				}
				const y0 = g.pos.y; this._clampTable(g);
				if (g.pos.y > y0 + 1e-9) m.rest = Math.max(m.rest, g.pos.y);   // a leaning piece's corner holds it up
				this._apply(g);
				if (Math.abs(g.pos.y - m.rest) < 2e-4 && g.quat.angleTo(m.q) < 0.005) {
					g.pos.y = m.rest; g.quat.copy(m.q); g.motion = null; this._apply(g);
					this._landed(g);
				}
			} else if (m.type === 'ballistic') {
				m.v.y -= 9.81 * dt;
				g.pos.addScaledVector(m.v, dt);
				g.quat.slerp(this._flatTarget(g), 1 - Math.exp(-4 * dt));
				const rest = this._restY(g);
				if (g.pos.y <= rest && m.v.y < 0) {
					// at most two lie flat on each other, very rarely three; what would be higher hops off sideways
					const below = Math.round((rest - T / 2) / T);
					m.cap = m.cap ?? (Math.random() < 0.08 ? 2 : 1);
					if (below > m.cap && (m.bounces = (m.bounces || 0) + 1) <= 8) {
						const a = Math.random() * Math.PI * 2;
						m.v.set(Math.cos(a) * 0.35, 0.7, Math.sin(a) * 0.35); g.pos.y = rest + 0.0005;
					} else {
						g.vy = 0;
						let q = this._flatTarget(g), at = rest;
						if (below > 0 && Math.random() < 0.55) {    // leaning on the piece below, not flat
							const tilt = (7 + Math.random() * 7) * Math.PI / 180, axis = new THREE.Vector3(Math.cos(Math.random() * 6.283), 0, Math.sin(Math.random() * 6.283));
							q = new THREE.Quaternion().setFromAxisAngle(axis, tilt).multiply(q).normalize();
							at = Math.max(rest, T / 2 + S * 0.62 * Math.sin(tilt));
						}
						g.pos.y = Math.max(g.pos.y, at); g.motion = { type: 'settle', q, rest: at };
					}
				}
				this._apply(g);
			} else if (m.type === 'flip') {
				m.t = Math.min(1, m.t + dt / 0.5);
				const e = m.t * m.t * (3 - 2 * m.t);
				_q.setFromAxisAngle(m.axis, Math.PI * e);
				g.quat.copy(m.q0).premultiply(_q);
				g.pos.copy(m.pos0).sub(m.c).applyQuaternion(_q).add(m.c);
				g.pos.y += 0.03 * Math.sin(Math.PI * m.t);
				this._apply(g);
				if (m.t >= 1) this._startSettle(g);
			}
		}
		this._stepGlows(dt);
	}
	_landed(g) {
		this.trySnap(g);
		this.onLand && this.onLand(g);
		this._changed();
	}

	// ---- snapping ----------------------------------------------------------------------------
	// For a neighbour b outside g: a's pose in b's frame must be near its home offset (≤ 8 mm, ≤ 6°),
	// both face up. Then g is aligned to b's group and the two become one.
	_ideal(a, b, out) { // b's world matrix × the offset from b's home to a's home
		this._gm(b.group, _m); _m2.multiplyMatrices(_m, b.rel);
		const o = _v.set(a.home.x - b.home.x, 0, -(a.home.y - b.home.y));
		return out.copy(_m2).multiply(new THREE.Matrix4().makeTranslation(o.x, o.y, o.z));
	}
	_fits(a, b) {
		const ideal = this._ideal(a, b, new THREE.Matrix4());
		const ip = new THREE.Vector3(), iq = new THREE.Quaternion();
		ideal.decompose(ip, iq, new THREE.Vector3());
		const ap = new THREE.Vector3(), aq = new THREE.Quaternion();
		this.pose(a, ap, aq);
		return { ok: ap.distanceTo(ip) * 1000 < SNAP_MM && aq.angleTo(iq) * 180 / Math.PI < SNAP_DEG, ideal };
	}
	trySnap(g) {
		const joined = [];
		if (g.held || this.up(g) < 0.9) return joined;
		const dropped = [...g.pieces];
		for (let guard = 0; guard < this.pieces.length; guard++) {
			let hit = null;
			for (const a of dropped) {
				for (const bi of a.nb) {
					const b = this.pieces[bi];
					if (b.group === a.group || b.group.held || b.group.boxed || this.up(b.group) < 0.9) continue;
					if (this._fits(a, b).ok) { hit = [a, b]; break; }
				}
				if (hit) break;
			}
			if (!hit) break;
			const [a, b] = hit;
			// the first join moves the dropped group onto b's; later ones move the neighbour onto the merged group
			const [x, y] = joined.length ? [b, a] : [a, b];
			this._align(x, y);
			this._merge(y.group, x.group);
			joined.push([a.idx, b.idx]);
		}
		if (joined.length) {
			for (const [a, b] of joined) { this.flash(a, 0.55); this.flash(b, 0.55); }
			this.onSnap && this.onSnap(joined);
			if (this.groups.size === 1 && !this.won) { this.won = true; this.onWin && this.onWin(joined[joined.length - 1][0]); }
		}
		return joined;
	}
	// move x's group so that x sits exactly at its home offset from y
	_align(x, y) {
		const ideal = this._ideal(x, y, new THREE.Matrix4());
		const gx = new THREE.Matrix4().multiplyMatrices(ideal, new THREE.Matrix4().copy(x.rel).invert());
		gx.decompose(x.group.pos, x.group.quat, new THREE.Vector3());
		this._apply(x.group);
	}
	_merge(into, from) { // into keeps its pose; from's pieces take offsets in into's frame
		const inv = this._gm(into, new THREE.Matrix4()).invert();
		const gf = this._gm(from, new THREE.Matrix4());
		for (const p of from.pieces) {
			p.rel.multiplyMatrices(gf, p.rel).premultiply(inv);
			p.group = into; into.pieces.push(p);
		}
		this.groups.delete(from);
		into.motion = null;
		this._apply(into);
		if (!into.held) this._startSettle(into, true);   // joined, it always comes down flat onto the table
	}

	// ---- glows: a piece's outline lit for a moment (snap, hint, hover) ------------------------
	_glow(key) {
		let g = this._glows.find(x => x.key === key);
		if (!g) {
			const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
			const mesh = new THREE.Mesh(this.pieces[0].mesh.geometry, mat);
			mesh.visible = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 5;
			this.root.add(mesh);
			g = { key, mesh, mat, piece: null, matrix: null, t: 0, dur: 0, mode: 'off' };
			this._glows.push(g);
		}
		return g;
	}
	_showGlow(g, p, color, dur, mode, matrix) {
		g.mesh.geometry = p.mesh.geometry;
		g.piece = p; g.matrix = matrix || null; g.t = 0; g.dur = dur; g.mode = mode;
		g.mat.color.set(color); g.mesh.visible = true;
	}
	flash(idx, dur = 0.5) { this._showGlow(this._glow('flash' + idx), this.pieces[idx], 0xfff2c8, dur, 'fade'); }
	hover(p) {
		const g = this._glow('hover');
		if (!p) { g.mode = 'off'; g.mesh.visible = false; return; }
		if (g.mode === 'hover' && g.piece === p) return;
		this._showGlow(g, p, 0x9fd8ff, 1e9, 'hover');
	}
	_stepGlows(dt) {
		for (const g of this._glows) {
			if (g.mode === 'off') continue;
			g.t += dt;
			let o = 0;
			if (g.mode === 'fade') o = 0.6 * Math.max(0, 1 - g.t / g.dur);
			else if (g.mode === 'hover') o = 0.28;
			else if (g.mode === 'pulse') o = 0.15 + 0.4 * (0.5 + 0.5 * Math.sin(g.t * 7)) * Math.max(0, 1 - g.t / g.dur);
			g.mat.opacity = o;
			if (g.t >= g.dur || (g.mode === 'fade' && o <= 0)) { g.mode = 'off'; g.mesh.visible = false; continue; }
			if (g.matrix) g.mesh.matrix.copy(g.matrix);
			else g.mesh.matrix.copy(g.piece.mesh.matrix);
			g.mesh.matrix.multiply(_m2.makeScale(1.03, 1.6, 1.03));
			g.mesh.matrixWorldNeedsUpdate = true;
		}
	}

	// ---- hints: a loose piece that fits the biggest group, and its place ----------------------
	hint() {
		if (this.hints <= 0 || this.won) return null;
		const free = [...this.groups].filter(g => !g.boxed);
		if (!free.length) return null;
		const big = free.reduce((a, b) => (b.pieces.length > a.pieces.length ? b : a));
		const cands = [];
		for (const a of big.pieces) for (const bi of a.nb) { const b = this.pieces[bi]; if (b.group !== big && !b.group.held && !b.group.boxed) cands.push([b, a]); }
		if (!cands.length) return null;
		// prefer a piece lying face up, then any
		cands.sort((x, y) => this.up(y[0].group) - this.up(x[0].group));
		const [b, a] = cands[Math.floor(Math.random() * Math.min(3, cands.length))];
		this.hints--;
		const ideal = this._ideal(b, a, new THREE.Matrix4());
		this._showGlow(this._glow('hintPiece'), b, 0xffd27a, 3, 'pulse');
		this._showGlow(this._glow('hintPlace'), b, 0xffd27a, 3, 'pulse', ideal);
		this._changed();
		return { piece: b.idx, target: a.idx };
	}

	// ---- save / restore --------------------------------------------------------------------------
	toSave() {
		return {
			seed: this.seed, N: this.N, time: this.time, hints: this.hints,
			pieces: this.pieces.map(p => { const { pos, quat } = this.pose(p); return { p: pos.toArray(), q: quat.toArray(), g: p.group.id }; }),
		};
	}
	restore(s) {
		const poses = s.pieces.map(d => ({ pos: new THREE.Vector3().fromArray(d.p), quat: new THREE.Quaternion().fromArray(d.q), g: d.g }));
		this.groups.clear();
		const byG = new Map();
		poses.forEach((d, i) => { (byG.get(d.g) || byG.set(d.g, []).get(d.g)).push(i); });
		for (const idxs of byG.values()) {
			const a = this.pieces[idxs[0]], d = poses[idxs[0]];
			const g = this._solo(a, d.pos, d.quat);
			for (const i of idxs.slice(1)) {
				const p = this.pieces[i], e = poses[i];
				p.group = g; g.pieces.push(p);
				const pm = new THREE.Matrix4().compose(e.pos, e.quat, _s);
				p.rel.copy(this._gm(g, new THREE.Matrix4()).invert()).multiply(pm);
			}
			this._apply(g);
		}
		this.time = s.time || 0; this.hints = s.hints ?? 3; this.touched = true;
		this.won = this.groups.size === 1;
	}
	_changed() { this.onChange && this.onChange(); }
	get progress() { return 1 - (this.groups.size - 1) / (this.pieces.length - 1); }
}
