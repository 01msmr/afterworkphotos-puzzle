// One piece = one mesh, one draw call. Geometry: the cut outline extruded, rounded off on top
// only (bevel 1.2 mm), flat underneath. One material for all pieces: the vertex attribute
// `face` (0 front, 1 back, 2 edge) picks the photo, the tiled back, or cardboard in the shader.
import * as THREE from 'three';

export const T = 0.0022;          // thickness
const BEVEL = 0.0012;             // top rounding
const DEPTH = T - BEVEL;
const SMOOTH = Math.cos(40 * Math.PI / 180);

export function pieceGeometry(def, N, s) {
	const shape = new THREE.Shape(def.pts.map(p => new THREE.Vector2(p[0], p[1])));
	// the footprint is the cut's outline exactly: bevelOffset pulls the bevel's outer rim onto it
	const ex = new THREE.ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL, bevelOffset: -BEVEL, bevelSegments: 3, curveSegments: 1, steps: 1 });
	const src = ex.attributes.position.array;
	const tris = [];                              // [x,y,z ×3, face]
	const eps = 1e-9;
	const groups = ex.groups;
	const groupOf = t => { const v = t * 3; for (const g of groups) if (v >= g.start && v < g.start + g.count) return g.materialIndex; return 1; };
	for (let t = 0; t < src.length / 9; t++) {
		const o = t * 9, zs = [src[o + 2], src[o + 5], src[o + 8]];
		const g = groupOf(t);
		if (g === 0 && zs[0] < -eps) continue;                       // bottom cap (the shrunk one)
		if (g === 1 && zs.every(z => z <= eps)) continue;            // bottom bevel, flattened away
		tris.push([...src.slice(o, o + 9), g === 0 ? 0 : 2]);
	}
	// new bottom: the full outline, facing down
	const sg = new THREE.ShapeGeometry(shape, 1).toNonIndexed();
	const sp = sg.attributes.position.array;
	for (let t = 0; t < sp.length / 9; t++) {
		const o = t * 9;
		tris.push([sp[o], sp[o + 1], 0, sp[o + 6], sp[o + 7], 0, sp[o + 3], sp[o + 4], 0, 1]);
	}
	ex.dispose(); sg.dispose();

	// puzzle space → world: (x, y, z) → (x, z − T/2, −y); a proper rotation, winding survives
	const n = tris.length, pos = new Float32Array(n * 9), nor = new Float32Array(n * 9);
	const uv = new Float32Array(n * 6), pp = new Float32Array(n * 6), face = new Float32Array(n * 3);
	const flat = new Float32Array(n * 3), key = new Map();
	const size = N * s, h = def.home;
	for (let t = 0; t < n; t++) {
		const q = tris[t];
		const ax = q[3] - q[0], ay = q[4] - q[1], az = q[5] - q[2], bx = q[6] - q[0], by = q[7] - q[1], bz = q[8] - q[2];
		const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; // area-weighted
		flat[t * 3] = nx; flat[t * 3 + 1] = ny; flat[t * 3 + 2] = nz;
		for (let v = 0; v < 3; v++) {
			const x = q[v * 3], y = q[v * 3 + 1], z = q[v * 3 + 2];
			const k = `${Math.round(x * 1e7)},${Math.round(y * 1e7)},${Math.round(z * 1e7)}`;
			let a = key.get(k); if (!a) key.set(k, a = []); a.push(t);
			const i = t * 3 + v;
			pos[i * 3] = x; pos[i * 3 + 1] = Math.max(z, 0) - T / 2; pos[i * 3 + 2] = -y;
			uv[i * 2] = (h.x + x) / size + 0.5; uv[i * 2 + 1] = (h.y + y) / size + 0.5;
			pp[i * 2] = h.x + x; pp[i * 2 + 1] = h.y + y;
			face[i] = q[9];
		}
	}
	// smooth normals where facets meet shallowly (the rounded top, the contour), hard where they don't (corners, the bottom)
	for (let t = 0; t < n; t++) {
		const fx = flat[t * 3], fy = flat[t * 3 + 1], fz = flat[t * 3 + 2], fl = Math.hypot(fx, fy, fz) || 1;
		for (let v = 0; v < 3; v++) {
			const q = tris[t], k = `${Math.round(q[v * 3] * 1e7)},${Math.round(q[v * 3 + 1] * 1e7)},${Math.round(q[v * 3 + 2] * 1e7)}`;
			let sx = 0, sy = 0, sz = 0;
			for (const u of key.get(k)) {
				const ux = flat[u * 3], uy = flat[u * 3 + 1], uz = flat[u * 3 + 2], ul = Math.hypot(ux, uy, uz) || 1;
				if ((ux * fx + uy * fy + uz * fz) / (ul * fl) > SMOOTH) { sx += ux; sy += uy; sz += uz; }
			}
			const l = Math.hypot(sx, sy, sz) || 1, i = t * 3 + v;
			nor[i * 3] = sx / l; nor[i * 3 + 1] = sz / l; nor[i * 3 + 2] = -sy / l;
		}
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
	g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
	g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
	g.setAttribute('ppos', new THREE.BufferAttribute(pp, 2));
	g.setAttribute('face', new THREE.BufferAttribute(face, 1));
	g.computeBoundingSphere(); g.computeBoundingBox();
	return g;
}

// ---- the cardboard: a tileable fibre normal map made at load, no file -------------------
export function cardboardNormal(size = 256) {
	const rnd = (() => { let a = 7; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })();
	const hgt = new Float32Array(size * size);
	const put = (x, y, v) => { hgt[((y % size + size) % size) * size + ((x % size + size) % size)] += v; };
	for (let i = 0; i < size * size * 0.9; i++) put(rnd() * size | 0, rnd() * size | 0, rnd() - 0.5);        // grain
	for (let f = 0; f < size * 5; f++) {                                                                      // fibres
		let x = rnd() * size, y = rnd() * size, a = rnd() * Math.PI, v = (rnd() - 0.5) * 1.6;
		for (let l = 0; l < 14 + rnd() * 26; l++) { put(x | 0, y | 0, v); a += (rnd() - 0.5) * 0.35; x += Math.cos(a); y += Math.sin(a); }
	}
	const data = new Uint8Array(size * size * 4), H = (x, y) => hgt[((y + size) % size) * size + ((x + size) % size)];
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		const dx = (H(x + 1, y) - H(x - 1, y)) * 0.5, dy = (H(x, y + 1) - H(x, y - 1)) * 0.5;
		const l = Math.hypot(dx, dy, 1), o = (y * size + x) * 4;
		data[o] = (-dx / l * 0.5 + 0.5) * 255; data[o + 1] = (-dy / l * 0.5 + 0.5) * 255; data[o + 2] = (1 / l * 0.5 + 0.5) * 255; data[o + 3] = 255;
	}
	const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
	t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
	t.needsUpdate = true;
	return t;
}

// ---- the one material ---------------------------------------------------------------------
export function pieceMaterial({ photo, icon, size }) { // photo, icon: textures, shared by every game
	const normal = cardboardNormal();
	normal.repeat.set(size / 0.035, size / 0.035);
	const m = new THREE.MeshStandardMaterial({ map: photo, normalMap: normal, normalScale: new THREE.Vector2(0.28, 0.28), roughness: 0.6, metalness: 0, envMapIntensity: 0.45 });
	const back = icon || null;
	const col = c => { const k = new THREE.Color(c); return new THREE.Vector3(k.r, k.g, k.b); };
	m.onBeforeCompile = sh => {
		sh.uniforms.uBack = { value: back };
		sh.uniforms.uHasBack = { value: back ? 1 : 0 };
		sh.uniforms.uBackCol = { value: col('#5d6b7a') };
		sh.uniforms.uEdgeCol = { value: col('#aaa497') };
		sh.vertexShader = sh.vertexShader
			.replace('#include <common>', '#include <common>\nattribute float face;\nattribute vec2 ppos;\nvarying float vFace;\nvarying vec2 vPpos;')
			.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = face; vPpos = ppos;');
		sh.fragmentShader = sh.fragmentShader
			.replace('#include <common>', '#include <common>\nvarying float vFace;\nvarying vec2 vPpos;\nuniform sampler2D uBack;\nuniform float uHasBack;\nuniform vec3 uBackCol;\nuniform vec3 uEdgeCol;\nfloat h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }')
			.replace('#include <map_fragment>', `
				vec4 front = texture2D( map, vMapUv );
				// the back: the AWP icon tiled 2.4 cm, turned 45°, printed faintly on blue-grey board
				vec2 bp = vec2( vPpos.x, -vPpos.y );
				vec2 br = vec2( bp.x - bp.y, bp.x + bp.y ) * 0.70710678 / 0.024;
				float lum = dot( texture2D( uBack, br ).rgb, vec3( 0.3, 0.55, 0.15 ) );
				float grain = 0.93 + 0.14 * h21( floor( vPpos * 900.0 ) );
				vec3 backC = uBackCol * grain * mix( 1.0, 0.82 + 0.5 * lum, uHasBack );
				vec3 edgeC = uEdgeCol * ( 0.9 + 0.2 * h21( floor( vPpos * 1500.0 ) ) );
				float fF = step( vFace, 0.5 );
				float fB = step( 0.5, vFace ) * step( vFace, 1.5 );
				diffuseColor.rgb *= front.rgb * fF + backC * fB + edgeC * ( 1.0 - fF - fB );
			`);
	};
	m.customProgramCacheKey = () => 'awp-puzzle-piece-1';
	return m;
}
