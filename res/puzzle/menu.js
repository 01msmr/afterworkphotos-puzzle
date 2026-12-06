// The wrist menu: palm up for 0.5 s and a panel floats above the hand; the other hand's index
// finger presses its buttons (through the panel's plane, from the front). Hint, shuffle again,
// size, quit. Closes when the palm turns away.
import * as THREE from 'three';
import { isValid, palmFrame, joint, pinchDistance } from 'puzzle/hands';

export const SHOW_AFTER = 0.5, HIDE_AFTER = 0.4;
export const PRESS_NEAR = 0.004, PRESS_ARM = 0.015, HOVER_Z = 0.035, COOLDOWN = 0.5;
const W = 0.17, ROW = 0.05, GAP = 0.008, PAD = 0.012;

export function createMenu({ scene, hands, handedness, getCamera, items, sound }) {
	let list = items(), key = list.map(i => i.label).join('|');
	const H = list.length * ROW + (list.length - 1) * GAP + 2 * PAD;
	const cv = document.createElement('canvas'); cv.width = 512; cv.height = Math.round(512 * H / W);
	const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
	const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthTest: false }));
	mesh.renderOrder = 8; mesh.visible = false; scene.add(mesh);
	const rowY = i => H / 2 - PAD - ROW / 2 - i * (ROW + GAP);   // local y of a row's centre

	let hover = -1, flash = -1, flashT = 0, upT = 0, downT = 0, shown = false, armed = [true, true], cool = 0, anchor = null;
	const draw = () => {
		const g = cv.getContext('2d'), k = cv.width / W;
		g.clearRect(0, 0, cv.width, cv.height);
		g.fillStyle = 'rgba(16,16,18,.86)'; g.beginPath(); g.roundRect(0, 0, cv.width, cv.height, 40); g.fill();
		g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 3; g.stroke();
		list.forEach((it, i) => {
			const y = (H / 2 - rowY(i)) * k, h = ROW * k, x = PAD * k;
			g.fillStyle = i === flash ? '#ffd27a' : i === hover ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.08)';
			g.beginPath(); g.roundRect(x, y - h / 2, cv.width - 2 * x, h, 26); g.fill();
			g.fillStyle = i === flash ? '#231a08' : it.disabled ? '#77736c' : '#f4efe6';
			g.font = '600 38px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
			g.fillText(it.label, cv.width / 2, y + 2);
		});
		tex.needsUpdate = true;
	};
	draw();

	const v = new THREE.Vector3(), inv = new THREE.Matrix4(), pos = new THREE.Vector3();
	return {
		get visible() { return shown; },
		get mesh() { return mesh; },
		rowCenter: i => new THREE.Vector3(0, rowY(i), 0),   // local to the panel (for the bench)
		update(dt) {
			cool -= dt;
			if (flash >= 0 && (flashT -= dt) <= 0) { flash = -1; draw(); }
			// which hand shows its palm
			let palm = -1;
			hands.forEach((h, i) => {
				if (palm >= 0 || !isValid(h)) return;
				const f = palmFrame(h, handedness(h, i));
				if (f.normal.y > 0.8 && pinchDistance(h) > 0.03) { palm = i; anchor = f; }
			});
			if (palm >= 0) { upT += dt; downT = 0; } else { downT += dt; upT = 0; }
			if (!shown && upT >= SHOW_AFTER) { shown = true; mesh.visible = true; mesh.userData.first = true; }
			if (shown && downT >= HIDE_AFTER) { shown = false; mesh.visible = false; hover = -1; draw(); }
			if (!shown) return;
			// labels change as the game does
			list = items(); const k = list.map(i => i.label).join('|');
			if (k !== key) { key = k; draw(); }
			// float above the palm, facing the eyes, upright
			if (palm >= 0) {
				pos.copy(anchor.pos).addScaledVector(anchor.normal, 0.13).y += 0.03;
				if (mesh.userData.first) { mesh.position.copy(pos); mesh.userData.first = false; } else mesh.position.lerp(pos, 1 - Math.exp(-14 * dt));
				const cam = getCamera(); cam.getWorldPosition(v);
				mesh.up.set(0, 1, 0); mesh.lookAt(v);
			}
			mesh.updateMatrixWorld();
			// the other hand's index finger
			let newHover = -1;
			hands.forEach((h, i) => {
				if (i === palm || !isValid(h)) { armed[i] = true; return; }
				const tip = joint(h, 'index-finger-tip'), r = tip.jointRadius || 0.006;
				inv.copy(mesh.matrixWorld).invert();
				v.copy(tip.position).applyMatrix4(inv);       // z > 0: on the side the eyes are
				const gap = v.z - r;
				if (Math.abs(v.x) > W / 2 - PAD || gap > HOVER_Z || gap < -0.03) { if (gap > PRESS_ARM) armed[i] = true; return; }
				const row = list.findIndex((_, n) => Math.abs(v.y - rowY(n)) < ROW / 2);
				if (row < 0) return;
				newHover = row;
				if (gap > PRESS_ARM) armed[i] = true;
				else if (armed[i] && gap < PRESS_NEAR && cool <= 0 && !list[row].disabled) {
					armed[i] = false; cool = COOLDOWN; flash = row; flashT = 0.25; draw();
					sound && sound.snap();
					list[row].run();
				}
			});
			if (newHover !== hover) { hover = newHover; draw(); }
		},
		dispose() { scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); tex.dispose(); },
	};
}
