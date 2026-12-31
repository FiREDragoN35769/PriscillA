import { Capacitor, registerPlugin } from "@capacitor/core";

export type AssetKind = "body" | "background";
export interface LinkedFolder { linked: boolean; name: string }
export interface FolderModel { id: string; name: string; size: number }
export interface DeviceModelEntry { path: string; name: string; size: number; isDirectory: boolean }
export interface DeviceBrowserResult { current: string; parent: string; entries: DeviceModelEntry[] }

export interface SelectedModel { blob: Blob; name: string }
interface ModelSelection { cancelled?: boolean; filePath?: string; token?: string; name?: string }
interface EdenAssetsPlugin {
  getFolders(): Promise<Record<AssetKind, LinkedFolder>>;
  getStorageAccess(): Promise<{ granted: boolean }>;
  requestStorageAccess(): Promise<{ granted: boolean }>;
  chooseFolder(options: { kind: AssetKind }): Promise<LinkedFolder & { cancelled?: boolean }>;
  listModels(options: { kind: AssetKind }): Promise<{ models: FolderModel[] }>;
  useModel(options: { kind: AssetKind; id: string }): Promise<ModelSelection>;
  pickModel(options: { kind: AssetKind }): Promise<ModelSelection>;
  browseDeviceFiles(options: {path?: string}): Promise<DeviceBrowserResult>;
  useDeviceFile(options: {kind: AssetKind;path: string}): Promise<ModelSelection>;
  releaseModel(options: { token: string }): Promise<void>;
}
const EdenAssets = registerPlugin<EdenAssetsPlugin>("EdenAssets");
export const hasFolderAccess = () => Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("EdenAssets");
export const linkedFolders = () => EdenAssets.getFolders();
export const getEdenStorageAccess = () => EdenAssets.getStorageAccess();
export const requestEdenStorageAccess = () => EdenAssets.requestStorageAccess();
export const chooseAssetFolder = (kind: AssetKind) => EdenAssets.chooseFolder({ kind });

/** List GLBs in the folder the user granted to PriscillA, rather than a blank download picker. */
export async function listModelsInFolder(kind: AssetKind): Promise<FolderModel[]> {
  const result = await EdenAssets.listModels({ kind });
  return Array.isArray(result.models) ? result.models : [];
}

async function receiveModel(result: ModelSelection): Promise<SelectedModel | undefined> {
  if (result.cancelled) return undefined;
  try {
    if (!result.filePath || !result.token) throw new Error("The selected model was not returned.");
    const response = await fetch(Capacitor.convertFileSrc(result.filePath));
    if (!response.ok) throw new Error("The selected model could not be read.");
    return { blob: await response.blob(), name: result.name || "Imported GLB" };
  } finally {
    if (result.token) await EdenAssets.releaseModel({ token: result.token }).catch(() => undefined);
  }
}

/** Import and activate an item visible in the linked folder. Native validates its document ID. */
export async function useModelFromFolder(kind: AssetKind, id: string): Promise<SelectedModel> {
  const selected = await receiveModel(await EdenAssets.useModel({ kind, id }));
  if (!selected) throw new Error("Model selection was cancelled.");
  return selected;
}

/** Fallback for Android providers that cannot enumerate a granted folder. */
export async function chooseModelFromFolder(kind: AssetKind): Promise<SelectedModel | undefined> {
  return receiveModel(await EdenAssets.pickModel({ kind }));
}
export async function pickAssetFromFolder(kind: AssetKind): Promise<Blob | undefined> {
  return (await chooseModelFromFolder(kind))?.blob;
}

/** Optional direct shared-storage browsing for devices whose media picker denies its own URI. */
export const browseEdenDeviceFiles = (path = "") => EdenAssets.browseDeviceFiles({ path });
export async function useEdenDeviceFile(kind: AssetKind, path: string): Promise<SelectedModel> {
  const selected = await receiveModel(await EdenAssets.useDeviceFile({ kind, path }));
  if (!selected) throw new Error("Model selection cancelled.");
  return selected;
}
