// Choosing the photo on a screen: the same catalog as the headset's wall (catalog.js), drawn as page —
// a year range, place chips, a grid of the 200 px thumbnails. Newest first.
import { t, onLang } from 'puzzle/i18n';
import { thumbUrl } from 'puzzle/catalog';

export function createBrowse2D({ catalog, onPick, current }) {
	const el = document.getElementById('browse'), imgs = new Map();
	el.innerHTML = `
		<div class="bbar glass"><h2 id="b-title"></h2><span id="b-count"></span><button class="ghost" id="b-reset"></button><button class="ghost" id="b-close"></button></div>
		<div class="bfilter glass">
			<div class="byears"><span id="b-years"></span><b id="b-from"></b><input type="range" id="b-r1"><input type="range" id="b-r2"><b id="b-to"></b></div>
			<div class="bplaces" id="b-places"></div>
		</div>
		<div id="b-grid"></div>`;
	const $ = id => el.querySelector('#' + id), r1 = $('b-r1'), r2 = $('b-r2'), grid = $('b-grid');
	for (const r of [r1, r2]) { r.min = catalog.lo; r.max = catalog.hi; r.step = 1; }
	const label = p => p || t('unknownPlace');
	function chips() {
		const box = $('b-places'); box.textContent = '';
		for (const { place, count } of catalog.placeList()) {
			const b = document.createElement('button'); b.className = 'chip'; b.setAttribute('aria-pressed', String(catalog.state.places.has(place)));
			b.innerHTML = `${label(place)} <small>${count}</small>`; b.onclick = () => catalog.togglePlace(place); box.appendChild(b);
		}
	}
	function cards() {
		const list = catalog.list(), nodes = [];
		for (const p of list) {
			let b = imgs.get(p.id);
			if (!b) {
				b = document.createElement('button'); b.className = 'tile'; b.title = `${p.desc || ''} ${p.place || ''}`.trim();
				const im = document.createElement('img'); im.loading = 'lazy'; im.decoding = 'async'; im.alt = ''; im.src = thumbUrl(p); b.appendChild(im);
				b.onclick = () => { close(); onPick(p); }; imgs.set(p.id, b);
			}
			b.classList.toggle('now', !!current() && current().id === p.id); nodes.push(b);
		}
		grid.replaceChildren(...nodes);
		if (!list.length) grid.textContent = t('noMatch');
		$('b-count').textContent = `${list.length} ${t('nPhotos')}`;
	}
	function text() { $('b-title').textContent = t('browseTitle'); $('b-years').textContent = t('yearsLbl'); $('b-reset').textContent = t('resetFilter'); $('b-close').textContent = t('closeBtn'); }
	function sync() {
		const s = catalog.state; r1.value = s.from; r2.value = s.to; $('b-from').textContent = s.from; $('b-to').textContent = s.to;
		$('b-reset').hidden = !catalog.filtered; chips(); cards();
	}
	const years = () => catalog.setYears(+r1.value, +r2.value);
	r1.oninput = r2.oninput = years;
	$('b-reset').onclick = () => catalog.reset(); $('b-close').onclick = close;
	catalog.onChange(sync); onLang(() => { text(); sync(); });
	function open() { text(); sync(); el.hidden = false; requestAnimationFrame(() => el.classList.remove('gone')); }
	function close() { el.classList.add('gone'); setTimeout(() => (el.hidden = true), 300); }
	addEventListener('keydown', e => { if (e.key === 'Escape' && !el.hidden) close(); });
	return { open, close };
}
