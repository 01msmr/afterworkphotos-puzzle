// A choice as a box: the one box of the game (print of boxart.js) as a real little 3D model — the lid with rounded
// edges, the photo framed on its top, the maker's name on its front wall — lit and shadowed, seen from the front and
// above. One shared small renderer turns it into a canvas per photo (cheap enough for hundreds, rendered when asked);
// the screen's grid (browse2d.js) and the headset's wall use the same pictures. Without WebGL: a flat drawing.
import * as THREE from 'three';
import { BOX, paintField, drawArt, drawWall, loadBrandFont, photoTitle } from 'puzzle/boxart';
import { thumbUrl } from 'puzzle/catalog';

let R = null;
function setup(size) {
	const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
	renderer.setPixelRatio(1); renderer.setSize(size, size, false); renderer.setClearColor(0x000000, 0);
	renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
	const scene = new THREE.Scene(), W = BOX.lidW, H = BOX.lidH;
	// the lid: a rounded slab, its top the art, its sides the teal print
	const r = 0.005, sh = new THREE.Shape();
	sh.moveTo(-W / 2 + r, -W / 2); sh.lineTo(W / 2 - r, -W / 2); sh.quadraticCurveTo(W / 2, -W / 2, W / 2, -W / 2 + r); sh.lineTo(W / 2, W / 2 - r); sh.quadraticCurveTo(W / 2, W / 2, W / 2 - r, W / 2);
	sh.lineTo(-W / 2 + r, W / 2); sh.quadraticCurveTo(-W / 2, W / 2, -W / 2, W / 2 - r); sh.lineTo(-W / 2, -W / 2 + r); sh.quadraticCurveTo(-W / 2, -W / 2, -W / 2 + r, -W / 2);
	const geo = new THREE.ExtrudeGeometry(sh, { depth: H - 0.004, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0016, bevelSegments: 3, curveSegments: 6 });
	geo.rotateX(-Math.PI / 2); geo.translate(0, 0.002, 0);           // the top cap at y = H − 0.002, shape y → −z (the picture's top is the far side)
	const side = document.createElement('canvas'); side.width = side.height = 256; paintField(side.getContext('2d'), 256, 256, 64);
	const sideTex = new THREE.CanvasTexture(side); sideTex.colorSpace = THREE.SRGBColorSpace; sideTex.wrapS = sideTex.wrapT = THREE.RepeatWrapping; sideTex.repeat.set(3, 1);
	const capMat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0 }), sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.78, metalness: 0 });
	const lid = new THREE.Mesh(geo, [capMat, sideMat]); lid.castShadow = lid.receiveShadow = true;
	// the name on the front wall
	const wallC = document.createElement('canvas'); wallC.width = 1024; wallC.height = Math.round(1024 * (H * 0.62) / 0.15);
	const wallTex = new THREE.CanvasTexture(wallC); wallTex.colorSpace = THREE.SRGBColorSpace; wallTex.anisotropy = 4;
	const wall = new THREE.Mesh(new THREE.PlaneGeometry(0.15, H * 0.62), new THREE.MeshStandardMaterial({ map: wallTex, transparent: true, roughness: 0.8 }));
	wall.position.set(W / 2 + 0.0035, H / 2, 0); wall.rotation.y = Math.PI / 2;     // the name runs up the right side, like a spine
	const pack = new THREE.Group(); pack.add(lid, wall); pack.rotation.x = Math.PI / 2; scene.add(pack);   // standing up: the picture faces the viewer
	// light: sky and ground, a sun from the front left casting a soft shadow on the table
	scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x4a4038, 1.5));
	const sun = new THREE.DirectionalLight(0xfff1de, 2.4); sun.position.set(-0.35, 0.3, 0.7); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
	const c = sun.shadow.camera; c.left = c.bottom = -0.25; c.right = c.top = 0.25; c.near = 0.1; c.far = 2; sun.shadow.radius = 5; sun.shadow.bias = -0.0005;
	scene.add(sun, sun.target); sun.target.position.set(0, 0, 0.03);
	const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.42 })); ground.position.z = -0.003; ground.receiveShadow = true; scene.add(ground);   // a backdrop catching the shadow
	const cam = new THREE.PerspectiveCamera(24, 1, 0.05, 5);
	cam.position.set(0.27, 0.05, 0.55); cam.lookAt(0.02, 0, 0.02);   // the picture side almost frontal, a little from the right and above: the thickness shows   // nearly frontal, from a little above
	// a little reflection in the print: the same environment idea as the game's, plain here
	R = { renderer, scene, cam, capMat, wallTex, wallC, size };
	return R;
}

// the card of a photo image → a canvas of size × size, transparent around the box
export function drawBoxCard(canvas, img, caption = '') {
	const size = canvas.width, r = R && R.size === size ? R : setup(size);
	const art = document.createElement('canvas'); art.width = art.height = 1024; drawArt(art, img, caption);
	const tex = new THREE.CanvasTexture(art); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
	tex.repeat.set(1 / BOX.lidW, 1 / BOX.lidW); tex.offset.set(0.5, 0.5);   // the cap's uv are metres (−W/2…W/2) → 0…1
	r.capMat.map = tex; r.capMat.needsUpdate = true;
	drawWall(r.wallC); r.wallTex.needsUpdate = true;
	r.renderer.render(r.scene, r.cam);
	const g = canvas.getContext('2d'); g.clearRect(0, 0, size, size); g.drawImage(r.renderer.domElement, 0, 0, size, size);
	tex.dispose();
	return canvas;
}

const cards = new Map();
let chain = Promise.resolve();      // one render at a time
export function boxCard(photo, size = 256) {
	const key = photo.id + ':' + size;
	if (!cards.has(key)) {
		const p = Promise.all([loadBrandFont().catch(() => null), new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = thumbUrl(photo); })])
			.then(([, im]) => new Promise(ok => { chain = chain.then(() => { const c = document.createElement('canvas'); c.width = c.height = size; ok(drawBoxCard(c, im, photoTitle(photo))); }); }));
		cards.set(key, p); p.catch(() => cards.delete(key));
	}
	return cards.get(key);
}
