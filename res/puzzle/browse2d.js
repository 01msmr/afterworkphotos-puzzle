// Choosing the photo on a screen: the same catalog as the headset's wall (catalog.js), drawn as page —
// a year range, a map and a dropdown for the places, a grid of the 200 px thumbnails. Newest first.
import { t, onLang } from 'puzzle/i18n';
import { boxCard } from 'puzzle/boxcard';
import { loadMap, mapView, drawPlaceMap, pinAt } from 'puzzle/placemap';

export function createBrowse2D({ catalog, onPick, current }) {
	const el = document.getElementById('browse'), imgs = new Map();
	el.innerHTML = `
		<div class="bbar glass"><h2 id="b-title"></h2><span id="b-count"></span><button class="ghost" id="b-reset"></button><button class="ghost" id="b-close"></button></div>
		<div class="bfilter glass">
			<div class="byears"><span id="b-years"></span><b id="b-from"></b>
				<div id="b-track"><div id="b-hist"></div><div id="b-sel"></div><i class="grip" id="b-h1" tabindex="0"></i><i class="grip" id="b-h2" tabindex="0"></i><div id="b-ticks"></div></div>
			<b id="b-to"></b></div>
			<div class="bplaces"><canvas id="b-map" width="720" height="600"></canvas><div class="dd"><button id="b-dd" aria-expanded="false"></button><div id="b-ddlist" hidden></div></div></div>
		</div>
		<div id="b-grid"></div>`;
	const $ = id => el.querySelector('#' + id), grid = $('b-grid'), track = $('b-track'), span = Math.max(1, catalog.hi - catalog.lo);
	// the year bar: a histogram of the photos per year, two grips that bound the range
	const yc = catalog.yearCounts(), top = Math.max(...Object.values(yc));
	for (let y = catalog.lo; y <= catalog.hi; y++) {
		const bar = document.createElement('div'); bar.style.height = Math.max(3, Math.round(100 * (yc[y] || 0) / top)) + '%'; $('b-hist').appendChild(bar);
		const tk = document.createElement('span'); tk.textContent = String(y).slice(2); $('b-ticks').appendChild(tk);
	}
	const pct = y => ((y - catalog.lo + 0.5) / (span + 1)) * 100;
	const yearAt = x => { const r = track.getBoundingClientRect(); return Math.round(catalog.lo + Math.min(1, Math.max(0, (x - r.left) / r.width)) * (span + 1) - 0.5); };
	let drag = null;
	const move = e => {
		if (!drag) return; const y = yearAt(e.clientX), s = catalog.state;
		drag === 1 ? catalog.setYears(Math.min(y, s.to), s.to) : catalog.setYears(s.from, Math.max(y, s.from));
	};
	for (const [id, n] of [['b-h1', 1], ['b-h2', 2]]) {
		const h = $(id);
		h.onpointerdown = e => { drag = n; h.setPointerCapture(e.pointerId); e.preventDefault(); };
		h.onpointermove = move; h.onpointerup = h.onpointercancel = () => { drag = null; };
		h.onkeydown = e => { const s = catalog.state, d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (d) n === 1 ? catalog.setYears(Math.min(s.from + d, s.to), s.to) : catalog.setYears(s.from, Math.max(s.to + d, s.from)); };
	}
	track.onpointerdown = e => {          // a tap on the bar moves the nearer grip there
		if (e.target.classList.contains('grip')) return; const y = yearAt(e.clientX), s = catalog.state;
		Math.abs(y - s.from) <= Math.abs(y - s.to) ? catalog.setYears(Math.min(y, s.to), s.to) : catalog.setYears(s.from, Math.max(y, s.from));
	};
	// a tile is a box, drawn when it comes near the screen (boxcard.js)
	const watch = new IntersectionObserver(es => {
		for (const e of es) if (e.isIntersecting && !e.target.firstChild) {
			const p = catalog.byId(e.target.dataset.id); if (!p) continue;
			boxCard(p, 256).then(c => { if (!e.target.firstChild) { c.className = 'cardimg'; e.target.appendChild(c.cloneNode ? copy(c) : c); } }).catch(() => {});
		}
	}, { root: grid, rootMargin: '300px' });
	const copy = c => { const d = document.createElement('canvas'); d.width = c.width; d.height = c.height; d.getContext('2d').drawImage(c, 0, 0); d.className = 'cardimg'; return d; };
	const label = p => p || t('unknownPlace');
	// places: a dropdown (a checkbox per place) and the map (a pin per place); both set the same filter
	const dd = $('b-dd'), ddl = $('b-ddlist'), map = $('b-map'); let placed = [];
	const coords = Object.values(catalog.places || {}).filter(Boolean), view = coords.length ? mapView(coords, map.width, map.height) : null;
	function placesUI() {
		const list = catalog.placeList(), on = catalog.state.places;
		dd.textContent = (on.size ? [...on].map(label).slice(0, 2).join(', ') + (on.size > 2 ? ` +${on.size - 2}` : '') : t('allPlaces')) + '  ▾';
		ddl.textContent = '';
		const all = document.createElement('button'); all.setAttribute('aria-checked', String(!on.size)); all.innerHTML = `<i></i>${t('allPlaces')}`; all.onclick = () => catalog.clearPlaces(); ddl.appendChild(all);
		for (const { place, count } of list) {
			const b = document.createElement('button'); b.setAttribute('aria-checked', String(on.has(place)));
			b.innerHTML = `<i></i>${label(place)}<small>${count}</small>`; b.onclick = () => catalog.togglePlace(place); ddl.appendChild(b);
		}
		if (view) placed = drawPlaceMap(map, view, list.map(p => ({ ...p, on: on.has(p.place) })), { label: p => label(p.place) });
	}
	dd.onclick = e => { e.stopPropagation(); ddl.hidden = !ddl.hidden; dd.setAttribute('aria-expanded', String(!ddl.hidden)); };
	document.addEventListener('click', e => { if (!ddl.hidden && !ddl.contains(e.target)) { ddl.hidden = true; dd.setAttribute('aria-expanded', 'false'); } });
	map.onclick = e => {
		const r = map.getBoundingClientRect(), p = pinAt(placed, (e.clientX - r.left) * map.width / r.width, (e.clientY - r.top) * map.height / r.height, 10);
		if (p) catalog.togglePlace(p.place);
	};
	loadMap().then(placesUI).catch(() => {});
	function cards() {
		const list = catalog.list(), nodes = [];
		for (const p of list) {
			let b = imgs.get(p.id);
			if (!b) {
				b = document.createElement('button'); b.className = 'tile'; b.title = `${p.desc || ''} ${p.place || ''}`.trim(); b.dataset.id = p.id;
				b.onclick = () => { close(); onPick(p); }; imgs.set(p.id, b); watch.observe(b);
			}
			b.classList.toggle('now', !!current() && current().id === p.id); nodes.push(b);
		}
		grid.replaceChildren(...nodes);
		if (!list.length) grid.textContent = t('noMatch');
		$('b-count').textContent = `${list.length} ${t('nPhotos')}`;
	}
	function text() { $('b-title').textContent = t('browseTitle'); $('b-years').textContent = t('yearsLbl'); $('b-reset').textContent = t('resetFilter'); $('b-close').textContent = t('closeBtn'); }
	function sync() {
		const s = catalog.state; $('b-from').textContent = s.from; $('b-to').textContent = s.to;
		$('b-h1').style.left = pct(s.from) + '%'; $('b-h2').style.left = pct(s.to) + '%'; $('b-sel').style.left = pct(s.from) + '%'; $('b-sel').style.right = (100 - pct(s.to)) + '%';
		[...$('b-hist').children].forEach((b, i) => b.classList.toggle('in', catalog.lo + i >= s.from && catalog.lo + i <= s.to));
		$('b-reset').hidden = !catalog.filtered; placesUI(); cards();
	}
	$('b-reset').onclick = () => catalog.reset(); $('b-close').onclick = close;
	catalog.onChange(sync); onLang(() => { text(); sync(); });
	function open() { text(); sync(); el.hidden = false; requestAnimationFrame(() => el.classList.remove('gone')); }
	function close() { el.classList.add('gone'); setTimeout(() => (el.hidden = true), 300); }
	addEventListener('keydown', e => { if (e.key === 'Escape' && !el.hidden) close(); });
	return { open, close };
}
