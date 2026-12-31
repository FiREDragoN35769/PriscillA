import * as THREE from "three";

export type WingSide = "left" | "right";

/** Recognize wings exported by Daz, Blender, and GardeN without guessing from a body mesh. */
export function wingSideFromName(name: string): WingSide | null {
  const n = name.split(/[|:]/).pop()!.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!n.includes("wing")) return null;
  if (/leftwing|wingleft|^lwing|wingl(?:[0-9]|$)|wingsl(?:[0-9]|$)/.test(n)) return "left";
  if (/rightwing|wingright|^rwing|wingr(?:[0-9]|$)|wingsr(?:[0-9]|$)/.test(n)) return "right";
  return null;
}

export type WingPivot = { pivot: THREE.Group; rest: THREE.Quaternion; side: WingSide };

/**
 * A rig-free fallback for wings exported as independent rigid GLB meshes/groups.
 * Parent each wing at its inner edge while preserving its original world transform.
 * Never reparent skinned wing meshes: doing so could damage an existing bind pose.
 * This changes only the in-memory scene; the imported GLB is not rewritten.
 */
export function createRigidWingPivots(model: THREE.Object3D): Partial<Record<WingSide, WingPivot>> {
  const candidates: { node: THREE.Object3D; side: WingSide }[] = [];
  model.updateWorldMatrix(true, true);
  model.traverse(node => {
    if (node === model || !node.parent || (node as THREE.Bone).isBone) return;
    const side = wingSideFromName(node.name);
    if (!side) return;
    let ancestor: THREE.Object3D | null = node.parent;
    while (ancestor && ancestor !== model) {
      if (wingSideFromName(ancestor.name) === side) return;
      ancestor = ancestor.parent;
    }
    let hasGeometry = false;
    let hasSkin = false;
    node.traverse(child => {
      if ((child as THREE.Mesh).isMesh) hasGeometry = true;
      if ((child as THREE.SkinnedMesh).isSkinnedMesh || (child as THREE.Bone).isBone) hasSkin = true;
    });
    if (hasGeometry && !hasSkin) candidates.push({ node, side });
  });
  const result: Partial<Record<WingSide, WingPivot>> = {};
  for (const side of ["left", "right"] as const) {
    const candidate = candidates.find(item => item.side === side && item.node.parent);
    if (!candidate) continue;
    const { node } = candidate;
    const parent = node.parent!;
    const box = new THREE.Box3().setFromObject(node);
    if (box.isEmpty()) continue;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const rootX = center.x >= model.getWorldPosition(new THREE.Vector3()).x ? box.min.x : box.max.x;
    const hingeWorld = new THREE.Vector3(rootX, box.min.y + size.y * 0.28, center.z);
    const hingeLocal = parent.worldToLocal(hingeWorld);
    const pivot = new THREE.Group();
    pivot.name = `EdeNWingHinge_${side}`;
    parent.add(pivot);
    pivot.position.copy(hingeLocal);
    pivot.updateWorldMatrix(true, true);
    pivot.attach(node);
    result[side] = { pivot, rest: pivot.quaternion.clone(), side };
  }
  if (!result.left || !result.right) {
    // Avoid misleading one-sided flapping if only one wing is independently movable.
    disposeRigidWingPivots(result);
    return {};
  }
  return result;
}

export function disposeRigidWingPivots(pivots: Partial<Record<WingSide, WingPivot>>) {
  for (const item of Object.values(pivots)) {
    if (!item) continue;
    const { pivot } = item;
    const parent = pivot.parent;
    if (!parent) continue;
    while (pivot.children.length) parent.attach(pivot.children[0]);
    parent.remove(pivot);
  }
}
