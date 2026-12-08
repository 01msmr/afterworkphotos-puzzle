// Hand tracking only. A hand here is anything shaped like three's XRHand: `.visible`, and
// `.joints[name] = { position, jointRadius }` in world space (hands hang off the scene, not the board).
//   pinch   thumb tip + index tip, as a distance between SURFACES (tip centres minus both radii):
//           closes below 0.3 cm, opens above 1.5 cm
//   grab    the piece whose middle is nearest, within 8 mm of the pinch point, its whole group; the offset between hand
//           and group is kept so nothing jumps; the grab pose goes through a One-Euro filter
//   tap     index tip touches the same piece twice within 0.4 s, no pinch → it hops and turns over
//   cloth   both hands pinch into empty space → every piece follows, like a tablecloth
import * as THREE from 'three';
import { createSweep } from 'puzzle/sweep';

export const PINCH_ON = 0.003, PINCH_OFF = 0.015, GRAB_R = 0.01, PIECE_GRAB_R = 0.008, ONSET = 0.015, FIRM = 0.007;   // ONSET: the pinch point is noted as the gap falls under 1.5 cm (what was aimed at, before the fingers close and the hand moves); FIRM: while the gap is under 7 mm the pose is "firm" — on release the piece goes back to its last firm pose (the opening of the fingers does not move it)   // a piece is taken only near its middle (a circle of 8 mm), the box within 1 cm of its surface
export const TAP_DOWN = 0.003, TAP_UP = 0.012, TAP_WINDOW = 0.4;
// 0.5 for beta is nearly a no-op in metres (+0.25 Hz at 0.5 m/s): a fast hand would lag. Start at 8, tune in the headset.
export const FILTER = { minCutoff: 1.0, beta: 8, dCutoff: 1.0 };

// ---- One-Euro filter (Casiez et al. 2012) ---------------------------------------------------
const alpha = (cutoff, dt) => { const r = 2 * Math.PI * cutoff * dt; return r / (r + 1); };
export class OneEuro {
	constructor({ minCutoff, beta, dCutoff } = FILTER) { Object.assign(this, { minCutoff, beta, dCutoff }); this.x = null; this.dx = 0; }
	reset() { this.x = null; this.dx = 0; }
	filter(v, dt) {
		if (this.x === null || dt <= 0) { this.x = v; this.dx = 0; return v; }
		const d = (v - this.x) / dt;
		this.dx += alpha(this.dCutoff, dt) * (d - this.dx);
		const a = alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt);
		this.x += a * (v - this.x);
		return this.x;
	}
}
class PoseFilter {
	constructor() { this.f = Array.from({ length: 7 }, () => new OneEuro()); this.q = new THREE.Quaternion(); }
	reset() { this.f.forEach(f => f.reset()); }
	filter(p, q, dt, outP, outQ) {
		outP.set(this.f[0].filter(p.x, dt), this.f[1].filter(p.y, dt), this.f[2].filter(p.z, dt));
		if (this.f[3].x !== null && this.q.dot(q) < 0) this.q.set(-q.x, -q.y, -q.z, -q.w); else this.q.copy(q); // stay in one hemisphere
		outQ.set(this.f[3].filter(this.q.x, dt), this.f[4].filter(this.q.y, dt), this.f[5].filter(this.q.z, dt), this.f[6].filter(this.q.w, dt)).normalize();
	}
}

// ---- reading a hand ------------------------------------------------------------------------------------
const NEED = ['wrist', 'thumb-tip', 'index-finger-tip', 'index-finger-metacarpal', 'pinky-finger-metacarpal', 'middle-finger-metacarpal'];
export const joint = (h, n) => h.joints && h.joints[n];
export const isValid = h => !!h && h.visible !== false && NEED.every(n => joint(h, n));

// the gap between thumb and index surfaces
export function pinchDistance(h) {
	const a = joint(h, 'thumb-tip'), b = joint(h, 'index-finger-tip');
	return a.position.distanceTo(b.position) - (a.jointRadius || 0) - (b.jointRadius || 0);
}
export const pinchPoint = (h, out = new THREE.Vector3()) => out.addVectors(joint(h, 'thumb-tip').position, joint(h, 'index-finger-tip').position).multiplyScalar(0.5);

// The palm's frame: x across (index side), z along the fingers, y the palm's normal (out of the palm).
// For a right hand with the palm down and the fingers away, the index side is left: normal = x × z points down.
// Unverified in the headset (chirality): see docs/details.md.
// `?flip` in the URL: the palm's normal the other way (should the headset's left/right turn out opposite to the derivation)
const FLIP = typeof location !== 'undefined' && new URLSearchParams(location.search).has('flip') ? -1 : 1;
export function palmFrame(h, handedness = 'right', pos = new THREE.Vector3(), quat = new THREE.Quaternion()) {
	const w = joint(h, 'wrist').position, mi = joint(h, 'middle-finger-metacarpal').position;
	const x = new THREE.Vector3().subVectors(joint(h, 'index-finger-metacarpal').position, joint(h, 'pinky-finger-metacarpal').position).normalize();
	const z = new THREE.Vector3().subVectors(mi, w).normalize();
	const sign = (handedness === 'left' ? -1 : 1) * FLIP;
	const y = new THREE.Vector3().crossVectors(x, z).multiplyScalar(sign).normalize();
	x.crossVectors(z, y).normalize();   // square it up
	const m = new THREE.Matrix4().makeBasis(x, y, z.crossVectors(x, y));
	quat.setFromRotationMatrix(m);
	pos.copy(mi);
	return { pos, quat, normal: y, forward: new THREE.Vector3().subVectors(mi, w).normalize() };
}

const UPV = new THREE.Vector3(0, 1, 0), FLIPX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
const GEAR = 'M195.1 9.5C198.1-5.3 211.2-16 226.4-16l59.8 0c15.2 0 28.3 10.7 31.3 25.5L332 79.5c14.1 6 27.3 13.7 39.3 22.8l67.8-22.5c14.4-4.8 30.2 1.2 37.8 14.4l29.9 51.8c7.6 13.2 4.9 29.8-6.5 39.9L447 233.3c.9 7.4 1.3 15 1.3 22.7s-.5 15.3-1.3 22.7l53.4 47.5c11.4 10.1 14 26.8 6.5 39.9l-29.9 51.8c-7.6 13.1-23.4 19.2-37.8 14.4l-67.8-22.5c-12.1 9.1-25.3 16.7-39.3 22.8l-14.4 69.9c-3.1 14.9-16.2 25.5-31.3 25.5l-59.8 0c-15.2 0-28.3-10.7-31.3-25.5l-14.4-69.9c-14.1-6-27.2-13.7-39.3-22.8L73.5 432.3c-14.4 4.8-30.2-1.2-37.8-14.4L5.8 366.1c-7.6-13.2-4.9-29.8 6.5-39.9l53.4-47.5c-.9-7.4-1.3-15-1.3-22.7s.5-15.3 1.3-22.7L12.3 185.8c-11.4-10.1-14-26.8-6.5-39.9L35.7 94.1c7.6-13.2 23.4-19.2 37.8-14.4l67.8 22.5c12.1-9.1 25.3-16.7 39.3-22.8L195.1 9.5zM256.3 336a80 80 0 1 0 -.6-160 80 80 0 1 0 .6 160z';   // Font Awesome Free "gear" (CC BY 4.0)

// ---- the interaction -------------------------------------------------------------------------------------------------
export function createHands({ hands, getBoard, getBox = () => null, root, scene, sound, handedness = h => h.userData && h.userData.handedness || 'right', showJoints = false }) {
	const st = hands.map(() => ({
		pinching: false, empty: false, grab: null, lost: 0, pf: new PoseFilter(),
		touching: false, lastPiece: null, lastT: -9, P: new THREE.Vector3(), Q: new THREE.Quaternion(), valid: false,
	}));
	let t = 0, cloth = null;
	const sweep = createSweep({ getBoard, root });
	const rootInv = new THREE.Matrix4(), tmp = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), Hm = new THREE.Matrix4(), Gm = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
	const toLocal = (v, out = new THREE.Vector3()) => out.copy(v).applyMatrix4(rootInv);

	// a dot at each pinch point, and (in a virtual room, where there is no real hand) the joints
	const dots = hands.map(() => {
		const m = new THREE.Mesh(new THREE.SphereGeometry(0.006, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthTest: false, toneMapped: false }));
		m.renderOrder = 10; m.visible = false; scene.add(m); return m;
	});
	// the dial's gear: lies on the table under the turning hand and turns with the piece (Font Awesome Free "gear", CC BY 4.0)
	const gear = (() => {
		const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
		g.translate(8, 8); g.scale(240 / 512, 240 / 512); const path = new Path2D(GEAR);
		g.fillStyle = 'rgba(255,207,90,.85)'; g.fill(path); g.strokeStyle = 'rgba(20,14,0,.9)'; g.lineWidth = 14; g.stroke(path);
		const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
		const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
		mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = 8;
		const grp = new THREE.Group(); grp.add(mesh); grp.visible = false; grp.position.y = 0.004; root.add(grp); return { grp, mesh, angle: 0 };
	})();
	const jointMeshes = showJoints ? hands.map(() => {
		const im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe8d8c8, roughness: 0.6 }), 25);
		im.frustumCulled = false; im.visible = false; scene.add(im); return im;
	}) : [];

	function startPinch(i, h, s) {
		const board = getBoard();
		const aim = s.onset && s.onset.distanceTo(s.P) < 0.025 ? s.onset : s.P;   // where the hand aimed, not where it has got to while closing
		const pt = toLocal(aim), box = getBox(); s.onset = null;
		const np = board.nearest(pt, PIECE_GRAB_R, true), nb = box ? box.nearest(pt, GRAB_R) : null;
		if (!np && !nb) { s.empty = true; return; }
		let thing;
		if (nb && (!np || nb.dist < np.dist)) { thing = nb.thing; thing.grab(); }          // the box or its lid
		else {
			const g = np.piece.group;
			board.grab(g);
			thing = { pos: g.pos, quat: g.quat, flat: true, down: board.up(g) < 0, hold: (p, q) => board.hold(g, p, q), release: () => board.release(g) };
		}
		// offset = inverse(hand) × thing, so it stays exactly where it is in the hand
		Hm.compose(s.P, s.Q, one);
		Gm.compose(thing.pos, thing.quat, one).premultiply(root.matrixWorld);
		s.grab = { thing, offset: Hm.clone().invert().multiply(Gm), yaw: 0 };
		s.pf.reset();
		s.lost = 0;
	}
	function endPinch(s) {
		if (s.grab) { const f = s.grab.firm; if (f) s.grab.thing.hold(f.pos, f.quat); s.grab.thing.release(); s.grab = null; }
		s.empty = false;
	}

	function update(dt) {
		t += dt;
		const board = getBoard();
		if (!board) return;
		root.updateWorldMatrix(true, false);
		rootInv.copy(root.matrixWorld).invert();
		let hover = null;

		// 1. who is where: pinch state, grabs, dots
		hands.forEach((h, i) => {
			const s = st[i];
			s.valid = isValid(h);
			dots[i].visible = s.valid;
			if (!s.valid) {
				if (s.grab && (s.lost += dt) > 0.3) endPinch(s), s.pinching = false;   // a moment of lost tracking is forgiven
				if (!s.grab) { s.pinching = false; s.empty = false; }
				return;
			}
			s.lost = 0;
			pinchPoint(h, s.P);
			palmFrame(h, handedness(h), tmp, s.Q);
			s.d = pinchDistance(h);
			dots[i].position.copy(s.P);
			if (!s.pinching) { if (s.d < ONSET) { if (!s.onset) s.onset = s.P.clone(); } else s.onset = null; }
			if (!s.pinching && s.d < PINCH_ON && !sweep.state[i].kind) { s.pinching = true; startPinch(i, h, s); }
			else if (s.pinching && s.d > PINCH_OFF) { s.pinching = false; endPinch(s); }
			dots[i].material.color.setHex(s.pinching ? (s.grab ? 0x7dffa8 : 0xffd27a) : 0xffffff);
			dots[i].material.opacity = s.pinching ? 0.9 : 0.5;
			dots[i].scale.setScalar(s.pinching ? 0.7 : 1);

			if (jointMeshes[i]) {
				let k = 0;
				for (const name in h.joints) {
					const j = h.joints[name];
					Hm.compose(j.position, tmpQ.identity(), tmp.setScalar(j.jointRadius || 0.006));
					jointMeshes[i].setMatrixAt(k++, Hm);
				}
				jointMeshes[i].count = k; jointMeshes[i].instanceMatrix.needsUpdate = true; jointMeshes[i].visible = true;
			}
		});

		// 2. fingers on the table: a dial for the held piece, or a heap carried / spread
		const sw = sweep.update(dt, hands.map((h, i) => ({ h, valid: st[i].valid, pinching: st[i].pinching, holding: !!st[i].grab })));

		if (sw.from >= 0 && sweep.state[sw.from].c) {
			const c = sweep.state[sw.from].c; gear.angle += sw.dial; gear.grp.position.set(c[0], 0.004, c[1]); gear.grp.rotation.y = gear.angle; gear.grp.visible = true;
		} else gear.grp.visible = false;

		// 3. what the hands do with it
		hands.forEach((h, i) => {
			const s = st[i];
			if (!s.valid) return;
			if (s.grab) {
				if (sw.from >= 0 && sw.from !== i) s.grab.yaw += sw.dial;
				const P = new THREE.Vector3(), Q = new THREE.Quaternion();
				s.pf.filter(s.P, s.Q, dt, P, Q);
				Hm.compose(P, Q, one);
				Gm.multiplyMatrices(Hm, s.grab.offset);
				if (s.grab.yaw) {                                  // the passive hand's turn, about the vertical through the pinch point
					Gm.premultiply(Hm.makeTranslation(-P.x, -P.y, -P.z)).premultiply(Hm.makeRotationY(s.grab.yaw)).premultiply(Hm.makeTranslation(P.x, P.y, P.z));
				}
				Gm.premultiply(rootInv);
				const pos = new THREE.Vector3(), quat = new THREE.Quaternion();
				Gm.decompose(pos, quat, tmp);
				if (s.grab.thing.flat) {   // a piece turns about the table's vertical only, never freely in 3D; turned right over (the hand's back down) it is flipped
					const th = s.grab.thing, up = tmp.set(0, 1, 0).applyQuaternion(quat).y;
					if (th.down ? up > 0.3 : up < -0.3) th.down = !th.down;
					tmp.set(1, 0, 0).applyQuaternion(quat); quat.setFromAxisAngle(UPV, Math.atan2(-tmp.z, tmp.x));
					if (th.down) quat.multiply(FLIPX);
				}
				s.grab.thing.hold(pos, quat);
				if (s.d < FIRM) s.grab.firm = { pos: pos.clone(), quat: quat.clone() };
			} else if (!s.pinching) {
				const near = board.nearest(toLocal(s.P), PIECE_GRAB_R, true);   // the one a pinch now would take
				if (near && !hover) hover = near.piece;
				if (!sweep.state[i].kind) tap(h, s, board, s.d);
			}
		});

		board.hover(hover);
		tablecloth();
	}

	// a finger laid on a piece, twice
	function tap(h, s, board, pinchD) {
		if (pinchD < 0.03) return;                      // the other fingers are about to pinch, not tap
		const tip = joint(h, 'index-finger-tip'), r = tip.jointRadius || 0.006;
		const near = board.nearest(toLocal(tip.position), TAP_UP + r);
		const gap = near ? near.dist - r : Infinity;
		if (!s.touching && near && gap < TAP_DOWN) {
			s.touching = true;
			if (s.lastPiece === near.piece && t - s.lastT < TAP_WINDOW) {
				const g = near.piece.group;
				if (!g.motion) { board.flip(g); sound && sound.flip(); }
				s.lastT = -9; s.lastPiece = null;
			} else { s.lastPiece = near.piece; s.lastT = t; }
		} else if (s.touching && !(near && gap < TAP_UP)) s.touching = false;
	}

	// both hands pinching into empty space: the board follows (shift + turn about the vertical)
	function tablecloth() {
		const both = st.length === 2 && st.every(s => s.valid && s.pinching && s.empty);
		if (!both) { cloth = null; return; }
		const a = st[0].P, b = st[1].P;
		const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
		if (!cloth) { cloth = { mid, yaw, pos: root.position.clone(), rot: root.rotation.y }; return; }
		const dy = yaw - cloth.yaw;
		const off = cloth.pos.clone().sub(cloth.mid).applyAxisAngle(new THREE.Vector3(0, 1, 0), dy);
		root.position.set(mid.x + off.x, cloth.pos.y, mid.z + off.z);
		root.rotation.y = cloth.rot + dy;
	}

	return {
		update, state: st,
		get clothing() { return !!cloth; },
		sweep,
		dispose() { sweep.dispose(); root.remove(gear.grp); gear.mesh.geometry.dispose(); gear.mesh.material.map.dispose(); gear.mesh.material.dispose(); dots.forEach(d => scene.remove(d)); jointMeshes.forEach(m => scene.remove(m)); st.forEach(endPinch); },
	};
}
