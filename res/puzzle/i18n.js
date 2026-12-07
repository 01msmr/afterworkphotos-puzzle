// German and English. The language: ?lang=, else what was chosen last (localStorage), else the browser's.
// Static text in index.html carries data-i18n (text), data-i18n-title, data-i18n-aria; the rest asks t().
const STR = {
	de: {
		eyebrow: 'Puzzle des Tages', h1: 'Ein Foto, in Teile zerlegt', sub: 'Ort und Titel verraten wir erst, wenn es gelöst ist.',
		chooseBtn: 'Anderes Puzzle wählen', confirmPick: 'Nochmal tippen: neues Puzzle?', themesLbl: 'Thema', newMotif: 'Neues Motiv', randomBtn: 'Zufall', allThemes: 'alle Themen', doneBtn: 'Fertig', browseTitle: 'Puzzle wählen', nPhotos: 'Puzzles', yearsLbl: 'Jahre', placesLbl: 'Orte', unknownPlace: 'unbekannt', allPlaces: 'alle Orte', resetFilter: 'Zurücksetzen', closeBtn: 'Schließen', noMatch: 'Kein Puzzle passt.',
		sizeAria: 'Größe', suggested: 'Vorschlag', start: 'Puzzle starten', resume: 'Weiterspielen',
		note: 'Am Tisch, in der Quest mit Handtracking — oder hier mit Maus und Finger.',
		hint: 'Hinweis', hintTitle: 'Hinweis (H)', shuffle: 'Neu mischen', size: 'Größe', sizeTitle: 'Größe wählen',
		xrStart: 'In XR starten', xrEnd: 'XR beenden', xrFail: 'XR ließ sich nicht starten: ',
		help: 'Ziehen: Teil bewegen · Mausrad / zwei Finger: drehen · Rechtsklick / langer Druck: umdrehen',
		again: 'Nochmal', fastest: 'Schnellste Zeiten', pieces: 'Teile', photoFail: 'Das Foto ließ sich nicht laden.',
		calibrate: 'Lege eine Hand flach\nauf die Tischmitte', quit: 'Beenden', newRecord: 'Neue Bestzeit!', settings: 'Einstellungen', language: 'Sprache', sound: 'Ton', on: 'AN', off: 'AUS', pieceCount: 'Teile', startBtn: 'START',
	},
	en: {
		eyebrow: 'Puzzle of the day', h1: 'A photo, cut into pieces', sub: 'Place and title stay secret until it is solved.',
		chooseBtn: 'Choose another puzzle', confirmPick: 'Tap again: new puzzle?', themesLbl: 'Theme', newMotif: 'New puzzle', randomBtn: 'Random', allThemes: 'all themes', doneBtn: 'Done', browseTitle: 'Choose a puzzle', nPhotos: 'puzzles', yearsLbl: 'Years', placesLbl: 'Places', unknownPlace: 'unknown', allPlaces: 'all places', resetFilter: 'Reset', closeBtn: 'Close', noMatch: 'No puzzle matches.',
		sizeAria: 'Size', suggested: 'Suggested', start: 'Start puzzle', resume: 'Resume',
		note: 'At the table, in the Quest with hand tracking — or here with mouse and finger.',
		hint: 'Hint', hintTitle: 'Hint (H)', shuffle: 'Shuffle again', size: 'Size', sizeTitle: 'Choose size',
		xrStart: 'Start in XR', xrEnd: 'End XR', xrFail: 'XR could not start: ',
		help: 'Drag: move a piece · Mouse wheel / two fingers: turn · Right click / long press: flip',
		again: 'Again', fastest: 'Fastest times', pieces: 'pieces', photoFail: 'The photo could not be loaded.',
		calibrate: 'Lay one hand flat\non the middle of the table', quit: 'Quit', newRecord: 'New record!', settings: 'Settings', language: 'Language', sound: 'Sound', on: 'ON', off: 'OFF', pieceCount: 'Pieces', startBtn: 'START',
	},
};
const stored = () => { try { return localStorage.getItem('awp-puzzle-lang'); } catch { return null; } };
const pick = () => {
	const q = new URLSearchParams(location.search).get('lang') || stored() || (navigator.language || 'en');
	return String(q).toLowerCase().startsWith('de') ? 'de' : 'en';
};
let lang = pick();
const listeners = [];
export const getLang = () => lang;
export const locale = () => (lang === 'de' ? 'de-DE' : 'en-GB');
export const t = k => STR[lang][k] ?? STR.de[k] ?? k;
export function applyDom(root = document) {
	document.documentElement.lang = lang;
	for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
	for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
	for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
}
export function setLang(l) {
	lang = l === 'de' ? 'de' : 'en';
	try { localStorage.setItem('awp-puzzle-lang', lang); } catch { /* private mode */ }
	applyDom(); listeners.forEach(f => f(lang));
}
export const onLang = f => listeners.push(f);
// the words of the themes (catalog.js) are English; in German they get their own name
const THEME_DE = { shadow: 'Schatten', light: 'Licht', manhole: 'Schachtdeckel', yellow: 'Gelb', red: 'Rot', diagonal: 'Diagonal', round: 'Rund', cover: 'Deckel', road: 'Straße', stripe: 'Streifen', wall: 'Wand', sign: 'Schild', grid: 'Raster', line: 'Linie', asphalt: 'Asphalt', snow: 'Schnee', grate: 'Gitterrost', cloud: 'Wolke', stone: 'Stein', white: 'Weiß', lamp: 'Lampe', green: 'Grün', blue: 'Blau', tree: 'Baum' };
export const themeLabel = w => (lang === 'de' && THEME_DE[w]) || w.charAt(0).toUpperCase() + w.slice(1);
