import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.179.1/build/three.module.min.js';
import { Shape, material, bake } from './shape.js';

/** @typedef {import('./shape.js').Point} Point */
/** @typedef {'short'|'long'|'tail'|'cap'|'beanie'|'hat'|'scarf'|'hardhat'|'phones'} Hair */
/** @typedef {{tops:number[],legs:number,shoes:number,skin:number,hair:number,head:Hair,cover?:number,skirt?:number,coat?:boolean,beard?:boolean,tie?:number,pack?:number,box?:number,neck?:number,vest?:boolean,hold?:'cane'|'bag'|'purse'}} Look */
/** @typedef {{legs:THREE.Mesh[],shins:THREE.Mesh[],arms:THREE.Mesh[],wheels:THREE.Mesh[],phase:number,fear:number,lean:number,close:THREE.BufferGeometry,far:THREE.BufferGeometry}} Rig */

/** Body measures in metres. */
const HIP_X = 0.09, HIP_Y = 0.93, THIGH = 0.44, SHIN = 0.42, SHOULDER_X = 0.215, SHOULDER_Y = 1.4;
/** People are drawn slightly larger than life. */
const SCALE = 1.1;
/** How far a leg swings in radians, and how much the walk advances per metre. */
const SWING = 0.48, PACE = Math.PI / (2 * (THIGH + SHIN) * Math.sin(SWING) * SCALE);
/** Scooter wheel radius, distance of the axles from the middle, and deck height. */
const WHEEL = 0.11, AXLE = 0.46, DECK = 0.17;
const BLACK = 0x1b1b1d, STEEL = 0xb9bec4, WHITE = 0xf4f4f0;

/** Pedestrians; every look comes in the colours listed in `tops`. @type {Look[]} */
const WALKERS = [
  { tops: [0x2f6fa8, 0x4f9d69], legs: 0x2b3a5c, shoes: 0x6b4a32, skin: 0xe8b58f, hair: 0x4a3020, head: 'short', beard: true },
  { tops: [0xd9483b, 0x7a4f8f], legs: 0xe8b58f, shoes: 0x9b2335, skin: 0xe8b58f, hair: 0x6b3a1e, head: 'long', skirt: 0xd9483b, hold: 'purse' },
  { tops: [0xf2c14e, 0x3fb8af], legs: 0x3a3d45, shoes: WHITE, skin: 0xf0c4a2, hair: 0x2a1d14, head: 'cap', cover: 0xd9281e, pack: 0x39424f },
  { tops: [0x6d6251, 0x4b5a4a], legs: 0x4a4641, shoes: 0x2a211b, skin: 0xe3b394, hair: 0xd8d4cc, head: 'hat', cover: 0x4a4036, coat: true, beard: true, hold: 'cane' },
  { tops: [0xc9a57a, 0x9b2335], legs: 0x23252d, shoes: 0x23252d, skin: 0xf0c4a2, hair: 0xe0b45a, head: 'tail', coat: true, hold: 'purse' },
  { tops: [0x2c2c30, 0x5b6470], legs: 0x35507a, shoes: WHITE, skin: 0xd9a077, hair: 0x2a1d14, head: 'beanie', cover: 0xd9281e, neck: 0xd9281e },
  { tops: [0x2b3345, 0x4a4d55], legs: 0x2b3345, shoes: BLACK, skin: 0xe8b58f, hair: 0x2a1d14, head: 'short', tie: 0xc22a2a, hold: 'bag' },
  { tops: [0xff7a1a, 0xc6f02c], legs: 0x2f4468, shoes: 0x6b4a32, skin: 0xc98f68, hair: 0x2a1d14, head: 'hardhat', cover: 0xffd21f, vest: true, beard: true },
  { tops: [0x8a6fa8, 0x4f8f8a], legs: 0xc9a58c, shoes: 0x3a2c26, skin: 0xe3b394, hair: 0xd8d4cc, head: 'scarf', cover: 0xb8324a, skirt: 0x4a4e63, hold: 'bag' },
];
/** Scooter riders; the last one takes a passenger. @type {Look[]} */
const RIDERS = [
  { tops: [0x7b3fe4], legs: 0x2b2f3a, shoes: WHITE, skin: 0xf0c4a2, hair: 0x6b3a1e, head: 'phones', cover: 0xd7ff2e },
  { tops: [0x39424f], legs: 0x39424f, shoes: 0x6b4a32, skin: 0xe8b58f, hair: 0x2a1d14, head: 'short', tie: 0xffd21f },
  { tops: [0x18a999], legs: 0x23252d, shoes: BLACK, skin: 0xd9a077, hair: 0x2a1d14, head: 'cap', cover: 0x18a999, box: 0x18a999 },
  { tops: [0xff5fa2], legs: 0x35507a, shoes: WHITE, skin: 0xf0c4a2, hair: 0xe0b45a, head: 'tail' },
];
/** @type {Look} */
const PASSENGER = { tops: [0xf2c14e], legs: 0x2b2f3a, shoes: 0xd9281e, skin: 0xe8b58f, hair: 0x4a3020, head: 'beanie', cover: 0x2f6fa8 };

/** @typedef {{body:THREE.BufferGeometry,leg:THREE.BufferGeometry,shin:THREE.BufferGeometry,arms:THREE.BufferGeometry[],far?:THREE.BufferGeometry}} WalkerParts */
/** Finished pedestrian geometry by look and colour. @type {Map<string, WalkerParts>} */
const walkers = new Map();
/** Finished scooter geometry by look. @type {Map<number, {body:THREE.BufferGeometry,wheel:THREE.BufferGeometry,far?:THREE.BufferGeometry}>} */
const scooters = new Map();

/**
 * Build a head with a face, hair and headwear.
 * @param {Shape} s
 * @param {Look} look
 * @param {number} y height of the middle of the head
 * @param {number} z
 * @returns {void}
 */
function addHead(s, look, y, z) {
  const cover = look.cover ?? look.hair;
  s.tube([0, y - 0.24, z - 0.02], [0, y - 0.06, z - 0.005], 0.058, 0.052, look.skin);
  s.ball([0, y, z], [0.105, 0.135, 0.118], look.skin); s.ball([0, y - 0.015, z + 0.12], [0.018, 0.026, 0.024], look.skin);
  for (const x of [-1, 1]) {
    s.ball([x * 0.104, y - 0.01, z], [0.016, 0.032, 0.022], look.skin);
    s.ball([x * 0.042, y + 0.02, z + 0.104], [0.018, 0.02, 0.012], 0xffffff); s.ball([x * 0.042, y + 0.02, z + 0.114], [0.009, 0.011, 0.007], BLACK);
    s.box([x * 0.042, y + 0.055, z + 0.108], [0.045, 0.01, 0.014], look.hair);
  }
  if (look.beard) s.ball([0, y - 0.075, z + 0.045], [0.082, 0.07, 0.08], look.hair);
  s.box([0, y - 0.065, z + 0.117], [0.05, 0.012, 0.022], 0x9c4a3c);
  const covered = look.cover !== undefined && look.head !== 'phones';
  s.ball([0, y + (covered ? 0 : 0.02), z - 0.014], covered ? [0.112, 0.125, 0.12] : [0.122, 0.145, 0.134], look.hair, covered ? -0.75 : -0.5, 0.52);
  if (look.head === 'long') { s.ball([0, y - 0.07, z - 0.07], [0.12, 0.2, 0.075], look.hair); }
  if (look.head === 'tail') { s.ball([0, y + 0.05, z - 0.145], [0.035, 0.035, 0.035], cover); s.ball([0, y - 0.05, z - 0.175], [0.038, 0.12, 0.04], look.hair, 0.2); }
  if (look.head === 'cap') { s.ball([0, y + 0.035, z], [0.122, 0.12, 0.13], cover, -0.05, 0.5); s.ball([0, y + 0.045, z + 0.15], [0.085, 0.012, 0.09], cover, 0.12); }
  if (look.head === 'beanie') { s.ball([0, y + 0.03, z - 0.005], [0.122, 0.145, 0.13], cover, -0.12, 0.52); s.ball([0, y + 0.185, z - 0.02], [0.038, 0.038, 0.038], WHITE); }
  if (look.head === 'hat') { s.tube([0, y + 0.06, z], [0, y + 0.075, z], 0.19, 0.19, cover); s.tube([0, y + 0.07, z], [0, y + 0.175, z], 0.122, 0.105, cover); s.tube([0, y + 0.075, z], [0, y + 0.1, z], 0.125, 0.122, BLACK); }
  if (look.head === 'hardhat') { s.ball([0, y + 0.04, z], [0.135, 0.135, 0.15], cover, 0, 0.5); s.ball([0, y + 0.045, z + 0.035], [0.14, 0.014, 0.17], cover); }
  if (look.head === 'scarf') { s.ball([0, y + 0.015, z - 0.025], [0.125, 0.15, 0.13], cover, -0.4, 0.62); s.ball([0, y - 0.125, z + 0.05], [0.05, 0.03, 0.04], cover); }
  if (look.head === 'phones') { s.add(new THREE.TorusGeometry(0.128, 0.013, 5, 12, Math.PI).translate(0, y + 0.015, z), cover); for (const x of [-0.12, 0.12]) s.ball([x, y - 0.005, z], [0.025, 0.045, 0.04], cover); }
}

/**
 * Build the trunk with clothes and luggage, without the limbs.
 * @param {Shape} s
 * @param {Look} look
 * @param {number} top colour of the upper garment
 * @param {number} y how much higher than on the ground the person stands
 * @param {number} z
 * @returns {void}
 */
function addTrunk(s, look, top, y, z) {
  /** @type {(from:number,to:number,ra:number,rb:number,c:number,flat?:number)=>void} Append an oval section between two heights. */
  const oval = (from, to, ra, rb, c, flat = 0.66) => s.add(new THREE.CylinderGeometry(rb, ra, to - from, s.rough ? 6 : 16).scale(1, 1, flat).translate(0, (from + to) / 2 + y, z), c);
  s.ball([0, 0.95 + y, z], [0.158, 0.12, 0.108], look.skirt ?? look.legs);
  oval(0.94, 1.36, 0.158, 0.183, top); s.ball([0, 1.36 + y, z], [0.215, 0.105, 0.123], top);
  oval(0.925, 0.965, 0.165, 0.163, look.coat || look.skirt ? top : BLACK);
  if (look.skirt !== undefined) oval(0.52, 1, 0.26, 0.15, look.skirt === WALKERS[1].skirt ? top : look.skirt, 0.95);
  if (look.coat) { oval(0.7, 1.04, 0.235, 0.155, top, 0.9); for (const h of [0.82, 0.95, 1.12, 1.26]) s.ball([0, h + y, z + (h < 1 ? 0.2115 - (h - 0.7) * 0.212 : 0.117)], [0.014, 0.014, 0.01], BLACK); }
  if (look.tie !== undefined) {
    s.box([0, 1.33 + y, z + 0.085], [0.1, 0.22, 0.09], WHITE); s.box([0, 1.31 + y, z + 0.133], [0.032, 0.22, 0.012], look.tie);
  }
  if (look.vest) for (const h of [1.06, 1.2]) oval(h, h + 0.035, 0.178, 0.18, 0xe8ecef);
  if (look.neck !== undefined) { s.ball([0, 1.475 + y, z], [0.092, 0.042, 0.092], look.neck); s.box([0.06, 1.34 + y, z + 0.125], [0.065, 0.26, 0.03], look.neck); s.box([0.06, 1.28 + y, z + 0.128], [0.067, 0.05, 0.03], WHITE); }
  if (look.pack !== undefined) { s.ball([0, 1.22 + y, z - 0.19], [0.14, 0.2, 0.1], look.pack); s.ball([0, 1.15 + y, z - 0.27], [0.095, 0.09, 0.045], top); for (const x of [-0.1, 0.1]) s.box([x, 1.28 + y, z + 0.09], [0.03, 0.27, 0.05], look.pack); }
  if (look.box !== undefined) { s.box([0, 1.26 + y, z - 0.33], [0.44, 0.46, 0.4], look.box); s.box([0, 1.26 + y, z - 0.533], [0.3, 0.1, 0.01], WHITE); s.box([0, 1.455 + y, z - 0.33], [0.45, 0.02, 0.41], BLACK); }
}

/**
 * Build one hanging arm with its origin in the shoulder.
 * @param {Look} look
 * @param {number} top
 * @param {number} side -1 or 1
 * @param {boolean} rough
 * @returns {THREE.BufferGeometry}
 */
function armFor(look, top, side, rough) {
  const s = new Shape(rough), bare = look.skirt !== undefined && look.head === 'long';
  /** @type {Point} */ const elbow = [side * 0.035, -0.27, -0.01];
  /** @type {Point} */ const hand = [side * 0.045, -0.51, 0.06];
  s.ball([0, 0, 0], [0.068, 0.068, 0.068], top); s.tube([0, 0, 0], bare ? [side * 0.017, -0.13, -0.005] : elbow, 0.066, 0.052, top);
  if (bare) s.tube([side * 0.017, -0.13, -0.005], elbow, 0.046, 0.042, look.skin);
  s.ball(elbow, [bare ? 0.042 : 0.052, 0.048, 0.05], bare ? look.skin : top); s.tube(elbow, hand, bare ? 0.041 : 0.05, bare ? 0.032 : 0.042, bare ? look.skin : top);
  s.ball([side * 0.045, -0.545, 0.068], [0.034, 0.052, 0.042], look.skin);
  if (side > 0 && look.hold === 'cane') { s.tube([0.05, -0.55, 0.11], [0.05, -1.36, 0.17], 0.013, 0.012, 0x7a4a26); s.tube([0.05, -0.55, 0.03], [0.05, -0.55, 0.13], 0.016, 0.016, 0x7a4a26); }
  if (side > 0 && look.hold === 'bag') { s.box([0.05, -0.75, 0.07], [0.09, 0.26, 0.34], look.tie !== undefined ? 0x6b4326 : WHITE); s.box([0.05, -0.605, 0.07], [0.025, 0.04, 0.12], BLACK); }
  if (side > 0 && look.hold === 'purse') { s.box([0.075, -0.68, 0.05], [0.09, 0.17, 0.24], 0x7a2f3a); s.tube([0.06, -0.55, 0.05], [0.075, -0.6, 0.12], 0.009, 0.009, 0xd9a72b); s.tube([0.06, -0.55, 0.05], [0.075, -0.6, -0.02], 0.009, 0.009, 0xd9a72b); }
  return s.build();
}

/**
 * Append a shoe under an ankle.
 * @param {Shape} s
 * @param {Point} ankle
 * @param {number} color
 * @returns {void}
 */
function addShoe(s, [x, y, z], color) { s.ball([x, y - 0.02, z + 0.05], [0.048, 0.045, 0.13], color); s.box([x, y - 0.057, z + 0.05], [0.082, 0.022, 0.23], color === WHITE ? 0xc9ccd0 : BLACK); }

/**
 * Build all the geometry of a pedestrian, or return it when it already exists.
 * @param {number} seed
 * @param {boolean} rough
 * @returns {WalkerParts}
 */
function walkerParts(seed, rough) {
  const look = WALKERS[seed % WALKERS.length], top = look.tops[Math.floor(seed / WALKERS.length) % look.tops.length], key = `${seed % WALKERS.length}-${top}-${rough}`;
  const ready = walkers.get(key);
  if (ready) return ready;
  const body = new Shape(rough), leg = new Shape(rough), shin = new Shape(rough), bare = look.skirt !== undefined;
  addTrunk(body, look, top, 0, 0); addHead(body, look, 1.66, 0.02);
  leg.tube([0, 0, 0], [0, -THIGH, 0], bare ? 0.075 : 0.085, bare ? 0.052 : 0.064, look.legs); leg.ball([0, -THIGH, 0], [bare ? 0.052 : 0.063, 0.06, 0.062], look.legs);
  shin.tube([0, 0, 0], [0, -SHIN + 0.03, 0], bare ? 0.05 : 0.062, bare ? 0.034 : 0.055, look.legs); if (bare) shin.ball([0, -0.13, -0.015], [0.05, 0.11, 0.05], look.legs);
  addShoe(shin, [0, -SHIN, 0], look.shoes);
  const parts = { body: body.build(), leg: leg.build(), shin: shin.build(), arms: [-1, 1].map(side => armFor(look, top, side, rough)) };
  walkers.set(key, parts);
  return parts;
}

/**
 * Assemble a figure from its still body and moving parts.
 * @param {THREE.BufferGeometry} body
 * @returns {{mesh:THREE.Mesh,rig:Rig,part:(g:THREE.BufferGeometry,x:number,y:number,z:number)=>THREE.Mesh}}
 */
function assemble(body) {
  const mesh = new THREE.Mesh(body, material);
  /** @type {Rig} */ const rig = { legs: [], shins: [], arms: [], wheels: [], phase: 0, fear: 0, lean: 0, close: body, far: body };
  mesh.castShadow = true; mesh.rotation.order = 'YXZ'; mesh.scale.setScalar(SCALE); mesh.userData.rig = rig;
  /** @type {(g:THREE.BufferGeometry,x:number,y:number,z:number)=>THREE.Mesh} Attach one moving part. */
  const part = (g, x, y, z) => { const m = new THREE.Mesh(g, material); m.position.set(x, y, z); m.castShadow = true; mesh.add(m); return m; };
  return { mesh, rig, part };
}

/**
 * Build one pedestrian facing +z, with its origin on the ground.
 * @param {number} seed picks the look
 * @param {boolean} rough build the simple version that is baked for the distance
 * @returns {THREE.Mesh}
 */
export function makePedestrian(seed, rough = false) {
  const parts = walkerParts(seed, rough), { mesh, rig, part } = assemble(parts.body);
  rig.legs = [-1, 1].map(side => part(parts.leg, side * HIP_X, HIP_Y, 0)); rig.shins = [-1, 1].map(side => part(parts.shin, side * HIP_X, 0, 0));
  rig.arms = [-1, 1].map((side, i) => part(parts.arms[i], side * SHOULDER_X, SHOULDER_Y, 0));
  rig.phase = 0.9; stride(mesh, 0, false, 0);
  if (!rough) { rig.far = parts.far ??= bake(makePedestrian(seed, true)); rig.phase = seed * 1.7; }
  return mesh;
}

/**
 * Move a pedestrian's arms and legs by the distance walked.
 * @param {THREE.Mesh} mesh
 * @param {number} distance metres
 * @param {boolean} scared throws the arms up
 * @param {number} dt
 * @returns {number} how much to move the figure vertically so that the standing foot touches the ground
 */
export function stride(mesh, distance, scared, dt) {
  /** @type {Rig} */ const rig = mesh.userData.rig;
  rig.phase = (rig.phase + distance * PACE) % (Math.PI * 2);
  rig.fear += ((scared ? 1 : 0) - rig.fear) * Math.min(1, dt * 9);
  let reach = 0;
  for (const i of [0, 1]) {
    const p = rig.phase + i * Math.PI, thigh = -Math.sin(p) * SWING, shin = thigh + 0.06 + Math.max(0, Math.cos(p)) * 0.85;
    rig.legs[i].rotation.x = thigh;
    rig.shins[i].position.y = HIP_Y - Math.cos(thigh) * THIGH; rig.shins[i].position.z = -Math.sin(thigh) * THIGH; rig.shins[i].rotation.x = shin;
    reach = Math.max(reach, Math.cos(thigh) * THIGH + Math.cos(shin) * SHIN);
    rig.arms[i].rotation.x = Math.sin(p) * 0.42 * (1 - rig.fear) + (Math.sin(p * 2) * 0.25 - 2.75) * rig.fear;
  }
  return (reach - THIGH - SHIN) * SCALE;
}

/**
 * Add a person standing on the scooter's deck.
 * @param {Shape} s
 * @param {Look} look
 * @param {number} z
 * @param {Point} grip where the right hand holds on; the left one mirrors it
 * @returns {void}
 */
function addStander(s, look, z, grip) {
  const top = look.tops[0], y = DECK - 0.04;
  addTrunk(s, look, top, y, z); addHead(s, look, 1.66 + y, z + 0.03);
  for (const side of [-1, 1]) {
    /** @type {Point} */ const hip = [side * HIP_X, HIP_Y + y, z];
    /** @type {Point} */ const ankle = [side * 0.055, DECK + 0.085, z + (side > 0 ? 0.07 : -0.13)];
    /** @type {Point} */ const knee = [side * 0.095, (hip[1] + ankle[1]) / 2 + 0.01, (hip[2] + ankle[2]) / 2 + 0.11];
    s.tube(hip, knee, 0.085, 0.064, look.legs); s.ball(knee, [0.064, 0.064, 0.064], look.legs); s.tube(knee, ankle, 0.062, 0.053, look.legs); addShoe(s, ankle, look.shoes);
    /** @type {Point} */ const shoulder = [side * SHOULDER_X, SHOULDER_Y + y, z];
    /** @type {Point} */ const hand = [side * grip[0], grip[1], grip[2]];
    /** @type {Point} */ const elbow = [side * 0.275, (shoulder[1] + hand[1]) / 2 - 0.07, (shoulder[2] + hand[2]) / 2 - 0.05];
    s.ball(shoulder, [0.068, 0.068, 0.068], top); s.tube(shoulder, elbow, 0.066, 0.052, top); s.ball(elbow, [0.052, 0.052, 0.052], top); s.tube(elbow, hand, 0.05, 0.042, top);
    s.ball(hand, [0.038, 0.042, 0.05], look.skin);
  }
}

/**
 * Build one electric scooter with its rider facing +z, with its origin on the road between the wheels.
 * @param {number} seed picks the look
 * @param {boolean} rough build the simple version that is baked for the distance
 * @returns {THREE.Mesh}
 */
export function makeScooter(seed, rough = false) {
  const index = seed % RIDERS.length, key = rough ? index + RIDERS.length : index;
  let parts = scooters.get(key);
  if (!parts) {
    const s = new Shape(rough), wheel = new Shape(rough), look = RIDERS[index], paint = [0x2b2f3a, STEEL, WHITE, 0x3fd07a][index], duo = index === RIDERS.length - 1;
    s.box([0, DECK - 0.03, -0.06], [0.17, 0.05, 0.64], paint); s.box([0, DECK, -0.06], [0.15, 0.012, 0.6], BLACK);
    s.tube([0, DECK - 0.03, 0.24], [0, 0.29, 0.4], 0.03, 0.03, paint); s.tube([0, 0.22, 0.43], [0, 1.13, 0.31], 0.026, 0.022, paint);
    s.tube([-0.24, 1.14, 0.31], [0.24, 1.14, 0.31], 0.016, 0.016, BLACK); s.box([0, 1.15, 0.32], [0.08, 0.03, 0.07], BLACK);
    for (const x of [-0.045, 0.045]) { s.tube([x, WHEEL, AXLE], [x, 0.25, 0.425], 0.013, 0.013, paint); s.tube([x, WHEEL, -AXLE], [x, DECK - 0.03, -0.34], 0.015, 0.015, paint); }
    s.box([0, 0.235, AXLE], [0.07, 0.015, 0.17], paint, 0.2); s.box([0, 0.235, -AXLE], [0.07, 0.015, 0.2], paint, -0.15);
    s.box([0, 0.23, -0.565], [0.05, 0.03, 0.02], 0xff2020); s.box([0, 1.04, 0.35], [0.05, 0.05, 0.04], 0xfff7d0);
    addStander(s, look, duo ? 0.05 : -0.05, [0.2, 1.15, 0.31]);
    if (duo) addStander(s, PASSENGER, -0.24, [0.17, 1.16, 0.06]);
    wheel.add(new THREE.TorusGeometry(WHEEL - 0.028, 0.028, 6, 16).rotateY(Math.PI / 2), BLACK);
    wheel.tube([-0.03, 0, 0], [0.03, 0, 0], 0.045, 0.045, STEEL);
    for (let i = 0; i < 3; i++) wheel.box([0, 0, 0], [0.02, 0.15, 0.018], STEEL, i * Math.PI / 3);
    parts = { body: s.build(), wheel: wheel.build() };
    scooters.set(key, parts);
  }
  const { mesh, rig, part } = assemble(parts.body), { wheel } = parts;
  rig.wheels = [AXLE, -AXLE].map(z => part(wheel, 0, WHEEL, z));
  if (!rough) rig.far = parts.far ??= bake(makeScooter(seed, true));
  return mesh;
}

/**
 * Turn a scooter's wheels by the distance ridden.
 * @param {THREE.Mesh} mesh
 * @param {number} distance metres
 * @returns {void}
 */
export function glide(mesh, distance) { for (const w of mesh.userData.rig.wheels) w.rotation.x = (w.rotation.x + distance / (WHEEL * SCALE)) % (Math.PI * 2); }
