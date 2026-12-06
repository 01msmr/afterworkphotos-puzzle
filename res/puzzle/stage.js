// Renderer, scene, light. The board's root group carries the table, the light and the pieces,
// so moving the root (the tablecloth, the calibration) moves all of it.
import * as THREE from 'three';

function environment(renderer) {
	// a small studio: dark room, a soft overhead box and a warm one at the side — reflections for the rounded tops
	const s = new THREE.Scene();
	const room = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 10), new THREE.MeshBasicMaterial({ color: 0x1c1b1a, side: THREE.BackSide }));
	room.position.y = 2.5; s.add(room);
	const box = (w, h, x, y, z, c, i) => {
		const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
		m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
	};
	box(4, 4, 0, 4.6, 0, 0xffffff, 3.2);
	box(2, 3, 4, 2.2, 1.5, 0xffe2bf, 2.6);
	box(2, 3, -4, 2, -2, 0xbfd8ff, 1.2);
	const pm = new THREE.PMREMGenerator(renderer);
	const t = pm.fromScene(s, 0.03).texture;
	pm.dispose();
	return t;
}

export function createStage(container) {
	const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	renderer.setClearColor(0x0c0c0e, 1);
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFSoftShadowMap;
	renderer.xr.enabled = true;
	container.appendChild(renderer.domElement);

	const scene = new THREE.Scene();
	scene.background = new THREE.Color(0x0c0c0e);
	scene.environment = environment(renderer);
	scene.environmentIntensity = 1;

	const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 20);

	const root = new THREE.Group();   // the board's frame: y up, the table at y = 0
	scene.add(root);

	root.add(new THREE.HemisphereLight(0xdfe9ff, 0x4a4038, 1.35));
	const sun = new THREE.DirectionalLight(0xfff1de, 1.4);
	sun.position.set(0.55, 2.1, 0.9);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	const c = sun.shadow.camera; c.left = -1.2; c.right = 1.2; c.top = 1.2; c.bottom = -1.2; c.near = 0.5; c.far = 4;
	sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.0006; sun.shadow.radius = 3.5;
	const fill = new THREE.DirectionalLight(0xb9d0ff, 0.38);   // a cool fill from the other side, no shadow: the shaded edges stay readable
	fill.position.set(-1.1, 1.2, -0.8);
	root.add(sun, sun.target, fill);

	const resize = () => {
		const w = container.clientWidth || innerWidth, h = container.clientHeight || innerHeight;
		renderer.setSize(w, h, false);
		camera.aspect = w / h; camera.updateProjectionMatrix();
	};
	addEventListener('resize', resize); resize();
	return { renderer, scene, camera, root, sun, resize };
}
