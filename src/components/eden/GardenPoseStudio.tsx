import { useEffect, useState } from "react";
import {
  exportPoseLibrary, type GardenJointOffsets, type GardenPose,
} from "@/lib/gardenPoseLibrary";
import { GARDEN_LIMBS } from "@/lib/gardenPoseEditor";
import {
  exportFurnitureKnowledge, furnitureItem, loadFurnitureKnowledge, SITTABLE_FURNITURE,
  syncFurnitureKnowledgeFromJson, type FurnitureKind, type FurnitureKnowledge,
} from "@/lib/gardenFurniture";
import type { BodyScanState } from "@/lib/gardenBodyScan";

export interface GardenPoseStudioProps {
  activeLimb: string | null;
  editDraft: { joints: GardenJointOffsets; lower: number };
  poses: GardenPose[];
  scan: BodyScanState | null;
  onSelectLimb: (limb: string | null) => void;
  onResetLimb: () => void;
  onResetEditing: () => void;
  onSavePose: (name: string) => void;
  onApplyPose: (poseId: string) => void;
  onDeletePose: (poseId: string) => void;
  onRenamePose: (poseId: string, name: string) => void;
  onImportPoses: (json: string) => void;
  onSit: (kind: FurnitureKind) => void;
  onPlaceFurniture: (kind: FurnitureKind) => void;
  onClearFurniture: () => void;
  onImportScan: (file: File) => void;
  onRemoveScan: () => void;
  onMoveScan: (dx: number, dz: number) => void;
  onRotateScan: (deltaYaw: number) => void;
  onGreetScan: () => void;
  onClose: () => void;
}

type StudioTab = "limbs" | "poses" | "furniture" | "body";

function downloadText(name: string, text: string, type = "application/json"): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function readTextFile(file: File): Promise<string> {
  return typeof file.text === "function" ? file.text() : new Response(file).text();
}

/**
 * Garden pose studio: limb editor with drag-to-rotate, named shared pose
 * library, furniture actions and body-scan import. Shown over the 3D stage.
 */
export function GardenPoseStudio(props: GardenPoseStudioProps) {
  const [tab, setTab] = useState<StudioTab>("limbs");
  const [poseName, setPoseName] = useState("");
  const [note, setNote] = useState("");
  const [knowledge, setKnowledge] = useState<FurnitureKnowledge>(() => loadFurnitureKnowledge());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  // The shared furniture file ships with the app and is cached in phone storage.
  useEffect(() => {
    let alive = true;
    const base = document.baseURI.endsWith("/") ? document.baseURI : document.baseURI + "/";
    void fetch(new URL("garden/furniture-knowledge.json", base).href)
      .then(response => (response.ok ? response.text() : ""))
      .then(text => {
        if (!alive || !text) return;
        const synced = syncFurnitureKnowledgeFromJson(text);
        if (synced) setKnowledge(synced);
      })
      .catch(() => { /* Offline cache already loaded. */ });
    return () => { alive = false; };
  }, []);

  const selectedLimb = GARDEN_LIMBS.find(limb => limb.id === props.activeLimb) ?? null;

  const savePose = () => {
    const name = poseName.trim();
    if (!name) { setNote("Type a pose name first."); return; }
    props.onSavePose(name);
    setPoseName("");
    setNote(`Saved pose "${name}" on this phone.`);
  };

  const importPoses = async (file: File | undefined) => {
    if (!file) return;
    props.onImportPoses(await readTextFile(file));
    setNote("Pose file imported.");
  };

  const importKnowledge = async (file: File | undefined) => {
    if (!file) return;
    const synced = syncFurnitureKnowledgeFromJson(await readTextFile(file));
    if (synced) { setKnowledge(synced); setNote("Furniture knowledge file updated."); }
    else setNote("That file is not a furniture knowledge file.");
  };

  const importScan = (file: File | undefined) => {
    if (!file) return;
    props.onImportScan(file);
    setNote("Adding your body scan...");
  };

  const tabButton = (id: StudioTab, label: string) => (
    <button key={id} type="button" aria-pressed={tab === id}
      className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-amber-300 bg-amber-900/60 text-amber-100" : "border-amber-800 text-amber-300"}`}
      onClick={() => setTab(id)}>{label}</button>
  );

  return <div role="dialog" aria-label="Garden pose studio"
    className="absolute left-2 right-2 top-2 z-30 max-h-[62%] overflow-y-auto rounded border border-amber-700 bg-black/95 p-3 text-sm text-amber-100 shadow-xl">
    <div className="mb-2 flex items-center justify-between gap-2 border-b border-amber-800 pb-2">
      <h2 className="text-sm font-semibold text-amber-200">Garden pose studio</h2>
      <button type="button" className="rounded border border-amber-600 px-3 py-1 text-xs text-amber-200"
        onClick={props.onClose}>× Close</button>
    </div>
    <div className="mb-2 flex flex-wrap gap-1">
      {tabButton("limbs", "Limbs & pose")}
      {tabButton("poses", "Saved poses")}
      {tabButton("furniture", "Furniture")}
      {tabButton("body", "My body scan")}
    </div>

    {tab === "limbs" && <div>
      <p className="text-xs text-amber-200">1. Tap a limb. 2. Drag on the stage to move it. Joints only turn, so the body does not deform.</p>
      <div className="mt-2 grid grid-cols-3 gap-1" aria-label="Select a limb">
        {GARDEN_LIMBS.map(limb => (
          <button key={limb.id} type="button" aria-pressed={props.activeLimb === limb.id}
            className={`rounded border px-1.5 py-1.5 text-xs ${props.activeLimb === limb.id ? "border-cyan-300 bg-cyan-900/50 text-cyan-100" : "border-amber-700 bg-black text-amber-100"}`}
            onClick={() => props.onSelectLimb(props.activeLimb === limb.id ? null : limb.id)}>{limb.label}</button>
        ))}
      </div>
      <p className="mt-2 text-xs text-cyan-200" role="status">
        {selectedLimb ? `Selected: ${selectedLimb.label}. Drag on the stage now.` : "No limb selected. Drag orbits the camera."}
      </p>
      <div className="mt-2 flex flex-wrap gap-1">
        <button type="button" disabled={!props.activeLimb} className="rounded border border-amber-600 px-2 py-1 text-xs disabled:opacity-40"
          onClick={props.onResetLimb}>Reset this limb</button>
        <button type="button" className="rounded border border-amber-600 px-2 py-1 text-xs"
          onClick={props.onResetEditing}>Relaxed stand (fix T-pose / A-pose)</button>
      </div>
      <p className="mt-2 text-[11px] text-amber-300">Edited joints: {Object.keys(props.editDraft.joints).length}. Lowering: {props.editDraft.lower.toFixed(2)}.</p>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <input value={poseName} onChange={event => setPoseName(event.target.value)} maxLength={80}
          placeholder="Pose name (for example: set down)" aria-label="Pose name"
          className="min-w-0 flex-1 rounded border border-amber-700 bg-black px-2 py-1.5 text-xs text-amber-100" />
        <button type="button" className="rounded border border-amber-400 bg-amber-900/60 px-3 py-1.5 text-xs font-semibold"
          onClick={savePose}>Save pose</button>
      </div>
      <p className="mt-1 text-[11px] text-amber-300">Saved poses are stored on your phone. Export the pose file on the Saved poses tab to copy them to another AI app.</p>
    </div>}

    {tab === "poses" && <div>
      <p className="text-xs text-amber-200">Tap Apply to hold a pose. Saved poses blend smoothly into animation when the companion moves.</p>
      <div className="mt-2 space-y-1">
        {props.poses.map(pose => (
          <div key={pose.id} className="flex flex-wrap items-center gap-1 border-b border-amber-900/60 py-1">
            <span className="min-w-0 flex-1 break-words text-xs text-amber-100">{pose.name}{pose.furniture ? ` · ${pose.furniture}` : ""}{pose.builtIn ? " · built in" : " · my pose"}</span>
            {renaming === pose.id ? <>
              <input value={renameValue} onChange={event => setRenameValue(event.target.value)} maxLength={80}
                aria-label="New pose name" className="w-28 rounded border border-amber-700 bg-black px-1.5 py-1 text-xs text-amber-100" />
              <button type="button" className="rounded border border-amber-400 px-2 py-1 text-xs"
                onClick={() => { const next = renameValue.trim(); if (next) props.onRenamePose(pose.id, next); setRenaming(null); }}>Keep</button>
              <button type="button" className="rounded border border-amber-700 px-2 py-1 text-xs" onClick={() => setRenaming(null)}>Cancel</button>
            </> : <>
              <button type="button" className="rounded border border-amber-500 bg-amber-950/60 px-2 py-1 text-xs" onClick={() => props.onApplyPose(pose.id)}>Apply</button>
              {!pose.builtIn && <>
                <button type="button" className="rounded border border-amber-700 px-2 py-1 text-xs"
                  onClick={() => { setRenaming(pose.id); setRenameValue(pose.name); }}>Rename</button>
                <button type="button" className="rounded border border-red-800 px-2 py-1 text-xs text-red-300" onClick={() => props.onDeletePose(pose.id)}>Delete</button>
              </>}
            </>}
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="rounded border border-amber-500 px-2 py-1.5 text-xs"
          onClick={() => { downloadText("garden-pose-library.json", exportPoseLibrary()); setNote("Pose file exported. Import it in another AI app."); }}>
          Export pose file
        </button>
        <label className="inline-flex cursor-pointer rounded border border-amber-500 px-2 py-1.5 text-xs">
          Import pose file
          <input className="hidden" type="file" accept=".json,application/json" onChange={event => { void importPoses(event.target.files?.[0]); event.target.value = ""; }} />
        </label>
      </div>
    </div>}

    {tab === "furniture" && <div>
      <p className="text-xs text-amber-200">Shared furniture knowledge file on your phone. Every AI reads it to know bed, chair, couch, table and desk.</p>
      <div className="mt-2 flex flex-wrap gap-1">
        {SITTABLE_FURNITURE.map(kind => (
          <button key={kind} type="button" className="rounded border border-amber-400 bg-amber-900/60 px-2 py-1.5 text-xs font-semibold"
            onClick={() => props.onSit(kind)}>Sit on {kind === "couch" ? "couch" : kind}</button>
        ))}
        <button type="button" className="rounded border border-amber-700 px-2 py-1.5 text-xs" onClick={props.onClearFurniture}>Remove placed furniture</button>
      </div>
      <div className="mt-2 space-y-2">
        {knowledge.items.map(item => (
          <div key={item.kind} className="rounded border border-amber-900/70 bg-amber-950/20 p-2">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-xs text-amber-200">{item.label}</strong>
              <div className="flex gap-1">
                {(item.kind === "chair" || item.kind === "couch" || item.kind === "bed") &&
                  <button type="button" className="rounded border border-amber-500 px-2 py-1 text-xs" onClick={() => props.onSit(item.kind)}>Sit here</button>}
                <button type="button" className="rounded border border-amber-700 px-2 py-1 text-xs" onClick={() => props.onPlaceFurniture(item.kind)}>Place</button>
              </div>
            </div>
            <p className="mt-1 text-[11px] text-amber-100">{item.description}</p>
            <p className="mt-1 text-[11px] text-amber-300">Use: {item.use} · Seat height {furnitureItem(item.kind, knowledge).seatHeight}</p>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="rounded border border-amber-500 px-2 py-1.5 text-xs"
          onClick={() => { downloadText("furniture-knowledge.json", exportFurnitureKnowledge(knowledge)); setNote("Furniture knowledge file exported."); }}>
          Export knowledge file
        </button>
        <label className="inline-flex cursor-pointer rounded border border-amber-500 px-2 py-1.5 text-xs">
          Import knowledge file
          <input className="hidden" type="file" accept=".json,application/json" onChange={event => { void importKnowledge(event.target.files?.[0]); event.target.value = ""; }} />
        </label>
      </div>
    </div>}

    {tab === "body" && <div>
      <p className="text-xs text-amber-200">Add your scanned body beside the companion. Scan with any phone scanning app, then export GLB or OBJ and import it here.</p>
      {props.scan ? <div className="mt-2 rounded border border-amber-800 bg-amber-950/20 p-2">
        <p className="text-xs font-semibold text-amber-100">In the scene: {props.scan.name}</p>
        <p className="mt-1 text-[11px] text-amber-300">Static scan · position {props.scan.offset[0].toFixed(2)}, {props.scan.offset[1].toFixed(2)} · turn {Math.round((props.scan.yaw * 180) / Math.PI)}°</p>
        <div className="mt-2 flex flex-wrap gap-1">
          <button type="button" className="rounded border border-amber-600 px-2 py-1 text-xs" onClick={() => props.onMoveScan(-0.15, 0)}>← Left</button>
          <button type="button" className="rounded border border-amber-600 px-2 py-1 text-xs" onClick={() => props.onMoveScan(0.15, 0)}>Right →</button>
          <button type="button" className="rounded border border-amber-600 px-2 py-1 text-xs" onClick={() => props.onMoveScan(0, -0.15)}>↑ Back</button>
          <button type="button" className="rounded border border-amber-600 px-2 py-1 text-xs" onClick={() => props.onMoveScan(0, 0.15)}>↓ Forward</button>
          <button type="button" className="rounded border border-amber-600 px-2 py-1 text-xs" onClick={() => props.onRotateScan(-0.25)}>Turn left</button>
          <button type="button" className="rounded border border-amber-600 px-2 py-1 text-xs" onClick={() => props.onRotateScan(0.25)}>Turn right</button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          <button type="button" className="rounded border border-amber-400 bg-amber-900/60 px-2 py-1.5 text-xs font-semibold" onClick={props.onGreetScan}>Greet me (turn and wave)</button>
          <button type="button" className="rounded border border-red-800 px-2 py-1.5 text-xs text-red-300" onClick={props.onRemoveScan}>Remove scan</button>
        </div>
      </div> : <p className="mt-2 text-xs text-amber-300">No body scan added yet.</p>}
      <label className="mt-2 inline-flex cursor-pointer rounded border border-amber-400 bg-amber-900/50 px-3 py-2 text-xs font-semibold">
        {props.scan ? "Replace body scan (GLB or OBJ)" : "Add my body scan (GLB or OBJ)"}
        <input className="hidden" type="file" accept=".glb,.obj,model/gltf-binary" onChange={event => { importScan(event.target.files?.[0]); event.target.value = ""; }} />
      </label>
      <p className="mt-2 text-[11px] text-amber-300">The scan is a static 3D model. It cannot bend its limbs. Your scan stays on this phone.</p>
    </div>}

    {note && <p className="mt-2 text-xs text-amber-300" role="status">{note}</p>}
  </div>;
}
