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
import { winWave, headlines, createFinale } from 'puzzle/win';
import { loadFont } from 'puzzle/letters';
import { t, applyDom, onLang } from 'puzzle/i18n';
import { createSettings, optionText, isButton } from 'puzzle/settings';
import { createCatalog } from 'puzzle/catalog';
import { createBrowse2D } from 'puzzle/browse2d';

const RAIN_H = 0.4;   // START in the headset: the pieces fall from 40 cm above the table
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);

const stage = createStage($('stage'));
const { renderer, scene, camera, root } = stage;
const table = createTable(root);
const app = { stage, table, board: null, photo: null, xr: null, debug: params.has('debug') };
window.puzzle = app; // the bench and the console reach in here

let xrOn = false, suggestedN = 0, finale = null, photoTex = null, iconTex = null, iconBitmap = null, bitmap = null, material = null, input = null, saved = null, N = 12;
const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

// ---- the 2D camera: straight down, the picture's top at the screen's top ---------------------
// Solved: the camera makes room for the finished picture with its letters above and its summary below.
let camGoal = null;
function fitCamera(instant = true) {
	const b = app.board, size = b ? b.size : 0.6, tn = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
	let h, z0 = 0;
	if (b && b.won && !renderer.xr.isPresenting) {
		const top = Math.max(0.9, (finale && finale.topExtent) || 0) * size, bot = ((finale && finale.bottomExtent) || 0.72) * size;
		const H = Math.max((top + bot) / 0.9, 1.45 * size / camera.aspect);      // the whole frame with a little air
		h = H / (2 * tn); z0 = (bot - top) / 2;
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
function startGame(n, restore, opts = {}) {
	if (app.xr && app.xr.beforeNewGame) app.xr.beforeNewGame();
	if (app.board) { app.board.dispose(); material.normalMap && material.normalMap.dispose(); material.dispose(); }
	if (finale) { finale.dispose(); finale = null; }
	for (const x of staleTex) if (x !== photoTex) x.dispose(); staleTex = [];
	N = n;
	material = pieceMaterial({ photo: photoTex, icon: iconTex, size: n * S });
	const seed = restore ? restore.seed : (Math.random() * 2 ** 32) >>> 0;
	const board = new Board(root, { N: n, seed, material });
	app.board = board;
	table.setFrame(board.size);
	if (restore) board.restore(restore); else board.scatter(renderer.xr.isPresenting && !opts.boxed ? RAIN_H : 0);
	board.onGrab = () => sound.grab();
	board.onLand = () => { const n = performance.now(); if (n - lastDrop > 45) { lastDrop = n; sound.drop(); } persist(); };   // a rain of pieces is not a machine gun
	board.onSnap = () => { sound.snap(); persist(); };
	board.onWin = from => won(from);
	hud();
	fitCamera();
	$('start').classList.add('gone'); setTimeout(() => ($('start').hidden = true), 500);
	if (!renderer.xr.isPresenting) { $('hud').hidden = false; $('help').hidden = false; }
	input.enabled = !renderer.xr.isPresenting;
	if (app.xr && app.xr.afterNewGame) app.xr.afterNewGame();
	persist();
}

const persist = () => { const b = app.board; if (b && !b.won && !(app.box && app.box.full)) saveSoon(app.photo.id, () => b.toSave()); };

let lastWin = null, lastDrop = 0;
async function won(from) {
	const b = app.board, N = b.N, sec = b.time, photo = app.photo;
	sound.win(); winWave(b, from);
	clearGame(photo.id);
	await loadFont().catch(() => {});                       // (loaded at boot; this is the guard)
	const { best, record } = await saveBest(photo.id, N, sec);
	if (app.board !== b) return;                            // a new game started meanwhile
	if (record) setTimeout(() => sound.win(), 700);
	lastWin = () => ({ time: sec, N, best, record, date: dateText(photo.taken) });
	const xr = renderer.xr.isPresenting;
	finale = createFinale({ board: b, root, photoTex, from, getCamera: xr ? () => renderer.xr.getCamera() : null, texts: headlines(photo), record, summary: lastWin() });
	finale.onDone = () => { if (app.xr && app.xr.afterWin) app.xr.afterWin(); };
	fitCamera(false);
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
$('menu').onclick = async () => { saved = await loadGame(app.photo.id); $('resume').hidden = !saved; $('start').hidden = false; requestAnimationFrame(() => $('start').classList.remove('gone')); };
function hint() { if (app.board && !(app.box && app.box.full) && app.board.hint()) sound.hint(); hud(true); }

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

// ---- settings -----------------------------------------------------------------------------------------------------
// one list (settings.js): on the box and the lid in the headset, here in the start card
// the piece count is only chosen (N); the game starts with the START button (box, lid, start card)
app.settings = createSettings({
	getSize: () => N, setSize: n => select(n), start: () => { sound.unlock(); startGame(N); }, browse: () => app.chooseInXR && app.chooseInXR(), random: () => app.randomPick && app.randomPick(),
	hint: () => hint(), getHints: () => (app.board ? app.board.hints : 0), canHint: () => { const b = app.board; return !!b && b.hints > 0 && !b.won && !(app.box && app.box.full); },
	quit: () => { if (app.xr) startGame(N, undefined, { boxed: true }); },   // ends this puzzle only: a fresh one, packed in the box (the session goes on)
});
function renderSettingsDom() {
	const box = $('settings'); box.textContent = '';
	for (const s of app.settings.filter(s => s.key !== 'size' && !isButton(s))) {
		const row = document.createElement('div'), seg = document.createElement('div'), lab = document.createElement('span');
		row.className = 'setrow'; seg.className = 'seg'; seg.setAttribute('role', 'radiogroup'); lab.textContent = t(s.label);
		for (const o of s.options) {
			const bt = document.createElement('button');
			bt.setAttribute('role', 'radio'); bt.setAttribute('aria-checked', String(s.get() === o.v)); bt.textContent = optionText(o);
			bt.onclick = () => { s.set(o.v); renderSettingsDom(); if (app.box) app.box.refreshSettings(); };
			seg.appendChild(bt);
		}
		row.append(lab, seg); box.appendChild(row);
	}
}
applyDom(); renderSettingsDom();
onLang(() => {
	if (suggestedN) renderSizes();
	renderSettingsDom();
	$('xr').textContent = t(xrOn ? 'xrEnd' : 'xrStart');
	if (finale && lastWin) finale.setSummary(lastWin());
	if (app.box) app.box.refreshSettings();
	hud(true);
});

// ---- the photo -----------------------------------------------------------------------------------------------------
// one photo at a time: its bitmap is read (analysis, suggestion), then belongs to the texture. The texture of
// the photo before stays until the board that wears it is gone (startGame).
let staleTex = [];
async function usePhoto(photo) {
	const bm = await fetchBitmap(photoUrls(photo));
	const a = analyze(bm);
	app.photo = photo; app.analysis = a; bitmap = bm;
	if (photoTex) staleTex.push(photoTex);
	photoTex = bitmapTexture(bm, { anisotropy: maxAniso });   // the texture takes the bitmap; the analysis has already read it
	app.photoTex = photoTex;
	if (app.box) app.box.setPhoto(photoTex, photo);
	saved = await loadGame(photo.id);
	$('resume').hidden = !saved;
	buildStart(suggest(a));
	if (saved && saved.N) select(saved.N);
}
// chosen on the screen or on the headset's wall; in the headset the new game is on the table at once, boxed
async function pick(photo) {
	app.chosen = true;
	if (app.photo && photo.id === app.photo.id && !renderer.xr.isPresenting) return;
	try { await usePhoto(photo); } catch (e) { console.warn('photo', e); return; }
	if (renderer.xr.isPresenting) startGame(N, undefined, { boxed: true });
}
app.pick = pick;
// a random puzzle from what the filters let through (not the one on the table)
app.randomPick = () => { const l = app.catalog.list().filter(p => !app.photo || p.id !== app.photo.id); if (l.length) pick(l[Math.floor(Math.random() * l.length)]); };

// ---- boot ---------------------------------------------------------------------------------------------------------------
(async () => {
	let photos;
	try {
		loadFont().catch(() => {});
		photos = await loadPhotos();
		app.photos = photos; app.catalog = createCatalog(photos, photos.places);
		iconBitmap = await fetchBitmap('/apple-touch-icon.png').catch(() => null);
		if (iconBitmap) iconTex = bitmapTexture(iconBitmap, { flip: false, repeat: true, anisotropy: maxAniso });
		input = createInput2D({ canvas: renderer.domElement, camera, root, board: () => app.board, onHint: hint, onDebug: app.debug ? () => app.board.gather() : null });
		input.enabled = false;
		fitCamera();
		await usePhoto(pickPhoto(photos, params.get('id'))); app.chosen = params.has('id');   // without ?id the first box asks for a choice
	} catch (e) {
		document.body.insertAdjacentHTML('beforeend', `<div id="msg">${t('photoFail')}<br>${String(e.message)}</div>`);
		throw e;
	}
	const browse = createBrowse2D({ catalog: app.catalog, onPick: pick, current: () => app.photo });
	$('choose').onclick = () => browse.open();
	app.browse = browse;
	offerXR();
	app.ready = true;
	document.dispatchEvent(new Event('puzzle-ready'));
})();

export { startGame };
app.startGame = startGame;
app.finale = () => finale;
