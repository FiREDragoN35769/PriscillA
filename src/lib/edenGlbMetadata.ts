export interface EdenGlbMetadata {
  generator: string | null;
  gltfVersion: string | null;
  hasDazOriginProof: false;
}

/** Read only the small JSON chunk, without copying any large GLB mesh or texture. */
export function readEdenGlbMetadata(buffer: ArrayBuffer): EdenGlbMetadata {
  const empty: EdenGlbMetadata = { generator: null, gltfVersion: null, hasDazOriginProof: false };
  if (buffer.byteLength < 20) return empty;
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 ||
      view.getUint32(8, true) !== buffer.byteLength || view.getUint32(16, true) !== 0x4e4f534a) {
    return empty;
  }
  const length = view.getUint32(12, true);
  // Avoid parsing unexpected massive chunks even if the mesh itself is huge.
  if (length < 2 || length > 8 * 1024 * 1024 || 20 + length > buffer.byteLength) return empty;
  try {
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, length)));
    const asset: unknown = json?.asset;
    if (!asset || typeof asset !== "object") return empty;
    const details = asset as { generator?: unknown; version?: unknown };
    const generator = typeof details.generator === "string" ? details.generator.slice(0, 200) : null;
    const gltfVersion = typeof details.version === "string" ? details.version.slice(0, 20) : null;
    return { generator, gltfVersion, hasDazOriginProof: false };
  } catch {
    return empty;
  }
}


/** Inspect the actual GLB 2.0 JSON before Three.js interprets its skinning.
 * This distinguishes a missing skin export from a skin the viewer cannot use. */
export interface EdenGlbRigStructure {
  skinCount: number;
  jointCount: number;
  skinnedNodeCount: number;
  weightedPrimitiveCount: number;
  meshPrimitiveCount: number;
  animationCount: number;
  unpairedSkinAttributeCount: number;
}

export function readEdenGlbRigStructure(buffer: ArrayBuffer): EdenGlbRigStructure | null {
  if (buffer.byteLength < 20) return null;
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67 ||
      view.getUint32(4, true) !== 2 ||
      view.getUint32(8, true) !== buffer.byteLength ||
      view.getUint32(16, true) !== 0x4e4f534a) return null;
  const length = view.getUint32(12, true);
  if (length < 2 || length > 8 * 1024 * 1024 || 20 + length > buffer.byteLength) return null;
  try {
    const root = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, length)));
    const skins: Array<{ joints?: number[] }> = Array.isArray(root.skins) ? root.skins : [];
    const nodes: Array<{ skin?: number; mesh?: number }> = Array.isArray(root.nodes) ? root.nodes : [];
    const meshes: Array<{ primitives?: Array<{ attributes?: Record<string, number> }> }> =
      Array.isArray(root.meshes) ? root.meshes : [];
    const joints = new Set<number>();
    for (const skin of skins) for (const joint of skin.joints ?? []) {
      if (Number.isInteger(joint)) joints.add(joint);
    }
    let weightedPrimitiveCount = 0;
    let meshPrimitiveCount = 0;
    let unpairedSkinAttributeCount = 0;
    for (const mesh of meshes) for (const primitive of mesh.primitives ?? []) {
      meshPrimitiveCount++;
      const attributes = primitive.attributes ?? {};
      const hasJoints = Number.isInteger(attributes.JOINTS_0);
      const hasWeights = Number.isInteger(attributes.WEIGHTS_0);
      if (hasJoints && hasWeights) weightedPrimitiveCount++;
      else if (hasJoints || hasWeights) unpairedSkinAttributeCount++;
    }
    return {
      skinCount: skins.length,
      jointCount: joints.size,
      skinnedNodeCount: nodes.filter(node => Number.isInteger(node.skin)).length,
      weightedPrimitiveCount,
      meshPrimitiveCount,
      animationCount: Array.isArray(root.animations) ? root.animations.length : 0,
      unpairedSkinAttributeCount,
    };
  } catch {
    return null;
  }
}
