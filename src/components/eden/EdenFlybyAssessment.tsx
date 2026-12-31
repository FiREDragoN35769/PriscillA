import { useEffect, useState } from "react";
import { Play, Square, ScanEye } from "lucide-react";

type FlybyState = {
  active: boolean;
  status: string;
  report?: string;
};

/**
 * Controls PriscillA's actual 3D scout route through a loaded environment.
 * This mode does not open the phone camera or claim physical-world flight.
 */
export function EdenFlybyAssessment() {
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState("Choose a 3D environment, then send PriscillA to scout it.");
  const [report, setReport] = useState("");

  useEffect(() => {
    const onState = (event: Event) => {
      const detail = (event as CustomEvent<FlybyState>).detail;
      if (!detail) return;
      setActive(detail.active);
      setStatus(detail.status);
      if (detail.report !== undefined) setReport(detail.report);
    };
    window.addEventListener("eden:flyby-state", onState);
    return () => {
      window.dispatchEvent(new Event("eden:flyby-stop"));
      window.removeEventListener("eden:flyby-state", onState);
    };
  }, []);

  return <div role="group" aria-label="PriscillA flyby scout" className="absolute left-2 right-2 top-2 z-30 max-h-[40%] overflow-auto rounded border border-amber-600 bg-black/90 p-3 text-xs text-amber-100 shadow-xl">
    <h2 className="mb-2 flex items-center gap-2 font-semibold text-amber-300"><ScanEye size={16} /> PriscillA Flyby</h2>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={active} onClick={() => { setReport(""); window.dispatchEvent(new Event("eden:flyby-start")); }}
        className="rounded border border-amber-600 px-3 py-2 disabled:opacity-50">
        <Play size={14} className="mr-1 inline" /> Send PriscillA to scout
      </button>
      <button type="button" disabled={!active} onClick={() => window.dispatchEvent(new Event("eden:flyby-stop"))}
        className="rounded border border-amber-600 px-3 py-2 disabled:opacity-50">
        <Square size={14} className="mr-1 inline" /> Stop / Return
      </button>
    </div>
    <p role="status" className="mt-2 text-amber-300">{status}</p>
    {report && <p className="mt-2 whitespace-pre-wrap rounded border border-amber-800 p-2" aria-label="Virtual environment survey">{report}</p>}
  </div>;
}
