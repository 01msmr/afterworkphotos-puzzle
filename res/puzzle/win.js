// Solved: a wave of light runs over the picture from the last seam, then the title is told —
// where, what, when, and how long it took. `createFinale`: the seams close (one photo plane is
// revealed from the last seam outwards, then the pieces are hidden), a frame appears, and in the
// headset the picture rises, stands up and floats 1 m in front of the player at eye height.
// (Depth parallax needs depth maps from AWP's ingest — not built.)
import * as THREE from 'three';
import { dateText } from 'puzzle/data';

export function timeText(sec) {
	const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
	return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m}:${String(s).padStart(2, '0')} min`;
}
export function infoLines(photo, sec) {
	return [photo.place || 'afterworkphotos', photo.desc || '', dateText(photo.taken), timeText(sec)].filter(Boolean);
}

export function winWave(board, fromIdx) {
	const from = board.pieces[fromIdx], N = board.N;
	for (const p of board.pieces) {
		const d = Math.hypot(p.i - from.i, p.j - from.j) / (N * 1.4);
		setTimeout(() => board.flash(p.idx, 0.9), 150 + d * 1100);
	}
}

// the same words as a card hanging above the finished picture, for the headset
export function infoCard(lines) {
	const c = document.createElement('canvas'); c.width = 1024; c.height = 384;
	const g = c.getContext('2d');
	g.fillStyle = 'rgba(14,14,16,0.82)'; g.beginPath(); g.roundRect(0, 0, 1024, 384, 36); g.fill();
	g.fillStyle = '#f4efe6'; g.textAlign = 'center';
	g.font = '600 76px system-ui, sans-serif'; g.fillText(lines[0], 512, 130);
	g.fillStyle = '#c9c2b6'; g.font = '400 46px system-ui, sans-serif';
	lines.slice(1).forEach((l, i) => g.fillText(l, 512, 205 + i * 62));
	const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
	const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.1875), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false }));
	return m;
}

const SEAL = 1.0, RISE = 1.5, DIST = 1.0, SHOW_W = 0.7;
const ease = t => t * t * (3 - 2 * t);

// board: solved; photoTex: the photo with AWP's flipped transform; from: index of the last piece joined;
// getCamera: the head's camera (XR) or null for 2D, where the picture stays on the table
export function createFinale({ board, root, photoTex, from, getCamera }) {
	const size = board.size, ps = board.pieces;
	const g = ps[0].group, c = new THREE.Vector3();
	for (const p of ps) c.add(p.wpos);
	c.divideScalar(ps.length);
	const top = Math.max(...ps.map(p => p.wpos.y)) + 0.0011 + 0.0003;
	const uC = { value: new THREE.Vector2() }, uR = { value: 0 };
	const mat = new THREE.MeshStandardMaterial({ map: photoTex, roughness: 0.55, metalness: 0, envMapIntensity: 0.4, transparent: true });
	mat.onBeforeCompile = sh => {
		sh.uniforms.uC = uC; sh.uniforms.uR = uR;
		sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPl = position.xy;');
		sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPl;\nuniform vec2 uC;\nuniform float uR;')
			.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= 1.0 - smoothstep( uR - 0.05, uR, distance( vPl, uC ) );');
	};
	mat.customProgramCacheKey = () => 'awp-puzzle-seal-1';
	const show = new THREE.Group(), pic = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
	pic.rotation.x = -Math.PI / 2; pic.position.y = top - c.y; pic.receiveShadow = true;
	// where the last seam is, in the plane's own frame (x right, y = −z of the board)
	const f = ps[from].wpos; uC.value.set(f.x - c.x, -(f.z - c.z));
	const fm = new THREE.MeshStandardMaterial({ color: 0xe9e2d3, roughness: 0.5 });
	const fw = 0.012, fh = 0.008;
	for (const [w, h, x, z] of [[size + 2 * fw, fw, 0, -(size + fw) / 2], [size + 2 * fw, fw, 0, (size + fw) / 2], [fw, size, -(size + fw) / 2, 0], [fw, size, (size + fw) / 2, 0]]) {
		const m = new THREE.Mesh(new THREE.BoxGeometry(w, fh, h), fm); m.position.set(x, top - c.y - 0.0003 + fh / 2 - 0.001, z); m.visible = false; m.castShadow = true; show.add(m);
	}
	show.add(pic);
	show.position.copy(c); show.quaternion.copy(g.quat); show.userData.start = { pos: c.clone(), quat: g.quat.clone() };
	root.add(show);

	const F = { t: 0, phase: 'seal', done: false, onDone: null, show, target: null };
	const frames = show.children.filter(m => m !== pic);
	F.update = dt => {
		if (F.done) return;
		F.t += dt;
		if (F.phase === 'seal') {
			uR.value = ease(Math.min(1, F.t / SEAL)) * (size * 1.5 + 0.05);
			if (F.t >= SEAL) {
				for (const p of ps) p.mesh.visible = false;
				frames.forEach(m => (m.visible = true)); mat.transparent = false; mat.needsUpdate = true;
				F.phase = 'rise'; F.t = 0;
				const cam = getCamera && getCamera();
				if (cam) {
					const wp = new THREE.Vector3(), fwd = new THREE.Vector3(0, 0, -1);
					cam.getWorldPosition(wp); fwd.applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion())); fwd.y = 0;
					if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1); fwd.normalize();
					const pos = root.worldToLocal(wp.clone().addScaledVector(fwd, DIST));
					const m = new THREE.Matrix4().lookAt(pos, root.worldToLocal(wp.clone()), new THREE.Vector3(0, 1, 0));
					// the plane's front is its +y, its picture-top its −z: stand it up so +y faces the player, −z points up
					const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
					m.extractBasis(X, Y, Z);
					const face = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X.negate(), Z.negate(), Y.negate()));
					F.target = { pos, quat: face, scale: SHOW_W / size };
				}
			}
			return;
		}
		if (F.phase === 'rise') {
			if (!F.target) { finish(); return; }
			const e = ease(Math.min(1, F.t / RISE)), s0 = show.userData.start;
			show.position.lerpVectors(s0.pos, F.target.pos, e); show.position.y += 0.12 * Math.sin(Math.PI * e);
			show.quaternion.slerpQuaternions(s0.quat, F.target.quat, e);
			show.scale.setScalar(1 + (F.target.scale - 1) * e);
			if (F.t >= RISE) finish();
		}
	};
	function finish() { F.done = true; F.phase = 'done'; F.onDone && F.onDone(F); }
	F.dispose = () => {
		root.remove(show); pic.geometry.dispose(); mat.dispose(); fm.dispose(); frames.forEach(m => m.geometry.dispose());
		for (const p of ps) p.mesh.visible = true;
	};
	return F;
}
