// The headset's photo choice: a wall standing in the air in front of you (opened by the lid's title button).
// The same catalog as the screen's overlay (catalog.js), drawn as planes and touched with a fingertip like the
// lid: left a map (a pin per place) and a year bar with two grips, right a grid of rendered boxes (boxcard.js), three rows
// that scrolls sideways by dragging — with swing and a rubber band — and chooses by a tap. Only the boxes in view exist
// as meshes (a pool keyed by item), their pictures are made when they come near and kept for a while.
import * as THREE from 'three';
import { t, onLang, themeLabel } from 'puzzle/i18n';
import { boxCard } from 'puzzle/boxcard';
import { loadMap, mapView, drawPlaceMap, pinAt } from 'puzzle/placemap';
import { isValid, joint, pinchDistance, pinchPoint } from 'puzzle/hands';

// metres, in the wall's plane: x right, y up, the middle of the wall at 0
export const L = {
	W: 0.92, H: 0.62, rows: 3,
	head: { y: 0.265, h: 0.07 },
	map: { x: -0.31, y: -0.01, w: 0.26, h: 0.2 },
	years: { x: -0.31, y: 0.16, w: 0.26, h: 0.12 },
	drops: { x: -0.31, y: -0.205, w: 0.26, h: 0.15 },
	grid: { x0: -0.15, x1: 0.44, top: 0.22, bot: -0.29 },
	reset: { x: 0.235, w: 0.15 }, close: { x: 0.385, w: 0.1 },
};
L.gridH = L.grid.top - L.grid.bot; L.gridW = L.grid.x1 - L.grid.x0;
L.cell = L.gridH / L.rows;
const GRAB_ON = 0.008, GRAB_OFF = 0.02, GRAB_REACH = 0.05, PULL = 0.12, LOW = 0.22;   // pulling a box out: pinch it, bring it ≥ 12 cm off the wall and below 22 cm over the table, let go
const PX = 2000, POOL = L.rows * 6, TAP = 0.01, CACHE = 90, TOUCH = 0, RELEASE = 0.012, HOVER = 0.04;
const GOLD = '#ffcf5a', INK = '#f1ebe0';

const rounded = (w, h, r) => {
	const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
	s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
	s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
	return new THREE.ShapeGeometry(s);
};

export function createWall({ scene, renderer, catalog, onPick, current = () => null, busy = () => false }) {
	if (renderer) renderer.localClippingEnabled = true;
	const group = new THREE.Group(); group.visible = false; scene.add(group);
	let isOpen = false, scroll = 0, vel = 0, hoverIdx = -1, pending = null, pendingT = 0, items = catalog.list();
	const dirty = { head: true, filter: true, pop: false };
	const own = [];                                           // everything to dispose

	const back = new THREE.Mesh(rounded(L.W, L.H, 0.03), new THREE.MeshBasicMaterial({ color: 0x0b1118, transparent: true, opacity: 0.88, depthWrite: false, toneMapped: false }));
	back.renderOrder = 10; group.add(back); own.push(back.geometry, back.material);

	const panel = (cx, cy, w, h, z = 0.002) => {
		const cv = document.createElement('canvas'); cv.width = Math.round(w * PX); cv.height = Math.round(h * PX);
		const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
		const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
		mesh.position.set(cx, cy, z); mesh.renderOrder = 11; group.add(mesh); own.push(tex, mesh.geometry, mesh.material);
		return { cv, g: cv.getContext("2d"), tex, mesh, cx, cy, w, h, k: cv.width / w };
	};
	const head = panel(0, L.head.y, L.W - 0.04, L.head.h), map = panel(L.map.x, L.map.y, L.map.w, L.map.h), years = panel(L.years.x, L.years.y, L.years.w, L.years.h), drops = panel(L.drops.x, L.drops.y, L.drops.w, L.drops.h);
	const gcx = (L.grid.x0 + L.grid.x1) / 2, gcy = (L.grid.top + L.grid.bot) / 2, pop = panel(gcx, gcy, L.gridW, L.gridH, 0.03); pop.mesh.renderOrder = 20; pop.mesh.visible = false;
	const px = (p, x, y) => [(x - (p.cx - p.w / 2)) * p.k, ((p.cy + p.h / 2) - y) * p.k];     // wall metres → the panel's pixels
	const inside = (p, x, y) => Math.abs(x - p.cx) <= p.w / 2 && Math.abs(y - p.cy) <= p.h / 2;

	// ---- the tiles: a pool keyed by item index, boxes drawn lazily and kept (LRU)
	const leftPlane = new THREE.Plane(), rightPlane = new THREE.Plane();
	const slots = Array.from({ length: POOL }, () => {
		const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, clippingPlanes: [leftPlane, rightPlane], opacity: 0 });
		const mesh = new THREE.Mesh(new THREE.PlaneGeometry(L.cell * 0.98, L.cell * 0.98), mat); mesh.visible = false; mesh.renderOrder = 13; group.add(mesh); own.push(mat, mesh.geometry);
		return { mesh, mat, idx: -1, lift: 0 };
	});
	const markMat = new THREE.MeshBasicMaterial({ color: 0xffcf5a, transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false, clippingPlanes: [leftPlane, rightPlane] });
	const mark = new THREE.Mesh(rounded(L.cell * 0.94, L.cell * 0.94, 0.012), markMat); mark.visible = false; mark.renderOrder = 12; mark.position.z = 0.0025; group.add(mark); own.push(mark.geometry, markMat);
	const pics = new Map();                                    // photo id → { tex, last }
	const picture = p => {
		let e = pics.get(p.id);
		if (!e) { e = { tex: null, last: 0 }; pics.set(p.id, e); boxCard(p, 256).then(c => { e.tex = new THREE.CanvasTexture(c); e.tex.colorSpace = THREE.SRGBColorSpace; e.tex.anisotropy = 4; }).catch(() => {}); }
		e.last = performance.now(); return e;
	};
	const evict = () => {
		if (pics.size <= CACHE) return;
		const old = [...pics].sort((a, b) => a[1].last - b[1].last).slice(0, pics.size - CACHE);
		for (const [id, e] of old) { if (e.tex) e.tex.dispose(); pics.delete(id); }
	};

	const cols = () => Math.ceil(items.length / L.rows), maxScroll = () => Math.max(0, cols() * L.cell - L.gridW);
	// where an item sits (before hover): its centre
	const tilePos = i => [L.grid.x0 + (Math.floor(i / L.rows) + 0.5) * L.cell - scroll, L.grid.top - ((i % L.rows) + 0.5) * L.cell];
	// the item under a point of the wall, or -1
	const tileAt = (x, y) => {
		if (x < L.grid.x0 || x > L.grid.x1 || y > L.grid.top || y < L.grid.bot) return -1;
		const c = Math.floor((x - L.grid.x0 + scroll) / L.cell), r = Math.min(L.rows - 1, Math.floor((L.grid.top - y) / L.cell)), i = c * L.rows + r;
		return c >= 0 && i < items.length ? i : -1;
	};

	// ---- the printed parts
	let placed = [], view = null, mapOK = false, popKind = null, popItems = [];
	const label = p => p || t('unknownPlace');
	function drawHead() {
		const { g, cv, k } = head, s = catalog.state, hov = items[hoverIdx];
		g.clearRect(0, 0, cv.width, cv.height); g.textBaseline = 'middle'; g.textAlign = 'left';
		g.fillStyle = INK; g.font = `700 ${Math.round(0.034 * k)}px system-ui, sans-serif`; g.fillText(t('browseTitle'), 0.01 * k, cv.height / 2);
		const w = g.measureText(t('browseTitle')).width;
		g.fillStyle = '#cbc4b6'; g.font = `500 ${Math.round(0.024 * k)}px system-ui, sans-serif`;
		g.fillText(items.length ? `${items.length} ${t('nPhotos')}` : t('noMatch'), 0.01 * k + w + 0.025 * k, cv.height / 2);
		g.textAlign = 'center'; g.fillStyle = GOLD; g.font = `600 ${Math.round(0.024 * k)}px system-ui, sans-serif`;
		const msg = pending ? t('confirmPick') : hov ? `${String(hov.taken).slice(0, 4)} · ${label(hov.place)}` : '';
		g.fillText(msg, cv.width * 0.6, cv.height / 2);
		const btn = (r, text, on) => {
			const [x] = px(head, r.x, 0), w2 = r.w * k, h = 0.046 * k;
			g.globalAlpha = on ? 1 : 0.35; g.strokeStyle = INK; g.fillStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 3;
			g.beginPath(); g.roundRect(x - w2 / 2, cv.height / 2 - h / 2, w2, h, h / 2); g.fill(); g.stroke();
			g.fillStyle = INK; g.font = `600 ${Math.round(0.022 * k)}px system-ui, sans-serif`; g.fillText(text, x, cv.height / 2); g.globalAlpha = 1;
		};
		btn(L.reset, t('resetFilter'), catalog.filtered); btn(L.close, t('closeBtn'), true);
		head.tex.needsUpdate = true; dirty.head = false;
	}
	function drawFilter() {
		const list = catalog.placeList(), on = catalog.state.places, coords = Object.values(catalog.places || {}).filter(Boolean);
		if (mapOK && coords.length) {
			view ||= mapView(coords, map.cv.width, map.cv.height);
			placed = drawPlaceMap(map.cv, view, list.map(p => ({ ...p, on: on.has(p.place) })), { label: p => label(p.place) });
		}
		map.tex.needsUpdate = true;
		drawDrops();
		// years: a histogram with two grips
		const y = years, yg = y.g, cw = y.cv.width, ch = y.cv.height, s = catalog.state, yc = catalog.yearCounts(), top = Math.max(1, ...Object.values(yc)), span = catalog.hi - catalog.lo + 1;
		yg.clearRect(0, 0, cw, ch); yg.fillStyle = 'rgba(255,255,255,.06)'; yg.beginPath(); yg.roundRect(0, 0, cw, ch, 14); yg.fill();
		const x0 = 30, bw = (cw - 60) / span, bt = ch * 0.34, bb = ch * 0.88;
		for (let yr = catalog.lo; yr <= catalog.hi; yr++) {
			const h = Math.max(3, (bb - bt) * (yc[yr] || 0) / top), inR = yr >= s.from && yr <= s.to;
			yg.fillStyle = inR ? GOLD : 'rgba(241,235,224,.3)'; yg.fillRect(x0 + (yr - catalog.lo) * bw + bw * 0.12, bb - h, bw * 0.76, h);
		}
		yg.textAlign = 'center'; yg.textBaseline = 'middle';
		for (const [yr, side] of [[s.from, -1], [s.to, 1]]) {
			const gx = x0 + (yr - catalog.lo + (side < 0 ? 0 : 1)) * bw;
			yg.fillStyle = INK; yg.fillRect(gx - 2, bt - 8, 4, bb - bt + 16);
			yg.beginPath(); yg.arc(gx, bt - 14, 16, 0, Math.PI * 2); yg.fillStyle = GOLD; yg.fill(); yg.strokeStyle = '#6b4a00'; yg.lineWidth = 3; yg.stroke();
			yg.fillStyle = INK; yg.font = '600 34px system-ui, sans-serif'; const lw = yg.measureText(String(yr)).width / 2 + 14; yg.fillText(String(yr), Math.min(cw - lw, Math.max(lw, gx)), ch * 0.12);
		}
		years.tex.needsUpdate = true; dirty.filter = false;
	}
	// the two dropdowns under the years: places, themes. A tap opens a list over the grid (a column layout, a tap toggles)
	const DROP_ROW = [0.5 - 0.27, 0.5 + 0.27];                      // the rows' centres in the panel (fractions of its height)
	const dropLabel = kind => {
		const st = catalog.state;
		const names = kind === 'places' ? [...st.places].map(p => p || t('unknownPlace')) : [...st.themes].map(themeLabel);
		const head2 = t(kind === 'places' ? 'placesLbl' : 'themesLbl');
		return `${head2}: ${names.length ? names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '') : t(kind === 'places' ? 'allPlaces' : 'allThemes')}  ▾`;
	};
	function drawDrops() {
		const { g, cv } = drops, h = cv.height * 0.4;
		g.clearRect(0, 0, cv.width, cv.height); g.textBaseline = 'middle'; g.textAlign = 'center';
		['places', 'themes'].forEach((kind, i) => {
			const y = cv.height * DROP_ROW[i], on = kind === 'places' ? catalog.state.places.size : catalog.state.themes.size, open = popKind === kind;
			g.strokeStyle = open || on ? GOLD : INK; g.fillStyle = open ? 'rgba(255,207,90,.28)' : 'rgba(255,255,255,.1)'; g.lineWidth = 3;
			g.beginPath(); g.roundRect(4, y - h / 2, cv.width - 8, h, h / 2); g.fill(); g.stroke();
			g.fillStyle = INK; g.font = `600 ${Math.round(0.0215 * drops.k)}px system-ui, sans-serif`;
			let txt = dropLabel(kind); while (txt.length > 4 && g.measureText(txt).width > cv.width - 50) txt = txt.slice(0, -4) + '…  ▾';
			g.fillText(txt, cv.width / 2, y);
		});
		drops.tex.needsUpdate = true;
	}
	function listItems(kind) {
		const done = { label: t('doneBtn'), done: true };
		if (kind === 'places') {
			const on = catalog.state.places, all = { label: t('allPlaces'), on: !on.size, act: () => catalog.clearPlaces() };
			return [all, ...catalog.placeList().map(({ place, count }) => ({ label: place || t('unknownPlace'), count, on: on.has(place), act: () => catalog.togglePlace(place) })), done];
		}
		const on = catalog.state.themes, all = { label: t('allThemes'), on: !on.size, act: () => catalog.clearThemes() };
		return [all, ...catalog.themeList().map(({ theme, count }) => ({ label: themeLabel(theme), count, on: on.has(theme), act: () => catalog.toggleTheme(theme) })), done];
	}
	const popGeo = n => { const cols = n > 30 ? 4 : n > 14 ? 3 : 2, rows = Math.ceil(n / cols); return { cols, rows, cw: L.gridW / cols, ch: L.gridH / Math.max(rows, 6) }; };
	function drawPop() {
		const { g, cv, k } = pop; popItems = popKind ? listItems(popKind) : [];
		g.clearRect(0, 0, cv.width, cv.height); if (!popKind) return;
		g.fillStyle = 'rgba(11,17,24,.97)'; g.beginPath(); g.roundRect(0, 0, cv.width, cv.height, 20); g.fill();
		const { cols, rows, cw, ch } = popGeo(popItems.length); g.textBaseline = 'middle';
		popItems.forEach((it, i) => {
			const c = Math.floor(i / rows), r = i % rows, x = c * cw * k, y = r * ch * k, bx = x + 0.012 * k, by = y + ch * k / 2, f = Math.min(0.02, ch * 0.5) * k;
			if (it.done) { g.fillStyle = 'rgba(255,207,90,.3)'; g.strokeStyle = GOLD; g.lineWidth = 3; g.beginPath(); g.roundRect(x + 6, y + 6, cw * k - 12, ch * k - 12, 14); g.fill(); g.stroke(); g.fillStyle = INK; g.textAlign = 'center'; g.font = `700 ${Math.round(f)}px system-ui, sans-serif`; g.fillText('✓ ' + it.label, x + cw * k / 2, by); return; }
			const s = f * 0.8; g.strokeStyle = it.on ? GOLD : INK; g.lineWidth = 3; g.fillStyle = it.on ? GOLD : 'transparent'; g.beginPath(); g.roundRect(bx, by - s / 2, s, s, 6); it.on ? g.fill() : g.stroke();
			g.textAlign = 'left'; g.fillStyle = it.on ? GOLD : INK; g.font = `${it.on ? 700 : 500} ${Math.round(f)}px system-ui, sans-serif`;
			let txt = it.label; const room = cw * k - (bx - x) - s - 0.045 * k; while (txt.length > 2 && g.measureText(txt).width > room) txt = txt.slice(0, -2) + '…';
			g.fillText(txt, bx + s + 0.01 * k, by);
			if (it.count != null) { g.textAlign = 'right'; g.fillStyle = '#9d9788'; g.font = `500 ${Math.round(f * 0.7)}px system-ui, sans-serif`; g.fillText(String(it.count), x + cw * k - 0.01 * k, by); }
		});
		pop.tex.needsUpdate = true;
	}
	const setPop = kind => { popKind = popKind === kind ? null : kind; pop.mesh.visible = !!popKind; dirty.pop = dirty.filter = true; };
	const yearAtX = x => { const [cx] = px(years, x, 0), span = catalog.hi - catalog.lo + 1, bw = (years.cv.width - 60) / span; return Math.min(catalog.hi, Math.max(catalog.lo, Math.floor((cx - 30) / bw) + catalog.lo)); };

	const unsub = catalog.onChange(() => { items = catalog.list(); scroll = 0; vel = 0; pending = null; dirty.head = dirty.filter = dirty.pop = true; });
	let gone = false; onLang(() => { if (!gone) dirty.head = dirty.filter = dirty.pop = true; });   // (no way to unsubscribe: it just stops reacting)
	loadMap().then(() => { mapOK = true; dirty.filter = true; }).catch(() => {});

	// ---- a box pulled out of the wall: pinched, it follows the hand; let go over the table it is the choice
	let tableY = 0; const gh = [{}, {}], wq = new THREE.Quaternion(), pw = new THREE.Vector3(), pl = new THREE.Vector3();
	const ghostMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }), ghost = new THREE.Mesh(new THREE.PlaneGeometry(L.cell * 1.25, L.cell * 1.25), ghostMat);
	ghost.visible = false; ghost.renderOrder = 30; scene.add(ghost); own.push(ghostMat, ghost.geometry);
	let heldIdx = -1;
	const dropOK = () => { pl.copy(pw).applyMatrix4(inv); return pl.z > PULL && pw.y - tableY < LOW; };
	function grabbing(i, h, hnd, pd) {
		const G = gh[i];
		if (G.idx != null) {
			if (!hnd || pd > GRAB_OFF) {                                         // let go
				const ok = hnd && dropOK(), p = items[G.idx]; G.idx = null; heldIdx = -1; ghost.visible = false;
				if (ok && p) { close(); onPick(p); }
			} else { pinchPoint(h, pw); ghost.position.copy(pw); group.getWorldQuaternion(wq); ghost.quaternion.copy(wq); ghostMat.color.set(dropOK() ? 0xffe39a : 0xffffff); }
			return true;
		}
		const on = hnd && pd < GRAB_ON, began = on && !G.was; G.was = on;
		if (began) {
			pinchPoint(h, pw); pl.copy(pw).applyMatrix4(inv); const idx = Math.abs(pl.z) <= GRAB_REACH ? tileAt(pl.x, pl.y) : -1, e = idx >= 0 && pics.get(items[idx].id);
			if (e && e.tex && heldIdx < 0) { G.idx = idx; heldIdx = idx; ghostMat.map = e.tex; ghostMat.needsUpdate = true; ghost.position.copy(pw); ghost.visible = true; }
		}
		return G.idx != null;
	}
	// ---- touching: one state per hand
	const inv = new THREE.Matrix4(), v = new THREE.Vector3(), st = [{}, {}];
	const regionAt = (x, y) => (inside(head, x, y) ? 'head' : inside(map, x, y) ? 'map' : inside(years, x, y) ? 'years' : inside(drops, x, y) ? 'drops' : popKind && inside(pop, x, y) ? 'pop' : tileAt(x, y) >= 0 || (x >= L.grid.x0 && x <= L.grid.x1 && y <= L.grid.top && y >= L.grid.bot) ? 'grid' : null);
	const tap = (region, x, y) => {
		if (region === 'head') {
			if (Math.abs(x - L.close.x) <= L.close.w / 2) close();
			else if (Math.abs(x - L.reset.x) <= L.reset.w / 2 && catalog.filtered) catalog.reset();
		} else if (region === 'map') {
			const [mx, my] = px(map, x, y);
			const pin = pinAt(placed, mx, my, 16 * map.cv.width / 520); if (pin) catalog.togglePlace(pin.place);
		} else if (region === 'drops') {
			const [, my] = px(drops, x, y); setPop(my < drops.cv.height / 2 ? 'places' : 'themes');
		} else if (region === 'pop') {
			const { rows, cw, ch } = popGeo(popItems.length), c = Math.floor((x - (pop.cx - pop.w / 2)) / cw), r = Math.floor(((pop.cy + pop.h / 2) - y) / ch), it = popItems[c * rows + r];
			if (!it) return; if (it.done) setPop(popKind); else it.act();
		} else if (region === 'grid') {
			const i = tileAt(x, y); if (i < 0) return;
			const p = items[i];
			if (busy() && pending !== p.id) { pending = p.id; pendingT = 4; dirty.head = true; return; }   // a game is running: ask once more
			close(); onPick(p);
		}
	};
	const softClamp = s => { const m = maxScroll(); return s < 0 ? s * 0.4 : s > m ? m + (s - m) * 0.4 : s; };
	function touch(dt, hands) {
		group.updateWorldMatrix(true, false); inv.copy(group.matrixWorld).invert();
		let hov = -1, dragging = false;
		hands.forEach((h, i) => {
			if (grabbing(i, h, isValid(h), isValid(h) ? pinchDistance(h) : 1)) return;
			const s = st[i];
			let ok = false, x = 0, y = 0, gap = 1;
			if (isValid(h) && pinchDistance(h) >= 0.03) {                     // a pinch grabs, it does not touch
				const tp = joint(h, 'index-finger-tip'); v.copy(tp.position).applyMatrix4(inv); x = v.x; y = v.y; gap = v.z - (tp.jointRadius || 0.006);
				ok = Math.abs(x) <= L.W / 2 && Math.abs(y) <= L.H / 2 && gap < HOVER && gap > -0.06;
			}
			if (!ok) { if (s.down) { tap2(s); s.down = false; } return; }
			if (!s.down) {
				if (gap <= HOVER && regionAt(x, y) === 'grid') hov = tileAt(x, y);
				if (gap <= TOUCH) {
					s.down = true; s.x0 = x; s.y0 = y; s.x = x; s.y = y; s.moved = false; s.s0 = scroll; s.region = regionAt(x, y); vel = 0;
					if (s.region === 'years') { const f = catalog.state, d1 = Math.abs(x - gripX(f.from, 0)), d2 = Math.abs(x - gripX(f.to, 1)); s.grip = d1 <= d2 ? 1 : 2; yearTo(x, s.grip); }
				}
			} else if (gap > RELEASE) { tap2(s); s.down = false; }
			else {
				const px0 = s.x; s.x = x; s.y = y;
				if (s.region === 'grid') {
					if (!s.moved && Math.hypot(x - s.x0, y - s.y0) > TAP) s.moved = true;
					if (s.moved) { scroll = softClamp(s.s0 - (x - s.x0)); vel = dt > 0 ? 0.6 * vel + 0.4 * (-(x - s.lx) / dt) : vel; dragging = true; }
				} else if (s.region === 'years') yearTo(x, s.grip);
				else if (Math.hypot(x - s.x0, y - s.y0) > TAP) s.moved = true;
				void px0;
			}
			s.lx = x;
		});
		hoverIdx = hov;
		if (!dragging) {                                                     // swing out, rubber band back
			const m = maxScroll();
			if (scroll < 0 || scroll > m) { vel = 0; const to = scroll < 0 ? 0 : m; scroll += (to - scroll) * Math.min(1, 12 * dt); }
			else { scroll += vel * dt; vel *= Math.exp(-3.5 * dt); if (Math.abs(vel) < 0.005) vel = 0; }
		}
	}
	const gripX = (yr, side) => { const span = catalog.hi - catalog.lo + 1, bw = (years.cv.width - 60) / span; return years.cx - years.w / 2 + (30 + (yr - catalog.lo + side) * bw) / years.k; };
	function yearTo(x, grip) { const yr = yearAtX(x), f = catalog.state; grip === 1 ? catalog.setYears(Math.min(yr, f.to), f.to) : catalog.setYears(f.from, Math.max(yr, f.from)); }
	function tap2(s) {
		if (s.region === 'grid' ? !s.moved : s.region !== 'years' && !s.moved) tap(s.region, s.x0, s.y0);
		if (s.region === 'grid' && s.moved) { /* the swing carries on in `vel` */ }
	}

	// ---- placing the boxes and drawing what changed
	const ax = new THREE.Vector3(), pp = new THREE.Vector3();
	function layout(dt) {
		ax.set(1, 0, 0).transformDirection(group.matrixWorld);
		pp.set(L.grid.x0, 0, 0).applyMatrix4(group.matrixWorld); leftPlane.setFromNormalAndCoplanarPoint(ax, pp);
		pp.set(L.grid.x1, 0, 0).applyMatrix4(group.matrixWorld); rightPlane.setFromNormalAndCoplanarPoint(ax.clone().negate(), pp);
		const c0 = Math.max(0, Math.floor(scroll / L.cell) - 1), now = current(); let marked = false;
		for (const s of slots) s.idx = -2;
		for (let i = c0 * L.rows; i < Math.min(items.length, (c0 + 6) * L.rows); i++) slots[i % POOL].idx = i;
		for (const s of slots) {
			if (s.idx < 0) { s.mesh.visible = false; continue; }
			const p = items[s.idx], e = picture(p), [x, y] = tilePos(s.idx), up = s.idx === hoverIdx ? 1 : 0;
			s.lift += (up - s.lift) * Math.min(1, 14 * dt);
			s.mesh.visible = true; s.mesh.position.set(x, y, 0.004 + 0.012 * s.lift); s.mesh.scale.setScalar(1 + 0.08 * s.lift);
			if (e.tex && s.mat.map !== e.tex) { s.mat.map = e.tex; s.mat.needsUpdate = true; }
			s.mat.opacity = e.tex ? (s.idx === heldIdx ? 0.25 : 1) : 0;
			if (now && p.id === now.id) { mark.position.set(x, y, 0.0025); marked = true; }
		}
		mark.visible = marked; evict();
	}
	function update(dt, hands) {
		if (!isOpen) return;
		touch(dt, hands);
		if (pending) { pendingT -= dt; if (pendingT <= 0) { pending = null; dirty.head = true; } }
		if (hoverIdx !== lastHover) { lastHover = hoverIdx; dirty.head = true; }
		if (dirty.head) drawHead();
		if (dirty.filter) drawFilter();
		if (dirty.pop) { drawPop(); dirty.pop = false; }
		layout(dt);
	}
	let lastHover = -1;

	// standing in the air 0.65 m ahead of the head, facing it, leaning back a little, its lower edge above the table
	function open(headPos, tableY_, ahead = null) {
		tableY = tableY_;
		items = catalog.list(); pending = null; vel = 0; popKind = null; pop.mesh.visible = false; dirty.head = dirty.filter = dirty.pop = true; isOpen = true; group.visible = true;
		const d = ahead || new THREE.Vector3(0, 0, -1);
		group.position.set(headPos.x + d.x * 0.65, tableY_ + 0.4, headPos.z + d.z * 0.65);
		group.lookAt(headPos.x, group.position.y, headPos.z); group.rotateX(-0.17);
		const now = current(), i = now ? items.findIndex(p => p.id === now.id) : -1;
		scroll = i < 0 ? 0 : Math.min(maxScroll(), Math.max(0, Math.floor(i / L.rows) * L.cell - L.cell));
		group.updateWorldMatrix(true, false);
	}
	function close() { gh.forEach(G => { G.idx = null; }); heldIdx = -1; ghost.visible = false; isOpen = false; group.visible = false; popKind = null; pop.mesh.visible = false; st.forEach(s => { s.down = false; }); }
	function dispose() {
		gone = true; unsub(); scene.remove(group, ghost);
		for (const o of own) o.dispose && o.dispose();
		for (const e of pics.values()) e.tex && e.tex.dispose(); pics.clear();
	}
	return { group, open, close, update, dispose, tileAt, tilePos, get isOpen() { return isOpen; }, get scroll() { return scroll; }, set scroll(v) { scroll = v; }, get items() { return items; }, get pending() { return pending; }, get slots() { return slots; }, years, map, head, drops, pop, gripX, maxScroll, get held() { return heldIdx; }, pics, get ghost() { return ghost; }, get popKind() { return popKind; }, get popItems() { return popItems; } };
}
