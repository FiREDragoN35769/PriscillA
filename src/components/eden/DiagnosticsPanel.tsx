import { useState, useEffect } from "react";
import type { DiagnosticResult } from "@/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Activity, RefreshCw, Wifi, WifiOff, Key } from "lucide-react";

export function DiagnosticsPanel() {
  const [diag, setDiag] = useState<DiagnosticResult | null>(null);
  const [loading, setLoading] = useState(false);

  const runDiagnostics = async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/diagnostics");
      const data = await r.json();
      setDiag(data);
    } catch {
      setDiag(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runDiagnostics();
  }, []);

  const statusColor = (s: string) => {
    if (s === "online" || s === "available") return "bg-green-500";
    if (s === "offline" || s === "no-key") return "bg-red-500";
    if (s === "error") return "bg-yellow-500";
    return "bg-gray-500";
  };

  return (
    <div className="flex flex-col h-full">
      <div className="border-b border-border px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-primary" />
          <h2 className="font-semibold text-foreground">Diagnostics</h2>
        </div>
        <Button variant="outline" size="sm" onClick={runDiagnostics} disabled={loading}>
          <RefreshCw className={`h-3 w-3 mr-1 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      <ScrollArea className="flex-1 p-4">
        {!diag ? (
          <div className="text-sm text-muted-foreground text-center py-8">Run diagnostics to check provider status</div>
        ) : (
          <div className="space-y-3">
            <Card>
              <CardHeader className="py-2 px-3">
                <CardTitle className="text-sm">AI Providers</CardTitle>
              </CardHeader>
              <CardContent className="py-1 px-3 space-y-2">
                {Object.entries(diag.providers).map(([name, info]) => (
                  <div key={name} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`inline-block h-2 w-2 rounded-full ${statusColor(info.status)}`} />
                      <span className="text-sm capitalize">{name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {info.status === "online" && <Wifi className="h-3 w-3 text-green-500" />}
                      {info.status === "offline" && <WifiOff className="h-3 w-3 text-red-500" />}
                      {info.status === "no-key" && <Key className="h-3 w-3 text-yellow-500" />}
                      <Badge variant={info.status === "online" ? "default" : "secondary"} className="text-[10px]">
                        {info.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="py-2 px-3">
                <CardTitle className="text-sm">World Items</CardTitle>
              </CardHeader>
              <CardContent className="py-1 px-3">
                <div className="flex flex-wrap gap-2">
                  {Object.entries(diag.world_items).map(([cat, count]) => (
                    <Badge key={cat} variant="outline" className="text-xs capitalize">
                      {cat}: {count}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="py-2 px-3">
                <CardTitle className="text-sm">Memory</CardTitle>
              </CardHeader>
              <CardContent className="py-1 px-3">
                <Badge variant="outline">{diag.memory_count} messages stored</Badge>
              </CardContent>
            </Card>
          </div>
        )}
      </ScrollArea>
    </div>
  );
}
