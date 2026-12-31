import { useState, useEffect } from "react";
import type { SinStatus } from "@/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Box, RefreshCw, Import, Key } from "lucide-react";

export function SinPanel() {
  const [status, setStatus] = useState<SinStatus | null>(null);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isActive = status?.status === "activated";
  const fetchStatus = async () => {
    try {
      const r = await fetch("/api/sin/status");
      const data = await r.json();
      setStatus(data);
    } catch {
      setStatus({ status: "error", message: "Failed to reach SIN endpoint" });
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const triggerImport = async () => {
    setImporting(true);
    setError(null);
    try {
      const r = await fetch("/api/sin/import", { method: "POST" });
      const data = await r.json();
      if (data.error) {
        setError(data.error);
      } else {
        setStatus(data);
      }
    } catch {
      setError("Import failed");
    } finally {
      setImporting(false);
    }
  };


  return (
    <div className="flex flex-col h-full">
      <div className="border-b border-border px-4 py-3 flex items-center gap-2">
        <Key className="h-5 w-5 text-primary" />
        <h2 className="font-semibold text-foreground">SIN Key</h2>
        <Badge
          variant={status?.status === "activated" ? "default" : "secondary"}
          className="ml-auto text-[10px]"
        >
          {status?.status === "activated" ? "Connected" : "Unavailable"}
        </Badge>
      </div>

      <ScrollArea className="flex-1 p-4">
        <div className="space-y-4">
          <Card><CardContent className="py-3 px-3 text-xs text-muted-foreground">SIN owner identity is managed by SIN Core. Eden's native offline AI does not require a manually entered key.</CardContent></Card>

          {/* SIN-3D Assets */}
          <Card>
            <CardHeader className="py-2 px-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <Box className="h-4 w-4" /> SIN-3D Assets
              </CardTitle>
            </CardHeader>
            <CardContent className="py-2 px-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Sin3DGen Repository</span>
                <Badge variant="outline" className="text-[10px]">
                  {status?.sin3d_repo || "unknown"}
                </Badge>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={triggerImport}
                disabled={importing}
              >
                {importing ? (
                  <RefreshCw className="h-3 w-3 mr-1 animate-spin" />
                ) : (
                  <Import className="h-3 w-3 mr-1" />
                )}
                Import SIN-3D Assets
              </Button>
              {!isActive && (
                <p className="text-[10px] text-muted-foreground">Asset import requires a working local asset service, not an AI activation key.</p>
              )}
              <p className="text-[10px] text-muted-foreground">
                Sin3DGen generates diverse 3D natural scenes from a single example.
                Import pipeline is pending integration.
              </p>
            </CardContent>
          </Card>

          {/* 3D Asset Tools */}
          <Card>
            <CardHeader className="py-2 px-3">
              <CardTitle className="text-sm">3D Asset Tools</CardTitle>
            </CardHeader>
            <CardContent className="py-2 px-3 space-y-1">
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("3D model viewer — coming soon. Use the 3D Assets world panel to manage models.")}>
                <Box className="h-3 w-3 mr-2" /> Model Viewer
              </Button>
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("Texture editor — coming soon. Manage textures in the 3D Assets panel.")}>
                Texture Editor
              </Button>
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("Mesh tools — coming soon. Generate meshes with Sin3DGen.")}>
                Mesh Tools
              </Button>
            </CardContent>
          </Card>

          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
          {/* Status info */}
          {status?.message && (
            <p className="text-[10px] text-muted-foreground text-center">{status.message}</p>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
