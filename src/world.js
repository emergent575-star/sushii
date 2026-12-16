import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { cutGeometry } from './meshcut.js';
import { bindPose } from './rig.js';
import { DISHES } from './data.js';

export const CENTER = new THREE.Vector3(16, 0, -4);

// Key spots (world units of the kit)
export const SPOTS = {
  chefHome: [16, -6.2],
  board: { p: [12.2, -5.1], yaw: -Math.PI / 2 },
  stove: { p: [18.6, -10.3], yaw: Math.PI },
  prep: { p: [14.2, -10.3], yaw: Math.PI },
  fridge: { p: [22.0, -10.2], yaw: Math.PI },
  spawn: [16, 10.5],
  queue: [[16, 5.4], [14.2, 6.0], [17.8, 6.0], [12.4, 6.4]],
};

// Seats: where the customer sits, where they face, where the dish goes, and where the chef stands to serve.
export const SEATS = [
  { id: 1, sit: [13.45, 2.55], yaw: Math.PI, dish: [13.45, 1.93, -0.55], chef: [13.45, -2.5], chefYaw: 0, path: [[13.45, 4.2]], hop: 1.0 },
  { id: 2, sit: [15.3, 2.55], yaw: Math.PI, dish: [15.3, 1.93, -0.55], chef: [15.3, -2.5], chefYaw: 0, path: [[15.3, 4.2]], hop: 1.0 },
  { id: 3, sit: [17.2, 2.55], yaw: Math.PI, dish: [17.2, 1.93, -0.55], chef: [17.2, -2.5], chefYaw: 0, path: [[17.2, 4.2]], hop: 1.0 },
  { id: 4, sit: [19.1, 2.55], yaw: Math.PI, dish: [19.1, 1.93, -0.55], chef: [19.1, -2.5], chefYaw: 0, path: [[19.1, 4.2]], hop: 1.0 },
  { id: 5, sit: [7.9, -9.75], yaw: 0, dish: [8.2, 1.37, -8.5], chef: [10.0, -9.1], chefYaw: -Math.PI / 2, chefPath: [[12.0, -9.1]], path: [[7.0, 4.0], [6.9, -10.4], [7.9, -10.4]], hop: 0.62 },
  { id: 6, sit: [24.1, -9.85], yaw: 0, dish: [23.9, 1.37, -8.5], chef: [22.1, -9.1], chefYaw: Math.PI / 2, chefPath: [[20.2, -9.1]], path: [[25.1, 4.0], [25.1, -10.5], [24.1, -10.5]], hop: 0.62 },
];

export async function loadWorld(url, onProgress) {
  const gltf = await new GLTFLoader().loadAsync(url, (e) => {
    // some hosts send no length: fall back to the known size of the kit
    onProgress?.(e.loaded / (e.total || 11.7e6));
  });
  const root = gltf.scene;
  root.updateMatrixWorld(true);

  // ---- environment: bake transforms, cut out display food
  const envGroup = new THREE.Group();
  const envMeshes = [];
  root.traverse((o) => {
    if (o.isMesh && !o.isSkinnedMesh && /^Object_(248|249|250)$/.test(o.name)) envMeshes.push(o);
  });
  const dishBoxes = DISHES.map((d) => new THREE.Box3(new THREE.Vector3(d.box[0], 1.935, -1.5), new THREE.Vector3(d.box[1], 3.6, 0.6)));
  const tableBoxes = [
    new THREE.Box3(new THREE.Vector3(7.0, 1.39, -9.35), new THREE.Vector3(9.5, 2.8, -7.8)),
    new THREE.Box3(new THREE.Vector3(22.6, 1.39, -9.45), new THREE.Vector3(25.3, 2.9, -7.8)),
  ];
  const dishParts = DISHES.map(() => []);
  for (const m of envMeshes) {
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    if (m.name !== 'Object_250') {
      dishBoxes.forEach((bx, i) => {
        const part = cutGeometry(g, [bx], true);
        if (part.attributes.position.count) dishParts[i].push(new THREE.Mesh(part, m.material));
      });
      const kept = cutGeometry(g, [...dishBoxes, ...tableBoxes], false);
      const mesh = new THREE.Mesh(kept, m.material);
      envGroup.add(mesh);
    } else {
      envGroup.add(new THREE.Mesh(g, m.material));
    }
  }
  // tuna on the cutting board stays as decoration
  const tuna = root.getObjectByName('Object_246');
  if (tuna) {
    const g = tuna.geometry.clone().applyMatrix4(tuna.matrixWorld);
    envGroup.add(new THREE.Mesh(g, tuna.material));
  }

  // dish templates: origin at bottom-centre
  const dishTemplates = {};
  DISHES.forEach((d, i) => {
    const grp = new THREE.Group();
    const box = new THREE.Box3();
    dishParts[i].forEach((m) => box.expandByObject(m));
    const c = box.getCenter(new THREE.Vector3());
    dishParts[i].forEach((m) => {
      m.geometry.translate(-c.x, -box.min.y, -c.z);
      grp.add(m);
    });
    grp.userData.size = box.getSize(new THREE.Vector3());
    dishTemplates[d.id] = grp;
  });

  // ---- characters
  const armatures = [];
  root.traverse((o) => {
    if (/^CharacterArmature/.test(o.name)) armatures.push(o);
  });
  const order = ['CharacterArmature_45', 'CharacterArmature002_90', 'CharacterArmature003_135', 'CharacterArmature005_180', 'CharacterArmature006_225'];
  armatures.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  const holder = new THREE.Scene();
  const templates = armatures.map((arm) => {
    const wp = arm.getWorldPosition(new THREE.Vector3());
    const wrap = new THREE.Group();
    holder.add(wrap);
    wrap.position.set(wp.x, 0, wp.z);
    wrap.updateMatrixWorld(true);
    wrap.attach(arm);
    const e = new THREE.Euler().setFromQuaternion(arm.quaternion, 'YXZ');
    arm.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -e.y));
    arm.position.set(0, 0, 0);
    arm.traverse((o) => {
      if (o.isSkinnedMesh) {
        bindPose(o);
        o.frustumCulled = false;
      }
      if (o.isMesh) o.frustumCulled = false;
    });
    wrap.position.set(0, 0, 0);
    wrap.updateMatrixWorld(true);
    // measure height in bind pose
    let head = null;
    arm.traverse((o) => { if (/^Head_/.test(o.name) && o.isBone) head = o; });
    wrap.userData.headY = head ? head.getWorldPosition(new THREE.Vector3()).y : 2.2;
    return wrap;
  });

  return { envGroup, dishTemplates, templates };
}

export function cloneCharacter(template) {
  const c = SkeletonUtils.clone(template);
  c.userData = { ...template.userData };
  c.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
  return c;
}

export function renderIcons(dishTemplates) {
  const size = 192;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size);
  r.setPixelRatio(1);
  r.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x5a4636, 2.6));
  const d = new THREE.DirectionalLight(0xffffff, 1.6);
  d.position.set(2, 5, 4);
  scene.add(d);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const icons = {};
  for (const id in dishTemplates) {
    const obj = dishTemplates[id].clone();
    scene.add(obj);
    const sz = dishTemplates[id].userData.size;
    const rad = Math.max(sz.x, sz.z, sz.y * 1.4) * 0.62;
    const dist = rad / Math.tan((15 * Math.PI) / 180);
    cam.position.set(0, sz.y * 0.5 + dist * 0.62, dist * 0.78);
    cam.lookAt(0, sz.y * 0.35, 0);
    r.render(scene, cam);
    icons[id] = r.domElement.toDataURL('image/png');
    scene.remove(obj);
  }
  r.dispose();
  r.forceContextLoss?.();
  return icons;
}
