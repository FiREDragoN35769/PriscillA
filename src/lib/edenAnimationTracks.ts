/**
 * Check whether a clip actually animates this specific bone.
 * A clip named "Idle" does not imply it controls every limb.
 */
export function clipDrivesBone(tracks: readonly string[], boneName: string, boneUuid: string): boolean {
  return tracks.some(track => {
    const target = track.replace(/\.(position|rotation|quaternion|scale)(?:\[[^\]]+\])?$/, "");
    return target === boneName || target === boneUuid ||
      target.endsWith("/" + boneName) ||
      target.endsWith("[" + boneName + "]") ||
      target.endsWith(":" + boneName);
  });
}
