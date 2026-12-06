// The map of the photo choice: country outlines of central Europe (map.json, made by scripts/make_map.py from
// Natural Earth) with a pin per place; its size says how many photos, gold = chosen. Drawn on a canvas for the
// screen (browse2d.js) and the headset's wall alike. No tiles, no network.
let data = null, loading = null;
export const loadMap = () => loading ||= fetch(new URL('map.json' + new URL(import.meta.url).search, import.meta.url)).then(r => r.json()).then(j => (data = j));

// the view: the places' extent with a margin, shrunk to the canvas (lon scaled by cos(lat))
export function mapView(coords, w, h, margin = 0.9) {
	const la = coords.map(c => c[0]), lo = coords.map(c => c[1]);
	const lat0 = Math.min(...la) - margin, lat1 = Math.max(...la) + margin, lon0 = Math.min(...lo) - margin, lon1 = Math.max(...lo) + margin;
	const kx = Math.cos(((lat0 + lat1) / 2) * Math.PI / 180), s = Math.min(w / ((lon1 - lon0) * kx), h / (lat1 - lat0));
	const cx = (lon0 + lon1) / 2, cy = (lat0 + lat1) / 2;
	return { project: (lat, lon) => [w / 2 + (lon - cx) * kx * s, h / 2 - (lat - cy) * s] };
}

// pins: [{ place, count, coord: [lat, lon], on }]; returns where each was drawn (for hit tests)
export function drawPlaceMap(canvas, view, pins, { gold = '#ffcf5a', label = p => p.place } = {}) {
	const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, u = W / 360;
	g.clearRect(0, 0, W, H);
	g.fillStyle = '#0f2f44'; g.fillRect(0, 0, W, H);
	if (data) {
		g.lineJoin = 'round'; g.lineWidth = Math.max(1, u * 1.2); g.fillStyle = '#21506b'; g.strokeStyle = '#4a8fb0';
		for (const ring of data.rings) {
			g.beginPath(); ring.forEach(([lon, lat], i) => { const [x, y] = view.project(lat, lon); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fill(); g.stroke();
		}
	}
	const max = Math.max(1, ...pins.map(p => p.count)), placed = [];
	// the small ones first, the big ones on top
	for (const p of [...pins].filter(p => p.coord).sort((a, b) => a.count - b.count)) {
		const [x, y] = view.project(p.coord[0], p.coord[1]), r = u * (3.5 + 9 * Math.sqrt(p.count / max));
		g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = p.on ? gold : 'rgba(244,239,230,.85)'; g.globalAlpha = p.on ? 1 : 0.8; g.fill(); g.globalAlpha = 1;
		g.lineWidth = Math.max(1, u * 1.5); g.strokeStyle = p.on ? '#6b4a00' : 'rgba(10,30,45,.9)'; g.stroke();
		placed.push({ ...p, x, y, r });
	}
	// names for the chosen and the big ones
	g.textBaseline = 'middle'; g.font = `600 ${Math.round(u * 12)}px system-ui, sans-serif`;
	for (const p of placed) if (p.on || p.count >= max * 0.1) {
		g.fillStyle = p.on ? gold : '#f1ebe0'; g.strokeStyle = 'rgba(8,24,36,.9)'; g.lineWidth = u * 3; g.lineJoin = 'round';
		const s = label(p), x = p.x + p.r + u * 3; g.strokeText(s, x, p.y); g.fillText(s, x, p.y);
	}
	return placed;
}
export const pinAt = (placed, x, y, slack = 0) => placed.filter(p => Math.hypot(p.x - x, p.y - y) <= p.r + slack).sort((a, b) => a.r - b.r)[0] || null;
