import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.179.1/build/three.module.min.js';
import { Shape, material, bake } from './shape.js';

/** @typedef {import('./shape.js').Point} Point */
/** @typedef {{wheels:THREE.Mesh[],crank:THREE.Mesh,thighs:THREE.Mesh[],shins:THREE.Mesh[],roll:number,lean:number,close:THREE.BufferGeometry,far:THREE.BufferGeometry}} Rig */
/** @typedef {{body:THREE.BufferGeometry,wheel:THREE.BufferGeometry,crank:THREE.BufferGeometry,thigh:THREE.BufferGeometry,shin:THREE.BufferGeometry,far?:THREE.BufferGeometry}} Parts */

/** Bike measures in metres: wheel radius, axle distance from the middle, crank length, and height and offset of the crank axle. */
const WHEEL = 0.34, AXLE = 0.51, CRANK = 0.17, CRANK_Y = 0.29, CRANK_Z = -0.06;
/** Hip position and leg lengths. */
const HIP_X = 0.1, HIP_Y = 0.99, HIP_Z = -0.24, THIGH = 0.44, SHIN = 0.43;
/** The riders are drawn slightly larger than life, like the pedestrians. */
const SCALE = 1.12;
/** Wheel turns per crank turn. */
const GEAR = 2.6;
const BLACK = 0x1b1b1d, STEEL = 0xb9bec4, SHORTS = 0x20232b;
/** Outfits: jersey, jersey stripe, frame, helmet, skin, and whether the rider has a backpack. */
const KITS = [
  { top: 0xff2e7e, stripe: 0xffffff, frame: 0x22b8cf, helmet: 0xffffff, skin: 0xe8b58f, pack: false },
  { top: 0xffd21f, stripe: 0x1b1b1d, frame: 0xd9281e, helmet: 0x1b1b1d, skin: 0xd9a077, pack: false },
  { top: 0x18b56a, stripe: 0xffffff, frame: 0xf4f4f0, helmet: 0xff7a1a, skin: 0xf0c4a2, pack: true },
  { top: 0x1f6fe0, stripe: 0xffd21f, frame: 0xffd21f, helmet: 0x1f6fe0, skin: 0xe8b58f, pack: false },
  { top: 0xff6a13, stripe: 0x20232b, frame: 0x2b2f3a, helmet: 0xd7ff2e, skin: 0xc98f68, pack: true },
  { top: 0xf4f4f0, stripe: 0xd9281e, frame: 0x7b3fe4, helmet: 0xd9281e, skin: 0xf0c4a2, pack: false },
];
/** Finished geometry for each outfit, shared by all its riders. @type {Map<number, Parts>} */
const cache = new Map();

/**
 * Build the frame, handlebars and saddle.
 * @param {Shape} s
 * @param {number} color
 * @returns {void}
 */
function addFrame(s, color) {
  /** @type {Point} */ const crank = [0, CRANK_Y, CRANK_Z];
  /** @type {Point} */ const seat = [0, 0.77, -0.2];
  /** @type {Point} */ const headTop = [0, 0.84, 0.35];
  /** @type {Point} */ const headLow = [0, 0.69, 0.4];
  s.tube(crank, seat, 0.024, 0.022, color); s.tube(seat, headTop, 0.022, 0.024, color); s.tube(crank, headLow, 0.03, 0.03, color); s.tube(headLow, headTop, 0.03, 0.03, color);
  for (const x of [-0.055, 0.055]) {
    s.tube([x, WHEEL, -AXLE], [x * 0.6, CRANK_Y, CRANK_Z], 0.013, 0.016, color); s.tube([x, WHEEL, -AXLE], [x * 0.4, 0.75, -0.2], 0.012, 0.014, color);
    s.tube([x, WHEEL, AXLE], [x * 0.8, 0.7, 0.4], 0.013, 0.02, color);
  }
  s.box([0, 0.7, 0.4], [0.11, 0.035, 0.05], color);
  s.tube(seat, [0, 0.91, -0.245], 0.016, 0.016, STEEL);
  s.ball([0, 0.925, -0.29], [0.085, 0.03, 0.09], BLACK); s.ball([0, 0.925, -0.18], [0.035, 0.026, 0.13], BLACK);
  s.tube(headTop, [0, 0.93, 0.33], 0.018, 0.018, BLACK); s.tube([0, 0.92, 0.33], [0, 0.94, 0.45], 0.018, 0.018, BLACK);
  s.tube([-0.21, 0.94, 0.45], [0.21, 0.94, 0.45], 0.016, 0.016, BLACK);
  for (const x of [-0.21, 0.21]) {
    s.add(new THREE.TorusGeometry(0.075, 0.017, 6, 10, Math.PI).rotateZ(-Math.PI / 2).rotateY(-Math.PI / 2).translate(x, 0.865, 0.45), BLACK);
    s.tube([x, 0.94, 0.5], [x, 1.0, 0.55], 0.02, 0.016, BLACK);
  }
  s.box([0, 0.84, -0.27], [0.05, 0.06, 0.03], 0xff2020); s.box([0, 0.9, 0.49], [0.05, 0.05, 0.05], 0xfff7d0);
  s.tube([0.045, 0.4, 0.05], [0.0, 0.62, 0.21], 0.034, 0.034, 0xf4f4f0);
}

/**
 * Build the rider without the legs, leaning over the handlebars.
 * @param {Shape} s
 * @param {typeof KITS[number]} kit
 * @returns {void}
 */
function addRider(s, kit) {
  const lean = 0.74;
  s.ball([0, 1.01, -0.24], [0.165, 0.125, 0.15], SHORTS);
  s.ball([0, 1.2, -0.055], [0.165, 0.33, 0.12], kit.top, lean);
  s.ball([0, 1.36, 0.1], [0.2, 0.13, 0.125], kit.top, lean);
  s.add(new THREE.SphereGeometry(1, 16, 3, 0, Math.PI * 2, Math.PI * 0.46, Math.PI * 0.14).scale(0.171, 0.335, 0.126).rotateX(lean).translate(0, 1.2, -0.055), kit.stripe);
  for (const side of [-1, 1]) {
    /** @type {Point} */ const shoulder = [side * 0.18, 1.39, 0.13];
    /** @type {Point} */ const sleeve = [side * 0.225, 1.26, 0.2];
    /** @type {Point} */ const elbow = [side * 0.26, 1.14, 0.27];
    /** @type {Point} */ const hand = [side * 0.21, 1.0, 0.51];
    s.ball(shoulder, [0.078, 0.078, 0.078], kit.top); s.tube(shoulder, sleeve, 0.07, 0.058, kit.top);
    s.tube(sleeve, elbow, 0.047, 0.042, kit.skin); s.ball(elbow, [0.043, 0.043, 0.043], kit.skin); s.tube(elbow, hand, 0.042, 0.032, kit.skin);
    s.ball(hand, [0.04, 0.042, 0.055], BLACK);
  }
  s.tube([0, 1.42, 0.14], [0, 1.56, 0.24], 0.06, 0.055, kit.skin);
  s.ball([0, 1.62, 0.28], [0.103, 0.13, 0.118], kit.skin); s.ball([0, 1.6, 0.4], [0.02, 0.026, 0.025], kit.skin);
  s.box([0, 1.64, 0.38], [0.175, 0.045, 0.05], BLACK); s.box([0, 1.545, 0.383], [0.06, 0.014, 0.02], 0x9c4a3c);
  s.ball([0, 1.665, 0.26], [0.13, 0.125, 0.175], kit.helmet, -0.08, 0.52);
  s.ball([0, 1.662, 0.26], [0.128, 0.022, 0.173], BLACK, -0.08);
  for (const x of [-0.06, 0, 0.06]) s.ball([x, 1.7, 0.26], [0.014, 0.1 - Math.abs(x) * 0.22, 0.15], kit.helmet === BLACK ? 0x6b7078 : SHORTS, -0.08);
  for (const x of [-0.1, 0.1]) s.tube([x, 1.66, 0.28], [x * 0.3, 1.5, 0.3], 0.008, 0.008, BLACK);
  if (kit.pack) { s.ball([0, 1.33, -0.115], [0.135, 0.21, 0.1], 0x39424f, lean); s.ball([0, 1.29, -0.185], [0.09, 0.09, 0.06], kit.stripe, lean); }
}

/**
 * Build all the geometry of one outfit, or return it when it already exists.
 * @param {number} index
 * @param {boolean} rough
 * @returns {Parts}
 */
function partsFor(index, rough) {
  const key = rough ? index + KITS.length : index, ready = cache.get(key);
  if (ready) return ready;
  const kit = KITS[index], body = new Shape(rough), wheel = new Shape(rough), crank = new Shape(rough), thigh = new Shape(rough), shin = new Shape(rough);
  addFrame(body, kit.frame); addRider(body, kit);
  wheel.add(new THREE.TorusGeometry(WHEEL - 0.024, 0.024, rough ? 3 : 6, rough ? 12 : 26).rotateY(Math.PI / 2), BLACK);
  if (!rough) wheel.add(new THREE.TorusGeometry(WHEEL - 0.055, 0.014, 4, 26).rotateY(Math.PI / 2), STEEL);
  wheel.tube([-0.05, 0, 0], [0.05, 0, 0], 0.024, 0.024, STEEL);
  for (let i = 0; i < (rough ? 0 : 6); i++) wheel.box([0, 0, 0], [0.008, (WHEEL - 0.055) * 2, 0.008], STEEL, i * Math.PI / 6);
  wheel.box([0, 0.19, 0], [0.02, 0.07, 0.03], 0xff9a1a);
  crank.add(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 16).rotateZ(Math.PI / 2).translate(0.05, 0, 0), STEEL);
  crank.tube([-0.07, 0, 0], [0.07, 0, 0], 0.022, 0.022, BLACK);
  for (const side of [-1, 1]) { crank.tube([side * 0.068, 0, 0], [side * 0.068, side * CRANK, 0], 0.016, 0.013, BLACK); crank.box([side * 0.11, side * CRANK, 0], [0.085, 0.025, 0.06], BLACK); }
  thigh.ball([0, 0, 0], [0.088, 0.088, 0.088], SHORTS); thigh.tube([0, 0, 0], [0, -0.29, 0], 0.088, 0.068, SHORTS);
  thigh.tube([0, -0.28, 0], [0, -THIGH, 0], 0.063, 0.052, kit.skin); thigh.ball([0, -THIGH, 0], [0.054, 0.056, 0.057], kit.skin);
  shin.tube([0, 0, 0], [0, -0.3, 0], 0.05, 0.038, kit.skin); shin.ball([0, -0.13, -0.018], [0.05, 0.11, 0.052], kit.skin);
  shin.tube([0, -0.27, 0], [0, -SHIN, 0], 0.042, 0.036, 0xf4f4f0);
  shin.ball([0, -SHIN - 0.02, 0.05], [0.045, 0.042, 0.135], kit.stripe === 0xffffff ? kit.top : kit.stripe, -0.4);
  const parts = { body: body.build(), wheel: wheel.build(), crank: crank.build(), thigh: thigh.build(), shin: shin.build() };
  cache.set(key, parts);
  return parts;
}

/**
 * Build one cyclist facing +z, with its origin on the road between the wheels.
 * @param {number} seed picks the outfit and the starting pedal position
 * @param {boolean} rough build the simple version that is baked for the distance
 * @returns {THREE.Mesh}
 */
export function makeCyclist(seed, rough = false) {
  const parts = partsFor(seed % KITS.length, rough), mesh = new THREE.Mesh(parts.body, material);
  /** @type {(g:THREE.BufferGeometry,x:number,y:number,z:number)=>THREE.Mesh} Attach one moving part. */
  const part = (g, x, y, z) => { const m = new THREE.Mesh(g, material); m.position.set(x, y, z); m.castShadow = true; mesh.add(m); return m; };
  mesh.userData.rig = /** @type {Rig} */ ({
    wheels: [part(parts.wheel, 0, WHEEL, AXLE), part(parts.wheel, 0, WHEEL, -AXLE)], crank: part(parts.crank, 0, CRANK_Y, CRANK_Z),
    thighs: [-1, 1].map(side => part(parts.thigh, side * HIP_X, HIP_Y, HIP_Z)), shins: [-1, 1].map(side => part(parts.shin, side * HIP_X, 0, 0)), roll: seed * 1.7, lean: 0, close: parts.body, far: parts.body,
  });
  mesh.castShadow = true; mesh.rotation.order = 'YXZ'; mesh.scale.setScalar(SCALE);
  roll(mesh, 0);
  if (!rough) mesh.userData.rig.far = parts.far ??= bake(makeCyclist(seed, true));
  return mesh;
}

/**
 * Turn the wheels by the distance ridden, and the cranks and legs with them.
 * @param {THREE.Mesh} mesh
 * @param {number} distance metres
 * @param {boolean} pedalling false leaves the cranks and legs still
 * @returns {void}
 */
export function roll(mesh, distance, pedalling = true) {
  /** @type {Rig} */ const rig = mesh.userData.rig;
  const turn = distance / (WHEEL * SCALE);
  for (const w of rig.wheels) w.rotation.x = (w.rotation.x + turn) % (Math.PI * 2);
  if (!pedalling) return;
  rig.roll = (rig.roll + turn / GEAR) % (Math.PI * 2);
  rig.crank.rotation.x = rig.roll;
  for (const i of [0, 1]) {
    const angle = rig.roll + (i ? 0 : Math.PI);
    const y = CRANK_Y + Math.cos(angle) * CRANK + 0.09 - HIP_Y, z = CRANK_Z + Math.sin(angle) * CRANK - 0.08 - HIP_Z;
    const reach = Math.min(Math.hypot(y, z), THIGH + SHIN - 0.002);
    const thigh = Math.atan2(-z, -y) - Math.acos((THIGH ** 2 + reach ** 2 - SHIN ** 2) / (2 * THIGH * reach));
    const kneeY = -Math.cos(thigh) * THIGH, kneeZ = -Math.sin(thigh) * THIGH;
    rig.thighs[i].rotation.x = thigh;
    rig.shins[i].position.set(rig.shins[i].position.x, HIP_Y + kneeY, HIP_Z + kneeZ);
    rig.shins[i].rotation.x = Math.atan2(kneeZ - z, kneeY - y);
  }
}

/**
 * Ease the rider's sideways lean towards the current turn.
 * @param {THREE.Mesh} mesh
 * @param {number} bend remaining turn in radians, positive to the rider's left
 * @param {number} dt
 * @returns {number} roll angle for the mesh
 */
export function leanInto(mesh, bend, dt) {
  /** @type {Rig} */ const rig = mesh.userData.rig;
  rig.lean += (-Math.max(-0.35, Math.min(0.35, bend * 0.8)) - rig.lean) * Math.min(1, dt * 6);
  return rig.lean;
}
