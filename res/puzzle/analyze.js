// A first guess at the size from the picture: much detail and few calm areas → the finest cut,
// a calm picture → the coarsest. 128 px grey, Sobel for the detail, 8 px tiles for the calm.
export const SIZES = [7, 10, 14];
// thresholds: the thirds of the AWP stock (438 photos, 2026-12-05: score p33 = 0.077, p66 = 0.137;
// the bench prints the three reference photos so a drift shows)
export const CUTS = { low: 0.077, high: 0.137 };

export function analyze(bitmap) {
	const W = 128, c = document.createElement('canvas'); c.width = c.height = W;
	const g = c.getContext('2d', { willReadFrequently: true });
	g.drawImage(bitmap, 0, 0, W, W);
	const px = g.getImageData(0, 0, W, W).data, L = new Float32Array(W * W);
	for (let i = 0; i < W * W; i++) L[i] = 0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2];
	let sum = 0;
	for (let y = 1; y < W - 1; y++) for (let x = 1; x < W - 1; x++) {
		const i = y * W + x;
		const gx = -L[i - W - 1] - 2 * L[i - 1] - L[i + W - 1] + L[i - W + 1] + 2 * L[i + 1] + L[i + W + 1];
		const gy = -L[i - W - 1] - 2 * L[i - W] - L[i - W + 1] + L[i + W - 1] + 2 * L[i + W] + L[i + W + 1];
		sum += Math.hypot(gx, gy);
	}
	const edge = sum / ((W - 2) * (W - 2)) / (4 * 255);
	let calm = 0, tiles = 0;
	const B = 8;
	for (let ty = 0; ty < W; ty += B) for (let tx = 0; tx < W; tx += B) {
		let m = 0, m2 = 0;
		for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) { const v = L[(ty + y) * W + tx + x]; m += v; m2 += v * v; }
		m /= B * B; m2 /= B * B;
		if (m2 - m * m < 36) calm++;                 // σ < 6 grey levels
		tiles++;
	}
	const quiet = calm / tiles;
	return { edge, quiet, score: edge * (1 - quiet) };
}

export function suggest(a, cuts = CUTS) {
	return a.score >= cuts.high ? SIZES[2] : a.score >= cuts.low ? SIZES[1] : SIZES[0];
}
