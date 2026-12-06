// The choice of photo: AWP's photos.json as a filterable list — years as a range, places as a set
// (none chosen = all). One model for the 2D overlay and the headset's wall; both only draw it.
// Newest first. A photo without a place is '' (shown as "unknown").
const yearOf = p => +String(p.taken).slice(0, 4);
// themes: the words that many titles share (a plural folded to its singular), the commonest ones — "shadow", "manhole", "road"…
const STOP = new Set('on in of and with over at the a an to from up through under behind against across two three fifty thirty six nine number twenty one shaped close'.split());
const stem = w => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
export const wordsOf = p => [...new Set((String(p.desc || '').toLowerCase().match(/[a-z]+/g) || []).filter(w => !STOP.has(w)).map(stem))];

export function createCatalog(photos, places = {}) {
	const ys = photos.map(yearOf), lo = Math.min(...ys), hi = Math.max(...ys);
	const st = { from: lo, to: hi, places: new Set(), themes: new Set() }, subs = new Set();
	const words = new Map(photos.map(p => [p.id, wordsOf(p)])), tally = new Map();
	for (const ws of words.values()) for (const w of ws) tally.set(w, (tally.get(w) || 0) + 1);
	const themes = [...tally].filter(([, n]) => n >= 6).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 24).map(([w]) => w);
	const sorted = [...photos].sort((a, b) => (a.taken < b.taken ? 1 : a.taken > b.taken ? -1 : b.n - a.n));
	const inYears = p => yearOf(p) >= st.from && yearOf(p) <= st.to;
	const fire = () => subs.forEach(f => f());
	return {
		lo, hi, state: st, total: photos.length, places,
		byId: id => photos.find(p => p.id === id),
		list: () => sorted.filter(p => inYears(p) && (!st.places.size || st.places.has(p.place || '')) && (!st.themes.size || words.get(p.id).some(w => st.themes.has(w)))),
		themes,
		// the themes with how many photos each has within the years
		themeList() { return themes.map(theme => ({ theme, count: sorted.filter(p => inYears(p) && words.get(p.id).includes(theme)).length })); },
		// the places of what the years let through, most photos first (the place filter itself is not applied: you can add one)
		placeList() {
			const m = new Map();
			for (const p of sorted) if (inYears(p)) m.set(p.place || '', (m.get(p.place || '') || 0) + 1);
			return [...m].map(([place, count]) => ({ place, count, coord: places[place] || null })).sort((a, b) => b.count - a.count || a.place.localeCompare(b.place));
		},
		// photos per year (for a histogram under the slider)
		yearCounts() { const m = {}; for (const y of ys) m[y] = (m[y] || 0) + 1; return m; },
		setYears(a, b) { st.from = Math.max(lo, Math.min(a, b)); st.to = Math.min(hi, Math.max(a, b)); fire(); },
		togglePlace(name) { st.places.has(name) ? st.places.delete(name) : st.places.add(name); fire(); },
		clearPlaces() { st.places.clear(); fire(); },
		toggleTheme(w) { st.themes.has(w) ? st.themes.delete(w) : st.themes.add(w); fire(); },
		clearThemes() { st.themes.clear(); fire(); },
		reset() { st.from = lo; st.to = hi; st.places.clear(); st.themes.clear(); fire(); },
		get filtered() { return st.from > lo || st.to < hi || st.places.size > 0 || st.themes.size > 0; },
		onChange(f) { subs.add(f); return () => subs.delete(f); },
	};
}
export const thumbUrl = p => '/' + (p.thumb || `img/thumb/${p.id}.jpg`);
