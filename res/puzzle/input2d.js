// The fallback: mouse and touch from above. Drag a piece (its group); the wheel or two fingers
// turn it; right click or a long press turns it over. R / F / H on the keyboard: turn, flip, hint.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const LIFT = 0.018;

export function createInput2D({ canvas, camera, root, board: getBoard, onHint, onDebug }) {
	const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(UP, 0);
	const ptrs = new Map();
	let drag = null, hoverP = null, press = null, longTimer = 0;
	const hit = new THREE.Vector3(), tmp = new THREE.Vector3(), q = new THREE.Quaternion();
	let enabled = true;

	const rayFrom = e => {
		const r = canvas.getBoundingClientRect();
		ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
		ray.setFromCamera(ndc, camera);
	};
	const pickPiece = e => {
		rayFrom(e);
		const h = ray.intersectObjects(getBoard().meshes, false).filter(i => !i.object.userData.piece.group.held || (drag && i.object.userData.piece.group === drag.g));
		return h.length ? h[0] : null;
	};
	// the point on the horizontal plane at height y, in the board's frame (the root stays flat in 2D)
	const planePoint = (e, y, out) => {
		rayFrom(e);
		plane.constant = -(y + root.position.y);
		return ray.ray.intersectPlane(plane, out) ? out.sub(root.position) : null;
	};
	const rotateAbout = (g, pivot, ang) => {
		q.setFromAxisAngle(UP, ang);
		g.pos.sub(pivot).applyQuaternion(q).add(pivot);
		g.quat.premultiply(q);
	};

	const startDrag = (e, h) => {
		const b = getBoard(), g = h.object.userData.piece.group;
		b.grab(g);
		const y = g.pos.y;
		const p = planePoint(e, h.point.y - root.position.y, new THREE.Vector3());
		drag = { g, start: p ? p : h.point.clone().sub(root.position), pos0: g.pos.clone(), y0: y, lift: 0, last: e, angle: null, id: e.pointerId };
	};
	const moveDrag = e => {
		const b = getBoard(), d = drag;
		const p = planePoint(e, d.start.y, new THREE.Vector3());
		if (!p) return;
		d.lift += (LIFT - d.lift) * 0.35;
		const g = d.g;
		const pos = new THREE.Vector3(d.pos0.x + p.x - d.start.x, d.pos0.y + d.lift, d.pos0.z + p.z - d.start.z);
		d.pos0.x += 0; // the offset stays: pos0 is where the group was grabbed
		b.hold(g, pos, g.quat);
		d.cur = p;
	};
	const endDrag = () => {
		if (!drag) return;
		const b = getBoard(), g = drag.g; drag = null;
		b.release(g);
	};

	const onDown = e => {
		if (!enabled) return;
		canvas.setPointerCapture(e.pointerId);
		ptrs.set(e.pointerId, e);
		if (ptrs.size === 2 && drag) { // second finger: turn
			const [a, c] = [...ptrs.values()];
			drag.angle = Math.atan2(c.clientY - a.clientY, c.clientX - a.clientX);
			return;
		}
		if (e.button === 2) return;
		const h = pickPiece(e);
		if (!h) return;
		press = { e, h, x: e.clientX, y: e.clientY };
		clearTimeout(longTimer);
		if (e.pointerType !== 'mouse') longTimer = setTimeout(() => { // long press: turn over
			if (press && !drag) { getBoard().flip(press.h.object.userData.piece.group); press = null; }
		}, 480);
	};
	const onMove = e => {
		if (!enabled) return;
		ptrs.set(e.pointerId, e);
		if (press && !drag && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5) {
			clearTimeout(longTimer);
			startDrag(press.e, press.h); press = null;
		}
		if (drag && ptrs.size === 2 && drag.angle !== null) {
			const [a, c] = [...ptrs.values()], ang = Math.atan2(c.clientY - a.clientY, c.clientX - a.clientX);
			let d = ang - drag.angle; drag.angle = ang;
			// the screen's clockwise is the board's −y rotation seen from above
			rotateAbout(drag.g, drag.cur || drag.g.pos, -d);
			getBoard().hold(drag.g, drag.g.pos, drag.g.quat);
			return;
		}
		if (drag && e.pointerId === drag.id) { moveDrag(e); return; }
		if (e.pointerType === 'mouse') {
			const h = pickPiece(e), p = h ? h.object.userData.piece : null;
			if (p !== hoverP) { hoverP = p; getBoard().hover(p); canvas.style.cursor = p ? 'grab' : 'default'; }
			hoverPt = h ? h.point.clone().sub(root.position) : null;
		}
	};
	let hoverPt = null;
	const onUp = e => {
		ptrs.delete(e.pointerId);
		clearTimeout(longTimer);
		if (drag && e.pointerId === drag.id) endDrag();
		else if (drag && ptrs.size < 2) drag.angle = null;
		press = null;
	};
	const turn = (deg) => {
		const g = drag ? drag.g : hoverP ? hoverP.group : null;
		if (!g || (g.motion && g.motion.type === 'flip')) return;
		const b = getBoard(), pivot = drag && drag.cur ? drag.cur : hoverPt || g.pos;
		rotateAbout(g, pivot, deg * Math.PI / 180);
		if (drag) b.hold(g, g.pos, g.quat);
		else { b._apply(g); g.motion = null; b._startSettle(g); }
	};
	const onWheel = e => {
		if (!enabled) return;
		if (drag || hoverP) { e.preventDefault(); turn(Math.sign(e.deltaY) * -9); }
	};
	const onMenu = e => {
		e.preventDefault();
		if (!enabled) return;
		const h = pickPiece(e);
		if (h) getBoard().flip(h.object.userData.piece.group);
	};
	const onKey = e => {
		if (!enabled || e.target.tagName === 'INPUT') return;
		const k = e.key.toLowerCase();
		if (k === 'r') turn(e.shiftKey ? -15 : 15);
		else if (k === 'f' && hoverP) getBoard().flip(hoverP.group);
		else if (k === 'h') onHint && onHint();
		else if (k === 'g' && onDebug) onDebug();
	};
	canvas.addEventListener('pointerdown', onDown);
	canvas.addEventListener('pointermove', onMove);
	canvas.addEventListener('pointerup', onUp);
	canvas.addEventListener('pointercancel', onUp);
	canvas.addEventListener('wheel', onWheel, { passive: false });
	canvas.addEventListener('contextmenu', onMenu);
	addEventListener('keydown', onKey);
	canvas.style.touchAction = 'none';
	return {
		set enabled(v) { enabled = v; if (!v) { endDrag(); } },
		get dragging() { return !!drag; },
		dispose() {
			canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove);
			canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onUp);
			canvas.removeEventListener('wheel', onWheel); canvas.removeEventListener('contextmenu', onMenu);
			removeEventListener('keydown', onKey);
		},
	};
}
