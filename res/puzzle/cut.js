// The cut: an N×N grid whose inner edges each carry a knob or a hole, drawn once and
// shared by the two pieces that meet there — so they fit exactly, whatever the random.
// Pure numbers, no three.js: a piece is a closed polyline in its own frame (origin = the
// centre of its cell, x right, y up, metres), clockwise.

export function mulberry32(a) {
	return function () {
		a |= 0; a = (a + 0x6D2B79F5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const bez = (p0, p1, p2, p3, t) => {
	const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
	return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
};

const STEPS = 9; // points per Bézier segment

// One edge in unit space: l along the edge 0→1, w across it (+ = the knob side). Three cubic
// Béziers (after Draradech's jigsaw generator): shoulder, head, shoulder. Neck width, head size,
// position along the edge and the shoulders' sag vary by a few percent.
function knobEdge(rnd) {
	const j = 0.035, r = () => (rnd() * 2 - 1) * j;
	const t = 0.1 + (rnd() - 0.5) * 0.02;
	const a = r(), b = r(), c = r(), d = r(), e = r();
	const f = rnd() < 0.5 ? 1 : -1;
	const P = [
		[0, 0], [0.2, a], [0.5 + b + d, -t + c], [0.5 - t + b, t + c],
		[0.5 - 2 * t + b - d, 3 * t + c], [0.5 + 2 * t + b - d, 3 * t + c], [0.5 + t + b, t + c],
		[0.5 + b + d, -t + c], [0.8, e], [1, 0],
	].map(([l, w]) => [l, w * f]);
	const pts = [];
	for (const k of [0, 3, 6]) {
		const last = k === 6;
		for (let i = 0; i < STEPS + (last ? 1 : 0); i++) pts.push(bez(P[k], P[k + 1], P[k + 2], P[k + 3], i / STEPS));
	}
	return pts;
}

// edge points in puzzle coordinates, first and last point included
// H(k, i): the edge under row k-1, left → right. V(k, j): the edge right of column k-1, top → bottom.
export function cut(N, s, seed) {
	const rnd = mulberry32(seed);
	const half = N * s / 2;
	const H = [], V = [];
	for (let k = 0; k <= N; k++) {
		H[k] = []; V[k] = [];
		for (let i = 0; i < N; i++) {
			const x0 = -half + i * s, y0 = half - k * s;
			H[k][i] = (k === 0 || k === N) ? [[x0, y0], [x0 + s, y0]]
				: knobEdge(rnd).map(([l, w]) => [x0 + l * s, y0 + w * s]);
		}
		for (let j = 0; j < N; j++) {
			const x0 = -half + k * s, y0 = half - j * s;
			V[k][j] = (k === 0 || k === N) ? [[x0, y0], [x0, y0 - s]]
				: knobEdge(rnd).map(([l, w]) => [x0 + w * s, y0 - l * s]);
		}
	}
	const pieces = [];
	for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
		const home = { x: -half + (i + 0.5) * s, y: half - (j + 0.5) * s };
		// clockwise: top →, right ↓, bottom ←, left ↑; each edge drops its last point (the next one's first)
		const edges = [H[j][i], V[i + 1][j], [...H[j + 1][i]].reverse(), [...V[i][j]].reverse()];
		const pts = [];
		for (const e of edges) for (let q = 0; q < e.length - 1; q++) pts.push([e[q][0] - home.x, e[q][1] - home.y]);
		const nb = [];
		if (j > 0) nb.push((j - 1) * N + i);
		if (i < N - 1) nb.push(j * N + i + 1);
		if (j < N - 1) nb.push((j + 1) * N + i);
		if (i > 0) nb.push(j * N + i - 1);
		pieces.push({ idx: j * N + i, i, j, home, pts, nb });
	}
	return { N, s, size: N * s, pieces };
}

export function polygonArea(pts) {
	let a = 0;
	for (let i = 0; i < pts.length; i++) {
		const p = pts[i], q = pts[(i + 1) % pts.length];
		a += p[0] * q[1] - q[0] * p[1];
	}
	return a / 2; // negative = clockwise
}
