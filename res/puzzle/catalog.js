// The choice of photo: AWP's photos.json as a filterable list — years as a range, places as a set
// (none chosen = all). One model for the 2D overlay and the headset's wall; both only draw it.
// Newest first. A photo without a place is '' (shown as "unknown").
const yearOf = p => +String(p.taken).slice(0, 4);

export function createCatalog(photos, places = {}) {
	const ys = photos.map(yearOf), lo = Math.min(...ys), hi = Math.max(...ys);
	const st = { from: lo, to: hi, places: new Set() }, subs = new Set();
	const sorted = [...photos].sort((a, b) => (a.taken < b.taken ? 1 : a.taken > b.taken ? -1 : b.n - a.n));
	const inYears = p => yearOf(p) >= st.from && yearOf(p) <= st.to;
	const fire = () => subs.forEach(f => f());
	return {
		lo, hi, state: st, total: photos.length, places,
		byId: id => photos.find(p => p.id === id),
		list: () => sorted.filter(p => inYears(p) && (!st.places.size || st.places.has(p.place || ''))),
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
		reset() { st.from = lo; st.to = hi; st.places.clear(); fire(); },
		get filtered() { return st.from > lo || st.to < hi || st.places.size > 0; },
		onChange(f) { subs.add(f); return () => subs.delete(f); },
	};
}
export const thumbUrl = p => '/' + (p.thumb || `img/thumb/${p.id}.jpg`);
