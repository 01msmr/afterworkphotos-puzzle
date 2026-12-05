// Solved: a wave of light runs over the picture from the last seam, then the title is told —
// where, what, when, and how long it took. (The seams closing and the picture standing up
// are phase 6.)
import * as THREE from 'three';
import { dateText } from 'puzzle/data';

export function timeText(sec) {
	const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
	return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m}:${String(s).padStart(2, '0')} min`;
}
export function infoLines(photo, sec) {
	return [photo.place || 'afterworkphotos', photo.desc || '', dateText(photo.taken), timeText(sec)].filter(Boolean);
}

export function winWave(board, fromIdx) {
	const from = board.pieces[fromIdx], N = board.N;
	for (const p of board.pieces) {
		const d = Math.hypot(p.i - from.i, p.j - from.j) / (N * 1.4);
		setTimeout(() => board.flash(p.idx, 0.9), 150 + d * 1100);
	}
}

// the same words as a card hanging above the finished picture, for the headset
export function infoCard(lines) {
	const c = document.createElement('canvas'); c.width = 1024; c.height = 384;
	const g = c.getContext('2d');
	g.fillStyle = 'rgba(14,14,16,0.82)'; g.beginPath(); g.roundRect(0, 0, 1024, 384, 36); g.fill();
	g.fillStyle = '#f4efe6'; g.textAlign = 'center';
	g.font = '600 76px system-ui, sans-serif'; g.fillText(lines[0], 512, 130);
	g.fillStyle = '#c9c2b6'; g.font = '400 46px system-ui, sans-serif';
	lines.slice(1).forEach((l, i) => g.fillText(l, 512, 205 + i * 62));
	const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
	const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.1875), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false }));
	return m;
}
