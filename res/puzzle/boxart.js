// The box's print, shared by the 3D box (box.js) and the choice of photo (boxcard.js): sizes, the teal
// quatrefoil field, the lid's top art, the lettering. In plane units of the lid's top, metres.
import { drawPiece } from 'puzzle/settings';
import { getLang } from 'puzzle/i18n';

export const BOX = { w: 0.18, h: 0.06, wall: 0.004, clear: 0.0015 };
BOX.lidW = BOX.w + 2 * (BOX.clear + BOX.wall);   // the lid's inner width = the box's outer width + play
BOX.lidH = BOX.h + BOX.wall;                     // the same shape, only wider: it reaches down to the table
// ---- the printing: all in plane units of the lid's top (x right, y up the picture), metres
export const BRAND = 'Afterwork Puzzles';
export const ART = { photo: 0.12, photoX: 0, photoY: 0.0065, frame: 0.0035 };   // the photo's side, its centre's offset below the middle (y = -photoY), the gap to the thin frame line
// a quatrefoil pattern like the border of a puzzle box, faint on teal
export function paintField(g, W, H, step) {
	const grad = g.createLinearGradient(0, 0, W, H); grad.addColorStop(0, '#0e4562'); grad.addColorStop(1, '#16546f');
	g.fillStyle = grad; g.fillRect(0, 0, W, H);
	g.strokeStyle = 'rgba(255,255,255,.075)'; g.lineWidth = Math.max(1.5, step * 0.03);
	for (let y = -step; y < H + step; y += step) for (let x = -step; x < W + step; x += step) {
		const cx = x + step / 2, cy = y + step / 2, r = step * 0.24, d = step * 0.17;
		for (const [ox, oy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) { g.beginPath(); g.arc(cx + ox, cy + oy, r, 0, Math.PI * 2); g.stroke(); }
		g.beginPath(); g.arc(cx, cy, step * 0.46, 0, Math.PI * 2); g.stroke();
	}
}
// the symbolic jigsaw piece, gold: turned in space (a shear, a squash and a rotation), with a thin edge and a gentle shading
export function drawPiece3D(g, cx, cy, size, rot = -0.4, { knob = 1, label = '' } = {}) {   // label: a number printed on the piece, in its perspective
	const depth = size * 0.045, L = size * 0.74;
	const layer = (dx, dy, fill) => {
		g.save(); g.translate(cx + dx, cy + dy); g.transform(1, 0.1, -0.3, 0.88, 0, 0); g.rotate(rot);
		if (typeof fill === 'function') fill = fill(g);
		drawPiece(g, 0, 0, size, fill, knob);
		if (label && dx === 0) { g.fillStyle = '#10293a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 100px system-ui, sans-serif'; const fs = Math.min(100 * L * 0.74 / g.measureText(label).width, L * 0.55); g.font = `800 ${Math.round(fs)}px system-ui, sans-serif`; g.fillText(label, 0, -L * 0.04 + fs * 0.04); }   // as large as the body takes, a hair from its edge
		g.restore();
	};
	for (let i = 3; i >= 1; i--) layer(depth * 0.5 * i / 3, depth * i / 3, i > 1 ? '#a8730f' : '#c48a16');
	layer(0, 0, g => { const f = g.createLinearGradient(-L / 2, -L / 2, L / 2, L / 2); f.addColorStop(0, '#ffe08a'); f.addColorStop(1, '#f0b73a'); return f; });
}
// a small white box in perspective with the real proportions: `lying` on the table (seen from above), else standing
// with its picture side to the viewer, turned a little to the right (like the choice cards)
function drawMiniBox(g, cx, cy, size, lying, alpha = 1, D = 4) {
	const yaw = lying ? 0.5 : -0.34;   // the standing ones are seen from the upper left
	const t = (BOX.h + BOX.wall) / BOX.w, dx = 1, dy = lying ? t : 1, dz = lying ? 1 : t, tilt = lying ? 0.62 : 0.36;
	const co = Math.cos(yaw), si = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt), X = dx / 2, Y = dy, Z = dz / 2;
	const rot = (x, y, z) => { const x1 = x * co + z * si, z1 = -x * si + z * co; return [x1, y * ct - z1 * st, y * st + z1 * ct]; };
	const pt = (x, y, z) => { const [a, b, c] = rot(x, y - dy / 2, z), f = D / (D - c); return [a * f, -b * f]; };
	const faces = [[[0, 1, 0], [[-X, Y, -Z], [X, Y, -Z], [X, Y, Z], [-X, Y, Z]], 1],
		[[0, 0, 1], [[-X, 0, Z], [X, 0, Z], [X, Y, Z], [-X, Y, Z]], 0.9],
		[[1, 0, 0], [[X, 0, Z], [X, 0, -Z], [X, Y, -Z], [X, Y, Z]], 0.66],
		[[-1, 0, 0], [[-X, 0, -Z], [-X, 0, Z], [-X, Y, Z], [-X, Y, -Z]], 0.74]];
	const all = faces.flatMap(f => f[1].map(v => pt(...v))), xs = all.map(v => v[0]), ys = all.map(v => v[1]);
	const sc = size / Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), ox = cx - (Math.max(...xs) + Math.min(...xs)) / 2 * sc, oy = cy - (Math.max(...ys) + Math.min(...ys)) / 2 * sc;
	g.save(); g.lineJoin = 'round';
	for (const [n, vs, shade] of faces) {
		if (rot(n[0], n[1], n[2])[2] - (n[1] ? 0 : 0) <= 0 && !n[1]) continue;   // closed solid: only the faces turned to the viewer
		g.fillStyle = `rgba(${Math.round(244 * shade)},${Math.round(239 * shade)},${Math.round(230 * shade)},${alpha})`;
		g.beginPath(); vs.forEach((v, i) => { const [x, y] = pt(...v); g[i ? 'lineTo' : 'moveTo'](ox + x * sc, oy + y * sc); }); g.closePath(); g.fill();
	}
	g.restore();
	return { pt: (x, y, z) => { const [a, b] = pt(x, y, z); return [ox + a * sc, oy + b * sc]; }, X, Y, Z };   // to print something on the top face in perspective
}
// photo: an image to print into the frame (the choice cards); the 3D box lays its photo on as a plane instead
// the photo's own title: AWP's description, in German from `desc_de` when the game speaks German; a capital first letter
export function photoTitle(p) {
	const s = (p && ((getLang() === 'de' && p.desc_de) || p.desc || p.place)) || '';
	return s.charAt(0).toUpperCase() + s.slice(1);
}
export function drawArt(c, photo = null, caption = '', placeholder = false) {
	const g = c.getContext('2d'), k = c.width / BOX.lidW;
	paintField(g, c.width, c.height, 118 * c.width / 1024);
	if (photo) {
		const s = ART.photo * k, x = (BOX.lidW / 2 + ART.photoX - ART.photo / 2) * k, y = (BOX.lidW / 2 + ART.photoY - ART.photo / 2) * k, m = Math.min(photo.width, photo.height);
		g.drawImage(photo, (photo.width - m) / 2, (photo.height - m) / 2, m, m, x, y, s, s);
	}
	const half = ART.photo / 2 + ART.frame;                      // the thin light line round the photo
	g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 2.5 * c.width / 1024;
	const fx = (BOX.lidW / 2 + ART.photoX - half) * k, fy = (BOX.lidW / 2 + ART.photoY - half) * k;
	g.strokeRect(fx, fy, 2 * half * k, 2 * half * k);
	if (placeholder) {   // no puzzle chosen yet: the grid of boxes, large, where the picture will be
		const cell = ART.photo * k / 3, x0 = fx + (half - ART.photo / 2) * k, y0 = fy + (half - ART.photo / 2) * k; g.fillStyle = 'rgba(244,239,230,.96)';
		for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {   // all standing alike; the choice (middle, folder) and the random box (shuffle) bright, the others dim
			const mid = i === 1 && j === 1, rnd = i === 2 && j === 2, box = drawMiniBox(g, x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell, cell * 0.8, false, mid || rnd ? 0.97 : 0.4);
			if (mid) drawIconOn(g, box, FOLDER, 576, 512); if (rnd) drawIconOn(g, box, SHUFFLE, 512, 512);
		}
	}
	// the maker's name on top as wide as the picture; the two signs centred over the left and the right column
	const band = fy, ym = band * 0.52, pic = 2 * half * k, fcx = fx + pic / 2, colL = fx / 2, colR = (fx + pic + c.width) / 2;
	g.fillStyle = 'rgba(244,239,230,.96)'; g.textAlign = 'center'; g.textBaseline = 'middle';
	g.font = `700 100px ${FAMILY}, system-ui, sans-serif`;
	const fs = Math.min(100 * pic * 0.98 / g.measureText(BRAND).width, band * 0.5);
	g.font = `700 ${Math.round(fs)}px ${FAMILY}, system-ui, sans-serif`; g.fillText(BRAND, fcx, ym);
	drawPiece3D(g, colR, ym, Math.min(fs * 1.05, (c.width - fx - pic) * 0.8));
	// the "choose another puzzle" sign: a small white 3 x 3 grid of symbolic boxes
	{ const sz = Math.min(fs * 1.05, fx * 0.8), cell = sz / 3, bx = colL - sz / 2, by = ym - sz / 2;
		for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
			const mid = i === 1 && j === 1;   // the middle one, the chosen puzzle: bigger, lying on the table
			drawMiniBox(g, bx + (i + 0.5) * cell, by + (j + 0.5) * cell, cell * (mid ? 1.15 : 0.78), mid, mid ? 1 : 0.66);
		} }
	// the photo's own title under the picture, centred, as large as it fits
	if (caption) {
		const bottom = fy + 2 * half * k, cy2 = bottom + (c.height - bottom) * 0.46, maxW = 2 * half * k * 0.98;
		let f = band * 0.22; g.textAlign = 'center'; g.fillStyle = 'rgba(244,239,230,.94)';
		for (; f > band * 0.1; f *= 0.94) { g.font = `400 ${Math.round(f)}px system-ui, sans-serif`; if (g.measureText(caption).width <= maxW) break; }
		g.font = `400 ${Math.round(f)}px system-ui, sans-serif`;
		let txt = caption; while (txt.length > 1 && g.measureText(txt).width > maxW) txt = txt.slice(0, -1);
		if (txt !== caption) txt = txt.replace(/\s+\S*$/, '').replace(/[\s,.;:]+$/, '') + '…';
		g.fillText(txt, (c.width / 2) + ART.photoX * k, cy2);
	}
	return c;
}

export function drawWall(c) {
	const g = c.getContext('2d'), h = c.height;
	g.fillStyle = 'rgba(244,239,230,.94)'; g.textBaseline = 'middle'; g.textAlign = 'left';
	g.clearRect(0, 0, c.width, h); const text = BRAND; let fs = h * 0.6, w, icon, gap;
	for (;;) {     // as large as fits, text and icon in the width with a margin
		g.font = `700 ${Math.round(fs)}px ${FAMILY}, system-ui, sans-serif`;
		w = g.measureText(text).width; icon = fs * 1.3; gap = fs * 0.6;
		if (w + gap + icon <= 1024 * 0.92) break; fs *= 0.95;
	}
	const x = (1024 - (w + gap + icon)) / 2;
	g.fillText(text, x, h * 0.52);
	drawPiece3D(g, x + w + gap + icon / 2, h * 0.52, icon);
}
// the box's lettering: a humanist sans like a real puzzle box's (Carlito Bold, OFL, subset — brand.woff; brand-OFL.txt)
export const FAMILY = 'AWPBrand';
let brandFont = null;
export const loadBrandFont = () => brandFont ||= new FontFace(FAMILY, `url(${new URL('brand.woff' + new URL(import.meta.url).search, import.meta.url)})`, { weight: '700' })
	.load().then(f => { document.fonts.add(f); return f; });

// Font Awesome Free "shuffle" (CC BY 4.0, fontawesome.com), on the lower right box: the random button
const SHUFFLE = new Path2D('M403.8 34.4c12-5 25.7-2.2 34.9 6.9l64 64c6 6 9.4 14.1 9.4 22.6s-3.4 16.6-9.4 22.6l-64 64c-9.2 9.2-22.9 11.9-34.9 6.9s-19.8-16.6-19.8-29.6V160H352c-10.1 0-19.6 4.7-25.6 12.8L284 229.3 244 176l31.2-41.6C293.3 110.2 321.8 96 352 96h32V64c0-12.9 7.8-24.6 19.8-29.6zM164 282.7L204 336l-31.2 41.6C154.7 401.8 126.2 416 96 416H32c-17.7 0-32-14.3-32-32s14.3-32 32-32H96c10.1 0 19.6-4.7 25.6-12.8L164 282.7zm274.6 188c-9.2 9.2-22.9 11.9-34.9 6.9s-19.8-16.6-19.8-29.6V416H352c-30.2 0-58.7-14.2-76.8-38.4L121.6 172.8c-6-8.1-15.5-12.8-25.6-12.8H32c-17.7 0-32-14.3-32-32s14.3-32 32-32H96c30.2 0 58.7 14.2 76.8 38.4L326.4 339.2c6 8.1 15.5 12.8 25.6 12.8h32V320c0-12.9 7.8-24.6 19.8-29.6s25.7-2.2 34.9 6.9l64 64c6 6 9.4 14.1 9.4 22.6s-3.4 16.6-9.4 22.6l-64 64z');
// Font Awesome Free "folder-open" (CC BY 4.0) the choice icon on the middle box's front
const FOLDER = new Path2D('M56 225.6L32.4 296.2 32.4 96c0-35.3 28.7-64 64-64l138.7 0c13.8 0 27.3 4.5 38.4 12.8l38.4 28.8c5.5 4.2 12.3 6.4 19.2 6.4l117.3 0c35.3 0 64 28.7 64 64l0 16-365.4 0c-41.3 0-78 26.4-91.1 65.6zM477.8 448L99 448c-32.8 0-55.9-32.1-45.5-63.2l48-144C108 221.2 126.4 208 147 208l378.8 0c32.8 0 55.9 32.1 45.5 63.2l-48 144c-6.5 19.6-24.9 32.8-45.5 32.8z');
function drawIconOn(g, box, path, w, h) {   // printed on the box's front face in its perspective: the face is the unit square, the icon fills 0.74 of it
	const { pt, X, Y, Z } = box, o = pt(-X, Y, Z), u = pt(X, Y, Z), v = pt(-X, 0, Z), f = 0.74 / Math.max(w, h);
	g.save(); g.transform(u[0] - o[0], u[1] - o[1], v[0] - o[0], v[1] - o[1], o[0], o[1]);
	g.translate(0.5 - w * f / 2, 0.5 - h * f / 2); g.scale(f, f); g.fillStyle = '#16384f'; g.fill(path); g.restore();
}
