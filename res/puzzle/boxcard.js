// A choice as a box: the one box of the game (lid print of boxart.js) in a three-quarter view from the front,
// the photo framed on its top, the maker's name on its front wall. Drawn on a canvas — one per photo, cheap
// enough for hundreds — and used by the screen's grid (browse2d.js) and the headset's wall alike.
import { BOX, paintField, drawArt, drawWall, loadBrandFont } from 'puzzle/boxart';
import { thumbUrl } from 'puzzle/catalog';

export function drawBoxCard(canvas, img) {
	const W = canvas.width, H = canvas.height, g = canvas.getContext('2d');
	g.clearRect(0, 0, W, H);
	const a = W * 0.84, topH = a * 0.8, frontH = a * (BOX.lidH / BOX.lidW) * 0.64, total = topH + frontH;
	const x0 = (W - a) / 2, y0 = (H - total) / 2 - H * 0.01, yf = y0 + topH;
	// a soft shadow on the table
	g.save(); g.fillStyle = 'rgba(0,0,0,.55)'; g.filter = `blur(${Math.round(W * 0.03)}px)`;
	g.beginPath(); g.ellipse(W / 2, yf + frontH, a * 0.52, frontH * 0.5, 0, 0, Math.PI * 2); g.fill(); g.restore();
	// the front wall: the same teal, darker, the name large on it
	const front = document.createElement('canvas'); front.width = 512; front.height = Math.round(512 * frontH / a);
	paintField(front.getContext('2d'), front.width, front.height, 59);
	const fg = front.getContext('2d'), shade = fg.createLinearGradient(0, 0, 0, front.height); shade.addColorStop(0, 'rgba(0,0,0,.16)'); shade.addColorStop(1, 'rgba(0,0,0,.42)');
	fg.fillStyle = shade; fg.fillRect(0, 0, front.width, front.height);
	const wall = document.createElement('canvas'); wall.width = 1024; wall.height = Math.round(1024 * (BOX.lidH * 0.5) / 0.15); drawWall(wall);
	const ww = front.width * 0.86, wh = ww * wall.height / wall.width; fg.drawImage(wall, (front.width - ww) / 2, (front.height - wh) / 2, ww, wh);
	g.drawImage(front, x0, yf, a, frontH);
	// the lid's top: the print with the photo, seen at a slant
	const art = document.createElement('canvas'); art.width = art.height = 512; drawArt(art, img);
	g.drawImage(art, x0, y0, a, topH);
	// edges: a light line along the top's front edge, a dark one under it
	g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x0, yf - 1, a, Math.max(1.5, W * 0.006));
	g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = Math.max(1, W * 0.004); g.strokeRect(x0, y0, a, total);
	return canvas;
}

// the card of a photo, drawn when its thumbnail is there; one promise per photo
const cards = new Map();
export function boxCard(photo, size = 256) {
	const key = photo.id + ':' + size;
	if (!cards.has(key)) {
		cards.set(key, Promise.all([loadBrandFont().catch(() => null), new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = thumbUrl(photo); })])
			.then(([, im]) => { const c = document.createElement('canvas'); c.width = c.height = size; return drawBoxCard(c, im); }));
		cards.get(key).catch(() => cards.delete(key));
	}
	return cards.get(key);
}
