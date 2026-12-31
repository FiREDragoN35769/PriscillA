import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import JSZip from "jszip";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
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
    let frame = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      frame = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.1);
      Object.values(mixers.current).forEach(mixer => mixer?.update(delta));
      motion.current?.update(delta);
      updateScout(delta);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();
    setReady(true);
    return () => {
      cancelAnimationFrame(frame); observer.disconnect();
      stopBrightness();
      window.removeEventListener("eden:flyby-start", startScout);
      window.removeEventListener("eden:flyby-stop", onStopScout);
      stopScout();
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
    })();
    return () => { cancelled = true; };
  }, [ready]);
  return <section className="relative h-full min-h-0 overflow-hidden bg-black">
    <div ref={host} className="absolute inset-0 touch-none" />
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

