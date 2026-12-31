import {
  SBS_INSTRUCTIONS, XR_INSTRUCTIONS, vrSupportMessage, type GardenVrMode,
} from "@/lib/gardenVr";

export interface GardenVrPanelProps {
  vrMode: GardenVrMode;
  xrSupported: boolean | null;
  xrBusy: boolean;
  status?: string;
  phoneHeadTracking?: "off" | "waiting" | "on";
  onEnterSbs: () => void;
  onEnterXr: () => void;
  onExit: () => void;
  onClose: () => void;
}

/**
 * VR options panel: phone SBS point of view with head tracking, and Meta Quest 3 WebXR.
 * Works over the Garden 3D stage without changing the rest of the app.
 */
export function GardenVrPanel(props: GardenVrPanelProps) {
  const xrMessage = props.xrSupported === null
    ? "Checking headset VR support in this browser..."
    : vrSupportMessage(true, props.xrSupported);
  const phoneHead = props.phoneHeadTracking === "on"
    ? "Head tracking is on: move your phone to look around."
    : props.phoneHeadTracking === "waiting"
      ? "Head tracking is starting..."
      : props.phoneHeadTracking === "off"
        ? "Head tracking is not active in this browser. Drag the screen to look."
        : "Head tracking uses the phone motion sensor, so the page must be opened on a secure HTTPS link. On iPhone, tap Allow when the browser asks for Motion & Orientation access.";
  return <div role="dialog" aria-label="Garden VR options"
    className="pointer-events-auto absolute left-2 right-2 top-12 z-30 max-h-[62%] overflow-y-auto rounded border border-cyan-700 bg-black/95 p-3 text-sm text-cyan-50 shadow-xl">
    <div className="mb-2 flex items-center justify-between gap-2 border-b border-cyan-800 pb-2">
      <h2 className="text-sm font-semibold text-cyan-200">Garden VR</h2>
      <button type="button" className="rounded border border-cyan-600 px-3 py-1 text-xs text-cyan-100"
        onClick={props.onClose}>× Close</button>
    </div>
    <p className="text-xs text-cyan-100">POV means your own point of view. SBS puts the left eye and right eye pictures side by side on your phone screen for a phone headset. Head tracking turns the view when you move your phone.</p>
    <div className="mt-2 flex flex-wrap gap-2">
      <button type="button" disabled={props.vrMode !== "off"} onClick={props.onEnterSbs}
        className="rounded border border-cyan-300 bg-cyan-900/50 px-3 py-2 text-xs font-semibold text-cyan-50 disabled:opacity-40">
        Phone SBS POV
      </button>
      <button type="button" disabled={props.xrBusy || props.vrMode !== "off"} onClick={props.onEnterXr}
        className="rounded border border-cyan-300 bg-cyan-900/50 px-3 py-2 text-xs font-semibold text-cyan-50 disabled:opacity-40">
        {props.xrBusy ? "Opening headset VR..." : "Enter Meta Quest VR"}
      </button>
      {props.vrMode !== "off" && <button type="button" onClick={props.onExit}
        className="rounded border border-amber-500 px-3 py-2 text-xs font-semibold text-amber-100">Exit VR</button>}
    </div>
    <p className="mt-2 text-xs text-cyan-200" role="status">{xrMessage}</p>
    {props.status && <p className="mt-1 text-xs text-amber-200" role="status">{props.status}</p>}
    <div className="mt-2 space-y-1 text-[11px] text-cyan-100">
      <p><strong className="text-cyan-200">Phone SBS:</strong> {SBS_INSTRUCTIONS} {phoneHead}</p>
      <p><strong className="text-cyan-200">Meta Quest 3:</strong> {XR_INSTRUCTIONS} Open this app in the Meta Quest browser, put the headset on, then tap Enter Meta Quest VR.</p>
      <p><strong className="text-cyan-200">Screen adjust and voice:</strong> In Phone SBS, open Screen to move the eye gap in or out, move the two pictures side to side, and zoom in or out. The stage saves these values on the phone. Press Talk to speak to your companion. Her reply plays as speech and shows as text in the SBS view. In Meta Quest VR, press A, X, B or Y on a controller to start or stop talking.</p>
      <p><strong className="text-cyan-200">Body boundary:</strong> The stage keeps a circle around your companion. Your view cannot move inside her body, and she stops before she walks into you.</p>
      <p className="text-cyan-300">Phone SBS gives two eye pictures but no lens warp. A phone headset with lenses works best. Use Center view in phone VR to line the view up again. Headset mode needs a browser with WebXR.</p>
    </div>
  </div>;
}
