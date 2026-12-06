// photos.json, the choice of photo, and the one way a picture becomes a texture.
// The photos are AWP's: same origin (/puzzle/ lives under afterworkphotos.com), no CORS.
import * as THREE from 'three';
import { locale } from 'puzzle/i18n';

export async function loadPhotos() {
	const r = await fetch('/photos.json');
	if (!r.ok) throw new Error('photos.json: ' + r.status);
	const { photos, places } = await r.json();
	const list = photos.filter(p => !p.video); // a video is no puzzle
	list.places = places || {};                 // place → [lat, lon] (town centres)
	return list;
}

// ?id=<awp-id>, else the photo of the day: the newest one
export function pickPhoto(photos, id) {
	return photos.find(p => p.id === id) || photos.reduce((a, b) => (b.n > a.n ? b : a));
}

export const photoUrls = p => [`/img/2000/${p.id}.jpg`, `/img/${p.id}.jpg`];

// fetch → createImageBitmap as decoded: no premultiply, no colour conversion (AWP docs/details.md, flipY)
export async function fetchBitmap(urls) {
	let last;
	for (const u of [].concat(urls)) {
		try {
			const r = await fetch(u);
			if (!r.ok) throw new Error(u + ': ' + r.status);
			return await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
		} catch (e) { last = e; }
	}
	throw last;
}

// flipY stays off; the picture is read bottom-up by the texture matrix (repeat.y = -1, offset.y = 1),
// so a UV is "up" like everywhere else and the upload is a copy on the GPU.
export function bitmapTexture(bitmap, { flip = true, repeat = false, anisotropy = 4 } = {}) {
	const t = new THREE.Texture(bitmap);
	t.flipY = false;
	if (flip) { t.repeat.y = -1; t.offset.y = 1; }
	t.colorSpace = THREE.SRGBColorSpace;
	t.generateMipmaps = true;
	t.minFilter = THREE.LinearMipmapLinearFilter;
	t.anisotropy = anisotropy;
	if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.needsUpdate = true;
	// the bitmap is released with the texture
	t.addEventListener('dispose', () => bitmap.close && bitmap.close());
	return t;
}

export function dateText(taken) {
	return new Date(taken).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
}
