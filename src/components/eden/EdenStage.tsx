import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import JSZip from "jszip";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { identifyEdenBone } from "@/lib/edenRig";
import { GardenPoseStudio } from "@/components/eden/GardenPoseStudio";
import { GardenVrPanel } from "@/components/eden/GardenVrPanel";
import {
  applyHeadLook, bodyBoundsFromBox, clampSbsSettings, dragSbsLook, initialSbsLook, keepApartFromViewer,
  keepOutsideBody, loadSbsSettings, phoneHeadLook, saveSbsSettings, sbsCameraFov, sbsEyeSeparation,
  sbsPictureShift, sbsViewports, shiftHeadLook, startHeadLook, stepSbsView, vrActionForHit,
  type BodyBounds, type GardenVrMode, type HeadLookState, type SbsLook, type SbsMoveInput, type SbsSettings,
  type VrAction, type VrHit,
} from "@/lib/gardenVr";
import { applyLimbDrag, resetLimb } from "@/lib/gardenPoseEditor";
import {
  cloneJoints, deletePoseFromLibrary, findPose, importPoseLibrary, listPoses, relaxedStandJoints,
  renamePoseInLibrary, savePoseToLibrary, type GardenJointOffsets, type GardenPose,
} from "@/lib/gardenPoseLibrary";
import {
  createFurnitureParts, furniturePlacement, identifyFurnitureName, sitFurnitureChoice,
  sitPoseIdForFurniture, sitTarget, type FurnitureKind,
} from "@/lib/gardenFurniture";
import {
  BODY_SCAN_HEIGHT, BODY_SCAN_MAX_BYTES, BODY_SCAN_SLOT, clearBodyScanState, defaultBodyScanState,
  fitScanToScene, isSupportedScanFile, loadBodyScanState, moveBodyScanState, rotateBodyScanState,
  saveBodyScanState, scanFormat, scanGreetingMessage, type BodyScanState,
} from "@/lib/gardenBodyScan";
import { readStageGlb } from "@/lib/stageImport";
import { centerEdenEnvironment, frameEdenEnvironment, frameEdenCompanion } from "@/lib/edenEnvironmentFrame";
import { chooseAssetFolder, hasFolderAccess, linkedFolders, chooseModelFromFolder, listModelsInFolder, useModelFromFolder, getEdenStorageAccess, requestEdenStorageAccess, browseEdenDeviceFiles, useEdenDeviceFile } from "@/lib/assetFolders";
import type { AssetKind, FolderModel, DeviceModelEntry } from "@/lib/assetFolders";
import { EdeNMotionController, type EdeNAction } from "@/lib/edenMotion";
import { captureEdenRigRestPose, retargetEdenClips } from "@/lib/edenAnimationRetarget";
import { inspectEdenRig, formatEdenRigReport, type EdenRigReport } from "@/lib/edenRigInspector";
import { readEdenGlbMetadata, readEdenGlbRigStructure } from "@/lib/edenGlbMetadata";
import { loadCompanionSettings, subscribeCompanionSettings } from "@/lib/companionSettings";
import { setEdenAnimationClips } from "@/lib/edenClipLibrary";

const DB = "eden-stage-assets";
const ASSET_STORE = "assets";
export type EdeNMode = "flyby" | "video" | "radius" | "everywhere";
async function store(key: string, blob: Blob) {
  return new Promise<void>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(ASSET_STORE);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(ASSET_STORE, "readwrite");
      tx.objectStore(ASSET_STORE).put(blob, key);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  });
}
async function retrieve(key: string): Promise<Blob | undefined> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(ASSET_STORE);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(ASSET_STORE, "readonly");
      const get = tx.objectStore(ASSET_STORE).get(key);
      get.onsuccess = () => { resolve(get.result); db.close(); };
      get.onerror = () => reject(get.error);
    };
  });
}
async function removeStored(key: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(ASSET_STORE);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(ASSET_STORE, "readwrite");
      tx.objectStore(ASSET_STORE).delete(key);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  });
}
const STAGE_BACKGROUND = 0xb9d9ea;
type GardenXrSession = {
  end(): Promise<void>;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
  inputSources?: ArrayLike<{ gamepad?: { axes?: ArrayLike<number>; buttons?: ArrayLike<{ pressed?: boolean }> } | null }>;
};
type GardenXrSystem = {
  isSessionSupported(mode: string): Promise<boolean>;
  requestSession(mode: string, options?: Record<string, unknown>): Promise<GardenXrSession>;
};
type SbsState = {
  left: THREE.PerspectiveCamera;
  right: THREE.PerspectiveCamera;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  yaw: number;
  pitch: number;
  center: SbsLook;
  headCal: HeadLookState | null;
  settings: SbsSettings;
  move: SbsMoveInput;
  body: BodyBounds | null;
};
type SceneFurnitureEntry = { kind: FurnitureKind; x: number; z: number; yaw: number; existing: boolean; group?: THREE.Group };
const baseMaterialColors = new WeakMap<THREE.Material, THREE.Color>();
/** Scale material colors so Character brightness also changes unlit GLB materials. */
function applyStageBrightness(root: THREE.Object3D | undefined, brightness: number): void {
  if (!root) return;
  root.traverse(child => {
    const mesh = child as THREE.Mesh;
    const list = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of list) {
      const colored = material as THREE.Material & { color?: THREE.Color };
      if (!(colored.color instanceof THREE.Color)) continue;
      let base = baseMaterialColors.get(material);
      if (!base) { base = colored.color.clone(); baseMaterialColors.set(material, base); }
      colored.color.copy(base).multiplyScalar(brightness);
    }
  });
}
const STAGE_TEXTURE_BUDGET_BYTES = 64 * 1024 * 1024;

/** Release GPU geometry, materials and textures for a replaced model. */
function disposeStageObject(root: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>();
  const materials = new Set<THREE.Material>();
  root.traverse(child => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const list = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of list) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });
  textures.forEach(texture => texture.dispose());
  materials.forEach(material => material.dispose());
}

function stageTextureLimit(count: number): number {
  let limit = 2048;
  while (limit > 256 && Math.max(1, count) * limit * limit * 4 > STAGE_TEXTURE_BUDGET_BYTES) limit /= 2;
  return limit;
}

/** Shrink oversized preview textures in memory. The GLB file is not changed. */
function limitStageTextures(root: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>();
  const materials = new Set<THREE.Material>();
  root.traverse(child => {
    const mesh = child as THREE.Mesh;
    const list = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of list) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });
  if (!textures.size) return;
  const limit = stageTextureLimit(textures.size);
  const replacements = new Map<THREE.Texture, THREE.Texture>();
  for (const texture of textures) {
    try {
      const image = texture.image as { width?: number; height?: number } | null;
      const width = Number(image?.width) || 0;
      const height = Number(image?.height) || 0;
      if (!image || !width || !height || (width <= limit && height <= limit)) continue;
      const scale = Math.min(1, limit / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext("2d");
      if (!context) continue;
      context.drawImage(image as CanvasImageSource, 0, 0, canvas.width, canvas.height);
      const small = new THREE.CanvasTexture(canvas);
      small.name = texture.name;
      small.colorSpace = texture.colorSpace;
      small.wrapS = texture.wrapS;
      small.wrapT = texture.wrapT;
      small.magFilter = texture.magFilter;
      small.minFilter = texture.minFilter;
      small.anisotropy = texture.anisotropy;
      small.flipY = texture.flipY;
      small.channel = texture.channel;
      small.offset.copy(texture.offset);
      small.repeat.copy(texture.repeat);
      small.center.copy(texture.center);
      small.rotation = texture.rotation;
      small.needsUpdate = true;
      replacements.set(texture, small);
    } catch {
      // Keep the original texture if this browser cannot copy it to a canvas.
    }
  }
  if (!replacements.size) return;
  let changed = false;
  for (const material of materials) {
    for (const [key, value] of Object.entries(material)) {
      if (value instanceof THREE.Texture && replacements.has(value)) {
        (material as unknown as Record<string, unknown>)[key] = replacements.get(value);
        changed = true;
      }
    }
    if (changed) material.needsUpdate = true;
  }
  for (const oldTexture of replacements.keys()) oldTexture.dispose();
}

export function EdenStage({ assetPanel, videoMode = false, mode = "radius", radiusFeet = 12, onCloseAssetPanel }: {
  assetPanel: AssetKind | null; videoMode?: boolean; mode?: EdeNMode; radiusFeet?: number; onCloseAssetPanel: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const brightnessRef = useRef(loadCompanionSettings().brightness);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const models = useRef<Record<string, THREE.Object3D | undefined>>({});
  const backgroundGeneration = useRef(0);
  const mixers = useRef<Record<string, THREE.AnimationMixer | undefined>>({});
  const motion = useRef<EdeNMotionController | null>(null);
  const embeddedBodyClips = useRef<THREE.AnimationClip[]>([]);
  const animationPacks = useRef(new Map<string, Blob>());
  const retargetedPacks = useRef(new Map<string, THREE.AnimationClip[]>());
  const [clipNames, setClipNames] = useState<string[]>([]);
  const [packNames, setPackNames] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem("eden-animation-packs") || "[]");
      return Array.isArray(saved) ? saved.filter((name): name is string => typeof name === "string") : [];
    } catch { return []; }
  });
  const [status, setStatus] = useState("");
  const [ready, setReady] = useState(false);
  const [available, setAvailable] = useState<FolderModel[]>([]);
  const [listing, setListing] = useState(false);
  const [listError, setListError] = useState("");
  const [rigSummary, setRigSummary] = useState("No PriscillA body loaded.");
  const [rigReport, setRigReport] = useState<EdenRigReport | null>(null);
  const rigReportRef = useRef<EdenRigReport | null>(null);
  const [showRigDetails, setShowRigDetails] = useState(false);
  const [nativeFolders] = useState(hasFolderAccess);
  const [choosing, setChoosing] = useState(false);
  const [allFilesAccess, setAllFilesAccess] = useState(false);
  const [deviceBrowserOpen, setDeviceBrowserOpen] = useState(false);
  const [deviceBrowserBusy, setDeviceBrowserBusy] = useState(false);
  const [deviceLocation, setDeviceLocation] = useState("");
  const [deviceParent, setDeviceParent] = useState("");
  const [deviceEntries, setDeviceEntries] = useState<DeviceModelEntry[]>([]);
  const [folderNames, setFolderNames] = useState<Record<AssetKind, string>>({ body: "", background: "" });
  const [activeNames, setActiveNames] = useState<Record<AssetKind, string>>(() => ({
    body: localStorage.getItem("eden-active-body") || "",
    background: localStorage.getItem("eden-active-background") || "",
  }));
  const [studioOpen, setStudioOpen] = useState(false);
  const [activeLimb, setActiveLimb] = useState<string | null>(null);
  const activeLimbRef = useRef<string | null>(null);
  const [editDraft, setEditDraft] = useState<{ joints: GardenJointOffsets; lower: number }>(() => ({ joints: relaxedStandJoints(), lower: 0 }));
  const editDraftRef = useRef(editDraft);
  const [poses, setPoses] = useState<GardenPose[]>(() => listPoses());
  const posesRef = useRef(poses);
  const [scanState, setScanState] = useState<BodyScanState | null>(() => loadBodyScanState());
  const scanStateRef = useRef(scanState);
  const sceneFurniture = useRef<SceneFurnitureEntry[]>([]);
  const scanGroup = useRef<THREE.Group | null>(null);
  const highlightRef = useRef<{ group: THREE.Group; marker: THREE.Mesh; line: THREE.Line } | null>(null);
  const dragPointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const [vrMode, setVrMode] = useState<GardenVrMode>("off");
  const vrModeRef = useRef<GardenVrMode>("off");
  const [vrPanelOpen, setVrPanelOpen] = useState(false);
  const [xrSupported, setXrSupported] = useState<boolean | null>(null);
  const [xrBusy, setXrBusy] = useState(false);
  const [headTracking, setHeadTracking] = useState<"off" | "waiting" | "on">("off");
  const xrSessionRef = useRef<GardenXrSession | null>(null);
  const xrRigRef = useRef<THREE.Group | null>(null);
  const sbsRef = useRef<SbsState | null>(null);
  const vrSelectRef = useRef<((raycaster: THREE.Raycaster) => void) | null>(null);
  const sbsInteractRef = useRef<(() => void) | null>(null);
  const sbsRecenterRef = useRef<(() => void) | null>(null);
  const sbsPointer = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const xrBodyBounds = useRef<BodyBounds | null>(null);
  const [sbsSettings, setSbsSettings] = useState<SbsSettings>(() => loadSbsSettings());
  const sbsSettingsRef = useRef<SbsSettings>(sbsSettings);
  const sbsKeys = useRef<Set<string>>(new Set());
  const [sbsAdjustOpen, setSbsAdjustOpen] = useState(false);
  const [vrTalking, setVrTalking] = useState(false);
  const vrTalkingRef = useRef(false);
  const [vrReply, setVrReply] = useState("");
  const applySbsSettings = (next: Partial<SbsSettings>) => {
    const saved = saveSbsSettings({ ...sbsSettingsRef.current, ...next });
    sbsSettingsRef.current = saved;
    setSbsSettings(saved);
    const state = sbsRef.current;
    if (state) state.settings = saved;
  };
  useEffect(() => { vrTalkingRef.current = vrTalking; }, [vrTalking]);
  useEffect(() => {
    if (vrMode !== "off") return;
    if (vrTalkingRef.current) {
      vrTalkingRef.current = false;
      window.dispatchEvent(new Event("eden:vr-talk-toggle"));
    }
    setVrTalking(false);
    setVrReply("");
    setSbsAdjustOpen(false);
  }, [vrMode]);
  useEffect(() => {
    if (!assetPanel || !nativeFolders) return;
    if (!folderNames[assetPanel]) { setAvailable([]); setListError(""); return; }
    let cancelled = false;
    setListing(true);
    setListError("");
    void listModelsInFolder(assetPanel).then(models => {
      if (!cancelled) setAvailable(models);
    }).catch(error => {
      if (!cancelled) { setAvailable([]); setListError(String(error)); }
    }).finally(() => { if (!cancelled) setListing(false); });
    return () => { cancelled = true; };
  }, [assetPanel, nativeFolders, folderNames]);
  useEffect(() => {
    if (!nativeFolders) return;
    let cancelled = false;
    void getEdenStorageAccess().then(value => {
      if (!cancelled) setAllFilesAccess(value.granted);
    }).catch(() => {});
    void linkedFolders().then(folders => {
      if (!cancelled) setFolderNames({
        body: folders.body.linked ? folders.body.name : "",
        background: folders.background.linked ? folders.background.name : "",
      });
    }).catch(() => { if (!cancelled) setStatus("Choose your asset folders to grant access."); });
    return () => { cancelled = true; };
  }, [nativeFolders]);

  useEffect(() => {
    const request = (event: Event) => {
      const detail = (event as CustomEvent<{ action: EdeNAction; accepted?: boolean; reason?: string; message?: string; approachViewer?: boolean }>).detail;
      if (!detail) return;
      if (!models.current.body || !motion.current) {
        detail.accepted = false;
        detail.reason = "My 3D body isn't loaded yet.";
        return;
      }
      const controller = motion.current;
      detail.accepted = controller.play(detail.action);
      if (detail.accepted && detail.action === "walk") {
        controller.setWalkTarget(detail.approachViewer ? (cameraRef.current?.position ?? null) : null);
      }
      if (!detail.accepted) {
        const wingAction = ["fly", "flap", "fold"].includes(detail.action);
        const bodyRig = controller.capabilities;
        detail.reason = wingAction
          ? "My wings need movable wing joints or separate wing meshes. Export the wing rig from GardeN."
          : !bodyRig.skinned
          ? rigReportRef.current?.source && rigReportRef.current.source.skinCount > 0 && rigReportRef.current.source.weightedPrimitiveCount > 0
            ? "The GLB contains a skeleton and weights, but PriscillA has not bound them. Open the skeleton inspection report; this may be an importer bug."
            : "This GLB has no usable weighted body rig. Open the skeleton report to see whether the export is missing skin data."
          : ["kneel", "crouch", "sit"].includes(detail.action) && !bodyRig.postureRigged
          ? "Kneeling needs weighted hips, both thighs and both knees. Re-export the complete body skeleton from GardeN."
          : ["wave", "arms"].includes(detail.action) && !bodyRig.armRigged
          ? "My arms are missing skin-bound joints. Check the skeleton export in GardeN."
          : "My legs are missing skin-bound joints. Check the skeleton export in GardeN.";
      } else {
        detail.message = detail.action === "stop" ? "Stopped." :
          detail.action === "idle" ? "Standing still." :
          detail.action === "talk" ? "Speech requested. Sound requires an available voice engine." :
          detail.action === "walk" ? "Walking." :
          detail.action === "fly" ? "Flying." :
          detail.action === "turn" ? "Turning." :
          detail.action === "look" ? "Looking around." :
          "Performing " + detail.action + ".";
      }
    };
    window.addEventListener("eden:motion-request", request);
    return () => window.removeEventListener("eden:motion-request", request);
  }, []);

  useEffect(() => {
    setEdenAnimationClips(clipNames);
  }, [clipNames]);

  useEffect(() => {
    const request = (event: Event) => {
      const detail = (event as CustomEvent<{ name: string; accepted?: boolean; reason?: string }>).detail;
      if (!detail?.name) return;
      if (!models.current.body || !motion.current) {
        detail.accepted = false;
        detail.reason = "My 3D body isn't loaded yet.";
        return;
      }
      detail.accepted = motion.current.playRecordedClip(detail.name);
      if (!detail.accepted) detail.reason = "That animation is not loaded for my current body rig. Import its animation pack first.";
    };
    window.addEventListener("eden:clip-request", request);
    return () => window.removeEventListener("eden:clip-request", request);
  }, []);

  useEffect(() => {
    const clear = () => {
      backgroundGeneration.current += 1;
      const previous = models.current.background;
      if (previous) {
        sceneRef.current?.remove(previous);
        disposeStageObject(previous);
      }
      models.current.background = undefined;
      mixers.current.background?.stopAllAction();
      mixers.current.background = undefined;
      localStorage.removeItem("eden-active-background");
      setActiveNames(names => ({ ...names, background: "" }));
      if (models.current.body && cameraRef.current) {
        frameEdenCompanion(cameraRef.current, models.current.body);
        controlsRef.current?.target.copy(new THREE.Box3().setFromObject(models.current.body).getCenter(new THREE.Vector3()));
        controlsRef.current?.update();
      }
      void removeStored("background").then(() => {
        setStatus("PriscillA backgrounds cleared. Original files and title image were not deleted.");
      }).catch(error => setStatus("Scene background cleared, but cached background deletion failed: " + String(error)));
    };
    window.addEventListener("eden:clear-backgrounds", clear);
    return () => window.removeEventListener("eden:clear-backgrounds", clear);
  }, []);

  useEffect(() => {
    if (mode !== "flyby") window.dispatchEvent(new Event("eden:flyby-stop"));
    motion.current?.setRadiusFeet(mode === "radius" ? radiusFeet : null);
  }, [mode, radiusFeet]);

  useEffect(() => {
    const onAvatarRequest = () => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const body = models.current.body;
      if (!renderer || !scene || !body) return;
      const backdrop = models.current.background;
      const previousVisibility = backdrop?.visible;
      const previousBackground = scene.background;
      const previousTarget = renderer.getRenderTarget();
      const previousClearColor = renderer.getClearColor(new THREE.Color()).clone();
      const previousClearAlpha = renderer.getClearAlpha();
      const target = new THREE.WebGLRenderTarget(160, 160, { format: THREE.RGBAFormat });
      try {
        const box = new THREE.Box3().setFromObject(body);
        const center = box.getCenter(new THREE.Vector3());
        const height = Math.max(0.5, box.getSize(new THREE.Vector3()).y);
        // A head-and-shoulders portrait of PriscillA, not a capture of another app.
        const focus = new THREE.Vector3(center.x, box.min.y + height * 0.73, center.z);
        const portraitCamera = new THREE.PerspectiveCamera(40, 1, 0.01, 200);
        portraitCamera.position.copy(focus).add(new THREE.Vector3(0, 0, height * 0.85));
        portraitCamera.lookAt(focus);
        if (backdrop) backdrop.visible = false;
        scene.background = null;
        renderer.setRenderTarget(target);
        renderer.setClearColor(0x000000, 0);
        renderer.clear();
        renderer.render(scene, portraitCamera);
        const pixels = new Uint8Array(160 * 160 * 4);
        renderer.readRenderTargetPixels(target, 0, 0, 160, 160, pixels);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 160;
        const context = canvas.getContext("2d");
        if (!context) return;
        const image = context.createImageData(160, 160);
        for (let y = 0; y < 160; y++) {
          const source = (159 - y) * 160 * 4;
          image.data.set(pixels.subarray(source, source + 160 * 4), y * 160 * 4);
        }
        context.putImageData(image, 0, 0);
        // PNG retains the transparent background. JPEG flattened the bubble
        // portrait against black and made the figure appear dark or ghosted.
        const encoded = canvas.toDataURL("image/png").split(",")[1];
        window.dispatchEvent(new CustomEvent("eden:avatar-ready", { detail: { base64: encoded } }));
      } catch {
        // The native PriscillA bubble keeps its gold fallback if a GPU capture fails.
      } finally {
        renderer.setRenderTarget(previousTarget);
        renderer.setClearColor(previousClearColor, previousClearAlpha);
        scene.background = previousBackground;
        if (backdrop && previousVisibility !== undefined) backdrop.visible = previousVisibility;
        target.dispose();
      }
    };
    window.addEventListener("eden:request-avatar", onAvatarRequest);
    return () => window.removeEventListener("eden:request-avatar", onAvatarRequest);
  }, []);

  const testMotion = (action: EdeNAction) => {
    const detail: { action: EdeNAction; accepted?: boolean; reason?: string } = { action };
    window.dispatchEvent(new CustomEvent("eden:motion-request", { detail }));
    setStatus(detail.accepted ? "" : (detail.reason ?? "Motion is not available for this body."));
    onCloseAssetPanel();
  };

  const grantFiles = async () => {
    setChoosing(true);
    setStatus("Android will ask you to choose whether to allow PriscillA to access all files.");
    try {
      const result = await requestEdenStorageAccess();
      setAllFilesAccess(result.granted);
      setStatus(result.granted
        ? "All files access enabled. Opening PriscillA's direct phone/SD browser."
        : "Android did not grant All files access. Individual file and folder selection remains available.");
      if (result.granted) await browseDevice();
    } catch (error) {
      setStatus("Android could not open file access settings: " + String(error));
    } finally { setChoosing(false); }
  };
  const browseDevice = async (path = "") => {
    setDeviceBrowserOpen(true);
    setDeviceBrowserBusy(true);
    setStatus("Opening phone and SD storage...");
    try {
      const listing = await browseEdenDeviceFiles(path);
      setDeviceLocation(listing.current);
      setDeviceParent(listing.parent);
      setDeviceEntries(listing.entries);
      setStatus(listing.entries.length ? "" : "No models or folders here.");
    } catch (error) {
      setStatus("Device storage could not be opened: " + String(error));
    } finally { setDeviceBrowserBusy(false); }
  };
  const importDevice = async (kind: AssetKind, path: string) => {
    setChoosing(true);
    setStatus("Reading selected GLB directly from device storage...");
    try {
      const model = await useEdenDeviceFile(kind, path);
      await load(kind, model.blob, true, model.name);
      setDeviceBrowserOpen(false);
    } catch (error) {
      setStatus("Could not import device GLB: " + String(error));
    } finally { setChoosing(false); }
  };
  const linkFolder = async (kind: AssetKind) => {
    setChoosing(true);
    setStatus("Choose an asset folder, then tap Use this folder and Allow.");
    try {
      const folder = await chooseAssetFolder(kind);
      if (folder.cancelled) { setStatus("Folder selection cancelled; existing access is unchanged."); return; }
      setFolderNames(previous => ({ ...previous, [kind]: folder.name }));
      setStatus("Folder access saved: " + folder.name + ". You can now import a GLB.");
    } catch (error) { setStatus("Folder access was not saved: " + String(error)); }
    finally { setChoosing(false); }
  };
  useEffect(() => {
    if (!host.current) return;
    const hostElement = host.current;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(STAGE_BACKGROUND);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c4cc, 3.0));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(4, 8, 6); scene.add(sun);
    // White front fill light keeps faces and skin textures readable on every phone.
    const fill = new THREE.DirectionalLight(0xfff4e0, 1.8);
    fill.position.set(-2, 3, 6); scene.add(fill);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 10000);
    camera.position.set(0, 1.5, 4.4);
    camera.lookAt(0, 0.65, 0);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setClearColor(STAGE_BACKGROUND);
    renderer.domElement.style.touchAction = "none";
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Character brightness scales the model colors, so it also works on unlit GLB materials.
    renderer.toneMapping = THREE.LinearToneMapping;
    renderer.toneMappingExposure = 1;
    brightnessRef.current = loadCompanionSettings().brightness;
    applyStageBrightness(models.current.body, brightnessRef.current);
    applyStageBrightness(models.current.background, brightnessRef.current);
    const stopBrightness = subscribeCompanionSettings(settings => {
      brightnessRef.current = settings.brightness;
      applyStageBrightness(models.current.body, brightnessRef.current);
      applyStageBrightness(models.current.background, brightnessRef.current);
    });
    hostElement.appendChild(renderer.domElement);
    sceneRef.current = scene; rendererRef.current = renderer; cameraRef.current = camera;
    // Orbit the camera, not PriscillA's mesh. Two fingers pan/zoom; no touch triggers an animation.
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enableRotate = true;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.minDistance = 0.45;
    controls.maxDistance = 100000;
    controls.maxPolarAngle = Math.PI * 0.96;
    controls.target.set(0, 0.65, 0);
    controls.update();
    controlsRef.current = controls;
    // Camera rig for headset locomotion. In normal and phone VR the rig stays
    // at the origin; in Meta Quest WebXR the rig moves with the thumbstick.
    const xrRig = new THREE.Group();
    xrRig.name = "garden-vr-rig";
    xrRig.add(camera);
    scene.add(xrRig);
    xrRigRef.current = xrRig;
    renderer.xr.enabled = true;
    const xrControllers = [renderer.xr.getController(0), renderer.xr.getController(1)];
    const xrRayGeometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
    for (const controller of xrControllers) {
      const rayLine = new THREE.Line(
        xrRayGeometry,
        new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.65 }),
      );
      rayLine.scale.z = 2.5;
      rayLine.name = "garden-vr-ray";
      controller.add(rayLine);
      controller.addEventListener("selectstart", () => {
        if (!vrSelectRef.current) return;
        controller.updateMatrixWorld(true);
        const rotation = new THREE.Matrix4().extractRotation(controller.matrixWorld);
        const raycaster = new THREE.Raycaster();
        raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
        raycaster.ray.direction.set(0, 0, -1).applyMatrix4(rotation);
        vrSelectRef.current(raycaster);
      });
      xrRig.add(controller);
    }
    const xrReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.012, 0.022, 24),
      new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }),
    );
    xrReticle.position.set(0, 0, -1.2);
    xrReticle.renderOrder = 999;
    xrReticle.visible = false;
    camera.add(xrReticle);
    // Stereo cameras for phone SBS point of view. Both eye pictures come from
    // the same look direction with a small left and right eye offset.
    const sbsLeft = new THREE.PerspectiveCamera(72, 1, 0.01, 10000);
    const sbsRight = new THREE.PerspectiveCamera(72, 1, 0.01, 10000);
    const defaultLook = initialSbsLook(
      { x: camera.position.x, y: camera.position.y, z: camera.position.z },
      { x: 0, y: 1, z: 0 },
    );
    sbsRef.current = {
      left: sbsLeft,
      right: sbsRight,
      position: camera.position.clone(),
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(defaultLook.pitch, defaultLook.yaw, 0, "YXZ")),
      yaw: defaultLook.yaw,
      pitch: defaultLook.pitch,
      center: defaultLook,
      headCal: null,
      settings: sbsSettingsRef.current,
      move: { forward: 0, strafe: 0, up: 0 },
      body: null,
    };
    // Cyan highlight marker and segment for the selected limb. It sits over the
    // scene and does not touch the skinned mesh or its materials.
    const highlightGroup = new THREE.Group();
    highlightGroup.visible = false;
    const highlightMarker = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, depthTest: false, transparent: true, opacity: 0.9 }),
    );
    highlightMarker.renderOrder = 999;
    const highlightLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0x22d3ee, depthTest: false, transparent: true, opacity: 0.85 }),
    );
    highlightLine.renderOrder = 999;
    highlightLine.frustumCulled = false;
    highlightGroup.add(highlightMarker, highlightLine);
    scene.add(highlightGroup);
    highlightRef.current = { group: highlightGroup, marker: highlightMarker, line: highlightLine };
    const updateHighlight = () => {
      const highlight = highlightRef.current;
      const limb = activeLimbRef.current;
      const body = models.current.body;
      if (!highlight) return;
      if (!limb || !body) { highlight.group.visible = false; return; }
      const bones = new Map<string, THREE.Bone>();
      body.traverse(child => {
        if (!(child as THREE.Bone).isBone) return;
        const role = identifyEdenBone(child.name);
        if (role && !bones.has(role)) bones.set(role, child as THREE.Bone);
      });
      const bone = bones.get(limb);
      if (!bone) { highlight.group.visible = false; return; }
      body.updateMatrixWorld(true);
      const start = new THREE.Vector3();
      bone.getWorldPosition(start);
      highlight.marker.position.copy(start);
      const childBone = bone.children.find((child): child is THREE.Bone => (child as THREE.Bone).isBone);
      if (childBone) {
        const end = new THREE.Vector3();
        childBone.getWorldPosition(end);
        const positions = highlight.line.geometry.getAttribute("position") as THREE.BufferAttribute;
        positions.setXYZ(0, start.x, start.y, start.z);
        positions.setXYZ(1, end.x, end.y, end.z);
        positions.needsUpdate = true;
        highlight.line.visible = true;
      } else {
        highlight.line.visible = false;
      }
      highlight.group.visible = true;
    };
    let normalWidth = 0;
    let normalHeight = 0;
    const resize = () => {
      const w = hostElement.clientWidth, h = hostElement.clientHeight;
      if (!w || !h) return;
      const orientationChanged = normalWidth > 0 && Math.abs(w - normalWidth) > 60;
      if (!normalWidth || orientationChanged) {
        normalWidth = w;
        normalHeight = h;
        camera.zoom = 1;
        camera.aspect = w / h;
        if (models.current.body) frameEdenCompanion(camera, models.current.body);
        else if (models.current.background) frameEdenEnvironment(camera, models.current.background);
        const focus = models.current.body || models.current.background;
        if (focus) controls.target.copy(new THREE.Box3().setFromObject(focus).getCenter(new THREE.Vector3()));
      } else {
        // A keyboard changes the canvas height, not PriscillA's intended screen size.
        normalHeight = Math.max(normalHeight, h);
      }
      camera.aspect = w / h;
      camera.zoom = Math.max(1, Math.min(4, normalHeight / h));
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      controls.update();
    };
    type ScoutRun = {
      origin: THREE.Vector3;
      originalYaw: number;
      curve: THREE.CatmullRomCurve3;
      elapsed: number;
      duration: number;
      report: string;
      lastWingRefresh: number;
    };
    let scout: ScoutRun | null = null;
    const flybyState = (active: boolean, status: string, report?: string) => {
      window.dispatchEvent(new CustomEvent("eden:flyby-state", { detail: { active, status, report } }));
    };
    const stopScout = (completed = false) => {
      const current = scout;
      if (!current) return;
      scout = null;
      const body = models.current.body;
      if (body) {
        body.position.copy(current.origin);
        body.rotation.y = current.originalYaw;
        motion.current?.play("stop");
        frameEdenCompanion(camera, body);
        controls.target.copy(new THREE.Box3().setFromObject(body).getCenter(new THREE.Vector3()));
        controls.update();
      }
      flybyState(false, completed ? "PriscillA has returned from her 3D scout route." : "Flyby stopped. PriscillA returned.", current.report);
    };
    const startScout = () => {
      if (scout) stopScout();
      const body = models.current.body;
      const background = models.current.background;
      if (!body) { flybyState(false, "Load PriscillA's body before starting Flyby."); return; }
      if (!background) { flybyState(false, "Load a 3D environment first. Flyby does not use your phone camera."); return; }
      if (!motion.current?.capabilities.wings || !motion.current.play("fly")) {
        flybyState(false, "PriscillA needs working wing joints or separate wing meshes for this flyby. Import the rigged character.");
        return;
      }
      const bounds = new THREE.Box3().setFromObject(background);
      const dimensions = bounds.getSize(new THREE.Vector3());
      if (bounds.isEmpty() || !Number.isFinite(dimensions.length())) {
        flybyState(false, "The loaded environment has no usable 3D bounds.");
        motion.current.play("stop");
        return;
      }
      let meshCount = 0;
      const names: string[] = [];
      background.traverse(child => {
        if (!(child as THREE.Mesh).isMesh) return;
        meshCount++;
        const name = child.name.trim();
        if (name && !names.includes(name) && names.length < 6) names.push(name);
      });
      const origin = body.position.clone();
      const reach = Math.max(1.2, Math.min(4, Math.max(dimensions.x, dimensions.z) * 0.22));
      const rise = Math.max(1.1, Math.min(2.4, dimensions.y * 0.18));
      const point = (x: number, y: number, z: number) => origin.clone().add(new THREE.Vector3(x, y, z));
      const curve = new THREE.CatmullRomCurve3([
        point(0, 0, 0), point(0, rise, -reach * 0.3),
        point(-reach, rise, -reach), point(-reach, rise * 1.2, reach),
        point(reach, rise * 1.2, reach), point(reach, rise, -reach),
        point(0, rise, -reach * 0.3), point(0, 0, 0),
      ]);
      const named = names.length ? " Mesh names include: " + names.join(", ") + "." : "";
      const report = `Loaded virtual environment: ${meshCount} mesh(es); approximate bounds ${dimensions.x.toFixed(1)} × ${dimensions.y.toFixed(1)} × ${dimensions.z.toFixed(1)} scene units.${named} This is a 3D scene survey, not a physical-world scan or AI recognition of objects.`;
      scout = { origin, originalYaw: body.rotation.y, curve, elapsed: 0, duration: 22, report, lastWingRefresh: 0 };
      flybyState(true, "PriscillA is scouting the loaded 3D environment. Follow her on screen.");
    };
    const updateScout = (delta: number) => {
      const current = scout;
      const body = models.current.body;
      if (!current || !body) return;
      current.elapsed += delta;
      const progress = Math.min(1, current.elapsed / current.duration);
      const position = current.curve.getPoint(progress);
      const direction = current.curve.getTangent(progress).normalize();
      body.position.copy(position);
      if (direction.lengthSq() > 0.001) body.rotation.y = Math.atan2(direction.x, direction.z);
      // Fly only on an explicit scout request, with no idle bouncing.
      if (current.elapsed - current.lastWingRefresh >= 4) {
        if (motion.current?.capabilities.wings) motion.current.play("fly");
        current.lastWingRefresh = current.elapsed;
      }
      const focus = position.clone().add(new THREE.Vector3(0, 0.9, 0));
      controls.target.lerp(focus, Math.min(1, delta * 3));
      const behind = direction.multiplyScalar(-3).add(new THREE.Vector3(0, 1.6, 0));
      camera.position.lerp(position.clone().add(behind), Math.min(1, delta * 3));
      if (progress >= 1) stopScout(true);
    };
    const onStopScout = () => stopScout();
    window.addEventListener("eden:flyby-start", startScout);
    window.addEventListener("eden:flyby-stop", onStopScout);
    const observer = new ResizeObserver(resize);
    observer.observe(hostElement);
    resize();
    const contextLost = (event: Event) => { event.preventDefault(); setStatus("Graphics context lost. Reopen the stage to restore rendering."); };
    renderer.domElement.addEventListener("webglcontextlost", contextLost);
    const sbsRaycaster = new THREE.Raycaster();
    const centerPoint = new THREE.Vector2(0, 0);
    sbsInteractRef.current = () => {
      const state = sbsRef.current;
      if (!state) return;
      state.left.updateMatrixWorld(true);
      sbsRaycaster.setFromCamera(centerPoint, state.left);
      vrSelectRef.current?.(sbsRaycaster);
    };
    sbsRecenterRef.current = () => {
      const state = sbsRef.current;
      if (!state) return;
      state.yaw = state.center.yaw;
      state.pitch = state.center.pitch;
      state.headCal = null;
      state.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, "YXZ"));
    };
    let sbsBoundsTick = 0;
    const renderSbs = (delta = 0) => {
      const state = sbsRef.current;
      if (!state) return false;
      const w = hostElement.clientWidth, h = hostElement.clientHeight;
      if (!w || !h) return true;
      const settings = clampSbsSettings(state.settings);
      const keys = sbsKeys.current;
      const keyInput: SbsMoveInput = {
        forward: (keys.has("w") ? 1 : 0) - (keys.has("s") ? 1 : 0),
        strafe: (keys.has("d") ? 1 : 0) - (keys.has("a") ? 1 : 0),
        up: (keys.has("e") ? 1 : 0) - (keys.has("q") ? 1 : 0),
      };
      const move: SbsMoveInput = {
        forward: Math.max(-1, Math.min(1, keyInput.forward + state.move.forward)),
        strafe: Math.max(-1, Math.min(1, keyInput.strafe + state.move.strafe)),
        up: Math.max(-1, Math.min(1, keyInput.up + state.move.up)),
      };
      if (move.forward || move.strafe || move.up) {
        const next = stepSbsView(state.position, state.yaw, move, delta);
        state.position.set(next.x, next.y, next.z);
      }
      const body = models.current.body;
      if (body && (!state.body || sbsBoundsTick++ % 30 === 0)) {
        body.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(body);
        if (!box.isEmpty()) state.body = bodyBoundsFromBox(box);
      }
      if (state.body) {
        const kept = keepOutsideBody({ x: state.position.x, z: state.position.z }, state.body);
        state.position.x = kept.x;
        state.position.z = kept.z;
      }
      const view = sbsViewports(w, h);
      const baseQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, "YXZ"));
      state.quaternion.copy(baseQuaternion);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(baseQuaternion);
      const halfIpd = sbsEyeSeparation(settings) / 2;
      const fov = sbsCameraFov(settings);
      const shiftPx = sbsPictureShift(settings) * view.left.width;
      const eyes: readonly [typeof view.left, THREE.PerspectiveCamera, number][] = [
        [view.left, state.left, -1],
        [view.right, state.right, 1],
      ];
      for (const [eye, cameraForEye, side] of eyes) {
        cameraForEye.position.copy(state.position).addScaledVector(right, side * halfIpd);
        cameraForEye.quaternion.copy(baseQuaternion);
        cameraForEye.fov = fov;
        cameraForEye.aspect = eye.width / eye.height;
        cameraForEye.updateProjectionMatrix();
        if (shiftPx) cameraForEye.setViewOffset(eye.width, eye.height, -side * shiftPx, 0, eye.width, eye.height);
        else cameraForEye.clearViewOffset();
        cameraForEye.updateMatrixWorld(true);
        renderer.setViewport(eye.x, eye.y, eye.width, eye.height);
        renderer.setScissor(eye.x, eye.y, eye.width, eye.height);
        renderer.setScissorTest(true);
        renderer.render(scene, cameraForEye);
      }
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, w, h);
      return true;
    };
    let xrTalkHeld = false;
    let xrBoundsTick = 0;
    const xrLocomotion = (delta: number) => {
      if (!renderer.xr.isPresenting) return;
      const sources = xrSessionRef.current?.inputSources;
      const rig = xrRigRef.current;
      if (!sources || !rig) return;
      for (const source of Array.from(sources)) {
        const buttons = source.gamepad?.buttons;
        if (buttons && buttons.length > 5) {
          const talkPressed = Boolean(buttons[4]?.pressed || buttons[5]?.pressed);
          if (talkPressed && !xrTalkHeld) {
            xrTalkHeld = true;
            setVrTalking(previous => !previous);
            window.dispatchEvent(new Event("eden:vr-talk-toggle"));
          } else if (!talkPressed) {
            xrTalkHeld = false;
          }
        }
        const axes = source.gamepad?.axes;
        if (!axes || axes.length < 2) continue;
        const forwardAxis = axes.length >= 4 ? axes[3] : axes[1];
        const turnAxis = axes.length >= 4 ? axes[2] : axes[0];
        const forwardAmount = Math.abs(forwardAxis) > 0.2 ? -forwardAxis : 0;
        if (forwardAmount) {
          const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
          forward.y = 0;
          if (forward.lengthSq() > 0.0001) {
            forward.normalize();
            rig.position.addScaledVector(forward, forwardAmount * delta * 1.3);
          }
        }
        if (Math.abs(turnAxis) > 0.55) rig.rotation.y -= Math.sign(turnAxis) * delta * 1.6;
      }
      const body = models.current.body;
      if (body && xrBoundsTick++ % 30 === 0) {
        body.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(body);
        if (!box.isEmpty()) xrBodyBounds.current = bodyBoundsFromBox(box, 0.12);
      }
      const bounds = xrBodyBounds.current;
      if (bounds) {
        const world = camera.getWorldPosition(new THREE.Vector3());
        const kept = keepOutsideBody({ x: world.x, z: world.z }, bounds);
        rig.position.x += kept.x - world.x;
        rig.position.z += kept.z - world.z;
      }
    };
    const clock = new THREE.Clock();
    const animate = () => {
      const delta = Math.min(clock.getDelta(), 0.1);
      Object.values(mixers.current).forEach(mixer => mixer?.update(delta));
      motion.current?.update(delta);
      updateHighlight();
      if (renderer.xr.isPresenting) {
        xrReticle.visible = true;
        xrLocomotion(delta);
        renderer.render(scene, camera);
        return;
      }
      xrReticle.visible = false;
      const vr = vrModeRef.current;
      if (vr !== "sbs") updateScout(delta);
      if (vr === "sbs" && renderSbs(delta)) return;
      controls.update();
      renderer.render(scene, camera);
    };
    renderer.setAnimationLoop(animate);
    setReady(true);
    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      if (xrSessionRef.current) {
        const session = xrSessionRef.current;
        xrSessionRef.current = null;
        void session.end().catch(() => undefined);
      }
      xrRigRef.current = null;
      sbsRef.current = null;
      sbsInteractRef.current = null;
      sbsRecenterRef.current = null;
      vrSelectRef.current = null;
      for (const controller of xrControllers) {
        controller.traverse(child => {
          const line = child as THREE.Line;
          line.geometry?.dispose?.();
          const material = line.material as THREE.Material | THREE.Material[] | undefined;
          if (Array.isArray(material)) material.forEach(item => item.dispose());
          else material?.dispose?.();
        });
      }
      camera.remove(xrReticle);
      xrReticle.geometry.dispose();
      (xrReticle.material as THREE.Material).dispose();
      xrBodyBounds.current = null;
      scene.remove(xrRig);
      stopBrightness();
      window.removeEventListener("eden:flyby-start", startScout);
      window.removeEventListener("eden:flyby-stop", onStopScout);
      stopScout();
      if (highlightRef.current) { disposeStageObject(highlightRef.current.group); highlightRef.current = null; }
      sceneFurniture.current.forEach(entry => { if (entry.group) disposeStageObject(entry.group); });
      sceneFurniture.current = [];
      if (scanGroup.current) disposeStageObject(scanGroup.current);
      scanGroup.current = null;
      controls.dispose();
      controlsRef.current = null;
      renderer.domElement.removeEventListener("webglcontextlost", contextLost);
      motion.current?.dispose();
      motion.current = null;
      Object.values(mixers.current).forEach(mixer => mixer?.stopAllAction());
      mixers.current = {};
      Object.values(models.current).forEach(model => { if (model) disposeStageObject(model); });
      models.current = {};
      renderer.dispose(); renderer.domElement.remove();
      sceneRef.current = null; rendererRef.current = null; cameraRef.current = null;
    };
  }, []);
  const load = async (kind: AssetKind, blob: Blob, persist = true, name = "") => {
    if (!sceneRef.current) return;
    const loadingGeneration = backgroundGeneration.current;
    window.dispatchEvent(new Event("eden:flyby-stop"));
    setStatus("Loading " + kind + "...");
    if (kind === "body") { setRigReport(null); rigReportRef.current = null; }
    if (persist) window.dispatchEvent(new CustomEvent("eden:transfer-progress", { detail: { percent: 0, active: true } }));
    try {
      // Free the old model first. Parsing a new large GLB while the old mesh
      // and its textures are still on the GPU can exhaust phone memory.
      const previous = models.current[kind];
      if (previous) {
        sceneRef.current.remove(previous);
        disposeStageObject(previous);
        models.current[kind] = undefined;
      }
      mixers.current[kind]?.stopAllAction();
      mixers.current[kind] = undefined;
      if (kind === "body") { motion.current?.dispose(); motion.current = null; }
      const buffer = await readStageGlb(blob);
      if (persist) window.dispatchEvent(new CustomEvent("eden:transfer-progress", { detail: { percent: 30, active: true } }));
      const exporter = kind === "body" ? readEdenGlbMetadata(buffer).generator : null;
      const rigSource = kind === "body" ? readEdenGlbRigStructure(buffer) : null;
      const gltf = await new GLTFLoader().parseAsync(buffer, "");
      if (kind === "background" && loadingGeneration !== backgroundGeneration.current) {
        disposeStageObject(gltf.scene);
        return;
      }
      // Keep the original file untouched; only shrink the in-memory preview
      // textures so large 4K/8K skins fit inside the Android WebView budget.
      limitStageTextures(gltf.scene);
      const model = gltf.scene;
      const object: THREE.Object3D = kind === "body" ? new THREE.Group() : centerEdenEnvironment(model);
      if (kind === "body") object.add(model);
      if (kind === "background" && gltf.animations.length) {
        const mixer = new THREE.AnimationMixer(model);
        mixer.clipAction(gltf.animations[0]).play();
        mixers.current[kind] = mixer;
      }
      models.current[kind] = object;
      applyStageBrightness(object, brightnessRef.current);
      sceneRef.current.add(object);
      if (kind === "background") {
        object.updateMatrixWorld(true);
        const found: SceneFurnitureEntry[] = [];
        object.traverse(child => {
          const foundKind = identifyFurnitureName(child.name);
          if (!foundKind) return;
          const box = new THREE.Box3().setFromObject(child);
          if (box.isEmpty()) return;
          const center = box.getCenter(new THREE.Vector3());
          if (found.some(entry => entry.kind === foundKind && Math.hypot(entry.x - center.x, entry.z - center.z) < 0.35)) return;
          found.push({ kind: foundKind, x: center.x, z: center.z, yaw: 0, existing: true });
        });
        sceneFurniture.current = [...sceneFurniture.current.filter(entry => !entry.existing), ...found];
      }
      if (kind === "background" && cameraRef.current) {
        if (models.current.body) frameEdenCompanion(cameraRef.current, models.current.body);
        else frameEdenEnvironment(cameraRef.current, object);
      }
      if (kind === "body") {
        const box = new THREE.Box3().setFromObject(object);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        if (Number.isFinite(size.y) && size.y > 0) {
          const scale = 2 / size.y;
          model.scale.multiplyScalar(scale);
          model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        }
        // A large room or wingspan must not make PriscillA herself tiny.
        if (cameraRef.current) frameEdenCompanion(cameraRef.current, object);
      }
      // Keep the orbit pivot aligned with the newly framed model.
      const focus = models.current.body || models.current.background;
      if (focus && controlsRef.current) {
        controlsRef.current.target.copy(new THREE.Box3().setFromObject(focus).getCenter(new THREE.Vector3()));
        controlsRef.current.update();
      }
      if (kind === "body") {
        embeddedBodyClips.current = gltf.animations;
        // Capture the import pose before idle or any restored animation changes joints.
        captureEdenRigRestPose(model);
        motion.current = new EdeNMotionController(object, model, gltf.animations);
        motion.current.setRadiusFeet(mode === "radius" ? radiusFeet : null);
        setClipNames(motion.current.availableClips().slice());
        retargetedPacks.current.clear();
        for (const [label, archive] of animationPacks.current) {
          await loadAnimation(archive, false, label);
        }
        const rig = motion.current.capabilities;
        const report = inspectEdenRig(model, gltf.animations, exporter, rigSource);
        rigReportRef.current = report;
        setRigReport(report);
        const bodyStatus = rig.skinned
          ? `${rig.boneCount} skin-bound joints • Arms: ${rig.armRigged ? "ready" : "missing"} • Legs: ${rig.legRigged ? "ready" : "missing"} • Kneeling: ${rig.postureRigged ? "ready" : "needs knees and hips"}.`
          : rigSource && rigSource.skinCount > 0 && rigSource.weightedPrimitiveCount > 0 && rigSource.skinnedNodeCount > 0
          ? "This GLB contains skin and weights, but PriscillA did not bind them. Open Inspect skeleton and animations for details."
          : rigSource && rigSource.skinCount > 0
          ? "Skeleton metadata found, but skin weights or mesh bindings are incomplete. Inspect the rig report."
          : "The imported GLB has no glTF skin definitions. Inspect the original file or the rigged export.";
        const wingStatus = rig.wingMode === "bones" ? "Wing bones connected." : rig.wingMode === "mesh" ? "Separate wing meshes connected." : "Wings need separate bones or meshes to flap.";
        setRigSummary(`${bodyStatus} ${wingStatus}`);
      }
      if (persist) {
        window.dispatchEvent(new CustomEvent("eden:transfer-progress", { detail: { percent: 70, active: true } }));
        await store(kind, blob);
        if (kind === "background" && loadingGeneration !== backgroundGeneration.current) {
          await removeStored("background");
          return;
        }
        if (name) {
          localStorage.setItem("eden-active-" + kind, name);
          setActiveNames(previous => ({ ...previous, [kind]: name }));
        }
        window.dispatchEvent(new CustomEvent("eden:transfer-progress", { detail: { percent: 100, active: true } }));
      }
      setStatus("");
      if (kind === "body") {
        // Refresh the Everywhere portrait after a new rigged character
        // is active, including restored characters from local storage.
        window.dispatchEvent(new Event("eden:request-avatar"));
      }
    } catch (error) {
      const problem = error instanceof Error ? error.message : String(error);
      setStatus("Could not load " + kind + ": " + problem);
    } finally {
      if (persist) window.dispatchEvent(new CustomEvent("eden:transfer-progress", { detail: { active: false } }));
    }
  };
  /** Keep multiple GLB/ZIP packs, retargeting each to PriscillA's loaded skeleton. */
  const loadAnimation = async (blob: Blob, persist = true, name = "") => {
    const character = models.current.body?.children[0];
    const player = motion.current;
    if (!character || !player) {
      setStatus("Load PriscillA's rigged body before importing animations.");
      return;
    }
    if (!blob.size || blob.size > 120_000_000) {
      setStatus("Choose an animation GLB or ZIP under 120 MB.");
      return;
    }
    const label = name || "Imported animation GLB";
    try {
      setStatus("Reading animation keyframes...");
      const sources: { blob: Blob; sourceName: string }[] = [];
      if (label.toLowerCase().endsWith(".zip") || blob.type.includes("zip")) {
        const archive = await JSZip.loadAsync(blob);
        const available = Object.values(archive.files).filter(entry =>
          !entry.dir && entry.name.toLowerCase().endsWith(".glb") &&
          !entry.name.toLowerCase().endsWith("_rm.glb") &&
          !entry.name.toLowerCase().includes("mannequin")
        );
        const preferred = available.filter(entry => entry.name.toLowerCase().includes("unreal-godot/"));
        const selected = preferred.length ? preferred : available;
        if (!selected.length) throw new Error("ZIP contains no usable non-root-motion GLB.");
        for (const entry of selected) {
          const file = await entry.async("blob");
          if (file.size > 120_000_000) throw new Error("Animation GLB exceeds 120 MB.");
          sources.push({ blob: file, sourceName: entry.name });
        }
      } else {
        sources.push({ blob, sourceName: label });
      }
      const clips: THREE.AnimationClip[] = [];
      for (const source of sources) {
        const buffer = await readStageGlb(source.blob);
        const imported = await new GLTFLoader().parseAsync(buffer, "");
        if (imported.animations.length) {
          const adapted = retargetEdenClips(imported.scene, character, imported.animations);
          // Common pack names (Walk, Idle, Run) must never overwrite one
          // another: keep every source clip independently selectable.
          clips.push(...adapted.map(clip => {
            const named = clip.clone();
            const prefix = source.sourceName && source.sourceName !== label ? label + " / " + source.sourceName : label;
            named.name = prefix + " / " + clip.name;
            return named;
          }));
        }
      }
      if (!clips.length) throw new Error("No compatible weighted-bone rotations in this pack. The file may use a different rig, missing skin weights, or unsupported motion tracks; PriscillA's original skeleton is unchanged.");
      retargetedPacks.current.set(label, clips);
      const merged = new Map<string, THREE.AnimationClip>();
      for (const clip of embeddedBodyClips.current) merged.set(clip.name, clip);
      for (const group of retargetedPacks.current.values()) {
        for (const clip of group) merged.set(clip.name, clip);
      }
      player.loadClips([...merged.values()]);
      setClipNames(player.availableClips().slice());
      animationPacks.current.set(label, blob);
      if (persist) {
        await store("animation-pack:" + label, blob);
        const names = [...animationPacks.current.keys()];
        localStorage.setItem("eden-animation-packs", JSON.stringify(names));
        setPackNames(names);
      }
      setStatus(`Imported ${clips.length} retargeted clips from ${label}; ${merged.size} total available. Check movement on PriscillA before relying on them.`);
    } catch (error) {
      setStatus("Animation import failed: " + String(error));
    }
  };
  const importFromFolder = async (kind: AssetKind) => {
    setChoosing(true);
    setStatus("Choose a GLB model.");
    try {
      const selected = await chooseModelFromFolder(kind);
      if (selected) await load(kind, selected.blob, true, selected.name);
      else setStatus("Import cancelled; your saved model is unchanged.");
    } catch (error) {
      const problem = String(error);
      const access = await getEdenStorageAccess().catch(() => ({ granted: false }));
      setAllFilesAccess(access.granted);
      if (access.granted && /refused|denied|media URI|picker/i.test(problem)) {
        setStatus("Android's picker refused the file. Opening PriscillA's direct phone/SD browser instead.");
        await browseDevice();
      } else {
        setStatus("Could not import " + kind + ": " + problem +
          (access.granted ? " Try Browse phone / SD (direct)." : " Grant full file access to use the direct browser."));
      }
    } finally { setChoosing(false); }
  };
  const useListedModel = async (kind: AssetKind, selection: FolderModel) => {
    setChoosing(true);
    setStatus("Integrating " + selection.name + "...");
    try {
      const model = await useModelFromFolder(kind, selection.id);
      await load(kind, model.blob, true, model.name);
    } catch (error) {
      const problem = String(error);
      const access = await getEdenStorageAccess().catch(() => ({ granted: false }));
      setAllFilesAccess(access.granted);
      if (access.granted && /refused|denied|media URI|picker/i.test(problem)) {
        setStatus("Android refused the folder file; opening the direct phone/SD browser.");
        await browseDevice();
      } else setStatus("Could not use " + selection.name + ": " + problem);
    } finally { setChoosing(false); }
  };
  const updatePoses = (next: GardenPose[]) => { posesRef.current = next; setPoses(next); };
  const updateDraft = (next: { joints: GardenJointOffsets; lower: number }) => {
    editDraftRef.current = next;
    setEditDraft(next);
  };
  const selectLimb = (limb: string | null) => {
    activeLimbRef.current = limb;
    setActiveLimb(limb);
    if (controlsRef.current) controlsRef.current.enabled = !limb;
    if (limb && motion.current) motion.current.previewGardenPose(editDraftRef.current.joints, editDraftRef.current.lower);
  };
  const resetSelectedLimb = () => {
    const limb = activeLimbRef.current;
    if (!limb) return;
    const next = { joints: resetLimb(editDraftRef.current.joints, limb), lower: editDraftRef.current.lower };
    updateDraft(next);
    motion.current?.previewGardenPose(next.joints, next.lower);
    setStatus("Limb reset to the rest pose.");
  };
  const resetEditing = () => {
    const next = { joints: relaxedStandJoints(), lower: 0 };
    updateDraft(next);
    motion.current?.previewGardenPose(next.joints, next.lower);
    setStatus("Relaxed stand applied. T-pose and A-pose arms are down.");
  };
  const saveCurrentPose = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const draft = editDraftRef.current;
    const next = savePoseToLibrary({
      name: trimmed, description: "Saved in Garden pose studio",
      lower: draft.lower, joints: cloneJoints(draft.joints),
    });
    updatePoses(next);
    setStatus(`Saved pose "${trimmed}" on this phone. All AI apps can use the same pose file.`);
  };
  const applyPoseById = (poseId: string): boolean => {
    const pose = findPose(poseId, posesRef.current);
    if (!pose) { setStatus("That pose is not in the shared pose library."); return false; }
    const accepted = motion.current?.applyGardenPose(pose) ?? false;
    if (accepted) {
      updateDraft({ joints: cloneJoints(pose.joints), lower: pose.lower });
      setStatus("Holding pose: " + pose.name);
    } else {
      setStatus("Load my 3D body with a working skeleton before applying a pose.");
    }
    return accepted;
  };
  const deletePose = (poseId: string) => {
    updatePoses(deletePoseFromLibrary(poseId));
    setStatus("Pose deleted from this phone.");
  };
  const renamePose = (poseId: string, name: string) => {
    if (!name.trim()) return;
    updatePoses(renamePoseInLibrary(poseId, name));
    setStatus("Pose renamed to " + name.trim() + ".");
  };
  const importPoses = (json: string) => {
    const result = importPoseLibrary(json);
    updatePoses(result.poses);
    setStatus(result.error ?? `Imported ${result.imported} pose(s) into the shared library.`);
  };
  const buildFurnitureGroup = (kind: FurnitureKind): THREE.Group => {
    const group = new THREE.Group();
    group.name = "garden-furniture-" + kind;
    for (const part of createFurnitureParts(kind)) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(part.size[0], part.size[1], part.size[2]),
        new THREE.MeshStandardMaterial({ color: part.color, roughness: 0.75, metalness: 0.05 }),
      );
      mesh.position.set(part.position[0], part.position[1], part.position[2]);
      mesh.name = kind + "-" + part.name;
      group.add(mesh);
    }
    return group;
  };
  const placeFurniture = (kind: FurnitureKind, quiet = false): { x: number; z: number; yaw: number } | null => {
    const scene = sceneRef.current;
    if (!scene) return null;
    const slot = sceneFurniture.current.filter(entry => !entry.existing).length;
    const placement = furniturePlacement(kind, slot);
    const group = buildFurnitureGroup(kind);
    group.position.set(placement.position[0], placement.position[1], placement.position[2]);
    group.rotation.y = placement.rotationY;
    applyStageBrightness(group, brightnessRef.current);
    scene.add(group);
    sceneFurniture.current.push({
      kind, x: placement.position[0], z: placement.position[2], yaw: placement.rotationY, existing: false, group,
    });
    if (!quiet) setStatus(`Placed a ${kind} in the scene.`);
    return { x: placement.position[0], z: placement.position[2], yaw: placement.rotationY };
  };
  const clearFurniture = () => {
    const scene = sceneRef.current;
    for (const entry of sceneFurniture.current) {
      if (entry.group) {
        scene?.remove(entry.group);
        disposeStageObject(entry.group);
      }
    }
    sceneFurniture.current = [];
    setStatus("Removed placed furniture from the scene.");
  };
  const sitOnFurniture = (requested: FurnitureKind | undefined, customPoseId?: string): { accepted: boolean; message: string } => {
    const player = motion.current;
    if (!models.current.body || !player) return { accepted: false, message: "My 3D body isn't loaded yet." };
    const available = sceneFurniture.current.map(entry => entry.kind);
    const kind = sitFurnitureChoice(requested ?? null, available);
    const pose = customPoseId ? findPose(customPoseId, posesRef.current) : findPose(sitPoseIdForFurniture(kind), posesRef.current);
    if (!pose) return { accepted: false, message: "That sitting pose is not in the shared pose library." };
    let entry = sceneFurniture.current.find(item => item.kind === kind);
    if (!entry) {
      if (!placeFurniture(kind, true)) return { accepted: false, message: "The 3D scene is not ready yet." };
      entry = sceneFurniture.current[sceneFurniture.current.length - 1];
    }
    const target = sitTarget(kind, entry.x, entry.z, entry.yaw);
    const accepted = player.sitAt(target, pose);
    if (!accepted) return { accepted: false, message: `I need a working leg and hip skeleton to sit on the ${kind}.` };
    updateDraft({ joints: cloneJoints(pose.joints), lower: pose.lower });
    setStatus(`Sitting on the ${kind}.`);
    return { accepted: true, message: `Sitting down on the ${kind}.` };
  };
  const loadScan = async (blob: Blob, name: string, persist = true, initialState?: BodyScanState | null) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const format = scanFormat(name);
    if (!format) { setStatus("Choose a body scan file in GLB or OBJ format."); return; }
    if (blob.size > BODY_SCAN_MAX_BYTES) { setStatus("That body scan is larger than 80 MB."); return; }
    setStatus("Adding your body scan to the scene...");
    try {
      let source: THREE.Object3D;
      if (format === "glb") {
        const gltf = await new GLTFLoader().parseAsync(await blob.arrayBuffer(), "");
        source = gltf.scene;
      } else {
        source = new OBJLoader().parse(await blob.text());
      }
      if (scanGroup.current) { scene.remove(scanGroup.current); disposeStageObject(scanGroup.current); scanGroup.current = null; }
      source.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(source);
      if (bounds.isEmpty()) throw new Error("The model has no visible geometry.");
      const fit = fitScanToScene(
        { min: [bounds.min.x, bounds.min.y, bounds.min.z], max: [bounds.max.x, bounds.max.y, bounds.max.z] },
        [0, 0], BODY_SCAN_HEIGHT, [0, 0],
      );
      const wrapper = new THREE.Group();
      wrapper.name = "garden-body-scan";
      source.scale.multiplyScalar(fit.scale);
      source.position.set(fit.position[0], fit.position[1], fit.position[2]);
      wrapper.add(source);
      const state = initialState ?? defaultBodyScanState(name);
      state.name = name;
      wrapper.position.set(BODY_SCAN_SLOT[0] + state.offset[0], 0, BODY_SCAN_SLOT[1] + state.offset[1]);
      wrapper.rotation.y = state.yaw;
      wrapper.visible = state.visible;
      applyStageBrightness(wrapper, brightnessRef.current);
      scene.add(wrapper);
      scanGroup.current = wrapper;
      scanStateRef.current = state;
      setScanState(state);
      saveBodyScanState(state);
      if (persist) await store("body-scan", blob);
      setStatus(`Your body scan "${state.name}" is in the scene beside you.`);
    } catch (error) {
      setStatus("Could not add body scan: " + (error instanceof Error ? error.message : String(error)));
    }
  };
  const importScanFile = (file: File) => {
    if (!isSupportedScanFile(file.name)) { setStatus("Choose a body scan file in GLB or OBJ format."); return; }
    void loadScan(file, file.name, true);
  };
  const removeScan = () => {
    const scene = sceneRef.current;
    if (scanGroup.current) {
      scene?.remove(scanGroup.current);
      disposeStageObject(scanGroup.current);
    }
    scanGroup.current = null;
    scanStateRef.current = null;
    setScanState(null);
    clearBodyScanState();
    void removeStored("body-scan").catch(() => undefined);
    setStatus("Your body scan was removed from the scene.");
  };
  const moveScan = (dx: number, dz: number) => {
    const current = scanStateRef.current;
    if (!current || !scanGroup.current) return;
    const next = moveBodyScanState(current, dx, dz);
    scanStateRef.current = next;
    setScanState(next);
    saveBodyScanState(next);
    scanGroup.current.position.set(BODY_SCAN_SLOT[0] + next.offset[0], 0, BODY_SCAN_SLOT[1] + next.offset[1]);
  };
  const rotateScan = (deltaYaw: number) => {
    const current = scanStateRef.current;
    if (!current || !scanGroup.current) return;
    const next = rotateBodyScanState(current, deltaYaw);
    scanStateRef.current = next;
    setScanState(next);
    saveBodyScanState(next);
    scanGroup.current.rotation.y = next.yaw;
  };
  const greetScan = () => {
    const target = scanGroup.current;
    const player = motion.current;
    const body = models.current.body;
    if (!target || !player || !body) { setStatus("Add your body scan and load my 3D body first."); return; }
    player.faceToward(target.position.x, target.position.z);
    const played = player.play("wave");
    setStatus(played ? scanGreetingMessage() : "Body scan is in place, but my arm rig cannot wave yet.");
  };
  const closeStudio = () => {
    setStudioOpen(false);
    activeLimbRef.current = null;
    setActiveLimb(null);
    dragPointer.current = null;
    if (controlsRef.current) controlsRef.current.enabled = true;
  };
  const onLimbPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!activeLimb) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragPointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onLimbPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragPointer.current;
    if (!drag || drag.id !== event.pointerId || !activeLimb) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    const joints = applyLimbDrag(editDraftRef.current.joints, activeLimb, dx, dy);
    const next = { joints, lower: editDraftRef.current.lower };
    updateDraft(next);
    motion.current?.previewGardenPose(next.joints, next.lower);
  };
  const onLimbPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragPointer.current?.id === event.pointerId) dragPointer.current = null;
  };
  vrSelectRef.current = (raycaster: THREE.Raycaster) => {
    const hits: { distance: number; hit: VrHit }[] = [];
    const body = models.current.body;
    if (body) {
      const inter = raycaster.intersectObject(body, true);
      if (inter.length) hits.push({ distance: inter[0].distance, hit: { type: "companion" } });
    }
    if (scanGroup.current) {
      const inter = raycaster.intersectObject(scanGroup.current, true);
      if (inter.length) hits.push({ distance: inter[0].distance, hit: { type: "scan" } });
    }
    for (const entry of sceneFurniture.current) {
      if (!entry.group) continue;
      const inter = raycaster.intersectObject(entry.group, true);
      if (inter.length) hits.push({ distance: inter[0].distance, hit: { type: "furniture", furniture: entry.kind } });
    }
    const floorPoint = new THREE.Vector3();
    const floorHit = raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), floorPoint);
    if (floorHit) hits.push({ distance: floorPoint.distanceTo(raycaster.ray.origin), hit: { type: "floor", x: floorPoint.x, z: floorPoint.z } });
    hits.sort((a, b) => a.distance - b.distance);
    if (!hits.length) return;
    const action: VrAction = vrActionForHit(hits[0].hit);
    if (action.type === "wave") {
      const played = motion.current?.play("wave") ?? false;
      setStatus(played ? "Waving to you." : "My arm rig cannot wave yet.");
    } else if (action.type === "greet-scan") {
      greetScan();
    } else if (action.type === "sit") {
      sitOnFurniture(action.furniture);
    } else if (action.type === "walk") {
      const viewer = new THREE.Vector3();
      const sbsViewer = sbsRef.current;
      if (vrModeRef.current === "sbs" && sbsViewer) viewer.copy(sbsViewer.position);
      else if (cameraRef.current) cameraRef.current.getWorldPosition(viewer);
      const apart = keepApartFromViewer({ x: action.x, z: action.z }, { x: viewer.x, z: viewer.z });
      const moved = motion.current?.goTo(apart.x, apart.z) ?? false;
      setStatus(moved ? "Walking to that spot. She stops before your body." : "Load my 3D body first.");
    }
  };
  const enterSbs = () => {
    closeStudio();
    const camera = cameraRef.current;
    const state = sbsRef.current;
    if (!camera || !state) { setStatus("The 3D stage is not ready yet."); return; }
    const body = models.current.body;
    const focus = body ? new THREE.Box3().setFromObject(body).getCenter(new THREE.Vector3()) : new THREE.Vector3(0, 0.95, 0);
    state.position.copy(camera.position);
    state.settings = sbsSettingsRef.current;
    state.move = { forward: 0, strafe: 0, up: 0 };
    state.body = null;
    if (body) {
      body.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(body);
      if (!box.isEmpty()) state.body = bodyBoundsFromBox(box);
    }
    const look = initialSbsLook(
      { x: camera.position.x, y: camera.position.y, z: camera.position.z },
      { x: focus.x, y: focus.y, z: focus.z },
    );
    state.yaw = look.yaw;
    state.pitch = look.pitch;
    state.center = { yaw: look.yaw, pitch: look.pitch };
    state.headCal = null;
    if (state.body) {
      const kept = keepOutsideBody({ x: state.position.x, z: state.position.z }, state.body);
      state.position.x = kept.x;
      state.position.z = kept.z;
    }
    state.quaternion.setFromEuler(new THREE.Euler(look.pitch, look.yaw, 0, "YXZ"));
    setHeadTracking("waiting");
    vrModeRef.current = "sbs";
    setVrMode("sbs");
    setVrPanelOpen(false);
    if (controlsRef.current) controlsRef.current.enabled = false;
    const ctor = (window as Window & { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    if (ctor && typeof ctor.requestPermission === "function") {
      void ctor.requestPermission().then(result => {
        if (result !== "granted" && vrModeRef.current === "sbs") {
          setStatus("Motion access was not allowed. Allow Motion & Orientation access, or drag the screen to look.");
        }
      }).catch(() => undefined);
    }
    setStatus("Phone SBS POV is on. Use Screen to adjust the pictures, the six buttons or W A S D Q E to move, and Talk to speak.");
  };
  const exitVr = () => {
    const session = xrSessionRef.current;
    if (session) {
      xrSessionRef.current = null;
      void session.end().catch(() => undefined);
    }
    vrModeRef.current = "off";
    setVrMode("off");
    if (controlsRef.current) controlsRef.current.enabled = !activeLimbRef.current;
    setStatus("VR is off. Drag to orbit the camera again.");
  };
  const enterXr = async () => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const xr = (navigator as Navigator & { xr?: GardenXrSystem }).xr;
    if (!xr) {
      setStatus("This browser has no WebXR. Open the app in the Meta Quest browser on Quest 3.");
      return;
    }
    setXrBusy(true);
    try {
      const supported = await xr.isSessionSupported("immersive-vr");
      setXrSupported(supported);
      if (!supported) {
        setStatus("Headset VR is not supported in this browser here. Use Phone SBS POV or open the app in the Meta Quest browser.");
        return;
      }
      closeStudio();
      const session = await xr.requestSession("immersive-vr", {
        optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"],
      });
      xrSessionRef.current = session;
      renderer.xr.enabled = true;
      renderer.xr.setReferenceSpaceType("local-floor");
      await renderer.xr.setSession(session as unknown as Parameters<typeof renderer.xr.setSession>[0]);
      vrModeRef.current = "xr";
      setVrMode("xr");
      setVrPanelOpen(false);
      if (controlsRef.current) controlsRef.current.enabled = false;
      const rig = xrRigRef.current;
      if (rig) { rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); }
      xrBodyBounds.current = null;
      setStatus("Meta Quest VR is on. Point a controller at objects and press the trigger. Use the thumbstick to move and turn. Press A, X, B or Y to start or stop talking.");
    } catch (error) {
      setStatus("Could not start headset VR: " + (error instanceof Error ? error.message : String(error)));
    } finally {
      setXrBusy(false);
    }
  };
  const onSbsPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    sbsPointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  };
  const onSbsPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pointer = sbsPointer.current;
    const state = sbsRef.current;
    if (!pointer || pointer.id !== event.pointerId || !state) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) pointer.moved = true;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    const delta = dragSbsLook({ yaw: 0, pitch: 0 }, dx, dy);
    if (state.headCal) {
      state.headCal = shiftHeadLook(state.headCal, delta.yaw, delta.pitch);
      const next = applyHeadLook(state.headCal, state.headCal.device);
      state.yaw = next.yaw;
      state.pitch = next.pitch;
    } else {
      const next = dragSbsLook({ yaw: state.yaw, pitch: state.pitch }, dx, dy);
      state.yaw = next.yaw;
      state.pitch = next.pitch;
    }
    state.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, "YXZ"));
  };
  const onSbsPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pointer = sbsPointer.current;
    if (!pointer || pointer.id !== event.pointerId) return;
    sbsPointer.current = null;
    if (!pointer.moved) sbsInteractRef.current?.();
  };
  const onSbsWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    const direction = event.deltaY > 0 ? -1 : 1;
    applySbsSettings({ zoom: sbsSettingsRef.current.zoom + direction * 0.05 });
  };
  const sbsHold = (axis: keyof SbsMoveInput, value: number) => {
    const stop = (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      const state = sbsRef.current;
      if (state) state.move[axis] = 0;
    };
    return {
      onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        const state = sbsRef.current;
        if (state) state.move[axis] = value;
      },
      onPointerUp: stop,
      onPointerLeave: stop,
      onPointerCancel: stop,
    };
  };
  useEffect(() => {
    const onReply = (event: Event) => {
      const text = (event as CustomEvent<{ text?: string }>).detail?.text;
      if (typeof text === "string") setVrReply(text.slice(0, 200));
    };
    window.addEventListener("eden:vr-reply", onReply);
    return () => window.removeEventListener("eden:vr-reply", onReply);
  }, []);
  useEffect(() => {
    if (vrMode !== "sbs") { sbsKeys.current.clear(); return; }
    const down = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const key = event.key.toLowerCase();
      if (key.startsWith("arrow")) {
        const state = sbsRef.current;
        if (state) {
          const yawStep = key === "arrowleft" ? -0.06 : key === "arrowright" ? 0.06 : 0;
          const pitchStep = key === "arrowup" ? 0.04 : key === "arrowdown" ? -0.04 : 0;
          if (state.headCal) {
            state.headCal = shiftHeadLook(state.headCal, yawStep, pitchStep);
            const next = applyHeadLook(state.headCal, state.headCal.device);
            state.yaw = next.yaw;
            state.pitch = next.pitch;
          } else {
            state.yaw += yawStep;
            state.pitch = Math.max(-1.2, Math.min(1.2, state.pitch + pitchStep));
          }
          state.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, "YXZ"));
        }
        event.preventDefault();
        return;
      }
      if (key === "w" || key === "a" || key === "s" || key === "d" || key === "q" || key === "e") {
        sbsKeys.current.add(key);
        event.preventDefault();
      }
    };
    const up = (event: KeyboardEvent) => { sbsKeys.current.delete(event.key.toLowerCase()); };
    const clearKeys = () => sbsKeys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clearKeys);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clearKeys);
      sbsKeys.current.clear();
    };
  }, [vrMode]);
  useEffect(() => {
    if (vrMode !== "sbs") { setHeadTracking("off"); return; }
    setHeadTracking("waiting");
    let gotReading = false;
    let gotAbsolute = false;
    const fallbackTimer = window.setTimeout(() => {
      if (!gotReading) {
        setHeadTracking("off");
        setStatus("Head tracking is not sending data in this browser. Open the app on a secure HTTPS link, or drag the screen to look.");
      }
    }, 1500);
    const onOrientation = (event: DeviceOrientationEvent) => {
      const state = sbsRef.current;
      if (!state) return;
      if (event.type === "deviceorientation" && gotAbsolute) return;
      const reading = phoneHeadLook(
        { alpha: event.alpha, beta: event.beta, gamma: event.gamma },
        window.screen?.orientation?.angle ?? 0,
      );
      if (!reading) return;
      if (event.type === "deviceorientationabsolute") gotAbsolute = true;
      if (!gotReading) {
        gotReading = true;
        setHeadTracking("on");
      }
      if (!state.headCal) state.headCal = startHeadLook({ yaw: state.yaw, pitch: state.pitch }, reading);
      const next = applyHeadLook(state.headCal, reading);
      state.yaw = next.yaw;
      state.pitch = next.pitch;
      state.quaternion.setFromEuler(new THREE.Euler(next.pitch, next.yaw, 0, "YXZ"));
    };
    window.addEventListener("deviceorientation", onOrientation);
    window.addEventListener("deviceorientationabsolute", onOrientation);
    return () => {
      window.clearTimeout(fallbackTimer);
      window.removeEventListener("deviceorientation", onOrientation);
      window.removeEventListener("deviceorientationabsolute", onOrientation);
    };
  }, [vrMode]);
  useEffect(() => {
    if (!ready) return;
    const renderer = rendererRef.current;
    if (!renderer) return;
    const onSessionEnd = () => {
      xrSessionRef.current = null;
      if (vrModeRef.current === "xr") {
        vrModeRef.current = "off";
        setVrMode("off");
        if (controlsRef.current) controlsRef.current.enabled = true;
        setStatus("Headset VR ended.");
      }
    };
    renderer.xr.addEventListener("sessionend", onSessionEnd);
    return () => renderer.xr.removeEventListener("sessionend", onSessionEnd);
  }, [ready]);
  useEffect(() => {
    if (!ready) return;
    const xr = (navigator as Navigator & { xr?: GardenXrSystem }).xr;
    if (!xr) { setXrSupported(false); return; }
    let alive = true;
    void xr.isSessionSupported("immersive-vr")
      .then(value => { if (alive) setXrSupported(value); })
      .catch(() => { if (alive) setXrSupported(false); });
    return () => { alive = false; };
  }, [ready]);
  useEffect(() => {
    if (controlsRef.current) controlsRef.current.enabled = !activeLimb && vrModeRef.current === "off";
  }, [activeLimb]);
  useEffect(() => {
    const request = (event: Event) => {
      const detail = (event as CustomEvent<{
        kind?: "pose" | "sit"; poseId?: string; poseName?: string; furniture?: FurnitureKind;
        accepted?: boolean; reason?: string; message?: string;
      }>).detail;
      if (!detail) return;
      if (!models.current.body || !motion.current) {
        detail.accepted = false;
        detail.reason = "My 3D body isn't loaded yet.";
        return;
      }
      if (detail.kind === "sit") {
        const result = sitOnFurniture(detail.furniture, detail.poseId);
        detail.accepted = result.accepted;
        if (result.accepted) detail.message = result.message;
        else detail.reason = result.message;
        return;
      }
      const pose = findPose(detail.poseId || detail.poseName || "", posesRef.current);
      if (!pose) {
        detail.accepted = false;
        detail.reason = "That pose is not in the shared pose library.";
        return;
      }
      const accepted = motion.current.applyGardenPose(pose);
      if (accepted) {
        updateDraft({ joints: cloneJoints(pose.joints), lower: pose.lower });
        detail.message = `Holding the ${pose.name} pose.`;
      } else {
        detail.reason = "That pose needs arm and leg joints on my current body.";
      }
      detail.accepted = accepted;
    };
    window.addEventListener("eden:pose-request", request);
    return () => window.removeEventListener("eden:pose-request", request);
  }, [poses]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      let names: string[] = [];
      try {
        const saved: unknown = JSON.parse(localStorage.getItem("eden-animation-packs") || "[]");
        if (Array.isArray(saved)) names = saved.filter((name): name is string => typeof name === "string");
      } catch { /* No saved packs. */ }
      for (const label of names) {
        const blob = await retrieve("animation-pack:" + label).catch(() => undefined);
        if (blob && !cancelled) animationPacks.current.set(label, blob);
      }
      const legacy = await retrieve("animation").catch(() => undefined);
      if (legacy && !cancelled) {
        const label = localStorage.getItem("eden-animation-pack") || "Previous animation GLB";
        if (!animationPacks.current.has(label)) animationPacks.current.set(label, legacy);
      }
      if (!cancelled) setPackNames([...animationPacks.current.keys()]);
      for (const kind of ["background", "body"] as const) {
        const blob = await retrieve(kind).catch(() => undefined);
        if (blob && !cancelled) await load(kind, blob, false);
      }
      const savedScan = loadBodyScanState();
      if (savedScan && !cancelled) {
        const blob = await retrieve("body-scan").catch(() => undefined);
        if (blob && !cancelled) await loadScan(blob, savedScan.name, false, savedScan);
        else if (!blob) {
          clearBodyScanState();
          scanStateRef.current = null;
          setScanState(null);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [ready]);
  return <section className="relative h-full min-h-0 overflow-hidden bg-black">
    <div ref={host} className="absolute inset-0 touch-none" />
    {!videoMode && !studioOpen && !assetPanel && vrMode === "off" && !vrPanelOpen && <div className="absolute left-2 top-2 z-20 flex gap-1">
      <button type="button" onClick={() => setStudioOpen(true)}
        className="rounded border border-amber-500 bg-black/80 px-3 py-1.5 text-xs font-semibold text-amber-100"
        aria-label="Open Garden pose studio">Pose &amp; scene</button>
      <button type="button" onClick={() => setVrPanelOpen(true)}
        className="rounded border border-cyan-400 bg-black/80 px-3 py-1.5 text-xs font-semibold text-cyan-100"
        aria-label="Open VR options">VR</button>
    </div>}
    {vrPanelOpen && vrMode === "off" && <GardenVrPanel vrMode={vrMode} xrSupported={xrSupported} xrBusy={xrBusy}
      status={status} phoneHeadTracking={headTracking} onEnterSbs={enterSbs}
      onEnterXr={() => { void enterXr(); }} onExit={exitVr} onClose={() => setVrPanelOpen(false)} />}
    {vrMode === "sbs" && <div aria-label="Phone SBS look and interact"
      className="absolute inset-0 z-20 touch-none" onPointerDown={onSbsPointerDown}
      onPointerMove={onSbsPointerMove} onPointerUp={onSbsPointerUp} onPointerCancel={onSbsPointerUp}
      onWheel={onSbsWheel}>
      <div className="pointer-events-none absolute left-1/4 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-200 bg-cyan-300/40" />
      <div className="pointer-events-none absolute left-3/4 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-200 bg-cyan-300/40" />
      <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/25" />
      <p className="pointer-events-none absolute bottom-2 left-2 right-2 rounded bg-black/60 px-2 py-1 text-center text-[10px] text-cyan-100">Move your phone or drag to look. Six buttons move you. Tap an object to interact.</p>
      <p className="pointer-events-none absolute bottom-9 left-2 right-2 text-center text-[10px] text-cyan-200">{headTracking === "on" ? "Head tracking is on." : headTracking === "waiting" ? "Checking head tracking..." : "Head tracking is off. Drag the screen to look."}</p>
      {vrReply && <p className="pointer-events-none absolute bottom-14 left-2 right-2 rounded bg-black/70 px-2 py-1 text-center text-xs text-amber-100">{vrReply}</p>}
      {status && <p role="status" className="pointer-events-none absolute left-2 top-2 max-w-[50%] rounded bg-black/60 px-2 py-1 text-[10px] text-cyan-100">{status}</p>}
    </div>}
    {vrMode === "sbs" && <div className="absolute bottom-24 left-2 z-30 grid grid-cols-3 gap-1" aria-label="Six move buttons">
      <button type="button" {...sbsHold("forward", 1)} className="rounded border border-cyan-400 bg-black/80 px-2 py-1.5 text-[11px] font-semibold text-cyan-100" aria-label="Move forward">Forward</button>
      <span className="pointer-events-none" />
      <span className="pointer-events-none" />
      <button type="button" {...sbsHold("strafe", -1)} className="rounded border border-cyan-400 bg-black/80 px-2 py-1.5 text-[11px] font-semibold text-cyan-100" aria-label="Move left">Left</button>
      <button type="button" {...sbsHold("forward", -1)} className="rounded border border-cyan-400 bg-black/80 px-2 py-1.5 text-[11px] font-semibold text-cyan-100" aria-label="Move back">Back</button>
      <button type="button" {...sbsHold("strafe", 1)} className="rounded border border-cyan-400 bg-black/80 px-2 py-1.5 text-[11px] font-semibold text-cyan-100" aria-label="Move right">Right</button>
      <button type="button" {...sbsHold("up", 1)} className="rounded border border-cyan-400 bg-black/80 px-2 py-1.5 text-[11px] font-semibold text-cyan-100" aria-label="Move up">Up</button>
      <button type="button" {...sbsHold("up", -1)} className="rounded border border-cyan-400 bg-black/80 px-2 py-1.5 text-[11px] font-semibold text-cyan-100" aria-label="Move down">Down</button>
    </div>}
    {vrMode === "sbs" && <div className="absolute right-2 top-2 z-30 flex max-w-[70%] flex-wrap justify-end gap-1">
      <button type="button" onClick={() => sbsRecenterRef.current?.()}
        className="rounded border border-cyan-300 bg-black/80 px-3 py-1.5 text-xs font-semibold text-cyan-100"
        aria-label="Center phone VR view">Center view</button>
      <button type="button" onClick={() => setSbsAdjustOpen(open => !open)}
        className="rounded border border-cyan-300 bg-black/80 px-3 py-1.5 text-xs font-semibold text-cyan-100"
        aria-label="Adjust phone screen pictures" aria-expanded={sbsAdjustOpen}>Screen</button>
      <button type="button" onClick={() => { setVrTalking(previous => !previous); window.dispatchEvent(new Event("eden:vr-talk-toggle")); }}
        className="rounded border border-amber-300 bg-black/80 px-3 py-1.5 text-xs font-semibold text-amber-100"
        aria-label={vrTalking ? "Stop talking to companion" : "Talk to companion"} aria-pressed={vrTalking}>{vrTalking ? "Stop talk" : "Talk"}</button>
      <button type="button" onClick={exitVr}
        className="rounded border border-cyan-300 bg-black/80 px-3 py-1.5 text-xs font-semibold text-cyan-100"
        aria-label="Exit phone VR">Exit VR</button>
    </div>}
    {vrMode === "sbs" && sbsAdjustOpen && <div className="absolute right-2 top-14 z-30 w-64 rounded border border-cyan-500 bg-black/95 p-2 text-[11px] text-cyan-50" aria-label="Phone screen adjust">
      <p className="mb-1 text-xs font-semibold text-cyan-200">Screen adjust</p>
      <label className="block">Eye gap: in / out
        <input type="range" min="0.5" max="2" step="0.05" value={sbsSettings.eyeGap} onChange={event => applySbsSettings({ eyeGap: Number(event.target.value) })} className="w-full" aria-label="Eye gap in or out" />
      </label>
      <label className="block">Pictures: side to side
        <input type="range" min="-0.25" max="0.25" step="0.01" value={sbsSettings.pictureShift} onChange={event => applySbsSettings({ pictureShift: Number(event.target.value) })} className="w-full" aria-label="Move eye pictures side to side" />
      </label>
      <label className="block">Zoom: in / out
        <input type="range" min="0.5" max="2" step="0.05" value={sbsSettings.zoom} onChange={event => applySbsSettings({ zoom: Number(event.target.value) })} className="w-full" aria-label="Zoom in or out" />
      </label>
      <button type="button" onClick={() => applySbsSettings({ eyeGap: 1, pictureShift: 0, zoom: 1 })} className="mt-1 rounded border border-cyan-500 px-2 py-0.5 text-cyan-100">Reset screen</button>
    </div>}
    {studioOpen && activeLimb && <div aria-label="Drag on the stage to move the selected limb"
      className="absolute inset-0 z-20 cursor-grab touch-none active:cursor-grabbing"
      onPointerDown={onLimbPointerDown} onPointerMove={onLimbPointerMove} onPointerUp={onLimbPointerUp} onPointerCancel={onLimbPointerUp} />}
    {studioOpen && <GardenPoseStudio
      activeLimb={activeLimb} editDraft={editDraft} poses={poses} scan={scanState}
      onSelectLimb={selectLimb} onResetLimb={resetSelectedLimb} onResetEditing={resetEditing}
      onSavePose={saveCurrentPose} onApplyPose={applyPoseById} onDeletePose={deletePose}
      onRenamePose={renamePose} onImportPoses={importPoses}
      onSit={(kind) => { sitOnFurniture(kind); }} onPlaceFurniture={(kind) => { placeFurniture(kind); }}
      onClearFurniture={clearFurniture}
      onImportScan={importScanFile} onRemoveScan={removeScan} onMoveScan={moveScan}
      onRotateScan={rotateScan} onGreetScan={greetScan} onClose={closeStudio} />}
    {assetPanel && <div className="absolute left-2 right-2 top-2 z-20 max-h-[58%] overflow-y-auto rounded border border-amber-700 bg-black/95 p-3 text-sm shadow-xl" aria-label={assetPanel === "body" ? "PriscillA body selection" : "Background selection"}>
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-amber-800 pb-2">
        <h2 className="font-semibold text-amber-200">{assetPanel === "body" ? "Choose PriscillA's body" : "Choose PriscillA's background"}</h2>
        <button type="button" className="rounded border border-amber-600 px-3 py-1 text-amber-200" onClick={onCloseAssetPanel} aria-label="Close asset picker">× Close</button>
      </div>
      <p className="mb-2 text-xs text-amber-100">{activeNames[assetPanel] ? "Currently using: " + activeNames[assetPanel] : "No saved " + assetPanel + " selected yet."}</p>
      {assetPanel === "background" && <button type="button" className="mb-3 w-full rounded border border-[#85bda8] bg-[#153a30] px-3 py-2 text-xs font-semibold text-amber-100"
        onClick={() => window.dispatchEvent(new Event("eden:request-clear-backgrounds"))}>
        Clear all loaded backgrounds
      </button>}
      {nativeFolders ? <>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded border border-amber-500 px-3 py-2 disabled:opacity-50" disabled={choosing} onClick={() => void linkFolder(assetPanel)}>
            {folderNames[assetPanel] ? "Change folder" : "Connect " + (assetPanel === "body" ? "Characters" : "Environments") + " folder"}
          </button>
          <button type="button" className="rounded border border-[#85bda8] bg-[#153a30] px-3 py-2 text-xs font-semibold text-amber-100 disabled:opacity-50"
            disabled={choosing || deviceBrowserBusy} onClick={() => void (async () => {
              const access = await getEdenStorageAccess().catch(() => ({ granted: false }));
              setAllFilesAccess(access.granted);
              if (access.granted) await browseDevice();
              else await grantFiles();
            })()}>
            Browse phone / SD (direct)
          </button>
          <button type="button" className="rounded border border-amber-500 px-3 py-2 disabled:opacity-50" disabled={choosing || !ready} onClick={() => void importFromFolder(assetPanel)}>Android file picker</button>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <button type="button" className="rounded border border-[#85bda8] bg-[#153a30] px-3 py-2 text-xs font-semibold text-amber-100 disabled:opacity-50"
            disabled={choosing} onClick={() => void grantFiles()}>
            {allFilesAccess ? "Full file access enabled" : "Allow full file access (optional)"}
          </button>

        </div>
        <p className="mt-1 text-xs text-amber-200">If Samsung refuses the Android picker, use Browse phone / SD (direct). It reads GLBs from shared internal storage or the SD card after you approve All files access; no repeated picker loop.</p>
        {folderNames[assetPanel] && <p className="mt-2 text-xs text-amber-200">Linked: {folderNames[assetPanel]}</p>}
        {deviceBrowserOpen && <div className="mt-2 rounded border border-amber-600 bg-black/90 p-2" aria-label="PriscillA device storage browser">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-xs text-amber-200">Phone and SD storage</strong>
            <button type="button" className="rounded border border-amber-500 px-2 py-1 text-xs" onClick={() => setDeviceBrowserOpen(false)}>Close</button>
          </div>
          <p className="my-2 break-all text-[11px] text-amber-300">{deviceLocation || "Choose a volume"}</p>
          <button type="button" className="mb-2 rounded border border-amber-500 px-3 py-1.5 text-xs disabled:opacity-50"
            disabled={deviceBrowserBusy || choosing} onClick={() => void browseDevice(deviceParent)}>↑ Parent / volumes</button>
          <div className="max-h-48 overflow-y-auto">
            {deviceBrowserBusy ? <p className="text-xs">Reading folders…</p> :
              deviceEntries.map(entry => <div key={entry.path} className="flex items-center justify-between gap-2 border-b border-amber-900/60 py-1">
                <span className="min-w-0 flex-1 break-all text-xs text-amber-100">{entry.isDirectory ? "📁 " : "📦 "}{entry.name}</span>
                <button type="button" className="shrink-0 rounded border border-amber-500 px-3 py-1 text-xs disabled:opacity-50"
                  disabled={choosing} onClick={() => entry.isDirectory ? void browseDevice(entry.path) : void importDevice(assetPanel,entry.path)}>
                  {entry.isDirectory ? "Open" : "Use"}
                </button>
              </div>)}
          </div>
        </div>}
        {listing && <p className="mt-2 text-xs text-amber-200">Checking linked folder…</p>}
        {listError && <p className="mt-2 text-xs text-amber-300">Folder listing unavailable: {listError}. Browse any GLB instead.</p>}
        {!listing && !listError && folderNames[assetPanel] && <div className="mt-2 space-y-1">
          {available.length === 0 ? <p className="text-xs text-amber-200">No GLB files found in this folder. Check its subfolders or browse a file.</p> : available.map(item => (
            <div key={item.id} className="flex items-center gap-2 border-b border-amber-900/60 py-1">
              <span className="min-w-0 flex-1 break-all text-xs text-amber-100">{item.name}</span>
              <button type="button" className="shrink-0 rounded border border-amber-500 bg-amber-950 px-3 py-1.5 text-xs text-amber-100 disabled:opacity-50" disabled={choosing || !ready} onClick={() => void useListedModel(assetPanel,item)}>Use</button>
            </div>
          ))}
        </div>}
      </> : <label className="inline-flex cursor-pointer rounded border border-amber-500 px-3 py-2 text-amber-100">
        Choose {assetPanel === "body" ? "Body" : "Background"} GLB
        <input className="hidden" type="file" onChange={e => { const file=e.target.files?.[0]; if (file) void load(assetPanel,file,true,file.name); e.target.value=""; }} />
      </label>}
      {assetPanel === "body" && <>
      <div className="mt-3 rounded border border-amber-700 bg-amber-950/30 p-2">
        <p className="text-xs font-semibold text-amber-100">Real animation clips</p>
        <p className="my-1 text-xs text-amber-200">Import GLB or ZIP animation packs. Additional packs keep earlier clips and attach to PriscillA's current skeleton.</p>
        <label className="inline-flex cursor-pointer rounded border border-amber-500 bg-black px-3 py-2 text-xs text-amber-200">
          Import animation GLB / ZIP
          <input className="hidden" type="file" multiple onChange={event => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            void (async () => { for (const file of files) await loadAnimation(file, true, file.name); })();
          }} />
        </label>
        {packNames.length > 0 && <p className="mt-1 break-all text-xs text-amber-300">Installed animation packs: {packNames.join(", ")}</p>}
        <p className="mt-1 text-xs text-amber-200">{clipNames.length ? `${clipNames.length} clips available. Tap one to preview:` : "No recorded animation loaded yet."}</p>
        <div className="mt-1 flex max-h-32 flex-wrap gap-1 overflow-y-auto">
          {clipNames.map((name, index) => <button key={index} type="button"
            className="rounded border border-amber-700 bg-black px-2 py-1 text-xs text-amber-100"
            onClick={() => {
              const result = motion.current?.playRecordedClip(name);
              if (!result) setStatus("This animation could not be played with her current rig.");
              else { setStatus("Playing real clip: " + name); onCloseAssetPanel(); }
            }}>{name}</button>)}
        </div>
      </div>
    <p className="mt-2 text-xs text-amber-200">{rigSummary}</p>
    {rigReport && <div className="mt-2 rounded border border-amber-900/70 bg-zinc-950/70 p-2">
      <button type="button" onClick={() => setShowRigDetails(open => !open)}
        className="text-xs font-semibold text-amber-300 underline underline-offset-2"
        aria-expanded={showRigDetails} aria-label="Inspect PriscillA skeleton and animations">
        {showRigDetails ? "Hide skeleton report" : "Inspect skeleton and animations"}
      </button>
      <p className="mt-1 text-xs text-amber-100">
        {rigReport.fingerprint.family} naming • {rigReport.weightedBoneCount} weighted bones loaded • {rigReport.source?.skinCount ?? "?"} source skins • {rigReport.clipNames.length} animation clips
      </p>
      <p className="mt-1 text-xs text-amber-300">
        Exporter: {rigReport.exporter ?? "not recorded"}. Original creator and DAZ generation are not verifiable from bone names.
      </p>
      {!!rigReport.warnings.length && <p className="mt-1 text-xs text-red-300">{rigReport.warnings[0]}</p>}
      {showRigDetails && <div className="mt-2 flex flex-col gap-2">
        <p className="text-xs text-amber-100">Body movements: {rigReport.fingerprint.readyForBodyMotion ? "recognized" : "needs compatible joints"}. Kneeling: {rigReport.fingerprint.readyForKneeling ? "joints recognized" : "joints missing"}. Wings: {rigReport.fingerprint.readyForWingMotion ? "wing bones found" : "no weighted wing bones"}.</p>
        <p className="text-xs text-amber-200">{rigReport.fingerprint.recommendation}</p>
        <textarea readOnly rows={7} aria-label="PriscillA skeleton diagnostic report"
          className="w-full min-w-0 resize-y rounded border border-amber-800 bg-black p-2 font-mono text-xs text-amber-100"
          value={formatEdenRigReport(rigReport)} />
        <button type="button" className="self-start rounded border border-amber-600 bg-amber-950/60 px-3 py-1.5 text-xs text-amber-200"
          onClick={() => {
            if (!navigator.clipboard?.writeText) {
              setStatus("Clipboard unavailable; select and copy the report text above.");
              return;
            }
            void navigator.clipboard.writeText(formatEdenRigReport(rigReport))
              .then(() => setStatus("Skeleton report copied."))
              .catch(() => setStatus("Clipboard unavailable; select and copy the report text above."));
          }}>Copy skeleton report</button>
      </div>}
    </div>}
    {showRigDetails && <div className="mt-2 flex flex-wrap gap-2" aria-label="PriscillA movement tests">
      {(["arms", "legs", "walk", "kneel", "crouch", "sit", "stand", "wave", "flap"] as const).map(action => (
        <button key={action} type="button" className="rounded border border-amber-600 bg-black/70 px-3 py-1.5 text-xs text-amber-200" onClick={() => testMotion(action)}>{`Test ${action}`}</button>
      ))}
    </div>}
    </>}
    <p className="mt-2 text-xs text-amber-200">Tap Use beside a GLB to make it active. Drag to orbit the camera; pinch to zoom.</p>
    </div>}
    {status && !videoMode && <p role="status" className={`absolute right-2 z-10 max-w-[70%] rounded bg-black/80 px-2 py-1 text-right text-[11px] text-amber-200 ${assetPanel ? "bottom-20" : "top-2"}`}>{status}</p>}
  </section>;
}

