import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.179.1/build/three.module.min.js';

/** @typedef {CanvasRenderingContext2D} Ctx */

/** Pixel size of one storey row (four bays of 3.2 m) in the shared facade texture. */
const W = 512, H = 128, BAY = 128;
const GLASS = '#42586a', SHINE = '#86a0b0', DARK = '#33424e';

/**
 * Fill a rectangle.
 * @param {Ctx} g
 * @param {string} color
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @returns {void}
 */
function box(g, color, x, y, w, h) { g.fillStyle = color; g.fillRect(x, y, w, h); }

/**
 * Draw a framed window with a cross bar.
 * @param {Ctx} g
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {string} frame
 * @returns {void}
 */
function pane(g, x, y, w, h, frame = '#f4f1ea') {
  box(g, frame, x - 5, y - 5, w + 10, h + 10); box(g, GLASS, x, y, w, h); box(g, SHINE, x, y, w, h * 0.3);
  box(g, frame, x + w / 2 - 2, y, 4, h);
}

/**
 * Draw something in each of the four bays.
 * @param {(x:number,i:number)=>void} draw gets the left edge and the number of the bay
 * @returns {void}
 */
function bays(draw) { for (let i = 0; i < 4; i++) draw(i * BAY, i); }

/**
 * Draw a shop ground floor with an awning.
 * @param {Ctx} g
 * @param {string} color awning
 * @param {string} board sign board
 * @param {boolean} striped
 * @returns {void}
 */
function shop(g, color, board, striped) {
  bays((x, i) => {
    box(g, '#4a4038', x + 8, 40, 112, 88); box(g, i % 2 ? DARK : GLASS, x + 14, 46, 100, 70); box(g, SHINE, x + 14, 46, 100, 16);
    if (i === 1) { box(g, '#5b3a22', x + 44, 44, 40, 84); box(g, GLASS, x + 50, 52, 28, 44); } else { box(g, '#d9a05f', x + 24, 96, 22, 18); box(g, '#b8564a', x + 60, 90, 18, 24); }
  });
  box(g, board, 0, 4, W, 22); box(g, '#f4ead2', 60, 11, 90, 8); box(g, '#f4ead2', 320, 11, 110, 8);
  for (let x = 0; x < W; x += 16) box(g, striped && (x / 16) % 2 ? '#f7f1e4' : color, x, 28, 16, 20);
}

/** Draws every storey row of the facade texture by name; walls are white so that the building colour shows. @type {Record<string, (g:Ctx)=>void>} */
const ROWS = {
  house1: g => bays(x => { pane(g, x + 40, 34, 48, 56); box(g, '#d8d2c4', x + 32, 95, 64, 6); }),
  house2: g => bays((x, i) => { if (i === 2) { pane(g, x + 50, 42, 28, 34); return; } pane(g, x + 42, 34, 44, 54); for (const s of [22, 91]) { box(g, '#7a4b2b', x + s, 30, 16, 62); for (let y = 36; y < 90; y += 8) box(g, '#5f3820', x + s + 2, y, 12, 2); } }),
  house3: g => bays((x, i) => { if (i % 2) { pane(g, x + 46, 40, 34, 40); return; } pane(g, x + 16, 34, 96, 54); box(g, '#f4f1ea', x + 44, 34, 4, 54); box(g, '#f4f1ea', x + 82, 34, 4, 54); }),
  house4: g => bays((x, i) => { if (i % 2) { pane(g, x + 42, 36, 44, 52); return; } pane(g, x + 30, 20, 68, 90, '#8a5a34'); box(g, '#8a5a34', x + 6, 74, 116, 6); for (let k = 10; k < 120; k += 12) box(g, '#9c6a40', x + k, 80, 6, 34); box(g, '#6f4526', x + 4, 114, 120, 8); }),
  house5: g => bays((x, i) => { if (i === 1) { for (let k = 0; k < 128; k += 12) box(g, k % 24 ? '#a9744a' : '#b98256', x + k, 0, 12, 128); return; } box(g, '#2f3336', x + 8, 30, 112, 62); box(g, GLASS, x + 14, 36, 100, 50); box(g, SHINE, x + 14, 36, 100, 12); box(g, '#2f3336', x + 74, 36, 5, 50); }),
  house6: g => bays(x => { pane(g, x + 42, 36, 44, 52, '#4d7a4a'); for (const s of [20, 92]) box(g, '#3f6b3e', x + s, 32, 16, 60); box(g, '#b9443a', x + 38, 90, 52, 7); box(g, '#4f8a45', x + 36, 84, 56, 7); }),
  garage: g => bays((x, i) => { if (i % 2) { pane(g, x + 42, 40, 44, 46); return; } box(g, '#cfcac0', x + 8, 26, 112, 102); box(g, '#8b9298', x + 14, 32, 100, 96); for (let y = 46; y < 128; y += 16) box(g, '#737a80', x + 14, y, 100, 3); }),
  garages: g => bays((x, i) => { const c = ['#8b9298', '#7b5a3c', '#5f7d6a', '#a06a4c'][i]; box(g, c, x + 10, 24, 108, 104); for (let k = 26; k < 112; k += 16) box(g, '#0003', x + k, 24, 3, 104); box(g, '#0005', x + 62, 24, 4, 104); }),
  old1: g => { box(g, '#e9e2d2', 0, 120, W, 8); bays(x => { pane(g, x + 38, 34, 52, 68); box(g, '#efe8d8', x + 24, 16, 80, 8); box(g, '#cdc4b0', x + 24, 24, 80, 3); box(g, '#efe8d8', x + 28, 106, 72, 7); }); },
  old2: g => { box(g, '#e0d8c6', 0, 122, W, 6); bays(x => { g.fillStyle = '#f4efe2'; g.beginPath(); g.arc(x + 64, 48, 34, Math.PI, 0); g.fill(); box(g, '#f4efe2', x + 30, 48, 68, 60); g.fillStyle = GLASS; g.beginPath(); g.arc(x + 64, 48, 26, Math.PI, 0); g.fill(); box(g, GLASS, x + 38, 48, 52, 54); box(g, '#f4efe2', x + 62, 22, 4, 80); box(g, '#f4efe2', x + 38, 58, 52, 4); }); },
  old3: g => { bays((x, i) => { box(g, '#f2ebda', x, 0, 12, 128); box(g, '#d2c8b2', x + 12, 0, 3, 128); pane(g, x + 46, 28, 48, 74); g.fillStyle = '#efe6d0'; g.beginPath(); g.moveTo(x + 32, 20); g.lineTo(x + 70, 2); g.lineTo(x + 108, 20); g.fill(); if (i === 1) { box(g, '#3b3b3b', x + 28, 78, 84, 4); for (let k = 30; k < 112; k += 9) box(g, '#3b3b3b', x + k, 80, 2, 28); box(g, '#cfc6b2', x + 24, 106, 92, 8); } }); },
  old4: g => { for (let y = 12; y < 128; y += 32) box(g, '#00000014', 0, y, W, 4); bays(x => { for (const s of [16, 72]) pane(g, x + s, 32, 34, 66); box(g, '#b98a63', x + 8, 106, 108, 7); }); },
  shop1: g => shop(g, '#b5332a', '#5a2320', true),
  shop2: g => shop(g, '#2f6b4a', '#23402f', true),
  shop3: g => shop(g, '#d79a2b', '#3a3d52', false),
  gate: g => { box(g, '#cfc5b0', 0, 108, W, 20); bays((x, i) => { if (i !== 1) { pane(g, x + 38, 30, 52, 62); for (let k = 44; k < 90; k += 10) box(g, '#2f2f2f', x + k, 30, 2, 62); return; } g.fillStyle = '#e9dfc8'; g.beginPath(); g.arc(x + 64, 58, 54, Math.PI, 0); g.fill(); box(g, '#e9dfc8', x + 10, 58, 108, 70); g.fillStyle = '#5b3a22'; g.beginPath(); g.arc(x + 64, 60, 42, Math.PI, 0); g.fill(); box(g, '#5b3a22', x + 22, 60, 84, 68); box(g, '#3d2614', x + 62, 20, 4, 108); }); },
  arcade: g => bays(x => { g.fillStyle = '#3c342c'; g.beginPath(); g.arc(x + 64, 62, 46, Math.PI, 0); g.fill(); box(g, '#3c342c', x + 18, 62, 92, 66); box(g, '#efe6d2', x, 56, 18, 8); box(g, '#efe6d2', x + 110, 56, 18, 8); box(g, '#c98f3e', x + 44, 80, 40, 40); }),
  block1: g => { box(g, '#8f8b82', 0, 123, W, 5); bays((x, i) => { box(g, '#8f8b82', x, 0, 3, 128); if (i % 2 === 0) { pane(g, x + 22, 34, 84, 54); return; } box(g, '#4d4a48', x + 12, 12, 106, 108); box(g, DARK, x + 26, 26, 34, 88); box(g, SHINE, x + 70, 26, 36, 40); box(g, '#ece9e2', x + 8, 72, 114, 46); box(g, '#b9b4a8', x + 8, 72, 114, 5); }); },
  block2: g => { box(g, '#00000026', 0, 0, W / 2, 128); bays((x, i) => { pane(g, x + (i % 2 ? 30 : 18), 36, i % 2 ? 66 : 92, 52); }); box(g, '#ffffffc0', W / 2 - 5, 0, 10, 128); },
  block3: g => bays((x, i) => { if (i === 3) { pane(g, x + 44, 34, 40, 52); return; } box(g, '#595f63', x, 16, 128, 60); box(g, GLASS, x + 14, 22, 44, 60); box(g, SHINE, x + 70, 22, 44, 40); box(g, '#9fc3cf', x, 74, 128, 42); box(g, '#dfe9ec', x, 72, 128, 5); box(g, '#6d7478', x + 126, 72, 2, 46); box(g, '#d8d5cd', x, 116, 128, 8); }),
  block4: g => { box(g, '#0000001c', 0, 96, W, 32); box(g, '#f3f0e8', 0, 32, W, 60); bays((x, i) => { box(g, GLASS, x + 8, 38, 68, 48); box(g, SHINE, x + 8, 38, 68, 14); box(g, '#f3f0e8', x + 40, 38, 4, 48); box(g, ['#c26a4a', '#6f8fa8', '#c7a24a', '#6f9a72'][i], x + 84, 32, 36, 60); }); },
  entry: g => { box(g, '#8a857b', 0, 100, W, 28); bays((x, i) => { if (i !== 1) { box(g, DARK, x + 26, 50, 76, 26); box(g, '#e6e2d8', x + 62, 50, 4, 26); return; } box(g, '#6a6e70', x + 8, 12, 112, 12); box(g, '#dedad0', x + 24, 24, 80, 104); box(g, '#31556b', x + 32, 32, 64, 96); box(g, SHINE, x + 38, 38, 24, 60); box(g, SHINE, x + 68, 38, 24, 60); }); },
  base: g => { box(g, '#8a857b', 0, 100, W, 28); bays(x => { box(g, DARK, x + 34, 52, 60, 24); box(g, '#e6e2d8', x + 62, 52, 4, 24); }); },
  store: g => { box(g, '#2f5d8a', 0, 8, W, 28); box(g, '#f5f5f2', 40, 17, 130, 10); box(g, '#f5f5f2', 300, 17, 90, 10); bays((x, i) => { box(g, '#dfe3e4', x + 4, 42, 120, 86); box(g, i === 2 ? DARK : GLASS, x + 9, 47, 110, 76); box(g, SHINE, x + 9, 47, 110, 18); box(g, '#dfe3e4', x + 62, 47, 4, 76); }); },
  office: g => { box(g, '#dfe3e4', 0, 28, W, 68); box(g, '#4b6b80', 0, 34, W, 56); box(g, SHINE, 0, 34, W, 16); for (let x = 0; x < W; x += 64) box(g, '#dfe3e4', x, 34, 5, 56); },
  plain: g => bays(x => { pane(g, x + 36, 36, 56, 50); }),
  hall: g => { for (let x = 0; x < W; x += 16) box(g, '#0000000e', x, 0, 8, 128); box(g, '#5d7888', 0, 22, W, 26); for (let x = 0; x < W; x += 64) box(g, '#d5d5d0', x, 22, 4, 26); },
  church: g => bays((x, i) => { if (i % 2) { box(g, '#e6ddc8', x + 50, 0, 28, 128); return; } g.fillStyle = '#e9e0cb'; g.beginPath(); g.arc(x + 64, 34, 28, Math.PI, 0); g.fill(); box(g, '#e9e0cb', x + 36, 34, 56, 88); g.fillStyle = '#54496b'; g.beginPath(); g.arc(x + 64, 36, 20, Math.PI, 0); g.fill(); box(g, '#54496b', x + 44, 36, 40, 80); box(g, '#c08a3a', x + 62, 16, 4, 100); box(g, '#5d8a8a', x + 44, 60, 40, 14); }),
  mall: g => { box(g, '#dcdad4', 0, 0, W, 128); box(g, '#4b6f86', 0, 44, W, 60); box(g, '#86aabd', 0, 44, W, 14); for (let x = 0; x < W; x += 64) { box(g, '#dcdad4', x, 44, 4, 60); box(g, '#b9b7b1', x, 0, 2, 44); } box(g, '#b9b7b1', 0, 0, W, 3); },
  tower: g => { box(g, '#5f8ca6', 0, 0, W, 128); box(g, '#8fb9cd', 0, 14, W, 34); box(g, '#d5dde0', 0, 108, W, 20); for (let x = 0; x < W; x += 64) box(g, '#c3ced3', x, 0, 4, 128); },
  plinth: g => { box(g, '#9a948a', 0, 0, W, 128); for (let y = 0; y < 128; y += 32) for (let x = (y / 32) % 2 * 32; x < W; x += 64) { box(g, '#847e75', x, y, 3, 32); box(g, '#847e75', x, y, 64, 3); } },
  blank: () => {},
};
const NAMES = Object.keys(ROWS);

/**
 * Paint all storey rows into one texture. The blank row comes last, where texture coordinate 0,0 lies.
 * @returns {THREE.MeshLambertMaterial}
 */
export function facadeMaterial() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H * NAMES.length;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, c.height);
  NAMES.forEach((name, i) => { g.save(); g.beginPath(); g.rect(0, i * H, W, H); g.clip(); g.translate(0, i * H); ROWS[name](g); g.restore(); });
  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map, vertexColors: true });
}

/**
 * Return the lower and upper texture coordinate of a storey row.
 * @param {string} name
 * @returns {[number, number]}
 */
export function rowSpan(name) {
  const i = NAMES.indexOf(name), n = NAMES.length, pad = 1 / (H * n);
  return [1 - (i + 1) / n + pad, 1 - i / n - pad];
}
