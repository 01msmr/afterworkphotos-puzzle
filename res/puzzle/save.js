// The game's state in IndexedDB, one entry per photo; written (debounced) after every drop.
const DB = 'awp-puzzle', STORE = 'games';
const open = () => new Promise((res, rej) => {
	const r = indexedDB.open(DB, 1);
	r.onupgradeneeded = () => r.result.createObjectStore(STORE);
	r.onsuccess = () => res(r.result);
	r.onerror = () => rej(r.error);
});
const run = async (mode, fn) => {
	const db = await open();
	return new Promise((res, rej) => {
		const tx = db.transaction(STORE, mode), rq = fn(tx.objectStore(STORE));
		tx.oncomplete = () => { db.close(); res(rq && rq.result); };
		tx.onerror = () => { db.close(); rej(tx.error); };
	});
};
export const loadGame = id => run('readonly', s => s.get(id)).catch(() => null);
export const saveGame = (id, data) => run('readwrite', s => s.put(data, id)).catch(() => {});
export const clearGame = id => run('readwrite', s => s.delete(id)).catch(() => {});

let timer = 0;
export function saveSoon(id, get, ms = 400) {
	clearTimeout(timer);
	timer = setTimeout(() => saveGame(id, get()), ms);
}

// the fastest times per photo and size: { 8: seconds, 12: …, 16: … } under the key `best:<id>`
export const loadBest = id => run('readonly', s => s.get('best:' + id)).then(b => b || {}).catch(() => ({}));
// returns { best, record }: the table with this time in it, and whether it beat the old one
export async function saveBest(id, N, sec) {
	const best = await loadBest(id), old = best[N], record = !(old <= sec);
	if (record) { best[N] = sec; await run('readwrite', s => s.put(best, 'best:' + id)).catch(() => {}); }
	return { best, record };
}
