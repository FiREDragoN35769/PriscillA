import * as THREE from "three";

/**
 * Center an imported Garden scene for PriscillA without rewriting the original GLB.
 * The floor is placed at y=0 so PriscillA's character can stand in the environment.
 * Keeping the original glTF scene inside a wrapper preserves its animations.
 */
export function centerEdenEnvironment(model: THREE.Object3D): THREE.Group {
  const stage = new THREE.Group();
  stage.add(model);
  const bounds = new THREE.Box3().setFromObject(model);
  if (bounds.isEmpty()) return stage;
  const center = bounds.getCenter(new THREE.Vector3());
  if (![center.x, center.z, bounds.min.y].every(Number.isFinite)) return stage;
  stage.position.set(-center.x, -bounds.min.y, -center.z);
  stage.updateMatrixWorld(true);
  return stage;
}

/** Fit the entire imported environment to PriscillA's current portrait/landscape viewport. */
export function frameEdenEnvironment(camera: THREE.PerspectiveCamera, environment: THREE.Object3D): boolean {
  const bounds = new THREE.Box3().setFromObject(environment);
  if (bounds.isEmpty()) return false;
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  if (![size.x, size.y, size.z, center.x, center.y, center.z].every(Number.isFinite)) return false;
  const halfVertical = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
  const halfHorizontal = halfVertical * camera.aspect;
  if (halfVertical <= 0 || halfHorizontal <= 0) return false;
  // Account for near-side depth, portrait screens, and a comfortable border.
  const distance = Math.max(2, size.y / (2 * halfVertical), size.x / (2 * halfHorizontal)) * 1.3 + size.z * 0.5;
  camera.position.set(center.x, center.y, center.z + distance);
  camera.lookAt(center);
  camera.far = Math.max(10000, distance * 4 + size.length() * 2);
  camera.updateProjectionMatrix();
  return true;
}

/**
 * Frame PriscillA herself when a body is present. Huge environments and outstretched
 * wings must not force the companion to become a tiny figure in the distance.
 * The environment stays in the scene as a background, and can be explored later.
 */
export function frameEdenCompanion(camera: THREE.PerspectiveCamera, body: THREE.Object3D): boolean {
  const bounds = new THREE.Box3().setFromObject(body);
  if (bounds.isEmpty()) return false;
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  if (![size.x, size.y, size.z, center.x, center.y, center.z].every(Number.isFinite) || size.y <= 0) return false;
  const vertical = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const horizontal = vertical * camera.aspect;
  if (vertical <= 0 || horizontal <= 0) return false;
  // Frame the torso and face, not the full wingspan or entire imported room.
  const visibleWidth = Math.min(size.x, size.y * 0.57);
  const distance = Math.max(1.8, size.y / (2 * vertical), visibleWidth / (2 * horizontal)) * 1.18 +
    Math.min(size.z * 0.2, 0.5);
  camera.position.set(center.x, center.y, center.z + distance);
  camera.lookAt(center);
  camera.far = Math.max(camera.far, distance * 4 + size.length() * 2);
  camera.updateProjectionMatrix();
  return true;
}
