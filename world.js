import { parkedCar, parkedMaterial } from './car.js';
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.179.1/build/three.module.min.js';
import { facadeMaterial, rowSpan } from './facades.js';

/** @typedef {{x:number,z:number,y:number,next:number[],prev:number[],street:string,width:number,walk:boolean}} RoadNode */
/** @typedef {{ax:number,az:number,bx:number,bz:number,ya:number,yb:number,w:number,name:string,bridge:boolean,drive:boolean}} Segment */
/** @typedef {{ax:number,az:number,bx:number,bz:number,len:number,ux:number,uz:number}} Wall */
/** @typedef {{x:number,z:number,ux:number,uz:number,l:number,s:number}} OrientedBox */

const CHUNK = 320;
/** Wall colours by neighbourhood. */
const PAINT = {
  square: [0xf6d77a, 0xf2a9a0, 0xa9d3b5, 0xf7e7c0, 0xb7cfe6, 0xeeb277, 0xe7c3d3, 0xcfe08f],
  old: [0xf1dfb8, 0xe9c9a0, 0xf4ecd9, 0xdfb58e, 0xf0d28c, 0xe3b7a0, 0xc9d3c4, 0xd9b8a8],
  village: [0xfaf3e3, 0xf3e0a8, 0xcfe0b4, 0xf0c79a, 0xe9b3a0, 0xd8e4ea, 0xf6efe0],
  homes: [0xf6e3b0, 0xf3c98b, 0xe8a98a, 0xfaf3e3, 0xcfe0b4, 0xf1d9d0, 0xe9d36f, 0xd3d0c9, 0xffffff, 0xbfcfd8],
  bright: [0xf7c15c, 0xf08a5d, 0x9ccc7a, 0x7fbbd8, 0xf4efe2, 0xe57f7f, 0xf2dd6e, 0xb79fd1],
  estate: [0xe9e3d3, 0xd9d9d4, 0xf0c79a, 0xbcd0a8, 0xf2d98b, 0xaec6d6, 0xe8b0a0],
  work: [0xe9dfc4, 0xf0ece0, 0xc6d4dc, 0xe6c9a0, 0xc5d3bd, 0xe3b9a4, 0xf0d994],
};
const HOUSES = new Set(['house', 'detached', 'semidetached_house', 'cabin', 'allotment_house', 'terrace']);
const TILES = [0xa9472f, 0x96402d, 0xb85a3a, 0x7d3b2e, 0xc06a44, 0x8c4a34];
const DARK_TILES = [0x4a4d52, 0x5a4a42, 0x3f474f, 0x6b6e70, 0x4f5f4a];
const CAR_PAINTS = [0xc9c9c6, 0x2e3440, 0x8d9499, 0x9b2d26, 0x2f5a86, 0xe8e6df, 0x3f6b4c, 0x6a5a48];
const WORKPLACES = new Set(['industrial', 'warehouse', 'hangar', 'garages', 'service', 'manufacture']);
const OFFICES = new Set(['office', 'commercial', 'government', 'university', 'school', 'hospital', 'public', 'kindergarten', 'civic', 'college']);
const NOT_DRIVABLE = new Set(['footway', 'path', 'steps', 'cycleway', 'track', 'pedestrian']);

/**
 * Deterministic pseudo-random value in 0..1 for an integer seed.
 * @param {number} n
 * @returns {number}
 */
export function hash(n) {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Tell whether a point lies inside a flat [x,z,x,z…] ring.
 * @param {number} x
 * @param {number} z
 * @param {number[]} p
 * @returns {boolean}
 */
export function inside(x, z, p) {
  let hit = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if ((p[i + 1] > z) !== (p[j + 1] > z) && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) hit = !hit;
  }
  return hit;
}

/**
 * Tell family houses and apartment blocks apart from other buildings.
 * @param {string} kind OSM building value
 * @param {number} h height in metres
 * @param {number} area footprint in square metres
 * @param {boolean} old whether it stands in the historic centre
 * @returns {'block'|'house'|'mall'|'tower'|'other'}
 */
function buildingStyle(kind, h, area, old) {
  if (kind === 'mall' || kind === 'tower') return kind;
  if (kind === 'apartments' || kind === 'dormitory') return old && h < 13 ? 'other' : 'block';
  if (HOUSES.has(kind)) return 'house';
  if ((kind !== 'yes' && kind !== 'residential') || old) return 'other';
  return h >= 13 && area >= 180 ? 'block' : h > 3.5 && h < 11 && area < 250 ? 'house' : 'other';
}

/**
 * Name the neighbourhood of a point; it decides colours, facades and roofs.
 * @param {number} x
 * @param {number} z
 * @returns {'square'|'old'|'village'|'bright'|'estate'}
 */
export function district(x, z) {
  const d = Math.hypot(x - 20, z);
  if (d < 130) return 'square';
  if (d < 420) return 'old';
  if ((x > 560 && x < 1130 && z > -2500 && z < -1700) || (x > 1130 && x < 1500 && z > -1980 && z < -1450)) return 'village';
  return x > 900 && z < -1500 ? 'bright' : 'estate';
}

/** Bucket grid for fast lookup of items near a point. */
class Hash {
  /**
   * Create an empty grid.
   * @param {number} size cell size in metres
   */
  constructor(size) {
    this.size = size;
    /** @type {Map<number, any[]>} */
    this.cells = new Map();
  }

  /**
   * Return the numeric key of a cell.
   * @param {number} i
   * @param {number} j
   * @returns {number}
   */
  key(i, j) { return (i + 5000) * 10000 + j + 5000; }

  /**
   * Insert an item into every cell its bounding box touches.
   * @param {any} item
   * @param {number} x0
   * @param {number} z0
   * @param {number} x1
   * @param {number} z1
   * @returns {void}
   */
  add(item, x0, z0, x1, z1) {
    const s = this.size;
    for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) {
      const k = this.key(i, j), c = this.cells.get(k);
      if (c) c.push(item); else this.cells.set(k, [item]);
    }
  }

  /**
   * Return the items stored in the cell that contains a point.
   * @param {number} x
   * @param {number} z
   * @returns {any[]}
   */
  at(x, z) { return this.cells.get(this.key(Math.floor(x / this.size), Math.floor(z / this.size))) || []; }
}

/** Collects triangles for one merged mesh. */
class Builder {
  /** Create empty vertex buffers. */
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; }

  /**
   * Add a flat-shaded triangle.
   * @param {number[]} a
   * @param {number[]} b
   * @param {number[]} c
   * @param {THREE.Color} color
   * @param {number[]} uv six numbers
   * @returns {void}
   */
  tri(a, b, c, color, uv = [0, 0, 0, 0, 0, 0]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
    this.p.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) { this.n.push(x / l, y / l, z / l); this.c.push(color.r, color.g, color.b); }
    this.u.push(...uv);
  }

  /**
   * Add a triangle turned so that its normal points up.
   * @param {number[]} a
   * @param {number[]} b
   * @param {number[]} c
   * @param {THREE.Color} color
   * @returns {void}
   */
  up(a, b, c, color) {
    if ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) >= 0) this.tri(a, b, c, color); else this.tri(a, c, b, color);
  }

  /**
   * Build the mesh and add it to a scene.
   * @param {THREE.Scene} scene
   * @param {THREE.Material} material
   * @param {boolean} cast whether the mesh casts shadows
   * @returns {void}
   */
  mesh(scene, material, cast) {
    if (!this.p.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    const m = new THREE.Mesh(g, material);
    m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false;
    scene.add(m);
  }
}

/** The static city: terrain, roads, buildings, vegetation and their lookups. */
export class World {
  /**
   * Prepare lookups; call the build methods afterwards.
   * @param {any} data parsed city.json
   * @param {THREE.Scene} scene
   */
  constructor(data, scene) {
    this.scene = scene;
    this.t = data.terrain;
    for (const k of ['buildings', 'roads', 'rails', 'rivers']) for (const e of data[k]) e[0] = e[0].map((/** @type {number} */ v) => v / 10);
    for (const k of ['water', 'forest', 'grass']) data[k] = data[k].map((/** @type {number[]} */ p) => p.map(v => v / 10));
    this.data = data;
    this.solid = new Hash(24);
    /** Original places of parked cars, kept free of trees and signs. */
    this.lots = new Hash(24);
    /** @type {{x:number,y:number,z:number,a:number,v:number,px:number,pz:number,homeX:number,homeZ:number,mesh:THREE.InstancedMesh,index:number}[]} */
    this.cars = [];
    this.segs = new Hash(24);
    /** @type {RoadNode[]} */
    this.nodes = [];
    /** @type {Map<string, {w:Builder,r:Builder,g:Builder}>} */
    this.chunks = new Map();
    this.maxX = this.t.x0 + (this.t.cols - 1) * this.t.step;
    this.maxZ = this.t.z0 + (this.t.rows - 1) * this.t.step;
  }

  /**
   * Terrain height at a point, matching the rendered triangles.
   * @param {number} x
   * @param {number} z
   * @returns {number}
   */
  ground(x, z) {
    const t = this.t, gx = Math.min(Math.max((x - t.x0) / t.step, 0), t.cols - 1.001), gz = Math.min(Math.max((z - t.z0) / t.step, 0), t.rows - 1.001);
    const i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j, k = j * t.cols + i;
    const b = t.h[k + 1], c = t.h[k + t.cols];
    const a = t.h[k], d = t.h[k + t.cols + 1];
    return (u + v <= 1 ? a + u * (b - a) + v * (c - a) : d + (1 - u) * (c - d) + (1 - v) * (b - d)) / 10;
  }

  /**
   * Return the merge buffers for the chunk that contains a point.
   * @param {number} x
   * @param {number} z
   * @returns {{w:Builder,r:Builder,g:Builder}}
   */
  chunk(x, z) {
    const k = Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK);
    let c = this.chunks.get(k);
    if (!c) this.chunks.set(k, c = { w: new Builder(), r: new Builder(), g: new Builder() });
    return c;
  }

  /**
   * Create the coloured terrain mesh.
   * @returns {void}
   */
  buildTerrain() {
    const t = this.t, pos = new Float32Array(t.cols * t.rows * 3), col = new Float32Array(pos.length), idx = [];
    const town = new THREE.Color(0x9aa574), paved = new THREE.Color(0xc2b69f), grass = new THREE.Color(0x86a653), wood = new THREE.Color(0x4d6b38);
    for (let j = 0, k = 0; j < t.rows; j++) for (let i = 0; i < t.cols; i++, k++) {
      pos.set([t.x0 + i * t.step, t.h[k] / 10, t.z0 + j * t.step], k * 3);
      const core = Math.min(1, Math.max(0, (400 - Math.hypot(t.x0 + i * t.step, t.z0 + j * t.step)) / 120));
      col.set(town.clone().lerp(paved, core).multiplyScalar(0.95 + hash(k) * 0.08).toArray(), k * 3);
      if (i < t.cols - 1 && j < t.rows - 1) idx.push(k, k + t.cols, k + 1, k + 1, k + t.cols, k + t.cols + 1);
    }
    for (const [list, color] of /** @type {[number[][], THREE.Color][]} */ ([[this.data.grass, grass], [this.data.forest, wood]])) for (const p of list) {
      const b = bounds(p);
      for (let j = Math.max(0, Math.ceil((b[1] - t.z0) / t.step)); j < t.rows && t.z0 + j * t.step <= b[3]; j++)
        for (let i = Math.max(0, Math.ceil((b[0] - t.x0) / t.step)); i < t.cols && t.x0 + i * t.step <= b[2]; i++)
          if (inside(t.x0 + i * t.step, t.z0 + j * t.step, p)) col.set(color.clone().multiplyScalar(0.92 + hash(i * 7 + j) * 0.14).toArray(), (j * t.cols + i) * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.receiveShadow = true;
    this.scene.add(m);
  }

  /**
   * Add a ribbon that follows a polyline, draped on terrain or spanning a bridge.
   * @param {number[]} p
   * @param {number} width
   * @param {THREE.Color} color
   * @param {number} lift
   * @param {[number, number]|null} span end heights for a bridge
   * @param {boolean} dashed
   * @returns {void}
   */
  ribbon(p, width, color, lift, span = null, dashed = false) {
    /** @type {number[][]} */
    const pts = [];
    let run = 0;
    for (let i = 0; i < p.length - 2; i += 2) {
      const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), n = Math.max(1, Math.ceil(l / (dashed ? 3 : 7)));
      for (let k = i ? 1 : 0; k <= n; k++) pts.push([p[i] + (p[i + 2] - p[i]) * k / n, p[i + 1] + (p[i + 3] - p[i + 1]) * k / n, run + l * k / n]);
      run += l;
    }
    /** @type {number[][]} */
    let last = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / l * width / 2, nz = (b[0] - a[0]) / l * width / 2, [x, z, d] = pts[i];
      const deck = span ? span[0] + (span[1] - span[0]) * d / (run || 1) + lift : 0;
      const yl = span ? deck : this.ground(x + nx, z + nz) + lift, yr = span ? deck : this.ground(x - nx, z - nz) + lift;
      const now = [[x + nx, yl, z + nz], [x - nx, yr, z - nz]];
      if (i && !(dashed && i % 3)) {
        const g = this.chunk(x, z).g;
        g.up(last[0], last[1], now[0], color); g.up(last[1], now[1], now[0], color);
        if (span && !dashed) for (const s of [0, 1]) {
          const q = last[s], r = now[s], grey = new THREE.Color(0xb9b4a8), top = 0.7, low = -1;
          for (const f of [0, 1]) {
            const A = [q[0], q[1] + low, q[2]], B = [r[0], r[1] + low, r[2]], C = [r[0], r[1] + top, r[2]], D = [q[0], q[1] + top, q[2]];
            if (f) { g.tri(A, B, C, grey); g.tri(A, C, D, grey); } else { g.tri(A, C, B, grey); g.tri(A, D, C, grey); }
          }
        }
      }
      last = now;
    }
  }

  /**
   * Compute smooth deck heights for bridge end points.
   * @returns {Map<string, number>}
   */
  bridgeHeights() {
    const roads = this.data.roads, fixed = new Set(), y = new Map();
    /** @type {[string,string][]} */
    const links = [];
    for (const r of roads) if (!r[4]) for (let i = 0; i < r[0].length; i += 2) fixed.add(r[0][i] + ',' + r[0][i + 1]);
    for (const r of roads) if (r[4]) {
      const p = r[0], a = p[0] + ',' + p[1], b = p[p.length - 2] + ',' + p[p.length - 1];
      y.set(a, this.ground(p[0], p[1])); y.set(b, this.ground(p[p.length - 2], p[p.length - 1]));
      links.push([a, b]);
    }
    for (let n = 0; n < 60; n++) for (const k of y.keys()) if (!fixed.has(k)) {
      const near = links.filter(l => l.includes(k)).map(l => y.get(l[0] === k ? l[1] : l[0]));
      if (near.length > 1) y.set(k, near.reduce((s, v) => s + v, 0) / near.length);
    }
    return y;
  }

  /**
   * Create roads, rails, rivers, the road graph and road lookups.
   * @returns {void}
   */
  buildRoads() {
    const asphalt = new THREE.Color(0x4c4d50), path = new THREE.Color(0xb5a98f), stone = new THREE.Color(0xc4b7a0), white = new THREE.Color(0xf0eee4);
    const water = new THREE.Color(0x3f7f94), rail = new THREE.Color(0x6e5d50), steel = new THREE.Color(0xa8a8a8);
    const deck = this.bridgeHeights(), ids = new Map();
    for (const [p, w] of this.data.rivers) this.ribbon(p, w, water, 0.12);
    for (const p of this.data.water) this.flat(p, water, 0.14);
    for (const [p, bridge] of this.data.rails) {
      const n = p.length, s = bridge ? /** @type {[number,number]} */ ([this.ground(p[0], p[1]), this.ground(p[n - 2], p[n - 1])]) : null;
      this.ribbon(p, 3.4, rail, 0.2, s); this.ribbon(p, 0.9, steel, 0.27, s);
    }
    for (const [p, w, kind, name, bridge, oneway] of this.data.roads) {
      const n = p.length, drive = !NOT_DRIVABLE.has(kind);
      const span = bridge ? /** @type {[number,number]} */ ([deck.get(p[0] + ',' + p[1]), deck.get(p[n - 2] + ',' + p[n - 1])]) : null;
      this.ribbon(p, w, drive ? asphalt : kind === 'pedestrian' ? stone : path, drive ? 0.26 : 0.2, span);
      if (w >= 8 && !oneway) this.ribbon(p, 0.22, white, 0.32, span, true);
      let total = 0, run = 0, before = -1;
      for (let i = 0; i < n - 2; i += 2) total += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
      for (let i = 0; i < n; i += 2) {
        const x = p[i], z = p[i + 1];
        const y = span ? span[0] + (span[1] - span[0]) * run / (total || 1) : this.ground(x, z);
        if (i < n - 2) {
          const bx = p[i + 2], bz = p[i + 3], l = Math.hypot(bx - x, bz - z);
          run += l;
          const yb = span ? span[0] + (span[1] - span[0]) * run / (total || 1) : 0, m = w / 2 + 1;
          /** @type {Segment} */
          const s = { ax: x, az: z, bx, bz, ya: y, yb, w, name, bridge: !!bridge, drive };
          this.segs.add(s, Math.min(x, bx) - m, Math.min(z, bz) - m, Math.max(x, bx) + m, Math.max(z, bz) + m);
        }
        if (!drive && kind !== 'pedestrian') continue;
        const k = x + ',' + z;
        let id = ids.get(k);
        if (id === undefined) { ids.set(k, id = this.nodes.length); this.nodes.push({ x, z, y, next: [], prev: [], street: name, width: w, walk: !drive }); }
        if (drive) this.nodes[id].walk = false;
        if (before >= 0 && before !== id) {
          this.nodes[before].next.push(id); this.nodes[id].prev.push(before);
          if (!oneway) { this.nodes[id].next.push(before); this.nodes[before].prev.push(id); }
        }
        before = id;
      }
    }
    this.keepLargest();
  }

  /**
   * Mark nodes of the largest connected road network in `this.main`.
   * @returns {void}
   */
  keepLargest() {
    const seen = new Set();
    /** @type {number[]} */
    this.main = [];
    for (let s = 0; s < this.nodes.length; s++) if (!seen.has(s)) {
      const part = [s];
      seen.add(s);
      for (let i = 0; i < part.length; i++) for (const n of [...this.nodes[part[i]].next, ...this.nodes[part[i]].prev]) if (!seen.has(n)) { seen.add(n); part.push(n); }
      if (part.length > this.main.length) this.main = part;
    }
  }

  /**
   * Add a filled polygon draped on the terrain at its corners.
   * @param {number[]} p
   * @param {THREE.Color} color
   * @param {number} lift
   * @returns {void}
   */
  flat(p, color, lift) {
    const v = [];
    for (let i = 0; i < p.length; i += 2) v.push(new THREE.Vector2(p[i], p[i + 1]));
    for (const f of THREE.ShapeUtils.triangulateShape(v, [])) {
      const q = f.map(i => [v[i].x, this.ground(v[i].x, v[i].y) + lift, v[i].y]);
      this.chunk(q[0][0], q[0][2]).g.up(q[0], q[1], q[2], color);
    }
  }

  /**
   * Create all buildings with facades, roofs and details.
   * @returns {void}
   */
  buildBuildings() {
    this.data.buildings.forEach((/** @type {[number[],number,string,string]} */ [p, h, kind, name], /** @type {number} */ id) => {
      const b = bounds(p), n = p.length / 2;
      let cx = 0, cz = 0, area = 0, low = 1e9, high = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, y = this.ground(p[2 * i], p[2 * i + 1]);
        cx += p[2 * i] / n; cz += p[2 * i + 1] / n; low = Math.min(low, y); high = Math.max(high, y);
        area += (p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1]) / 2;
      }
      if (cx < this.t.x0 || cz < this.t.z0 || cx > this.maxX || cz > this.maxZ) return;
      if (kind !== 'roof') this.solid.add(p, b[0], b[1], b[2], b[3]);
      const size = Math.abs(area), mid = (low + high) / 2, { w, r } = this.chunk(cx, cz), box = orientedBox(p), zone = district(cx, cz), old = zone === 'square' || zone === 'old';
      const style = buildingStyle(kind, h, size, old), sides = this.walls(p, area > 0), front = this.front(sides);
      this.data.buildings[id][4] = style;
      if (kind === 'roof') { this.canopy(w, r, p, sides, mid + h, low, [cx, cz]); return; }
      if (name === 'Hodinová veža') { this.clockTower(w, r, box, low, mid); return; }
      if (name === 'Múzeum SNP') { this.museum(w, r, p, box, low, mid); return; }
      const top = mid + h, church = kind === 'church' || kind === 'cathedral', shed = h < 4 && size < 400;
      /** @type {<T>(list:T[], salt:number)=>T} Pick one item of a list, always the same for this building. */
      const pick = (list, salt) => list[Math.floor(hash(id * 7 + salt) * list.length)];
      const paint = style === 'mall' || style === 'tower' ? [0xffffff] : church ? [0xf6ecd2, 0xf3dfae, 0xf4f0e6] : style === 'block' ? zone === 'bright' ? PAINT.bright : PAINT.estate : style === 'house' ? zone === 'village' ? PAINT.village : PAINT.homes : zone === 'square' ? PAINT.square : old ? PAINT.old : PAINT.work;
      const wall = new THREE.Color(pick(paint, 0)), dark = !old && style !== 'other' && hash(id + 31) < (zone === 'village' ? 0.12 : 0.36), tile = new THREE.Color(pick(dark ? DARK_TILES : TILES, 1));
      let up = 'plain', ground = 'plain', face = 'plain';
      if (style === 'mall' || style === 'tower') up = ground = face = style;
      else if (church) up = ground = face = 'church';
      else if (kind === 'garage' || kind === 'garages') { up = ground = 'blank'; face = 'garages'; }
      else if (shed) up = ground = face = 'blank';
      else if (style === 'house') { up = ground = face = pick(zone === 'village' ? ['house1', 'house2', 'house2', 'house6'] : ['house1', 'house2', 'house3', 'house4', 'house5', 'house6'], 2); if (hash(id + 5) < 0.25) face = 'garage'; }
      else if (style === 'block') { up = pick(zone === 'bright' ? ['block2', 'block2', 'block3', 'block4', 'block1'] : ['block1', 'block1', 'block2', 'block3', 'block4'], 2); ground = 'base'; face = size > 700 && hash(id + 8) < 0.2 ? 'store' : 'entry'; }
      else if (old) { up = ground = pick(['old1', 'old2', 'old3', 'old4'], 2); face = h < 5 ? up : pick(['shop1', 'shop2', 'shop3', 'gate', 'arcade', 'shop1', 'gate'], 3); }
      else if (WORKPLACES.has(kind)) up = ground = face = 'hall';
      else if (OFFICES.has(kind)) up = ground = face = pick(['office', 'block4', 'plain'], 2);
      else if (kind === 'retail' || kind === 'supermarket') { up = ground = 'office'; face = 'store'; }
      else { up = ground = pick(['plain', 'block4', 'office', 'old4', 'block2', 'house3'], 2); face = h > 6 && hash(id + 8) < 0.3 ? 'store' : up; }
      const floors = up === 'blank' || church ? 1 : Math.max(1, Math.round(h / (style === 'block' ? 2.9 : old ? 3.5 : 3.1)));
      sides.forEach((q, i) => {
        const blind = style === 'block' && q.len < 15 && box.l > 20 && hash(id + 3) < 0.6, count = Math.max(q.len < 1.6 ? 0 : 1, Math.round(q.len / 3.2)), shift = Math.floor(hash(id + i) * 4) / 4;
        this.storey(w, q, low - 1, mid, shed ? 'blank' : 'plinth', count, 0, wall);
        for (let f = 0; f < floors; f++) {
          const row = !count || (blind && f) ? 'blank' : f ? up : i === front ? face : ground;
          this.storey(w, q, mid + h * f / floors, mid + h * (f + 1) / floors, row, count, row === up ? 0 : shift, wall);
        }
      });
      if (church) {
        const twin = name.startsWith('Katedrála'), c = box.l / 2 - 3.2, end = Math.hypot(box.x + box.ux * c - 20, box.z + box.uz * c - 20) < Math.hypot(box.x - box.ux * c - 20, box.z - box.uz * c - 20) ? 1 : -1;
        for (const side of twin ? [-1, 1] : [0]) this.prism(w, r, box.x + box.ux * c * end - box.uz * side * (box.s / 2 - 3), box.z + box.uz * c * end + box.ux * side * (box.s / 2 - 3), 3, low, top + (twin ? 9 : 12), wall, twin ? new THREE.Color(0x4f7f6c) : tile, twin ? 8 : 12);
      }
      const square = size / (box.l * box.s), roof = hash(id + 13);
      if (style === 'house' && h > 3.5) {
        if (roof < 0.1 && zone !== 'village') { this.cap(r, p, top, new THREE.Color(0x77746e)); this.slab(r, box, 0, 0, box.l / 2 + 0.3, box.s / 2 + 0.3, top - 0.1, top + 0.25, new THREE.Color(0x4a4d52)); }
        else if (square <= 0.76 || roof < 0.3) this.hip(r, p, cx, cz, top, Math.min(box.s * 0.35, 4.5), tile);
        else { this.gable(w, r, box, top, wall, tile); this.attic(r, box, top, id, wall, tile); }
        this.houseDetails(w, r, sides[front], box, top, id);
        this.fence(r, sides[front], id);
      } else if (!church && style === 'other' && !shed && size < (old ? 700 : 350) && h < 16 && square > 0.76) {
        this.gable(w, r, box, top, wall, tile);
        if (old) this.attic(r, box, top, id, wall, tile);
      } else {
        const color = church || old || shed && kind !== 'garages' && roof < 0.4 ? tile : new THREE.Color([0x8d8a84, 0x77746e, 0xa09a8e, 0x6d7072][Math.floor(roof * 4)]);
        if (church && square > 0.6) this.gable(w, r, box, top, wall, tile); else this.cap(r, p, top, color);
        if (style === 'block') for (let a = -box.l / 2 + 7; a < box.l / 2 - 2; a += 19) this.slab(r, box, a, 0, 2, 1.7, top, top + 2.3, wall);
        else if (!church && !shed && size > 500) for (let k = 0; k < 4; k++) this.slab(r, box, (hash(id + k) - 0.5) * box.l * 0.6, (hash(id + k + 9) - 0.5) * box.s * 0.5, 1.4, 1, top, top + 1.2, new THREE.Color(0xc6c9ca));
      }
    });
  }

  /**
   * List the walls of a building with outward normals.
   * @param {number[]} p
   * @param {boolean} forward whether the ring runs with its outside on the expected side
   * @returns {Wall[]}
   */
  walls(p, forward) {
    const n = p.length / 2, out = [];
    for (let i = 0; i < n; i++) {
      const j = forward ? (i + 1) % n : (i - 1 + n) % n, ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * j], bz = p[2 * j + 1], len = Math.hypot(bx - ax, bz - az);
      if (len > 0.05) out.push({ ax, az, bx, bz, len, ux: (bx - ax) / len, uz: (bz - az) / len });
    }
    return out;
  }

  /**
   * Return the index of the wall that faces the closest road, or the longest one.
   * @param {Wall[]} sides
   * @returns {number}
   */
  front(sides) {
    let best = 0, score = Infinity;
    sides.forEach((q, i) => {
      if (q.len < 2.4) return;
      const x = (q.ax + q.bx) / 2, z = (q.az + q.bz) / 2;
      let d = 2;
      while (d < 18 && !this.road(x + q.uz * d, z - q.ux * d)) d += 4;
      const v = d * 2 - Math.min(q.len, 30) * 0.4;
      if (v < score) { score = v; best = i; }
    });
    return best;
  }

  /**
   * Build an open shelter that cars can drive under: a roof with an edge, standing on thin posts.
   * @param {Builder} w
   * @param {Builder} r
   * @param {number[]} p
   * @param {Wall[]} sides
   * @param {number} top
   * @param {number} low
   * @param {number[]} centre
   * @returns {void}
   */
  canopy(w, r, p, sides, top, low, centre) {
    const edge = new THREE.Color(0xe4e2dc), post = new THREE.Color(0x6d7072), used = /** @type {number[][]} */ ([]);
    for (const q of sides) this.storey(w, q, top - 0.4, top, 'blank', 1, 0, edge);
    this.cap(r, p, top, new THREE.Color(0x8d8a84));
    for (let i = 0; i < p.length; i += 2) {
      const l = Math.hypot(centre[0] - p[i], centre[1] - p[i + 1]) || 1, x = p[i] + (centre[0] - p[i]) / l * 0.4, z = p[i + 1] + (centre[1] - p[i + 1]) / l * 0.4;
      if (used.some(([a, b]) => Math.hypot(a - x, b - z) < 3) || this.road(x, z, 0)) continue;
      used.push([x, z]);
      this.slab(r, { x, z, ux: 1, uz: 0 }, 0, 0, 0.1, 0.1, low - 0.5, top - 0.2, post);
    }
  }

  /**
   * Add one storey of a wall.
   * @param {Builder} w
   * @param {Wall} q
   * @param {number} y0
   * @param {number} y1
   * @param {string} row name of the facade row
   * @param {number} count number of bays
   * @param {number} shift start within the texture, 0 to 1
   * @param {THREE.Color} color
   * @returns {void}
   */
  storey(w, q, y0, y1, row, count, shift, color) {
    const [v0, v1] = rowSpan(row), u0 = row === 'blank' ? 0 : shift, u1 = row === 'blank' ? 0 : shift + count / 4;
    const A = [q.ax, y0, q.az], B = [q.bx, y0, q.bz], C = [q.bx, y1, q.bz], D = [q.ax, y1, q.az];
    w.tri(A, C, B, color, [u0, v0, u1, v1, u1, v0]); w.tri(A, D, C, color, [u0, v0, u0, v1, u1, v1]);
  }

  /**
   * Add a flat roof.
   * @param {Builder} r
   * @param {number[]} p
   * @param {number} y
   * @param {THREE.Color} color
   * @returns {void}
   */
  cap(r, p, y, color) {
    const v = [];
    for (let i = 0; i < p.length; i += 2) v.push(new THREE.Vector2(p[i], p[i + 1]));
    for (const f of THREE.ShapeUtils.triangulateShape(v, [])) { const q = f.map(i => [v[i].x, y, v[i].y]); r.up(q[0], q[1], q[2], color); }
  }

  /**
   * Add a box aligned with another box.
   * @param {Builder} r
   * @param {{x:number,z:number,ux:number,uz:number}} b
   * @param {number} a offset along the axis
   * @param {number} c offset across the axis
   * @param {number} l half length
   * @param {number} s half width
   * @param {number} y0
   * @param {number} y1
   * @param {THREE.Color} color
   * @returns {void}
   */
  slab(r, b, a, c, l, s, y0, y1, color) {
    const q = [[a - l, c - s], [a + l, c - s], [a + l, c + s], [a - l, c + s]].map(([i, j]) => [b.x + b.ux * i - b.uz * j, b.z + b.uz * i + b.ux * j]);
    /** @type {(k:number,y:number)=>number[]} Return corner k at a height. */
    const at = (k, y) => [q[k % 4][0], y, q[k % 4][1]];
    for (let k = 0; k < 4; k++) { r.tri(at(k, y0), at(k + 1, y1), at(k + 1, y0), color); r.tri(at(k, y0), at(k, y1), at(k + 1, y1), color); }
    r.up(at(0, y1), at(1, y1), at(2, y1), color); r.up(at(0, y1), at(2, y1), at(3, y1), color);
  }

  /**
   * Add dormers to some pitched roofs.
   * @param {Builder} r
   * @param {OrientedBox} b
   * @param {number} y eaves height
   * @param {number} id
   * @param {THREE.Color} wall
   * @param {THREE.Color} tile
   * @returns {void}
   */
  attic(r, b, y, id, wall, tile) {
    const rise = Math.min(b.s * 0.38, 6), kind = hash(id + 17), side = hash(id + 19) < 0.5 ? -1 : 1;
    if (b.s < 6 || b.l < 7) return;
    if (kind < 0.35) {
      const count = Math.min(5, Math.floor(b.l / 4.5));
      for (let k = 0; k < count; k++) {
        const a = (k + 0.5) / count * b.l - b.l / 2, c = side * b.s * 0.3;
        this.slab(r, b, a, c, 0.9, b.s * 0.13, y, y + rise * 0.4 + 1.3, wall);
        this.slab(r, b, a, c + side * b.s * 0.135, 0.55, 0.03, y + rise * 0.4, y + rise * 0.4 + 0.95, new THREE.Color(0x42586a));
        this.slab(r, b, a, c, 1.1, b.s * 0.16, y + rise * 0.4 + 1.3, y + rise * 0.4 + 1.45, tile);
      }
    }
  }

  /**
   * Add a front door with a small roof and a chimney.
   * @param {Builder} w
   * @param {Builder} r
   * @param {Wall} q front wall
   * @param {OrientedBox} box
   * @param {number} top
   * @param {number} id
   * @returns {void}
   */
  houseDetails(w, r, q, box, top, id) {
    const m = { x: (q.ax + q.bx) / 2 + q.uz * 0.1, z: (q.az + q.bz) / 2 - q.ux * 0.1, ux: q.ux, uz: q.uz }, y = this.ground(m.x, m.z);
    this.slab(r, m, 0, 0, 0.62, 0.08, y - 0.4, y + 2.2, new THREE.Color([0x6b3f22, 0x3f5d49, 0x7a2f2a, 0xe8e4da, 0x39424c][Math.floor(hash(id + 23) * 5)]));
    this.slab(r, m, 0, -0.6, 1.1, 0.7, y + 2.45, y + 2.6, new THREE.Color(0x5a4a42));
    this.prism(w, r, box.x + box.ux * box.l * 0.22, box.z + box.uz * box.l * 0.22, 0.4, top, top + Math.min(box.s * 0.38, 6) + 1, new THREE.Color(0xa8604a), new THREE.Color(0x4a4038), 0);
  }

  /**
   * Add a fence or a hedge with a gate between a house and its road.
   * @param {Builder} r
   * @param {Wall} q front wall
   * @param {number} id
   * @returns {void}
   */
  fence(r, q, id) {
    const x = (q.ax + q.bx) / 2, z = (q.az + q.bz) / 2;
    let d = 2;
    while (d < 14 && !this.road(x + q.uz * d, z - q.ux * d, 1.2)) d += 0.8;
    if (d < 3.4 || d >= 14 || hash(id + 41) < 0.15) return;
    const kind = Math.floor(hash(id + 43) * 4), color = new THREE.Color([0x8a5f3c, 0x4f7a3f, 0xd8d4c8, 0x4b5157][kind]), reach = q.len / 2 + 3;
    for (let a = -reach; a < reach; a += 2) {
      if (Math.abs(a + 1) < 1.6) continue;
      const m = { x: x + q.ux * (a + 1) + q.uz * (d - 1), z: z + q.uz * (a + 1) - q.ux * (d - 1), ux: q.ux, uz: q.uz };
      if (this.blocked(m.x, m.z) || this.road(m.x, m.z, 0.8)) continue;
      const y = this.ground(m.x, m.z);
      this.slab(r, m, 0, 0, 1, kind === 1 ? 0.35 : 0.05, y - 0.4, y + (kind === 1 ? 1.2 : 1), color);
    }
  }

  /**
   * Build the clock tower of the main square.
   * @param {Builder} w
   * @param {Builder} r
   * @param {OrientedBox} b
   * @param {number} low
   * @param {number} mid
   * @returns {void}
   */
  clockTower(w, r, b, low, mid) {
    this.tower = { x: b.x, z: b.z };
    const s = Math.max(b.s, 6) / 2, top = mid + 26, wall = new THREE.Color(0xf4ead0), trim = new THREE.Color(0xd8c69c), roof = new THREE.Color(0x4f7f6c), white = new THREE.Color(0xffffff), ink = new THREE.Color(0x22252a), glass = new THREE.Color(0x42586a);
    this.slab(r, b, 0, 0, s, s, low - 1, top, wall);
    for (const y of [mid + 4, mid + 12, mid + 19]) this.slab(r, b, 0, 0, s + 0.15, s + 0.15, y, y + 0.4, trim);
    this.slab(r, b, 0, 0, s + 1, s + 1, top, top + 0.5, trim);
    this.slab(r, b, 0, 0, s + 1, s + 1, top + 0.5, top + 1.4, ink);
    this.slab(r, b, 0, 0, s - 0.7, s - 0.7, top + 0.5, top + 4, wall);
    for (let k = 0; k < 4; k++) {
      const ux = [b.ux, -b.uz, -b.ux, b.uz][k], uz = [b.uz, b.ux, -b.uz, -b.ux][k], m = { x: b.x + uz * (s + 0.06), z: b.z - ux * (s + 0.06), ux, uz };
      for (const y of [mid + 6.5, mid + 14]) this.slab(r, m, 0, 0, 0.6, 0.05, y, y + 2.4, glass);
      const cy = mid + 22.4;
      /** @type {(a:number,q:number,out:number)=>number[]} Return a point of the clock face at an angle and radius. */
      const at = (a, q, out) => [m.x + ux * Math.sin(a) * q + uz * out, cy + Math.cos(a) * q, m.z + uz * Math.sin(a) * q - ux * out];
      for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2, c = (i + 1) / 20 * Math.PI * 2; r.tri([m.x + uz * 0.1, cy, m.z - ux * 0.1], at(a, 2.1, 0.1), at(c, 2.1, 0.1), ink); r.tri([m.x + uz * 0.16, cy, m.z - ux * 0.16], at(a, 1.8, 0.16), at(c, 1.8, 0.16), white); }
      for (const [a, l] of [[5.24, 1.1], [1.05, 1.6]]) r.tri(at(a + 1.57, 0.14, 0.22), at(a - 1.57, 0.14, 0.22), at(a, l, 0.22), ink);
    }
    this.pyramid(r, b, s - 0.2, top + 4, 5, roof); this.pyramid(r, b, 0.9, top + 7.5, 5, roof);
    w.tri([b.x, top, b.z], [b.x, top, b.z], [b.x, top, b.z], wall);
  }

  /**
   * Add a pyramid roof aligned with a box.
   * @param {Builder} r
   * @param {OrientedBox} b
   * @param {number} s half width
   * @param {number} y
   * @param {number} rise
   * @param {THREE.Color} color
   * @returns {void}
   */
  pyramid(r, b, s, y, rise, color) {
    const q = [[-s, -s], [s, -s], [s, s], [-s, s]].map(([i, j]) => [b.x + b.ux * i - b.uz * j, y, b.z + b.uz * i + b.ux * j]);
    for (let k = 0; k < 4; k++) r.up(q[k], q[(k + 1) % 4], [b.x, y + rise, b.z], color);
  }

  /**
   * Build the SNP museum: two flared concrete halves with a gap between them.
   * @param {Builder} w
   * @param {Builder} r
   * @param {number[]} p
   * @param {OrientedBox} b
   * @param {number} low
   * @param {number} mid
   * @returns {void}
   */
  museum(w, r, p, b, low, mid) {
    const concrete = new THREE.Color(0xffffff), shade = new THREE.Color(0xe2ded2), top = mid + 13;
    for (const side of [-1, 1]) {
      /** @type {number[][]} */
      const half = [];
      for (let i = 0; i < p.length; i += 2) {
        const j = (i + 2) % p.length, a = (p[i] - b.x) * b.ux + (p[i + 1] - b.z) * b.uz, c = -(p[i] - b.x) * b.uz + (p[i + 1] - b.z) * b.ux, e = (p[j] - b.x) * b.ux + (p[j + 1] - b.z) * b.uz, f = -(p[j] - b.x) * b.uz + (p[j + 1] - b.z) * b.ux;
        if (a * side >= 0) half.push([a, c]);
        if (a * e < 0) half.push([0, c + (f - c) * a / (a - e)]);
      }
      if (half.length < 3) continue;
      const m = half.reduce((q, v) => [q[0] + v[0] / half.length, q[1] + v[1] / half.length], [0, 0]);
      /** @type {(v:number[],k:number,y:number)=>number[]} Scale a corner around the middle of the half and lift it. */
      const at = (v, k, y) => { const a = v[0] === 0 ? side * 2 : m[0] + (v[0] - m[0]) * k, c = m[1] + (v[1] - m[1]) * k; return [b.x + b.ux * a - b.uz * c, y, b.z + b.uz * a + b.ux * c]; };
      half.forEach((v, i) => {
        const q = half[(i + 1) % half.length];
        for (const [k0, y0, k1, y1, color] of /** @type {[number,number,number,number,THREE.Color][]} */ ([[0.82, low - 1, 0.86, mid + 4, shade], [0.86, mid + 4, 1.06, top, concrete]])) { r.tri(at(v, k0, y0), at(q, k1, y1), at(q, k0, y0), color); r.tri(at(v, k0, y0), at(v, k1, y1), at(q, k1, y1), color); }
      });
      const ring = half.map(v => { const q = at(v, 1.06, top); return [q[0], q[2]]; }).flat();
      this.cap(r, ring, top, shade);
    }
    this.slab(r, b, 0, 0, 2.4, b.s * 0.12, mid + 6, mid + 9, new THREE.Color(0x42586a));
    w.tri([b.x, top, b.z], [b.x, top, b.z], [b.x, top, b.z], concrete);
  }

  /**
   * Find the building wall that best serves as the front of a business.
   * @param {number} x
   * @param {number} z
   * @param {{x:number,z:number}} road point the front should face
   * @returns {{x:number,z:number,ux:number,uz:number,len:number}|null}
   */
  shopfront(x, z, road) {
    let best = null, score = 60;
    const seen = new Set();
    for (let i = -48; i <= 48; i += 24) for (let j = -48; j <= 48; j += 24) for (const p of this.solid.at(x + i, z + j)) seen.add(p);
    for (const p of seen) {
      let area = 0;
      for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; area += p[i] * p[j + 1] - p[j] * p[i + 1]; }
      if (Math.abs(area) < 120) continue;
      for (const q of this.walls(p, area > 0)) {
        if (q.len < 4.5) continue;
        const a = Math.max(3.2, Math.min(q.len - 3.2, (road.x - q.ax) * q.ux + (road.z - q.az) * q.uz)), t = q.len < 6.4 ? q.len / 2 : a, mx = q.ax + q.ux * t, mz = q.az + q.uz * t;
        if ((road.x - mx) * q.uz - (road.z - mz) * q.ux < 1 || this.blocked(mx + q.uz * 1.5, mz - q.ux * 1.5)) continue;
        const v = Math.hypot(mx - x, mz - z) + Math.hypot(mx - road.x, mz - road.z);
        if (v < score) { score = v; best = { x: mx, z: mz, ux: q.ux, uz: q.uz, len: q.len }; }
      }
    }
    return best;
  }

  /**
   * Park cars beside streets near apartment blocks and the centre. An impact can shove them.
   * @param {{x:number,z:number}[]} avoid places to keep free
   * @returns {void}
   */
  parkCars(avoid) {
    const near = new Set();
    for (const [p, , , , style] of this.data.buildings) if (style === 'block') for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) near.add(Math.floor(p[0] / 50 + i) + ',' + Math.floor(p[1] / 50 + j));
    /** @type {Map<string, {x:number,z:number,a:number,seed:number}[]>} */
    const groups = new Map(), done = new Set();
    let seed = 5;
    for (const list of this.segs.cells.values()) for (const s of list) {
      if (done.has(s)) continue;
      done.add(s);
      const len = Math.hypot(s.bx - s.ax, s.bz - s.az), ux = (s.bx - s.ax) / len, uz = (s.bz - s.az) / len;
      if (!s.drive || s.bridge || !s.name || s.w < 4.5 || s.w > 8.5 || len < 9) continue;
      for (const side of [-1, 1]) for (let t = 4; t < len - 4; t += 5.6) {
        const off = side * (s.w / 2 + 2), x = s.ax + ux * t - uz * off, z = s.az + uz * t + ux * off;
        if (hash(seed++) > 0.42 || !near.has(Math.floor(x / 50) + ',' + Math.floor(z / 50)) && Math.hypot(x, z) > 380) continue;
        const corners = [[2.2, 0.95], [2.2, -0.95], [-2.2, -0.95], [-2.2, 0.95]].map(([f, c]) => [x + ux * f - uz * c, z + uz * f + ux * c]);
        if (avoid.some(q => Math.hypot(q.x - x, q.z - z) < 20) || [[x, z], ...corners].some(([i, j]) => this.taken(i, j) || this.road(i, j, 0.5))) continue;
        const ring = corners.flat(), b = bounds(ring), k = Math.floor(x / 640) + ',' + Math.floor(z / 640), car = { x, z, a: Math.atan2(ux, uz) + (hash(seed) < 0.5 ? Math.PI : 0), seed }, l = groups.get(k);
        this.lots.add(ring, b[0], b[1], b[2], b[3]);
        if (l) l.push(car); else groups.set(k, [car]);
      }
    }
    const geo = parkedCar(), mat = parkedMaterial(), o = new THREE.Object3D(), c = new THREE.Color();
    this.parked = 0;
    for (const l of groups.values()) {
      const mesh = new THREE.InstancedMesh(geo, mat, l.length);
      l.forEach((q, i) => { this.cars.push({ x: q.x, y: this.ground(q.x, q.z) + 0.1, z: q.z, a: q.a, v: 0, px: 0, pz: 0, homeX: q.x, homeZ: q.z, mesh, index: i }); o.position.set(q.x, this.ground(q.x, q.z) + 0.1, q.z); o.rotation.y = q.a; o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, c.set(CAR_PAINTS[Math.floor(hash(q.seed + 0.5) * CAR_PAINTS.length)])); });
      mesh.computeBoundingSphere(); if (mesh.boundingSphere) mesh.boundingSphere.radius += 150;
      mesh.receiveShadow = true; this.scene.add(mesh); this.parked += l.length;
    }
  }

  /**
   * Move a parked car's instance to the car's current position.
   * @param {World['cars'][number]} c
   * @returns {void}
   */
  moveParked(c) {
    const o = new THREE.Object3D();
    o.position.set(c.x, c.y, c.z); o.rotation.y = c.a; o.updateMatrix();
    c.mesh.setMatrixAt(c.index, o.matrix); c.mesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Tell whether a point is inside a building or a place of a parked car.
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  taken(x, z) { return this.blocked(x, z) || this.lots.at(x, z).some(p => inside(x, z, p)); }

  /**
   * Add a hipped roof rising from every wall to the middle of the house.
   * @param {Builder} r
   * @param {number[]} p
   * @param {number} cx
   * @param {number} cz
   * @param {number} y
   * @param {number} rise
   * @param {THREE.Color} tile
   * @returns {void}
   */
  hip(r, p, cx, cz, y, rise, tile) {
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length;
      r.up([p[i], y, p[i + 1]], [p[j], y, p[j + 1]], [cx, y + rise, cz], tile);
    }
  }

  /**
   * Add a square tower with a pyramid roof.
   * @param {Builder} w
   * @param {Builder} r
   * @param {number} x
   * @param {number} z
   * @param {number} s half width
   * @param {number} y0
   * @param {number} y1
   * @param {THREE.Color} wall
   * @param {THREE.Color} tile
   * @param {number} spire
   * @returns {void}
   */
  prism(w, r, x, z, s, y0, y1, wall, tile, spire) {
    const q = [[x - s, z - s], [x + s, z - s], [x + s, z + s], [x - s, z + s]], tip = [x, y1 + spire, z];
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], A = [a[0], y0, a[1]], B = [b[0], y0, b[1]], C = [b[0], y1, b[1]], D = [a[0], y1, a[1]];
      w.tri(A, C, B, wall); w.tri(A, D, C, wall); r.tri(D, tip, C, tile);
    }
  }

  /**
   * Add a pitched roof over an oriented box.
   * @param {Builder} w
   * @param {Builder} r
   * @param {{x:number,z:number,ux:number,uz:number,l:number,s:number}} b
   * @param {number} y
   * @param {THREE.Color} wall
   * @param {THREE.Color} tile
   * @returns {void}
   */
  gable(w, r, b, y, wall, tile) {
    const l = b.l / 2 + 0.3, s = b.s / 2 + 0.4, rise = Math.min(b.s * 0.38, 6);
    /** @type {(a:number,c:number,h:number)=>number[]} Convert box coordinates to world space. */
    const at = (a, c, h) => [b.x + b.ux * a - b.uz * c, y + h, b.z + b.uz * a + b.ux * c];
    const A = at(-l, -s, -0.1), B = at(l, -s, -0.1), C = at(l, s, -0.1), D = at(-l, s, -0.1), E = at(-l, 0, rise), F = at(l, 0, rise);
    r.up(A, B, F, tile); r.up(A, F, E, tile); r.up(D, C, F, tile); r.up(D, F, E, tile);
    w.tri(A, D, E, wall); w.tri(A, E, D, wall); w.tri(B, C, F, wall); w.tri(B, F, C, wall);
  }

  /**
   * Turn collected chunks into meshes and free the buffers.
   * @returns {void}
   */
  finish() {
    const walls = facadeMaterial();
    const roofs = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const roads = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    for (const k of this.chunks.values()) { k.w.mesh(this.scene, walls, true); k.r.mesh(this.scene, roofs, true); k.g.mesh(this.scene, roads, false); }
    this.chunks.clear();
  }

  /**
   * Scatter instanced trees over forests and green areas.
   * @returns {void}
   */
  buildTrees() {
    /** @type {Map<string, number[][]>} */
    const groups = new Map();
    let seed = 1;
    for (const [list, gap] of /** @type {[number[][], number][]} */ ([[this.data.forest, 260], [this.data.grass, 900]])) for (const p of list) {
      const b = bounds(p), tries = Math.min(6000, (b[2] - b[0]) * (b[3] - b[1]) / gap);
      for (let i = 0; i < tries; i++) {
        const x = b[0] + hash(seed++) * (b[2] - b[0]), z = b[1] + hash(seed++) * (b[3] - b[1]);
        if (x < this.t.x0 || z < this.t.z0 || x > this.maxX || z > this.maxZ || !inside(x, z, p) || this.road(x, z, 2) || this.taken(x, z)) continue;
        const k = Math.floor(x / 640) + ',' + Math.floor(z / 640), l = groups.get(k);
        if (l) l.push([x, z]); else groups.set(k, [[x, z]]);
      }
    }
    const geo = new THREE.ConeGeometry(2.4, 9, 6), mat = new THREE.MeshLambertMaterial(), m = new THREE.Matrix4(), c = new THREE.Color();
    geo.translate(0, 5, 0);
    for (const l of groups.values()) {
      const mesh = new THREE.InstancedMesh(geo, mat, l.length);
      l.forEach(([x, z], i) => {
        const s = 0.7 + hash(x + z) * 0.8;
        mesh.setMatrixAt(i, m.makeScale(s, s * (0.8 + hash(x) * 0.5), s).setPosition(x, this.ground(x, z), z));
        mesh.setColorAt(i, c.setHSL(0.24 + hash(z) * 0.09, 0.38, 0.22 + hash(x * 3) * 0.12));
      });
      mesh.computeBoundingSphere();
      this.scene.add(mesh);
    }
  }

  /**
   * Tell whether a point is inside a building.
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  blocked(x, z) { return this.solid.at(x, z).some(p => inside(x, z, p)); }

  /**
   * Return the road under a point, or null.
   * @param {number} x
   * @param {number} z
   * @param {number} margin extra metres on each side
   * @returns {{s:Segment,t:number,d:number}|null}
   */
  road(x, z, margin = 0) {
    let best = null;
    for (const s of this.segs.at(x, z)) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.min(1, Math.max(0, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(x - s.ax - dx * t, z - s.az - dz * t);
      if (d <= s.w / 2 + margin && (!best || (s.drive && !best.s.drive) || (s.drive === best.s.drive && d < best.d))) best = { s, t, d };
    }
    return best;
  }

  /**
   * Height of the drivable surface, choosing a bridge deck when already on it.
   * @param {number} x
   * @param {number} z
   * @param {number} y current height
   * @returns {number}
   */
  surface(x, z, y) {
    let h = this.ground(x, z);
    for (const s of this.segs.at(x, z)) if (s.bridge) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, t = ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1);
      if (t < -0.05 || t > 1.05 || Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) > s.w / 2 + 0.6) continue;
      const deck = s.ya + (s.yb - s.ya) * t;
      if (y > deck - 2 && deck > h) h = deck;
    }
    return h + 0.26;
  }

  /**
   * Return the id of the closest node of the main road network.
   * @param {number} x
   * @param {number} z
   * @returns {number}
   */
  nearest(x, z) {
    let best = 0, d = Infinity;
    for (const i of this.main || []) { const n = this.nodes[i], q = (n.x - x) ** 2 + (n.z - z) ** 2; if (q < d) { d = q; best = i; } }
    return best;
  }

  /**
   * Find the shortest route between two nodes with A*.
   * @param {number} from
   * @param {number} to
   * @param {number} wrongWay cost factor for driving against a one-way street
   * @returns {number[]} node ids including both ends; empty when unreachable
   */
  route(from, to, wrongWay = 3) {
    const N = this.nodes, goal = N[to], cost = new Map([[from, 0]]), came = new Map(), done = new Set();
    /** @type {[number, number][]} */
    const heap = [[0, from]];
    while (heap.length) {
      const top = heap[0], end = /** @type {[number, number]} */ (heap.pop());
      if (heap.length) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= end[0]) break;
          heap[i] = heap[c]; i = c;
        }
        heap[i] = end;
      }
      const id = top[1];
      if (id === to) { const out = [to]; while (out[0] !== from) out.unshift(came.get(out[0])); return out; }
      if (done.has(id)) continue;
      done.add(id);
      for (const n of new Set([...N[id].next, ...N[id].prev])) {
        const c = cost.get(id) + Math.hypot(N[n].x - N[id].x, N[n].z - N[id].z) * (N[n].width < 5 ? 1.5 : 1) * (N[id].next.includes(n) ? 1 : wrongWay);
        if (c >= (cost.get(n) ?? Infinity)) continue;
        cost.set(n, c); came.set(n, id);
        /** @type {[number, number]} */
        const e = [c + Math.hypot(goal.x - N[n].x, goal.z - N[n].z), n];
        let i = heap.push(e) - 1;
        while (i && heap[(i - 1) >> 1][0] > e[0]) { heap[i] = heap[(i - 1) >> 1]; i = (i - 1) >> 1; }
        heap[i] = e;
      }
    }
    return [];
  }
}

/**
 * Return [minX, minZ, maxX, maxZ] of a flat ring.
 * @param {number[]} p
 * @returns {[number,number,number,number]}
 */
export function bounds(p) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); }
  return [a, b, c, d];
}

/**
 * Return the smallest edge-aligned box around a ring; u is its long axis.
 * @param {number[]} p
 * @returns {{x:number,z:number,ux:number,uz:number,l:number,s:number}}
 */
function orientedBox(p) {
  let best = { x: 0, z: 0, ux: 1, uz: 0, l: 1e6, s: 1e6 };
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length, dx = p[j] - p[i], dz = p[j + 1] - p[i + 1], len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const ux = dx / len, uz = dz / len;
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (let k = 0; k < p.length; k += 2) {
      const u = p[k] * ux + p[k + 1] * uz, v = -p[k] * uz + p[k + 1] * ux;
      a = Math.min(a, u); b = Math.max(b, u); c = Math.min(c, v); d = Math.max(d, v);
    }
    if ((b - a) * (d - c) >= best.l * best.s) continue;
    const u = (a + b) / 2, v = (c + d) / 2, x = u * ux - v * uz, z = u * uz + v * ux;
    best = b - a >= d - c ? { x, z, ux, uz, l: b - a, s: d - c } : { x, z, ux: -uz, uz: ux, l: d - c, s: b - a };
  }
  return best;
}
