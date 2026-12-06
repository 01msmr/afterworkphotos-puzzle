// The headset session: passthrough (immersive-ar, hand tracking required), else a virtual room
// (immersive-vr). Framebuffer 1.3, foveation 0.3 — as in the AWP gallery's findings.
import * as THREE from 'three';
import { createHands } from 'puzzle/hands';
import { createCalibrator } from 'puzzle/table';
import { Box } from 'puzzle/box';
import { createMenu } from 'puzzle/menu';
import { sound } from 'puzzle/sound';
import { t } from 'puzzle/i18n';
import { createPoker } from 'puzzle/settings';

function textPlane(text, w = 0.5) {
	const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
	const g = c.getContext('2d');
	g.fillStyle = 'rgba(14,14,16,.78)'; g.beginPath(); g.roundRect(0, 0, 1024, 256, 44); g.fill();
	g.fillStyle = '#f4efe6'; g.font = '600 54px system-ui, sans-serif'; g.textAlign = 'center';
	const lines = text.split('\n');
	lines.forEach((l, i) => g.fillText(l, 512, 112 + (i - (lines.length - 1) / 2) * 70));
	const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
	return new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthTest: false }));
}

export async function startXR({ app, fitCamera, input, onEnd }) {
	const { renderer, scene, root, camera } = app.stage, { table } = app;
	const init = { requiredFeatures: ['hand-tracking'], optionalFeatures: ['local-floor'] };
	let mode = 'immersive-ar', session;
	try { session = await navigator.xr.requestSession('immersive-ar', init); }
	catch { mode = 'immersive-vr'; session = await navigator.xr.requestSession('immersive-vr', init); }
	renderer.xr.setReferenceSpaceType('local-floor');
	renderer.xr.setFramebufferScaleFactor(1.3);
	await renderer.xr.setSession(session);
	renderer.xr.setFoveation(0.3);
	const ar = session.environmentBlendMode !== 'opaque';
	const bg = scene.background;
	if (ar) { scene.background = null; renderer.setClearAlpha(0); }
	table.setPassthrough(ar);
	input.enabled = false;
	for (const id of ['start', 'hud', 'help']) document.getElementById(id).hidden = true;

	const hands = [0, 1].map(i => { const h = renderer.xr.getHand(i); h.addEventListener('connected', e => { h.userData.handedness = e.data.handedness; }); scene.add(h); return h; });
	const hs = createHands({ hands, getBoard: () => app.board, getBox: () => app.box, root, scene, sound, showJoints: !ar });
	let calibrated = false;
	root.visible = false;
	const prompt = textPlane(t('calibrate'), 0.5);
	scene.add(prompt);
	const ring = new THREE.Mesh(new THREE.RingGeometry(0.075, 0.085, 48, 1, 0, 0.001), new THREE.MeshBasicMaterial({ color: 0xffd27a, side: THREE.DoubleSide, toneMapped: false, depthTest: false }));
	ring.rotation.x = -Math.PI / 2; ring.visible = false; ring.renderOrder = 9; scene.add(ring);
	let ringStep = -1;

	// the box: only on a fresh game (nothing touched, nothing restored); in front of the building area
	const setupBox = () => {
		const b = app.board;
		if (!b || (b.touched && !b.rained) || app.box) return;
		const box = new Box({ root, board: b, photo: app.photoTex });
		box.place(new THREE.Vector3(0, 0, b.size / 2 + 0.16), 0);
		if (b.rained) box.empty(b); else box.pack();
		if (app.settings) box.addSettings(app.settings);
		box.onEvent = e => { if (e === 'lid-on' || e === 'lid-off') sound.drop(); if (e === 'empty') sound.snap(); };
		box.onPourStart = () => { const n = app.settings[0].get(); if (n !== app.board.N) app.startGame(n, undefined, { boxed: true }); };   // pouring it out starts the game with the chosen count
		app.box = box;
	};
	const apply = ({ x, y, z, yaw }) => {
		root.position.set(x, y, z); root.rotation.set(0, yaw, 0); root.visible = true;
		const first = !calibrated;
		calibrated = true; prompt.visible = false; ring.visible = false;
		sound.snap();
		if (first) setupBox();
	};
	const hand = h => h.userData.handedness || 'right';
	// first: one hand; later: both hands flat for a moment lays the table again
	let cal = createCalibrator({ hands, handedness: hand, need: 1, done: r => { apply(r); cal = createCalibrator({ hands, handedness: hand, need: 2, done: apply }); } });

	const sizes = [8, 12, 16];
	const poker = createPoker({ hands, getPanels: () => (app.box ? app.box.panels : []), onChoose: () => app.box && app.box.syncSettings() });
	const menu = createMenu({
		scene, hands, handedness: hand, sound,
		getCamera: () => renderer.xr.getCamera(),
		items: () => {
			const b = app.board;
			return [
				{ label: `${t('hint')} · ${b.hints}`, disabled: b.hints <= 0 || b.won || !!(app.box && app.box.full), run: () => { if (b.hint()) sound.hint(); } },
				{ label: t('shuffle'), run: () => app.startGame(b.N) },
				{ label: `${t('size')} · ${app.settings[0].get() ** 2}`, run: () => { const s = app.settings[0]; s.set(sizes[(sizes.indexOf(s.get()) + 1) % sizes.length]); if (app.box) app.box.syncSettings(); } },   // chosen only — START on the box begins
				{ label: t('quit'), run: () => session.end() },
			];
		},
	});
	const v = new THREE.Vector3(), dir = new THREE.Vector3();
	const api = {
		update(dt) {
			cal.update(dt);
			if (!calibrated) {
				// the prompt hangs in front of the face, level with the chest
				const cam = renderer.xr.getCamera();
				cam.getWorldPosition(v); cam.getWorldDirection(dir); dir.y = 0; dir.normalize();
				prompt.position.set(v.x + dir.x * 0.7, v.y - 0.28, v.z + dir.z * 0.7); prompt.lookAt(v);
			}
			const p = cal.progress, step = Math.round(p * 24);
			ring.visible = p > 0;
			if (p > 0 && step !== ringStep) {
				ringStep = step; ring.geometry.dispose();
				ring.geometry = new THREE.RingGeometry(0.075, 0.085, 48, 1, Math.PI / 2, Math.max(0.001, p * Math.PI * 2));
				const flat = hands.map(hd => hd.joints && hd.joints['middle-finger-metacarpal']).filter(Boolean)[0];
				if (flat) ring.position.copy(flat.position);
			}
			if (calibrated) { hs.update(dt); if (app.box) app.box.update(dt); poker.update(dt); menu.update(dt); }
		},
		// a new game replaces the board: the box stays where it is, filled again — its piece-count
		// buttons then show the new choice (a restored game has no box)
		beforeNewGame() {},
		afterNewGame() {
			if (!calibrated) return;
			if (!app.box) { setupBox(); return; }
			if (app.board.rained) { app.box.empty(app.board); app.box.syncSettings(); return; }   // START: the pieces fall from the sky, the box stays empty
			if (app.board.touched) { app.box.dispose(); app.box = null; return; }
			const pouring = app.box.body.held && !app.box.lid.attached; app.box.reset(app.board, pouring); app.box.syncSettings();
		},
		end() { session.end(); },
		hands: hs,
	};
	session.addEventListener('end', () => {
		hs.dispose(); menu.dispose(); hands.forEach(h => scene.remove(h)); scene.remove(prompt, ring);
		if (app.box) { const full = app.box.full; app.box.dispose(); app.box = null; if (full) app.board.scatter(); }
		root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.visible = true;
		scene.background = bg; renderer.setClearAlpha(1); table.setPassthrough(false);
		for (const o of [...scene.children]) if (o.isMesh && o.geometry && o.geometry.type === 'SphereGeometry') scene.remove(o);
		input.enabled = true; fitCamera();
		document.getElementById('hud').hidden = false; document.getElementById('help').hidden = false;
		onEnd && onEnd();
	});
	return api;
}
