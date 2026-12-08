// Solved: a wave of light runs over the picture from the last seam, then the title is told —
// where, what, when, and how long it took. `createFinale`: the seams close (one photo plane is
// revealed from the last seam outwards, then the pieces are hidden), a frame appears, and in the
// headset the picture rises, stands up and floats 1 m in front of the player at eye height.
// (Depth parallax needs depth maps from AWP's ingest — not built.)
import * as THREE from 'three';
import { dateText } from 'puzzle/data';
import { t } from 'puzzle/i18n';
import { arcText, lineText, splitLines, fontReady, disposeLetters } from 'puzzle/letters';

export function timeText(sec) {
	const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
	return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m}:${String(s).padStart(2, '0')} min`;
}
// the words: the title is the description, the place beneath it; all in capitals, nothing cut off
export function headlines(photo) {
	const up = t => (t || '').trim().replace(/\s+/g, ' ').toLocaleUpperCase('de');
	const d = up(photo.desc), p = up(photo.place);
	return { title: d || p || 'AFTERWORKPHOTOS', place: d && p ? p : '' };
}
export const SIZES_SHOWN = [7, 10, 14];
// "49 Teile 3:12 · 100 Teile 12:31 · 196 Teile —" as rows for the card and the DOM
export const bestRows = (best, N) => SIZES_SHOWN.map(n => ({ n, pieces: n * n, text: best[n] != null ? timeText(best[n]) : '—', mine: n === N }));

export function winWave(board, fromIdx) {
	const from = board.pieces[fromIdx], N = board.N;
	for (const p of board.pieces) {
		const d = Math.hypot(p.i - from.i, p.j - from.j) / (N * 1.4);
		setTimeout(() => board.flash(p.idx, 0.9), 150 + d * 1100);
	}
}

// Below the picture, as part of the same (invisible) frame that holds the picture, its letters and the summary:
// the time (gold for a record), the date, the fastest times per size with this size highlighted. Text only, with a
// dark outline instead of a panel — it is the scene, not an overlay. Title and place are the letters above;
// nothing is said twice. info: { time (s), N, best: {N: s}, record, date }
export function summaryTexture(info, tex = null) {
	const W = 1300, H = 420, c = tex ? tex.image : document.createElement('canvas');
	c.width = W; c.height = H;
	const g = c.getContext('2d'), gold = '#ffcf5a', ink = '#ffe29a', mute = '#f0c866';
	g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.lineJoin = 'round';
	const text = (s, x, y, font, fill) => {
		g.font = font; g.strokeStyle = 'rgba(8,8,10,.9)'; g.lineWidth = 14; g.strokeText(s, x, y); g.fillStyle = fill; g.fillText(s, x, y);
	};
	text(timeText(info.time), W / 2, 130, '700 150px system-ui, sans-serif', info.record ? gold : ink);
	text(info.date, W / 2, 192, '400 40px system-ui, sans-serif', mute);
	text(t('fastest').toUpperCase(), W / 2, 258, '600 30px system-ui, sans-serif', mute);
	bestRows(info.best, info.N).forEach((r, i) => {
		const x = 260 + i * 390, fill = r.mine ? gold : ink;
		text(`${r.pieces} ${t('pieces')}`, x, 318, '400 32px system-ui, sans-serif', r.mine ? gold : mute);
		text(r.text, x, 380, (r.mine ? '700 ' : '500 ') + '52px system-ui, sans-serif', fill);
	});
	if (tex) { tex.needsUpdate = true; return tex; }
	const t2 = new THREE.CanvasTexture(c); t2.colorSpace = THREE.SRGBColorSpace; t2.anisotropy = 4;
	return t2;
}

const SEAL = 1.0, RISE = 1.5, DIST = 1.0, SHOW_W = 0.7;
const ease = t => t * t * (3 - 2 * t);

// a fountain of gold sparks (a record): points in the board's frame, from the picture's lower edge, out and up, falling
function makeSparks(root) {
	const MAX = 360, pos = new Float32Array(MAX * 3), col = new Float32Array(MAX * 3), vel = new Float32Array(MAX * 3), life = new Float32Array(MAX);
	const cv = document.createElement('canvas'); cv.width = cv.height = 64;
	const g = cv.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
	grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.25, 'rgba(255,214,120,.8)'); grad.addColorStop(1, 'rgba(255,160,0,0)');
	g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
	const tex = new THREE.CanvasTexture(cv), geo = new THREE.BufferGeometry();
	geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
	const mat = new THREE.PointsMaterial({ map: tex, size: 0.018, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
	const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; root.add(pts);
	let n = 0, acc = 0; const v = new THREE.Vector3(), nrm = new THREE.Vector3();
	return {
		update(dt, t, show, size, picY) {
			const k = show.scale.x; show.updateMatrix();
			if (t > 1.1 && t < 4.6) {                         // the fountain runs a few seconds
				acc += 110 * dt;
				while (acc >= 1) {
					acc -= 1;
					const i = n++ % MAX, side = Math.random() < 0.5 ? -1 : 1;
					const x = (Math.random() - 0.5) * size, edge = Math.random();
					v.set(edge < 0.6 ? x : side * size / 2, picY + 0.0015, edge < 0.6 ? size / 2 : (Math.random() - 0.5) * size);
					v.applyMatrix4(show.matrix);
					pos.set([v.x, v.y, v.z], i * 3);
					nrm.set(0, 1, 0).applyQuaternion(show.quaternion);
					const sp = (0.5 + Math.random() * 0.9) * k;
					vel.set([nrm.x * sp * 0.5 + (Math.random() - 0.5) * 0.5 * k + side * 0.3 * k * (edge >= 0.6), 1.0 * sp + 0.4 * k, nrm.z * sp * 0.5 + (Math.random() - 0.5) * 0.5 * k], i * 3);
					life[i] = 1.4 + Math.random() * 0.6;
				}
			}
			for (let i = 0; i < MAX; i++) {
				if (life[i] <= 0) { col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; continue; }
				life[i] -= dt; vel[i * 3 + 1] -= 2.4 * k * dt;
				for (let a = 0; a < 3; a++) pos[i * 3 + a] += vel[i * 3 + a] * dt;
				const f = Math.max(0, Math.min(1, life[i] / 0.8));
				col[i * 3] = f; col[i * 3 + 1] = 0.78 * f; col[i * 3 + 2] = 0.3 * f;
			}
			geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
		},
		dispose() { root.remove(pts); geo.dispose(); mat.dispose(); tex.dispose(); },
	};
}

// board: solved; photoTex: the photo with AWP's flipped transform; from: index of the last piece joined;
// getCamera: the head's camera (XR) or null for 2D, where the picture stays on the table
export function createFinale({ board, root, photoTex, from, getCamera, texts = null, record = false, summary = null }) {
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
	const fm = new THREE.MeshStandardMaterial({ color: 0xe9e2d3, roughness: 0.5, emissive: 0xffa800, emissiveIntensity: 0 });
	const fw = 0.012, fh = 0.008;
	for (const [w, h, x, z] of [[size + 2 * fw, fw, 0, -(size + fw) / 2], [size + 2 * fw, fw, 0, (size + fw) / 2], [fw, size, -(size + fw) / 2, 0], [fw, size, (size + fw) / 2, 0]]) {
		const m = new THREE.Mesh(new THREE.BoxGeometry(w, fh, h), fm); m.position.set(x, top - c.y - 0.0003 + fh / 2 - 0.001, z); m.visible = false; m.castShadow = true; show.add(m);
	}
	show.add(pic);
	// the letters. The title on arcs over the top edge — one, or two lines for a long title (first line outside);
	// the place straight above the edge, not animated; a record adds a line beneath the frame.
	const txt = new THREE.Group(), seq = [], plain = [];
	txt.rotation.x = -Math.PI / 2; txt.position.y = top - c.y; txt.visible = false; show.add(txt);
	if (texts && fontReady()) {
		const rIn = Math.max(0.74 * size, 1.42 * (size / 2 + 0.012) + 0.025 * size);      // clear of the frame's corners, also on a small board
		const em1 = 0.13 * size, two = texts.title.length > 42 && texts.title.includes(' ');
		const lines = two ? splitLines(texts.title) : [texts.title], em = two ? 0.105 * size : em1;
		let r = rIn;
		const byLine = [];
		for (let k = lines.length - 1; k >= 0; k--) {               // the last line is the inner arc
			const a = arcText(lines[k], r, em); txt.add(a.group); byLine[k] = a.letters;
			r += 0.73 * a.em + 0.04 * size;
		}
		seq.push(...byLine.flat());                                  // reading order: first line first
		if (record) { const a = lineText(t('newRecord'), 0.07 * size, size); a.group.position.y = -size / 2 - 0.1 * size; txt.add(a.group); seq.push(...a.letters); }
		if (texts.place) { const a = lineText(texts.place, 0.06 * size, size * 0.9); a.group.position.y = size / 2 + 0.012 + 0.045 * size; a.group.visible = false; txt.add(a.group); plain.push(a.group); }
	}
	// the summary: a plane under the picture in the same frame (x right, y up along the picture, z out)
	const sumMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
	const sumMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.3 * size, 0.42 * size), sumMat);
	sumMesh.position.set(0, -0.87 * size, 0.001); sumMesh.visible = !!summary; txt.add(sumMesh);
	const setSummary = info => { if (!info) return; sumMat.map = summaryTexture(info, sumMat.map); sumMat.needsUpdate = true; sumMesh.visible = true; };
	setSummary(summary);
	const letters = seq, topExtent = txt.children.length ? Math.max(...seq.filter(L => L.base.y > 0).map(L => Math.hypot(L.base.x, L.base.y))) / size + 0.1 : 0;
	show.position.copy(c); show.quaternion.copy(g.quat); show.userData.start = { pos: c.clone(), quat: g.quat.clone() };
	root.add(show);

	const F = { t: 0, phase: 'seal', done: false, onDone: null, show, target: null, letters, record, topExtent, bottomExtent: 1.1, setSummary, summaryMesh: sumMesh };
	const frames = show.children.filter(m => m !== pic && m !== txt);
	let lt = 0;                                                  // the letters' clock, from the end of the seal
	const sparks = record ? makeSparks(root) : null;
	F.update = dt => {
		F.t += dt;
		if (F.phase === 'seal') {
			uR.value = ease(Math.min(1, F.t / SEAL)) * (size * 1.5 + 0.05);
			if (F.t >= SEAL) {
				for (const p of ps) p.mesh.visible = false;
				frames.forEach(m => (m.visible = true)); mat.transparent = false; mat.needsUpdate = true; txt.visible = true;
				F.phase = 'rise'; F.t = 0;
				const cam = getCamera && getCamera();
				if (cam) {
					const wp = new THREE.Vector3(), fwd = new THREE.Vector3(0, 0, -1);
					cam.getWorldPosition(wp); fwd.applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion())); fwd.y = 0;
					if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1); fwd.normalize();
					const pos = root.worldToLocal(wp.clone().addScaledVector(fwd, DIST));
					// the summary hangs 1.1 widths below the picture's middle: never into the table — smaller (not under 30 cm), and then higher, if the eyes are low (seated)
					const wide = Math.min(SHOW_W, Math.max(0.3, (pos.y - 0.12) / F.bottomExtent)); pos.y = Math.max(pos.y, 0.12 + F.bottomExtent * wide);
					const m = new THREE.Matrix4().lookAt(pos, root.worldToLocal(wp.clone()), new THREE.Vector3(0, 1, 0));
					// the plane's front is its +y, its picture-top its −z: stand it up so +y faces the player, −z points up
					const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
					m.extractBasis(X, Y, Z);
					const face = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X.negate(), Z.negate(), Y.negate()));
					F.target = { pos, quat: face, scale: wide / size };
				} else finish();
			}
			return;
		}
		lt += dt;
		animateLetters(lt);
		if (record) { fm.emissiveIntensity = 0.25 + 0.2 * Math.sin(lt * 5); sparks.update(dt, lt - Math.max(0, tEnd - 1.1), show, size, top - c.y); }
		if (F.phase === 'rise') {
			const e = ease(Math.min(1, F.t / RISE)), s0 = show.userData.start;
			show.position.lerpVectors(s0.pos, F.target.pos, e); show.position.y += 0.12 * Math.sin(Math.PI * e);
			show.quaternion.slerpQuaternions(s0.quat, F.target.quat, e);
			show.scale.setScalar(1 + (F.target.scale - 1) * e);
			if (F.t >= RISE) finish();
		}
	};
	// Each letter zooms from 1/10 to full size about its own middle while it turns about its z axis (the flat
	// glyph's normal, same origin), quick (0.35 s), and every one starts when the one before has run 1/6 of
	// its time — they overlap by 5/6. Afterwards the title glows and breathes, and the place appears (no animation).
	// A record does it harder: a stronger, faster glow, and the frame glows too.
	const D = 0.35, STEP = D / 6, T0 = 0.1;
	letters.forEach((L, k) => { L.delay = T0 + k * STEP; });
	const tEnd = letters.length ? T0 + (letters.length - 1) * STEP + D : 0;
	function animateLetters(t) {
		const R = record ? 1 : 0;
		for (const L of letters) {
			const p = Math.min(1, Math.max(0, (t - L.delay) / D)), m = L.mesh;
			m.visible = p > 0;
			if (!m.visible) continue;
			const e = 1 - Math.pow(1 - p, 3);
			m.scale.setScalar(L.em * (0.1 + 0.9 * e));
			m.rotation.z = L.rot + (1 - e) * Math.PI * 2;
			const tl = t - tEnd;
			L.mat.emissiveIntensity = tl > 0 ? Math.min(1, tl / 0.6) * (0.5 + 0.2 * Math.sin(tl * 2.4) + R * (0.5 + 0.3 * Math.sin(tl * 5))) : 0.5 * Math.exp(-Math.max(0, t - L.delay - D) * 6) * (p >= 1 ? 1 : 0);
		}
		if (t >= tEnd) { plain.forEach(g => (g.visible = true)); sumMat.opacity = Math.min(1, (t - tEnd) / 0.6 + (tEnd ? 0 : 1)); }
	}
	function finish() { F.done = true; F.phase = 'done'; F.onDone && F.onDone(F); }
	F.dispose = () => {
		disposeLetters(txt); sparks && sparks.dispose(); sumMat.map && sumMat.map.dispose(); sumMat.dispose(); sumMesh.geometry.dispose();
		root.remove(show); pic.geometry.dispose(); mat.dispose(); fm.dispose(); frames.forEach(m => m.geometry.dispose());
		for (const p of ps) p.mesh.visible = true;
	};
	return F;
}
