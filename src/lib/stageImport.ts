// Android document providers often report GLB files as application/octet-stream
// (or another MIME type). Keep the picker open and validate the actual bytes.
export async function readStageGlb(blob: Blob): Promise<ArrayBuffer> {
  if (blob.size < 20) throw new Error("Choose a complete GLB model from Download/PriscillA/Characters or Environments.");
  const header = new DataView(await blob.slice(0, 20).arrayBuffer());
  const declaredLength = header.getUint32(8, true);
  if (header.getUint32(0, true) !== 0x46546c67 ||
      header.getUint32(4, true) !== 2 ||
      declaredLength < 20 ||
      declaredLength > blob.size ||
      header.getUint32(16, true) !== 0x4e4f534a) {
    throw new Error("This is not a complete GLB 2.0 model; export it as GLB in GardeN of PriscillA first.");
  }
  // Some exporters add bytes after the declared GLB length. Read only the
  // declared model and skip extra bytes instead of rejecting the whole file.
  return blob.slice(0, declaredLength).arrayBuffer();
}
