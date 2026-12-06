// Boot, the loop, 2D / XR. The photo comes from AWP (?id=…, else the photo of the day).
import * as THREE from 'three';
import { loadPhotos, pickPhoto, photoUrls, fetchBitmap, bitmapTexture, dateText } from 'puzzle/data';
import { analyze, suggest, SIZES } from 'puzzle/analyze';
import { createStage } from 'puzzle/stage';
import { createTable } from 'puzzle/table';
import { Board, S } from 'puzzle/board';
import { pieceMaterial } from 'puzzle/piece';
import { createInput2D } from 'puzzle/input2d';
import { loadGame, saveSoon, clearGame, saveBest } from 'puzzle/save';
import { sound } from 'puzzle/sound';
import { winWave, headlines, timeText, bestRows, infoCard, createFinale } from 'puzzle/win';
import { loadFont } from 'puzzle/letters';
import { t, applyDom, toggleLang, onLang } from 'puzzle/i18n';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);

const stage = createStage($('stage'));
const { renderer, scene, camera, root } = stage;
const table = createTable(root);
const app = { stage, table, board: null, photo: null, xr: null, debug: params.has('debug') };
window.puzzle = app; // the bench and the console reach in here

let xrOn = false, suggestedN = 0, finale = null, photoTex = null, iconTex = null, iconBitmap = null, bitmap = null, material = null, input = null, saved = null, N = 12, card = null;
const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

// ---- the 2D camera: straight down, the picture's top at the screen's top ---------------------
// Solved: the camera makes room — the finished picture with its letters above the card below, never behind it.
let camGoal = null;
function fitCamera(instant = true) {
	const b = app.board, size = b ? b.size : 0.6, tn = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
	let h, z0 = 0;
	if (b && b.won && !renderer.xr.isPresenting) {
		const f = Math.min(0.5, ($('done').offsetHeight + 40) / innerHeight);     // the share of the screen the card takes
		const top = Math.max(0.9, (finale && finale.topExtent) || 0) * size, bot = 0.72 * size;
		const H = Math.max((top + bot) / (1 - f - 0.05), 1.3 * size / camera.aspect);
		h = H / (2 * tn); z0 = H / 2 - top - 0.03 * H;
	} else {
		const hx = size / 2 + 0.3, hz = size / 2 + 0.23;
		h = Math.max(hz / tn, hx / (tn * camera.aspect));
	}
	camera.up.set(0, 0, -1);
	if (instant) { camGoal = null; camera.position.set(0, h, z0 + 0.0001); camera.lookAt(0, 0, z0); }
	else camGoal = { h, z0 };
}
addEventListener('resize', () => { if (!renderer.xr.isPresenting) fitCamera(); });

// ---- a game ------------------------------------------------------------------------------------------
function startGame(n, restore) {
	if (app.xr && app.xr.beforeNewGame) app.xr.beforeNewGame();
	if (app.board) { app.board.dispose(); material.normalMap && material.normalMap.dispose(); material.dispose(); }
	if (card) { root.remove(card); card = null; }
	if (finale) { finale.dispose(); finale = null; }
	N = n;
	material = pieceMaterial({ photo: photoTex, icon: iconTex, size: n * S });
	const seed = restore ? restore.seed : (Math.random() * 2 ** 32) >>> 0;
	const board = new Board(root, { N: n, seed, material });
	app.board = board;
	table.setFrame(board.size);
	if (restore) board.restore(restore); else board.scatter();
	board.onGrab = () => sound.grab();
	board.onLand = () => { sound.drop(); persist(); };
	board.onSnap = () => { sound.snap(); persist(); };
	board.onWin = from => won(from);
	hud();
	fitCamera();
	$('start').classList.add('gone'); setTimeout(() => ($('start').hidden = true), 500);
	if (!renderer.xr.isPresenting) { $('hud').hidden = false; $('help').hidden = false; }
	$('done').classList.remove('on');
	input.enabled = !renderer.xr.isPresenting;
	if (app.xr && app.xr.afterNewGame) app.xr.afterNewGame();
	persist();
}

const persist = () => { const b = app.board; if (b && !b.won && !(app.box && app.box.full)) saveSoon(app.photo.id, () => b.toSave()); };

let lastWin = null;
function renderDone() {
	if (!lastWin) return;
	const { sec, N, best, record, taken } = lastWin;
	$('d-time').textContent = timeText(sec);
	$('done').classList.toggle('record', record);
	$('d-meta').textContent = dateText(taken);
	$('d-best').replaceChildren(...bestRows(best, N).map(r => {
		const d = document.createElement('div'), b = document.createElement('b');
		d.className = r.mine ? 'mine' : ''; b.textContent = r.text; d.append(b, `${r.pieces} ${t('pieces')}`);
		return d;
	}));
}
async function won(from) {
	const b = app.board, N = b.N, sec = b.time, photo = app.photo;
	sound.win(); winWave(b, from);
	clearGame(photo.id);
	await loadFont().catch(() => {});                       // (loaded at boot; this is the guard)
	const { best, record } = await saveBest(photo.id, N, sec);
	if (app.board !== b) return;                            // a new game started meanwhile
	if (record) setTimeout(() => sound.win(), 700);
	const hl = headlines(photo);
	lastWin = { sec, N, best, record, taken: photo.taken };
	renderDone();
	setTimeout(() => $('done').classList.add('on'), 900);
	const xr = renderer.xr.isPresenting;
	finale = createFinale({ board: b, root, photoTex, from, getCamera: xr ? () => renderer.xr.getCamera() : null, texts: hl, record });
	fitCamera(false);
	finale.onDone = F => {
		if (!xr || !F.target) return;
		card = infoCard({ time: sec, N, best, record, date: dateText(photo.taken) });
		card.position.copy(F.target.pos); card.position.y -= F.target.scale * b.size / 2 + (record ? 0.3 : 0.13);
		const eye = new THREE.Vector3(); renderer.xr.getCamera().getWorldPosition(eye); card.lookAt(root.worldToLocal(eye));
		root.add(card);
	};
}

let lastHud = 0;
function hud(force) {
	const b = app.board, now = performance.now();
	if (!b || (!force && now - lastHud < 250)) return;
	lastHud = now;
	const big = Math.max(...[...b.groups].map(g => g.pieces.length));
	const sec = Math.floor(b.time);
	$('time').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
	$('count').textContent = `${big} / ${b.pieces.length}`;
	$('hints').textContent = b.hints;
	$('hint').disabled = b.hints <= 0 || b.won;
	$('bar').style.width = (b.progress * 100).toFixed(1) + '%';
}

// ---- the loop -------------------------------------------------------------------------------------------
let last = performance.now();
renderer.setAnimationLoop(() => {
	const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
	if (app.board) { app.board.update(dt); hud(); }
	if (finale) finale.update(dt);
	if (camGoal) {
		const k = 1 - Math.exp(-2.5 * dt), p = camera.position;
		p.y += (camGoal.h - p.y) * k; p.z += (camGoal.z0 + 0.0001 - p.z) * k; camera.lookAt(0, 0, p.z);
		if (Math.abs(camGoal.h - p.y) < 1e-4 && Math.abs(camGoal.z0 + 0.0001 - p.z) < 1e-4) camGoal = null;
	}
	if (app.xr) app.xr.update(dt);
	renderer.render(scene, camera);
});

// ---- the start card -----------------------------------------------------------------------------------------
function renderSizes() {
	const box = $('sizes'); box.textContent = '';
	for (const n of SIZES) {
		const b = document.createElement('button');
		b.setAttribute('role', 'radio'); b.dataset.n = n;
		b.innerHTML = `<b>${n * n}</b><small>${Math.round(n * S * 100)} cm</small>${n === suggestedN ? `<i>${t('suggested')}</i>` : ''}`;
		b.onclick = () => select(n);
		box.appendChild(b);
	}
	select(N);
}
function buildStart(suggested) {
	suggestedN = suggested; N = suggested; renderSizes();
	$('thumb').getContext('2d').drawImage(bitmap, 0, 0, 800, 800);
	$('play').onclick = () => { sound.unlock(); startGame(N); };
	$('resume').onclick = () => { sound.unlock(); startGame(saved.N, saved); };
	$('start').hidden = false; $('start').classList.remove('gone');
}
function select(n) {
	N = n;
	for (const b of $('sizes').children) b.setAttribute('aria-checked', String(+b.dataset.n === n));
}

$('hint').onclick = () => hint();
$('again').onclick = () => startGame(app.board.N);
$('d-again').onclick = () => startGame(app.board.N);
$('menu').onclick = async () => { saved = await loadGame(app.photo.id); $('resume').hidden = !saved; $('start').hidden = false; requestAnimationFrame(() => $('start').classList.remove('gone')); };
function hint() { if (app.board && app.board.hint()) sound.hint(); hud(true); }

// ---- XR ----------------------------------------------------------------------------------------------------------
async function offerXR() {
	if (!navigator.xr) return;
	const ok = await navigator.xr.isSessionSupported('immersive-ar').catch(() => false) || await navigator.xr.isSessionSupported('immersive-vr').catch(() => false);
	if (!ok) return;
	$('xr').hidden = false; $('xr').textContent = t('xrStart');
	$('xr').onclick = async () => {
		sound.unlock();
		if (app.xr) { app.xr.end(); return; }
		if (!app.board) startGame(N);
		const { startXR } = await import('puzzle/xr');
		try {
			app.xr = await startXR({
				app, fitCamera, input,
				onEnd: () => { app.xr = null; xrOn = false; $('xr').textContent = t('xrStart'); },
			});
			xrOn = true; $('xr').textContent = t('xrEnd');
		} catch (e) { console.warn('xr', e); alert(t('xrFail') + e.message); }
	};
}

// ---- language ----------------------------------------------------------------------------------------------------
applyDom();
document.querySelectorAll('.lang').forEach(b => (b.onclick = toggleLang));
onLang(() => {
	if (suggestedN) renderSizes();
	$('xr').textContent = t(xrOn ? 'xrEnd' : 'xrStart');
	renderDone(); hud(true);
});

// ---- boot ---------------------------------------------------------------------------------------------------------------
(async () => {
	try {
		loadFont().catch(() => {});
		const photos = await loadPhotos();
		app.photo = pickPhoto(photos, params.get('id'));
		[bitmap, iconBitmap] = await Promise.all([fetchBitmap(photoUrls(app.photo)), fetchBitmap('/apple-touch-icon.png').catch(() => null)]);
	} catch (e) {
		document.body.insertAdjacentHTML('beforeend', `<div id="msg">${t('photoFail')}<br>${String(e.message)}</div>`);
		throw e;
	}
	const a = analyze(bitmap);
	app.analysis = a;
	// the texture takes the bitmap; the analysis has already read it
	photoTex = bitmapTexture(bitmap, { anisotropy: maxAniso });
	app.photoTex = photoTex;
	if (iconBitmap) iconTex = bitmapTexture(iconBitmap, { flip: false, repeat: true, anisotropy: maxAniso });
	input = createInput2D({ canvas: renderer.domElement, camera, root, board: () => app.board, onHint: hint, onDebug: app.debug ? () => app.board.gather() : null });
	input.enabled = false;
	fitCamera();
	saved = await loadGame(app.photo.id);
	$('resume').hidden = !saved;
	buildStart(suggest(a));
	if (saved && saved.N) select(saved.N);
	offerXR();
	app.ready = true;
	document.dispatchEvent(new Event('puzzle-ready'));
})();

export { startGame };
app.startGame = startGame;
app.finale = () => finale;
