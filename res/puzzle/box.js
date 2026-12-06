// The box: small, square (18 × 18 × 6 cm), on the table, the pieces inside, the lid showing the
// photo — the picture to puzzle by, which stays graspable once taken off. Lift the lid; take the
// box in a hand and tip it past 100° and the pieces pour out (gravity and the table, no physics
// engine; they land and settle like any dropped piece). Headset only — in 2D the pieces are
// scattered at once. Both the box and the lid are "things" for the hands: pos, quat, grab, hold, release.
import * as THREE from 'three';
import { T, cardboardNormal } from 'puzzle/piece';

export const BOX = { w: 0.18, h: 0.06, wall: 0.004, lidW: 0.186, lidH: 0.012 };
export const POUR_DEG = 100, POUR_RATE = 45;     // degrees; pieces per second
export const BOX_BACK_SHARE = 0;                 // pieces that leave the box face down (0 = all face up)
const UP = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _one = new THREE.Vector3(1, 1, 1);

const yawOnly = q => {
	const x = _v.set(1, 0, 0).applyQuaternion(q);
	return new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(-x.z, x.x));
};
// distance from a point (board frame) to an axis-aligned box in an object's own frame
function boxDistance(pt, pos, quat, center, half) {
	_m.compose(pos, quat, _one).invert();
	_v.copy(pt).applyMatrix4(_m).sub(center);
	return Math.hypot(Math.max(Math.abs(_v.x) - half.x, 0), Math.max(Math.abs(_v.y) - half.y, 0), Math.max(Math.abs(_v.z) - half.z, 0));
}

export class Box {
	constructor({ root, board, photo }) {
		this.root = root; this.board = board;
		const normal = cardboardNormal(); normal.repeat.set(4, 4);
		this.mats = {
			body: new THREE.MeshStandardMaterial({ color: 0xa6957c, roughness: 0.88, normalMap: normal, normalScale: new THREE.Vector2(0.4, 0.4) }),
			lid: new THREE.MeshStandardMaterial({ color: 0x6f6355, roughness: 0.85, normalMap: normal, normalScale: new THREE.Vector2(0.4, 0.4) }),
			photo: new THREE.MeshStandardMaterial({ map: photo, roughness: 0.45, metalness: 0 }),
		};
		const { w, h, wall, lidW, lidH } = BOX;
		this.bodyObj = new THREE.Group();
		const part = (gw, gh, gd, x, y, z) => {
			const m = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, gd), this.mats.body);
			m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; this.bodyObj.add(m);
		};
		part(w, wall, w, 0, wall / 2, 0);
		part(w, h, wall, 0, h / 2, (w - wall) / 2); part(w, h, wall, 0, h / 2, -(w - wall) / 2);
		part(wall, h, w - 2 * wall, (w - wall) / 2, h / 2, 0); part(wall, h, w - 2 * wall, -(w - wall) / 2, h / 2, 0);
		this.lidObj = new THREE.Group();
		const lid = new THREE.Mesh(new THREE.BoxGeometry(lidW, lidH, lidW), this.mats.lid);
		lid.castShadow = lid.receiveShadow = true;
		const pic = new THREE.Mesh(new THREE.PlaneGeometry(lidW - 0.012, lidW - 0.012), this.mats.photo);
		pic.rotation.x = -Math.PI / 2; pic.position.y = lidH / 2 + 0.0003; pic.receiveShadow = true;
		this.lidObj.add(lid, pic);
		root.add(this.bodyObj, this.lidObj);

		this.body = this._thing('body'); this.lid = this._thing('lid'); this.lid.attached = true;
		this.full = false; this.queue = []; this.local = new Map(); this.acc = 0; this.vel = new THREE.Vector3(); this._last = null;
		this.things = [this.body, this.lid];
		this.onEvent = null;
		this.place(new THREE.Vector3(), 0);
	}

	_thing(kind) {
		const t = {
			kind, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), held: false, motion: null, vy: 0,
			grab: () => { t.held = true; t.motion = null; t.vy = 0; if (kind === 'lid' && t.attached) { t.attached = false; this.onEvent && this.onEvent('lid-off'); } },
			hold: (p, q) => { t.pos.copy(p); t.quat.copy(q); this._clamp(t); },
			release: () => this._release(t),
		};
		return t;
	}
	place(pos, yaw) { // the box on the table, its lid on
		this.body.pos.copy(pos); this.body.quat.setFromAxisAngle(UP, yaw);
		this.lid.attached = true; this.lid.motion = null;
		this._sync();
	}

	// ---- the pieces inside --------------------------------------------------------------------------
	pack() {
		const b = this.board, inner = BOX.w - 2 * BOX.wall - 0.004, pitch = 0.0268, per = Math.floor(inner / pitch);
		const rnd = () => Math.random() - 0.5;
		let n = 0;
		this.queue = [];
		for (const g of b.groups) {
			const layer = Math.floor(n / (per * per)), k = n % (per * per), cx = k % per, cz = Math.floor(k / per);
			const lx = (cx - (per - 1) / 2) * pitch + rnd() * 0.002, lz = (cz - (per - 1) / 2) * pitch + rnd() * 0.002;
			const ly = BOX.wall + 0.0005 + layer * T * 1.05 + T / 2;
			this.local.set(g, new THREE.Matrix4().compose(new THREE.Vector3(lx, ly, lz), new THREE.Quaternion().setFromAxisAngle(UP, rnd() * 0.5), _one));
			g.boxed = true; g.motion = null; g.held = false;
			this.queue.push(g); n++;
		}
		for (let i = this.queue.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]]; }
		this.full = n > 0;
		this._sync();
	}
	_syncPieces() {
		_m.compose(this.body.pos, this.body.quat, _one);
		for (const g of this.queue) {
			_m2.multiplyMatrices(_m, this.local.get(g)).decompose(g.pos, g.quat, _v);
			this.board._apply(g);
		}
	}

	// ---- the things ------------------------------------------------------------------------------------
	nearest(pt, max) {
		const { w, h, lidW, lidH } = BOX;
		const db = boxDistance(pt, this.body.pos, this.body.quat, new THREE.Vector3(0, h / 2, 0), new THREE.Vector3(w / 2, h / 2, w / 2));
		const dl = boxDistance(pt, this.lid.pos, this.lid.quat, new THREE.Vector3(), new THREE.Vector3(lidW / 2, lidH / 2, lidW / 2));
		const lidOk = !this.lid.held, bodyOk = !this.body.held;
		const best = lidOk && dl <= db + 1e-6 ? [dl, this.lid] : bodyOk ? [db, this.body] : null;
		return best && best[0] < max ? { dist: best[0], thing: best[1] } : null;
	}
	get tilt() { return Math.acos(Math.max(-1, Math.min(1, _v.copy(UP).applyQuaternion(this.body.quat).y))) * 180 / Math.PI; }

	// nothing goes through the table
	_clamp(t) {
		let lift = 0;
		const pts = t.kind === 'body' ? [[-1, 0, -1], [1, 0, -1], [-1, 0, 1], [1, 0, 1], [-1, 1, -1], [1, 1, -1], [-1, 1, 1], [1, 1, 1]].map(([x, y, z]) => [x * BOX.w / 2, y * BOX.h, z * BOX.w / 2])
			: [[-1, -1, -1], [1, -1, -1], [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1]].map(([x, y, z]) => [x * BOX.lidW / 2, y * BOX.lidH / 2, z * BOX.lidW / 2]);
		_m.compose(t.pos, t.quat, _one);
		for (const p of pts) lift = Math.max(lift, -_v.set(...p).applyMatrix4(_m).y);
		t.pos.y += lift;
	}
	_release(t) {
		t.held = false; t.vy = 0;
		if (t.kind === 'lid') {
			// near the open top, roughly flat: back on
			_m.compose(this.body.pos, this.body.quat, _one).invert();
			const l = _v.copy(t.pos).applyMatrix4(_m);
			const up = new THREE.Vector3().copy(UP).applyQuaternion(t.quat).y;
			if (Math.abs(l.x) < 0.035 && Math.abs(l.z) < 0.035 && l.y > BOX.h && l.y < BOX.h + 0.05 && up > 0.8) {
				t.attached = true; t.motion = { type: 'attach', t: 0, p0: t.pos.clone(), q0: t.quat.clone() };
				this.onEvent && this.onEvent('lid-on');
				return;
			}
			t.motion = { type: 'settle', q: yawOnly(t.quat), rest: this._lidRest(t) };
		} else {
			t.motion = { type: 'settle', q: yawOnly(t.quat), rest: 0 };
		}
	}
	_lidRest(t) { // on the table, or on the box's walls where it is above them
		_m.compose(this.body.pos, this.body.quat, _one).invert();
		const l = _v.copy(t.pos).applyMatrix4(_m);
		return Math.abs(l.x) < BOX.w / 2 + 0.005 && Math.abs(l.z) < BOX.w / 2 + 0.005 && l.y > BOX.h - 0.01 ? this.body.pos.y + BOX.h + BOX.lidH / 2 : BOX.lidH / 2;
	}

	// ---- the frame ---------------------------------------------------------------------------------------------
	update(dt) {
		for (const t of this.things) {
			const m = t.motion;
			if (!m) continue;
			if (m.type === 'settle') {
				const fast = t.pos.y - m.rest < 0.03;
				if (fast) { const k = 1 - Math.exp(-25 * dt); t.pos.y += (m.rest - t.pos.y) * k; t.quat.slerp(m.q, k); }
				else { t.vy = Math.min(t.vy + 5 * dt, 0.35); t.pos.y = Math.max(m.rest, t.pos.y - t.vy * dt); t.quat.slerp(m.q, 1 - Math.exp(-6 * dt)); }
				this._clamp(t);
				if (Math.abs(t.pos.y - m.rest) < 2e-4 && t.quat.angleTo(m.q) < 0.005) { t.pos.y = m.rest; t.quat.copy(m.q); t.motion = null; }
			} else if (m.type === 'attach') {
				m.t = Math.min(1, m.t + dt / 0.12);
				if (m.t >= 1) t.motion = null;
			}
		}
		this._sync(true);
		// velocity of the box (the pieces leave with it)
		if (this._last) this.vel.copy(this.body.pos).sub(this._last).divideScalar(Math.max(dt, 1e-3));
		this._last = this.body.pos.clone();
		if (this.full && this.body.held && !this.lid.attached && this.tilt > POUR_DEG) this._pour(dt);
	}
	_sync(fromUpdate) {
		const L = this.lid;
		if (L.attached) {
			_m.compose(this.body.pos, this.body.quat, _one);
			_m2.compose(_v.set(0, BOX.h + BOX.lidH / 2, 0), _q.identity(), _one);
			_m.multiply(_m2).decompose(_v, _q, new THREE.Vector3());
			if (L.motion && L.motion.type === 'attach') {
				const e = L.motion.t * L.motion.t * (3 - 2 * L.motion.t);
				L.pos.copy(L.motion.p0).lerp(_v, e); L.quat.copy(L.motion.q0).slerp(_q, e);
			} else { L.pos.copy(_v); L.quat.copy(_q); }
		}
		this.bodyObj.position.copy(this.body.pos); this.bodyObj.quaternion.copy(this.body.quat);
		this.lidObj.position.copy(L.pos); this.lidObj.quaternion.copy(L.quat);
		if (this.full) this._syncPieces();
	}
	_pour(dt) {
		this.acc += POUR_RATE * dt;
		// the mouth: the lowest of the four top edges' midpoints, and the way out
		let mouth = null, out = null;
		_m.compose(this.body.pos, this.body.quat, _one);
		for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
			const p = new THREE.Vector3(x * BOX.w / 2, BOX.h, z * BOX.w / 2).applyMatrix4(_m);
			if (!mouth || p.y < mouth.y) { mouth = p; out = new THREE.Vector3(x, 0, z).applyQuaternion(this.body.quat); }
		}
		out.y = 0; out.normalize();
		const along = new THREE.Vector3().crossVectors(UP, out);
		while (this.acc >= 1 && this.queue.length) {
			this.acc -= 1;
			const g = this.queue.pop();
			this.local.delete(g);
			g.pos.copy(mouth).addScaledVector(along, (Math.random() - 0.5) * BOX.w * 0.6);
			g.quat.setFromAxisAngle(UP, Math.random() * Math.PI * 2)
				.multiply(_q.setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.7, 0, (Math.random() - 0.5) * 0.7)));
			if (Math.random() < BOX_BACK_SHARE) g.quat.multiply(_q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI));
			const v = out.clone().multiplyScalar(0.25 + Math.random() * 0.6).add(this.vel).add(new THREE.Vector3((Math.random() - 0.5) * 0.1, -0.1, (Math.random() - 0.5) * 0.1));
			this.board.spill(g, v);
		}
		if (!this.queue.length) { this.full = false; this.board.touched = true; this.onEvent && this.onEvent('empty'); }
	}

	// the box lets go of its pieces without pouring (a new game, the end of a session)
	unpack() { for (const g of this.queue) g.boxed = false; this.queue = []; this.local.clear(); this.full = false; }
	dispose() {
		this.unpack();
		this.root.remove(this.bodyObj, this.lidObj);
		this.bodyObj.traverse(o => o.geometry && o.geometry.dispose()); this.lidObj.traverse(o => o.geometry && o.geometry.dispose());
		this.mats.body.dispose(); this.mats.lid.dispose(); this.mats.photo.dispose();
	}
}
