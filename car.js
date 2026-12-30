import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.179.1/build/three.module.min.js';
import { Shape, material } from './shape.js';

/** @typedef {[number,number,number]} Point */

const GLASS = 0x26323c, BLACK = 0x17181a, PLASTIC = 0x2b2d30, CHROME = 0xc9cdd0, TYRE = 0x1b1b1d, RIM = 0xb9bdc1;
/** Half width of the cabin at the window line and at the roof, and the heights of both. */
const SILL = 0.8, ROOF = 0.64, LOW = 0.97, HIGH = 1.45;
/** Where the cabin starts and ends along the car, at the window line and at the roof. */
const CABIN = { back: -1.32, front: 0.92, roofBack: -0.95, roofFront: 0.22 };

/**
 * Return the lower body with wheel arches, seen from the side and pushed out to the width of the car.
 * @param {boolean} rough use few triangles
 * @returns {THREE.BufferGeometry}
 */
function hull(rough) {
  const s = new THREE.Shape();
  s.moveTo(-2.06, 0.36); s.lineTo(-2.1, 0.84); s.lineTo(-2.02, 0.98); s.lineTo(-1.3, 1.02); s.lineTo(0.9, 0.99); s.lineTo(1.86, 0.84); s.lineTo(2.08, 0.7); s.lineTo(2.1, 0.36); s.lineTo(1.98, 0.27);
  for (const z of [1.3, -1.3]) { s.lineTo(z + 0.43, 0.27); s.absarc(z, 0.36, 0.43, 0, Math.PI, false); s.lineTo(z - 0.43, 0.27); }
  s.lineTo(-1.95, 0.27); s.closePath();
  const edge = rough ? 0 : 0.06, depth = 1.78 - 2 * edge;
  return new THREE.ExtrudeGeometry(s, { depth, curveSegments: rough ? 5 : 14, bevelEnabled: !rough, bevelSize: edge, bevelOffset: -edge, bevelThickness: edge, bevelSegments: 2 }).translate(0, 0, -depth / 2).rotateY(-Math.PI / 2);
}

/**
 * Return a box whose top is narrower and shorter than its bottom.
 * @param {[number,number,number,number]} low half width, height, back and front of the bottom
 * @param {[number,number,number,number]} high the same for the top
 * @returns {THREE.BufferGeometry}
 */
function taper([w0, y0, b0, f0], [w1, y1, b1, f1]) {
  const v = [[-w0, y0, b0], [w0, y0, b0], [w0, y0, f0], [-w0, y0, f0], [-w1, y1, b1], [w1, y1, b1], [w1, y1, f1], [-w1, y1, f1]], g = new THREE.BufferGeometry();
  const faces = [[1, 0, 4, 5], [2, 1, 5, 6], [3, 2, 6, 7], [0, 3, 7, 4], [7, 6, 5, 4]];
  g.setAttribute('position', new THREE.Float32BufferAttribute(faces.flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap(i => v[i])), 3));
  g.computeVertexNormals();
  return g;
}

/** Return the windows as one tapered block. @returns {THREE.BufferGeometry} */
function windows() { return taper([SILL - 0.01, LOW, CABIN.back, CABIN.front], [ROOF, HIGH, CABIN.roofBack, CABIN.roofFront]); }

/**
 * Add the painted body, roof and window pillars.
 * @param {Shape} s
 * @param {number} color
 * @param {boolean} rough
 * @returns {void}
 */
function addBody(s, color, rough) {
  s.add(hull(rough), color);
  s.add(taper([ROOF + 0.03, HIGH - 0.02, CABIN.roofBack - 0.04, CABIN.roofFront + 0.04], [ROOF - 0.05, HIGH + 0.07, CABIN.roofBack + 0.06, CABIN.roofFront - 0.08]), color);
  for (const side of [-1, 1]) {
    const low = SILL * side, high = ROOF * side;
    s.tube([low, LOW, CABIN.front], [high, HIGH, CABIN.roofFront], 0.04, 0.035, color);
    s.tube([low, LOW, CABIN.back], [high, HIGH, CABIN.roofBack], 0.07, 0.055, color);
    s.tube([low, LOW, -0.2], [high, HIGH, -0.32], 0.045, 0.04, color);
  }
}

/**
 * Add bumpers, lights, mirrors and other small parts.
 * @param {Shape} s
 * @param {number} color paint of the car
 * @param {boolean} rough leave out what cannot be seen from far away
 * @returns {void}
 */
function addTrim(s, color, rough) {
  s.box([0, 0.5, 0], [1.3, 0.42, 3.9], BLACK);
  s.box([0, 0.42, 2.08], [1.74, 0.2, 0.14], PLASTIC); s.box([0, 0.44, -2.08], [1.74, 0.22, 0.14], PLASTIC);
  s.box([0, 0.67, 2.09], [0.8, 0.13, 0.05], BLACK);
  for (const side of [-1, 1]) {
    s.box([0.66 * side, 0.68, 2.08], [0.38, 0.16, 0.08], 0xfff3d0);
    s.box([0.7 * side, 0.8, -2.09], [0.3, 0.2, 0.07], 0xb3151c);
    s.box([0.93 * side, 1.04, 0.66], [0.17, 0.12, 0.1], color);
    s.box([0.885 * side, 0.33, 0], [0.04, 0.09, 1.6], PLASTIC);
    if (rough) continue;
    s.box([0.88 * side, 0.68, 2.04], [0.07, 0.14, 0.1], 0xf08a1c); s.box([0.7 * side, 0.725, -2.095], [0.3, 0.05, 0.07], 0xf0e6dc); s.box([0.7 * side, 0.68, -2.09], [0.3, 0.045, 0.07], 0xf08a1c);
    s.box([0.93 * side, 1.04, 0.605], [0.13, 0.09, 0.015], 0x9fb4c0);
    for (const z of [0.78, -0.24, -0.84]) s.box([0.888 * side, 0.66, z], [0.012, 0.6, 0.014], BLACK);
    for (const z of [-0.08, -0.7]) s.box([0.9 * side, 0.84, z], [0.03, 0.035, 0.18], CHROME);
    s.box([0.81 * side, LOW + 0.02, -0.2], [0.03, 0.03, 2.2], BLACK);
    s.box([0.9 * side, 0.58, -0.02], [0.03, 0.05, 1.62], PLASTIC);
    s.box([0.62 * side, 0.4, 2.15], [0.2, 0.09, 0.03], 0xe9e4cf);
    for (const z of [1.3, -1.3]) s.add(new THREE.TorusGeometry(0.44, 0.022, 5, 16, Math.PI).rotateY(Math.PI / 2).translate(0.885 * side, 0.36, z), PLASTIC);
    s.tube([0.12 + 0.34 * side, 1.01, 0.93], [0.02 + 0.36 * side, 1.17, 0.66], 0.012, 0.01, BLACK);
  }
  if (rough) return;
  for (const y of [0.64, 0.67, 0.7]) s.box([0, y, 2.12], [0.76, 0.012, 0.02], CHROME);
  s.add(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 14).rotateX(Math.PI / 2).translate(0, 0.77, 2.04), CHROME);
  s.add(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 14).rotateX(Math.PI / 2).translate(0, 0.9, -2.08), CHROME);
  for (const x of [-0.4, 0.4]) s.box([x, 0.935, 1.35], [0.014, 0.012, 0.95], BLACK, 0.154);
  s.box([0, 1.012, -1.42], [1.4, 0.012, 0.014], BLACK);
  s.tube([-0.5, 0.29, -1.9], [-0.5, 0.29, -2.2], 0.04, 0.045, CHROME);
  s.tube([0.3, HIGH + 0.06, -0.8], [0.3, HIGH + 0.42, -1.05], 0.012, 0.006, BLACK);
  s.box([0, HIGH - 0.015, -1.02], [0.36, 0.03, 0.05], 0xc01f26);
}

/**
 * Add seats, a steering wheel and the driver.
 * @param {Shape} s
 * @returns {void}
 */
function addCabin(s) {
  s.box([0, 0.96, -0.2], [1.5, 0.04, 2.1], BLACK); s.box([0, 1.02, 0.62], [1.42, 0.1, 0.3], PLASTIC);
  for (const x of [-0.38, 0.38]) { s.box([x, 1.13, -0.42], [0.44, 0.34, 0.12], 0x4a3a34, -0.15); s.box([x, 1.34, -0.46], [0.22, 0.1, 0.08], 0x4a3a34, -0.15); }
  s.box([0, 1.08, -1.02], [1.24, 0.24, 0.12], 0x4a3a34, -0.2);
  s.add(new THREE.TorusGeometry(0.15, 0.018, 6, 18).rotateX(-0.45).translate(0.38, 1.1, 0.36), BLACK);
  s.ball([0.38, 1.08, -0.22], [0.2, 0.2, 0.13], 0x35598a); s.ball([0.38, 1.31, -0.18], [0.095, 0.115, 0.105], 0xe0a884); s.ball([0.38, 1.36, -0.2], [0.105, 0.08, 0.115], 0x3a2a1e);
  for (const x of [0.22, 0.54]) s.tube([x, 1.12, -0.18], [0.38 + (x - 0.38) * 0.8, 1.12, 0.3], 0.045, 0.035, 0x35598a);
}

/**
 * Add a wheel around the origin; its axle is the x axis.
 * @param {Shape} s
 * @param {Point} at
 * @param {boolean} rough
 * @returns {void}
 */
function addWheel(s, at, rough) {
  const out = Math.sign(at[0]) || 1;
  /** @type {(g:THREE.BufferGeometry,color:number)=>void} Add a part in place. */
  const put = (g, color) => s.add(g.translate(...at), color);
  put(new THREE.CylinderGeometry(0.36, 0.36, 0.24, rough ? 10 : 28).rotateZ(Math.PI / 2), TYRE);
  put(new THREE.CylinderGeometry(0.23, 0.23, 0.25, rough ? 8 : 24).rotateZ(Math.PI / 2), rough ? RIM : 0x3a3d40);
  if (rough) return;
  put(new THREE.TorusGeometry(0.235, 0.02, 6, 28).rotateY(Math.PI / 2).translate(0.125 * out, 0, 0), RIM);
  for (let k = 0; k < 5; k++) put(new THREE.BoxGeometry(0.03, 0.2, 0.06).translate(0.128 * out, 0.12, 0).rotateX(k * Math.PI * 0.4), RIM);
  put(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 12).rotateZ(Math.PI / 2).translate(0.125 * out, 0, 0), CHROME);
}

/**
 * Return a texture with one line of text.
 * @param {string} text
 * @param {string} ink
 * @param {string} paper background, or an empty string for a clear one
 * @param {number} width in pixels
 * @returns {THREE.CanvasTexture}
 */
function lettering(text, ink, paper, width) {
  const c = document.createElement('canvas'); c.width = width; c.height = 64;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  if (paper) { g.fillStyle = paper; g.fillRect(0, 0, width, 64); g.strokeStyle = '#222'; g.lineWidth = 4; g.strokeRect(3, 3, width - 6, 58); g.fillStyle = '#1d4fa3'; g.fillRect(5, 5, 26, 54); }
  g.fillStyle = ink; g.font = '900 50px "Arial Narrow",Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, width / 2 + (paper ? 12 : 0), 35, width - 44);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Painted parts of the player's car shine in the sun. */
const gloss = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x6a6258 });
/** Geometries of the traffic by colour. @type {Map<number, THREE.BufferGeometry>} */
const stock = new Map();
/** @type {THREE.MeshLambertMaterial|null} */
let badge = null;

/**
 * Build a car of the traffic or of the police, facing +z. It is drawn as one mesh.
 * @param {number} color
 * @param {boolean} police
 * @param {number} stripe colour of the police stripe
 * @returns {THREE.Group}
 */
export function buildCar(color, police, stripe) {
  const g = new THREE.Group(), key = police ? stripe + 0x1000000 : color;
  let geo = stock.get(key);
  if (!geo) {
    const s = new Shape(true);
    addBody(s, color, true); s.add(windows(), GLASS); addTrim(s, color, true);
    for (const x of [-0.78, 0.78]) for (const z of [-1.3, 1.3]) addWheel(s, [x, 0.36, z], true);
    s.box([0, 0.55, -2.14], [0.52, 0.12, 0.03], 0xf2f2ee); s.box([0, 0.5, 2.14], [0.52, 0.12, 0.03], 0xf2f2ee);
    if (police) { for (const side of [-1, 1]) s.box([0.895 * side, 0.72, 0], [0.02, 0.2, 4], stripe); s.box([0, 0.9, 1.45], [1.5, 0.02, 0.35], stripe, 0.154); s.box([0, 1.55, -0.3], [1.16, 0.06, 0.3], BLACK); }
    geo = s.build(); stock.set(key, geo);
  }
  const body = new THREE.Mesh(geo, material); body.castShadow = true; g.add(body);
  if (!police) return g;
  badge ??= new THREE.MeshLambertMaterial({ map: lettering('POLÍCIA', '#ffffff', '', 256), transparent: true });
  for (const side of [-1, 1]) {
    const text = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.27).rotateY(side * Math.PI / 2).translate(0.91 * side, 0.72, 0), badge); g.add(text);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.26).translate(0.32 * side, 1.64, -0.3), new THREE.MeshBasicMaterial({ color: 0x2457ff })); lamp.name = side < 0 ? 'l' : 'r'; g.add(lamp);
  }
  return g;
}

/** @typedef {{wheels:THREE.Mesh[],brake:THREE.MeshBasicMaterial,reverse:THREE.MeshBasicMaterial,speed:number,held:number}} Rig */

/**
 * Build the player's car in full detail, facing +z.
 * @param {number} color
 * @param {string} plate
 * @returns {THREE.Group}
 */
export function buildHero(color, plate) {
  const g = new THREE.Group(), body = new Shape(), parts = new Shape();
  addBody(body, color, false); addTrim(parts, color, false); addCabin(parts);
  /** @type {(geo:THREE.BufferGeometry,m:THREE.Material,shadow?:boolean)=>THREE.Mesh} Add one mesh to the car. */
  const put = (geo, m, shadow = false) => { const mesh = new THREE.Mesh(geo, m); mesh.castShadow = shadow; g.add(mesh); return mesh; };
  put(body.build(), gloss, true); put(parts.build(), material, true);
  put(windows(), new THREE.MeshPhongMaterial({ color: 0x4b6272, transparent: true, opacity: 0.5, shininess: 120, specular: 0xbfb6a6, depthWrite: false }), true);
  const wheels = [];
  for (const z of [1.3, -1.3]) for (const x of [-0.78, 0.78]) {
    const s = new Shape(); addWheel(s, [Math.sign(x) * 1e-6, 0, 0], false);
    const w = put(s.build(), material, true); w.position.set(x, 0.36, z); w.rotation.order = 'YXZ'; wheels.push(w);
  }
  const brake = new THREE.MeshBasicMaterial({ color: 0x8c1016 }), reverse = new THREE.MeshBasicMaterial({ color: 0x8d8a84 }), lamps = new THREE.MeshBasicMaterial({ color: 0xfff6da });
  for (const x of [-0.7, 0.7]) { put(new THREE.BoxGeometry(0.28, 0.1, 0.03).translate(x, 0.835, -2.125), brake); put(new THREE.BoxGeometry(0.1, 0.045, 0.03).translate(x * 0.86, 0.725, -2.13), reverse); put(new THREE.BoxGeometry(0.26, 0.1, 0.03).translate(x * 0.94, 0.68, 2.12), lamps); }
  const sign = new THREE.MeshLambertMaterial({ map: lettering(plate, '#111111', '#f7f7f2', 320) });
  put(new THREE.PlaneGeometry(0.56, 0.12).rotateY(Math.PI).translate(0, 0.62, -2.13), sign); put(new THREE.PlaneGeometry(0.56, 0.12).translate(0, 0.45, 2.16), sign);
  g.userData.rig = /** @type {Rig} */ ({ wheels, brake, reverse, speed: 0, held: 0 });
  return g;
}

/**
 * Turn the wheels of the player's car and switch its brake and reversing lights.
 * @param {THREE.Group} g
 * @param {number} speed in m/s
 * @param {number} steer from -1 to 1, positive to the left
 * @param {number} dt
 * @returns {void}
 */
export function moveHero(g, speed, steer, dt) {
  const rig = /** @type {Rig} */ (g.userData.rig);
  if (dt <= 0) return;
  rig.held = (Math.abs(rig.speed) - Math.abs(speed)) / dt > 4 ? 0.25 : Math.max(0, rig.held - dt);
  rig.speed = speed;
  rig.brake.color.set(rig.held > 0 ? 0xff2a2a : 0x8c1016); rig.reverse.color.set(speed < -0.2 ? 0xffffff : 0x8d8a84);
  rig.wheels.forEach((w, i) => { w.rotation.x = (w.rotation.x + speed * dt / 0.36) % (Math.PI * 2); if (i < 2) w.rotation.y = Math.max(-0.55, Math.min(0.55, steer * 0.5)); });
}

/**
 * Return the geometry shared by all parked cars. Its paint is white, so that every car can be tinted.
 * @returns {THREE.BufferGeometry}
 */
export function parkedCar() {
  const s = new Shape(true), paint = 0xffffff;
  s.add(taper([0.86, 0.3, -2.02, 2.02], [0.88, 0.72, -2.08, 2.06]), paint); s.add(taper([0.88, 0.72, -2.08, 2.06], [0.8, 0.98, -1.98, 1.1]), paint);
  s.add(windows(), GLASS); s.add(taper([ROOF + 0.03, HIGH - 0.02, CABIN.roofBack - 0.04, CABIN.roofFront + 0.04], [ROOF - 0.05, HIGH + 0.06, CABIN.roofBack + 0.06, CABIN.roofFront - 0.08]), paint);
  for (const x of [-0.8, 0.8]) for (const z of [-1.3, 1.3]) { s.add(new THREE.CylinderGeometry(0.35, 0.35, 0.22, 8).rotateZ(Math.PI / 2).translate(x, 0.35, z), TYRE); s.add(new THREE.CircleGeometry(0.2, 6).rotateY(Math.sign(x) * Math.PI / 2).translate(x + Math.sign(x) * 0.115, 0.35, z), RIM); }
  /** @type {(x:number,y:number,z:number,w:number,h:number,color:number)=>void} Add a flat panel to the front or the back. */
  const panel = (x, y, z, w, h, color) => s.add(new THREE.PlaneGeometry(w, h).rotateY(z < 0 ? Math.PI : 0).translate(x, y, z), color);
  for (const x of [-0.64, 0.64]) { panel(x, 0.62, 2.07, 0.34, 0.15, 0xfff3d0); panel(x, 0.64, -2.09, 0.3, 0.16, 0xb3151c); }
  panel(0, 0.44, 2.06, 0.5, 0.12, 0xf2f2ee); panel(0, 0.44, -2.08, 0.5, 0.12, 0xf2f2ee); panel(0, 0.62, 2.07, 0.7, 0.1, BLACK);
  return s.build();
}

/**
 * Return the material of parked cars: the colour of each car tints only its white paint, not the lights, glass and wheels.
 * @returns {THREE.MeshLambertMaterial}
 */
export function parkedMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = shader => { shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', 'vColor = color;\n#ifdef USE_INSTANCING_COLOR\nif (min(color.r, min(color.g, color.b)) > 0.999) vColor *= instanceColor;\n#endif'); };
  return m;
}
