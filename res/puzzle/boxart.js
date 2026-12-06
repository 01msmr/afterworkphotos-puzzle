// The box's print, shared by the 3D box (box.js) and the choice of photo (boxcard.js): sizes, the teal
// quatrefoil field, the lid's top art, the lettering. In plane units of the lid's top, metres.
import { drawPiece } from 'puzzle/settings';

export const BOX = { w: 0.18, h: 0.06, wall: 0.004, clear: 0.0015 };
BOX.lidW = BOX.w + 2 * (BOX.clear + BOX.wall);   // the lid's inner width = the box's outer width + play
BOX.lidH = BOX.h + BOX.wall;                     // the same shape, only wider: it reaches down to the table
// ---- the printing: all in plane units of the lid's top (x right, y up the picture), metres
export const BRAND = 'Afterwork Puzzles';
export const ART = { photo: 0.126, photoX: -0.012, photoY: 0.0065, frame: 0.0035 };   // the photo's side, its centre's offset below the middle (y = -photoY), the gap to the thin frame line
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
// photo: an image to print into the frame (the choice cards); the 3D box lays its photo on as a plane instead
export function drawArt(c, photo = null) {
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
	// the maker's name always on top, centred, the jigsaw-piece symbol right behind it
	const band = fy, fs = band * 0.46, ym = band * 0.52;
	g.fillStyle = 'rgba(244,239,230,.96)'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = `700 ${Math.round(fs)}px ${FAMILY}, system-ui, sans-serif`;
	const tw = g.measureText(BRAND).width, gw = tw + fs * 1.4, x0 = (c.width - gw) / 2;   // name + symbol centred on the lid
	g.fillText(BRAND, x0, ym);
	drawPiece(g, x0 + tw + fs * 0.9, ym, fs * 0.95, '#ffcf5a');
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
	drawPiece(g, x + w + gap + icon / 2, h * 0.52, icon, '#ffcf5a');
}
// the box's lettering: a humanist sans like a real puzzle box's (Carlito Bold, OFL, subset — brand.woff; brand-OFL.txt)
export const FAMILY = 'AWPBrand';
let brandFont = null;
export const loadBrandFont = () => brandFont ||= new FontFace(FAMILY, `url(${new URL('brand.woff' + new URL(import.meta.url).search, import.meta.url)})`, { weight: '700' })
	.load().then(f => { document.fonts.add(f); return f; });
