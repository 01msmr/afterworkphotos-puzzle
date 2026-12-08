// The box: small, square (18 × 18 × 6 cm), on the table, the pieces inside. The lid is the same
// tray as the bottom, only larger in x and z so that it slips over it — turned upside down, its
// floor is the top and shows the photo: the picture to puzzle by, which stays graspable once taken
// off. Lift the lid; take the box in a hand and tip it, and the pieces pour out — the fuller the
// box, the earlier (a full one from about 75°, a nearly empty one only past 105°). Gravity and the
// table, no physics engine. Headset only — in 2D the pieces are scattered at once. Both the box and
// the lid are "things" for the hands: pos, quat, grab, hold, release.
import * as THREE from 'three';
import { T, cardboardNormal } from 'puzzle/piece';
import { S } from 'puzzle/board';
import { ChoicePanel, drawPiece } from 'puzzle/settings';
import { t } from 'puzzle/i18n';
import { onLang } from 'puzzle/i18n';
import { BOX, ART, paintField, drawArt, drawWall, loadBrandFont, photoTitle } from 'puzzle/boxart';

export { BOX } from 'puzzle/boxart';
export const POUR_FULL_DEG = 75, POUR_EMPTY_DEG = 105, POUR_RATE = 45;   // tip that starts the pour (full box, empty box); pieces per second
export const BOX_BACK_SHARE = 0;                 // pieces that leave the box face down (0 = all face up)
const UP = new THREE.Vector3(0, 1, 0), FLIP_X = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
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
// a tray: floor and four walls, the origin at the middle of the floor's underside, the open side up
function tray(w, h, wall, mat, parent) {
	const part = (gw, gh, gd, x, y, z) => {
		const m = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, gd), mat);
		m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m);
	};
	part(w, wall, w, 0, wall / 2, 0);
	part(w, h, wall, 0, h / 2, (w - wall) / 2); part(w, h, wall, 0, h / 2, -(w - wall) / 2);
	part(wall, h, w - 2 * wall, (w - wall) / 2, h / 2, 0); part(wall, h, w - 2 * wall, -(w - wall) / 2, h / 2, 0);
}

function printedPattern() {
	const c = document.createElement('canvas'); c.width = c.height = 256;
	paintField(c.getContext('2d'), 256, 256, 64);
	const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.anisotropy = 4;
	return tx;
}
const canvasTex = (w, h, draw) => {
	const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c);
	const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; tx.userData.draw = () => { draw(c); tx.needsUpdate = true; };
	return tx;
};

export class Box {
	constructor({ root, board, photo, meta = null, chosen = true }) {
		this.root = root; this.board = board;
		const normal = cardboardNormal(); normal.repeat.set(4, 4);
		const card = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.88, normalMap: normal, normalScale: new THREE.Vector2(0.4, 0.4) });
		const teal = card(0xffffff); teal.map = printedPattern(); teal.map.repeat.set(3, 3);
		this.mats = { body: card(0xa6957c), lid: teal, photo: new THREE.MeshStandardMaterial({ map: photo, roughness: 0.45, metalness: 0 }) };
		this.bodyObj = new THREE.Group(); tray(BOX.w, BOX.h, BOX.wall, this.mats.body, this.bodyObj);
		this.lidObj = new THREE.Group(); tray(BOX.lidW, BOX.lidH, BOX.wall, this.mats.lid, this.lidObj);
		// the lid's top, like a puzzle box: a printed teal field, the photo in a thin frame, a header band above
		// (the piece count with the jigsaw-piece icon, the START button) and a caption band below (language, sound)
		this.meta = meta; this.chosen = chosen; this.art = { tex: canvasTex(1024, 1024, c => drawArt(c, null, this.chosen ? photoTitle(this.meta) : '', !this.chosen)) };
		onLang(() => { if (!this.gone) this.art.tex.userData.draw(); });
		const flat = (geo, mat, y, z = 0, x = 0) => { const m = new THREE.Mesh(geo, mat); m.rotation.x = Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; this.lidObj.add(m); return m; };
		flat(new THREE.PlaneGeometry(BOX.lidW, BOX.lidW), new THREE.MeshStandardMaterial({ map: this.art.tex, roughness: 0.7, metalness: 0 }), -0.00015);
		this.photoPlane = flat(new THREE.PlaneGeometry(ART.photo, ART.photo), this.mats.photo, -0.0003, -ART.photoY, ART.photoX); this.photoPlane.visible = this.chosen;
		// the maker's name large on the lid's front wall (the side the player looks at), with the piece icon
		this.wallTex = canvasTex(1024, Math.round(1024 * (BOX.lidH * 0.5) / 0.15), drawWall);
		loadBrandFont().then(() => { if (!this.gone) { this.art.tex.userData.draw(); this.wallTex.userData.draw(); } }).catch(() => {});   // printed again once the font is there
		const wall = new THREE.Mesh(new THREE.PlaneGeometry(0.15, BOX.lidH * 0.5), new THREE.MeshStandardMaterial({ map: this.wallTex, transparent: true, roughness: 0.8, metalness: 0 }));
		wall.rotation.x = Math.PI; wall.position.set(0, BOX.lidH / 2, -BOX.lidW / 2 - 0.0003); this.lidObj.add(wall); this.wall = wall;
		root.add(this.bodyObj, this.lidObj);

		this.body = this._thing('body'); this.lid = this._thing('lid'); this.lid.attached = true;
		this.full = false; this.queue = []; this.total = 0; this.local = new Map(); this.acc = 0; this.vel = new THREE.Vector3(); this._last = null;
		this.things = [this.body, this.lid];
		this.onEvent = null; this.onPourStart = null; this.poured = false;
		this.panels = [];
		this.place(new THREE.Vector3(), 0);
	}

	// the settings, written on the box: the piece count as radio buttons on the front wall (the side the
	// player looks at, +z) — on the lid's wall while it is on — and all of them on the picture side of the lid,
	// along its bottom edge
	addSettings(settings) {
		const by = (...keys) => settings.filter(s => keys.includes(s.key));
		const hw = BOX.lidW / 2, half = ART.photo / 2 + ART.frame;
		const plane = (panel, yc, parent = this.lidObj, xc = 0) => { panel.group.rotation.x = Math.PI / 2; panel.group.position.set(xc, -0.0005, yc); parent.add(panel.group); };
		// the piece count at the left edge of the picture, one under the other; hint, language, sound as round buttons at the right
		// (the title with its signs is printed on top, the photo's own title underneath)
		const mL = hw + ART.photoX - half, mR = hw - ART.photoX - half;
		const count = new ChoicePanel({ settings: by('size'), width: mL - 0.006, height: 2 * half - 0.004, em: 0.0116, inactive: 0.68, vertical: true });
		plane(count, -ART.photoY, this.lidObj, (-hw + ART.photoX - half) / 2);
		const side = new ChoicePanel({ settings: by('hint', 'lang', 'sound'), width: mR - 0.006, height: 2 * half - 0.004, em: 0.0055, vertical: true, round: true });
		plane(side, -ART.photoY, this.lidObj, (ART.photoX + half + hw) / 2);
		// the printed title is a button too (invisible, a gold underline when touched): opens the puzzle choice
		// the sign before it counts too, and the area is a little larger than the print: from the sign's left edge to the title's end
		const band = hw + ART.photoY - half, xL = (-hw + ART.photoX - half) / 2, bl = xL - 0.016, br = ART.photoX + half + 0.004;
		const browse = new ChoicePanel({ settings: by('browse'), width: br - bl, height: band * 1.0, em: 0.0075 });
		plane(browse, hw - band * 0.5, this.lidObj, (bl + br) / 2);
		// before a puzzle is chosen the picture's place is the button
		const browsePic = new ChoicePanel({ settings: by('browse'), width: ART.photo, height: ART.photo, em: 0.0075 });
		plane(browsePic, -ART.photoY, this.lidObj, ART.photoX); browsePic.enabled = () => this.asking;
		// before a puzzle is chosen the lower right box of the printed grid is a die: a random puzzle
		const cell = ART.photo / 3, rnd = new ChoicePanel({ settings: by('random'), width: cell * 0.9, height: cell * 0.9, em: 0.0075 });
		plane(rnd, -ART.photoY - cell, this.lidObj, ART.photoX + cell); rnd.group.position.y = -0.0009; rnd.enabled = () => !this.chosen;
		// START and stop: the same size, in the lid's corner at the player's right; only the one that is active shows
		const R = 0.012, cx = (ART.photoX + half + hw) / 2;   // under the round buttons, in their column
		const under = hw + ART.photoY + half, cz = hw - (under + (2 * hw - under) * 0.46);   // level with the photo's title
		const start = new ChoicePanel({ settings: by('start'), width: 2 * R, height: 2 * R, em: 0.0075, align: 'center' });
		plane(start, cz, this.lidObj, cx); start.group.position.y = -0.0009;   // above the neighbouring panels' rectangles
		const quit = new ChoicePanel({ settings: by('quit'), width: 2 * R, height: 2 * R, em: 0.0075, align: 'center' });
		plane(quit, cz, this.lidObj, cx); quit.group.position.y = -0.0009;
		// START while no game runs (the box full, or a finished one), the stop button while one does
		start.enabled = () => !this.running && this.chosen; quit.enabled = () => this.running;
		this.ui = { count, side, start, quit, browse, browsePic, random: rnd };
		this.panels = [count, side, start, quit, browse, rnd, browsePic];
		this.syncSettings(false);
	}
	// another photo on the lid
	setPhoto(tex, meta = this.meta) {
		this.mats.photo.map = tex; this.mats.photo.needsUpdate = true; this.photoPlane.visible = true;
		if (meta !== this.meta || !this.chosen) { this.meta = meta; this.chosen = true; this.art.tex.userData.draw(); this._showButtons && this._showButtons(); }
	}
	// nothing chosen yet, or the game is won: a tap on the picture opens the choice
	get asking() { return !this.chosen || (!!this.board && this.board.won); }
	get running() { return !this.full && !!this.board && !this.board.won; }
	_showButtons() { const u = this.ui; if (!u) return; u.start.group.visible = !this.running && this.chosen; u.quit.group.visible = this.running;  }
	syncSettings(animate = true) { this.panels.forEach(p => p.sync(animate)); }
	refreshSettings() { this.panels.forEach(p => p.refresh()); }
	// a new game on the same box: the pieces in again, the lid on, upright where the box stands
	// a game that rains from the sky: the box stays, empty, lid on
	empty(board) { this.unpack(); this.board = board; this.local.clear(); this.queue = []; this.poured = true; this._sync(); }
	// keepPose: the box is in a hand, being poured — only the pieces are exchanged (the chosen piece count)
	reset(board, keepPose = false) {
		this.unpack(); this.board = board; this.local.clear(); this.queue = [];
		if (keepPose) { this.pack(); return; }
		this.poured = false;
		const p = this.body.pos, yaw = Math.atan2(-_v.set(1, 0, 0).applyQuaternion(this.body.quat).z, _v.x);
		this.body.held = false; this.body.motion = null; this.lid.held = false;
		this.place(new THREE.Vector3(p.x, 0, p.z), yaw); this.pack();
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
	// after a win: the box (empty) back in front of the player, the lid on — the buttons are then where they can be reached
	home(pos) { this.body.held = false; this.body.motion = null; this.lid.held = false; this.lid.motion = null; this.place(pos, 0); }
	place(pos, yaw) { // the box on the table, its lid on
		this.body.pos.copy(pos); this.body.quat.setFromAxisAngle(UP, yaw);
		this.lid.attached = true; this.lid.motion = null;
		this._sync();
	}
	// the lid's pose on the box: turned over, its floor on the rim, its walls round the box
	_lidOn(pos, quat) {
		_m.compose(this.body.pos, this.body.quat, _one);
		_m2.compose(_v.set(0, BOX.h + BOX.wall, 0), FLIP_X, _one);
		_m.multiply(_m2).decompose(pos, quat, new THREE.Vector3());
	}

	// ---- the pieces inside --------------------------------------------------------------------------
	pack() {
		const b = this.board, inner = BOX.w - 2 * BOX.wall - 0.004, pitch = S * 1.072, per = Math.floor(inner / pitch);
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
		this.total = n; this.full = n > 0;
		this._sync();
	}
	_syncPieces() {
		_m.compose(this.body.pos, this.body.quat, _one);
		for (const g of this.queue) {
			_m2.multiplyMatrices(_m, this.local.get(g)).decompose(g.pos, g.quat, _v);
			this.board._apply(g);
		}
	}
	// the tip at which the box lets go: a full one early, an emptying one later
	get pourDeg() { return POUR_EMPTY_DEG - (POUR_EMPTY_DEG - POUR_FULL_DEG) * (this.total ? this.queue.length / this.total : 0); }

	// ---- the things ------------------------------------------------------------------------------------
	nearest(pt, max) {
		const { w, h, lidW, lidH } = BOX;
		const db = boxDistance(pt, this.body.pos, this.body.quat, new THREE.Vector3(0, h / 2, 0), new THREE.Vector3(w / 2, h / 2, w / 2));
		const dl = boxDistance(pt, this.lid.pos, this.lid.quat, new THREE.Vector3(0, lidH / 2, 0), new THREE.Vector3(lidW / 2, lidH / 2, lidW / 2));
		const lidOk = !this.lid.held, bodyOk = !this.body.held;
		const best = lidOk && dl <= db + 1e-6 ? [dl, this.lid] : bodyOk ? [db, this.body] : null;
		return best && best[0] < max ? { dist: best[0], thing: best[1] } : null;
	}
	get tilt() { return Math.acos(Math.max(-1, Math.min(1, _v.copy(UP).applyQuaternion(this.body.quat).y))) * 180 / Math.PI; }
	lidUp(t = this.lid) { return _v.copy(UP).applyQuaternion(t.quat).y; }   // < 0: turned over, the photo up

	// nothing goes through the table
	_clamp(t) {
		const [w, h] = t.kind === 'body' ? [BOX.w, BOX.h] : [BOX.lidW, BOX.lidH];
		let lift = 0;
		_m.compose(t.pos, t.quat, _one);
		for (const x of [-1, 1]) for (const y of [0, 1]) for (const z of [-1, 1]) lift = Math.max(lift, -_v.set(x * w / 2, y * h, z * w / 2).applyMatrix4(_m).y);
		t.pos.y += lift;
	}
	_release(t) {
		t.held = false; t.vy = 0;
		if (t.kind === 'lid') {
			// turned over, near the top of the box, level enough: back on
			_m.compose(this.body.pos, this.body.quat, _one).invert();
			const l = _v.copy(t.pos).applyMatrix4(_m);
			if (Math.abs(l.x) < 0.035 && Math.abs(l.z) < 0.035 && Math.abs(l.y - (BOX.h + BOX.wall)) < 0.05 && this.lidUp(t) < -0.8) {
				t.attached = true; t.motion = { type: 'attach', t: 0, p0: t.pos.clone(), q0: t.quat.clone() };
				this.onEvent && this.onEvent('lid-on');
				return;
			}
			// elsewhere: flat, the picture up, on the table or on the box's rim
			const over = true;                             // the picture always faces up
			t.motion = { type: 'settle', q: over ? yawOnly(t.quat).multiply(FLIP_X) : yawOnly(t.quat), rest: this._lidRest(t, over) };
		} else {
			t.motion = { type: 'settle', q: yawOnly(t.quat), rest: 0 };
		}
	}
	_lidRest(t, over) {
		const own = over ? BOX.lidH : 0;               // the origin is the floor's underside: turned over, it is a lid-height up
		_m.compose(this.body.pos, this.body.quat, _one).invert();
		const l = _v.copy(t.pos).applyMatrix4(_m);
		return Math.abs(l.x) < BOX.w / 2 + 0.005 && Math.abs(l.z) < BOX.w / 2 + 0.005 && l.y > BOX.h - 0.01 ? this.body.pos.y + BOX.h + own : own;
	}

	// ---- the frame ---------------------------------------------------------------------------------------------
	update(dt) {
		this.panels.forEach(p => p.update(dt)); this._showButtons();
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
		this._sync();
		// velocity of the box (the pieces leave with it)
		if (this._last) this.vel.copy(this.body.pos).sub(this._last).divideScalar(Math.max(dt, 1e-3));
		this._last = this.body.pos.clone();
		if (this.full && this.chosen && this.body.held && !this.lid.attached && this.tilt > this.pourDeg) {   // (no puzzle chosen: nothing pours)
			// pouring starts a game too: with the chosen piece count (the owner may swap the pieces first)
			if (!this.poured) { this.poured = true; this.onPourStart && this.onPourStart(); }
			if (this.full) this._pour(dt);
		}
	}
	_sync() {
		const L = this.lid;
		if (L.attached) {
			const p = new THREE.Vector3(), q = new THREE.Quaternion();
			this._lidOn(p, q);
			if (L.motion && L.motion.type === 'attach') {
				const e = L.motion.t * L.motion.t * (3 - 2 * L.motion.t);
				L.pos.copy(L.motion.p0).lerp(p, e); L.quat.copy(L.motion.q0).slerp(q, e);
			} else { L.pos.copy(p); L.quat.copy(q); }
		}
		this.bodyObj.position.copy(this.body.pos); this.bodyObj.quaternion.copy(this.body.quat);
		this.lidObj.position.copy(L.pos); this.lidObj.quaternion.copy(L.quat);
		if (this.full) this._syncPieces();
	}
	_pour(dt) {
		// the further past the tip, the faster it runs
		this.acc += Math.min(120, POUR_RATE + 2.5 * (this.tilt - this.pourDeg)) * dt;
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
		this.gone = true; this.panels.forEach(p => p.dispose()); this.panels = [];
		this.unpack();
		this.root.remove(this.bodyObj, this.lidObj);
		this.bodyObj.traverse(o => o.geometry && o.geometry.dispose()); this.lidObj.traverse(o => o.geometry && o.geometry.dispose());
		this.mats.body.dispose(); this.mats.lid.map.dispose(); this.mats.lid.dispose(); this.mats.photo.dispose(); this.art.tex.dispose(); this.wallTex.dispose(); this.wall.material.dispose(); this.wall.geometry.dispose(); 
	}
}
