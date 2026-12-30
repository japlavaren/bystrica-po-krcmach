import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.179.1/build/three.module.min.js';

/** @typedef {[number,number,number]} Point */

/** The one material of all people and their vehicles; colours are stored in the geometry. */
export const material = new THREE.MeshLambertMaterial({ vertexColors: true });

/** Collects simple coloured shapes into one geometry. */
export class Shape {
  /**
   * Start with no shapes.
   * @param {boolean} rough use few triangles and leave out tiny details, for figures seen from far away
   */
  constructor(rough = false) {
    this.rough = rough;
    /** @type {number[]} */ this.pos = [];
    /** @type {number[]} */ this.nor = [];
    /** @type {number[]} */ this.col = [];
  }

  /**
   * Append a geometry in one colour.
   * @param {THREE.BufferGeometry} geometry
   * @param {number} color
   * @returns {void}
   */
  add(geometry, color) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry, c = new THREE.Color(color);
    this.pos.push(...g.attributes.position.array); this.nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) this.col.push(c.r, c.g, c.b);
  }

  /**
   * Append a round bar between two points.
   * @param {Point} a
   * @param {Point} b
   * @param {number} ra radius at the first point
   * @param {number} rb radius at the second point
   * @param {number} color
   * @returns {void}
   */
  tube(a, b, ra, rb, color) {
    if (this.rough && Math.max(ra, rb) < 0.012) return;
    const from = new THREE.Vector3(...a), way = new THREE.Vector3(...b).sub(from), length = way.length();
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
    this.add(new THREE.CylinderGeometry(rb, ra, length, this.rough ? 4 : 8, 1, this.rough).translate(0, length / 2, 0).applyQuaternion(turn).translate(...a), color);
  }

  /**
   * Append an ellipsoid, tilted around the x axis.
   * @param {Point} at
   * @param {Point} size half sizes
   * @param {number} color
   * @param {number} tilt
   * @param {number} cut how much of the ellipsoid is kept from the top, 1 for all of it
   * @returns {void}
   */
  ball(at, size, color, tilt = 0, cut = 1) {
    if (this.rough && Math.max(...size) < 0.045) return;
    this.add(new THREE.SphereGeometry(1, this.rough ? 6 : 12, this.rough ? 4 : cut < 1 ? 6 : 8, 0, Math.PI * 2, 0, Math.PI * cut).scale(...size).rotateX(tilt).translate(...at), color);
  }

  /**
   * Append a box, tilted around the x axis.
   * @param {Point} at
   * @param {Point} size
   * @param {number} color
   * @param {number} tilt
   * @returns {void}
   */
  box(at, size, color, tilt = 0) { this.add(new THREE.BoxGeometry(...size).rotateX(tilt).translate(...at), color); }

  /**
   * Return everything added so far as one geometry.
   * @returns {THREE.BufferGeometry}
   */
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

/**
 * Merge a figure and its moving parts, in their current pose, into one geometry.
 * @param {THREE.Mesh} mesh
 * @returns {THREE.BufferGeometry}
 */
export function bake(mesh) {
  const s = new Shape();
  /** @type {(g:THREE.BufferGeometry)=>void} Append a coloured geometry. */
  const append = g => { s.pos.push(...g.attributes.position.array); s.nor.push(...g.attributes.normal.array); s.col.push(...g.attributes.color.array); };
  append(mesh.geometry);
  for (const child of /** @type {THREE.Mesh[]} */ (mesh.children)) { child.updateMatrix(); append(child.geometry.clone().applyMatrix4(child.matrix)); }
  return s.build();
}

/**
 * Switch a figure between moving parts and a single still mesh, which is much cheaper to draw far away.
 * @param {THREE.Mesh} mesh
 * @param {boolean} near
 * @returns {void}
 */
export function detail(mesh, near) {
  const { close, far } = mesh.userData.rig, wanted = near ? close : far;
  if (mesh.geometry === wanted) return;
  mesh.geometry = wanted;
  for (const child of mesh.children) child.visible = near;
}
