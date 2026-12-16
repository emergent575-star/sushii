import * as THREE from 'three';

// Split triangles of a mesh geometry by testing each triangle's centroid against boxes.
export function cutGeometry(geom, boxes, keepInside) {
  const g = geom.index ? geom.toNonIndexed() : geom;
  const pos = g.attributes.position;
  const n = pos.count / 3;
  const keep = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < n; t++) {
    a.fromBufferAttribute(pos, t * 3);
    b.fromBufferAttribute(pos, t * 3 + 1);
    c.fromBufferAttribute(pos, t * 3 + 2);
    const m = a.add(b).add(c).multiplyScalar(1 / 3);
    let inside = false;
    for (const bx of boxes) if (bx.containsPoint(m)) { inside = true; break; }
    if (inside === keepInside) keep.push(t);
  }
  const out = new THREE.BufferGeometry();
  for (const name in g.attributes) {
    const src = g.attributes[name];
    const isz = src.itemSize;
    const arr = new src.array.constructor(keep.length * 3 * isz);
    const stride = 3 * isz;
    for (let i = 0; i < keep.length; i++) {
      const off = keep[i] * stride;
      arr.set(src.array.subarray(off, off + stride), i * stride);
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, isz, src.normalized));
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}
