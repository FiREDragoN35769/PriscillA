import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Sparkles, Moon, Sun, Save, Check, Palette, Bot, MessageCircle } from "lucide-react";

interface EdenConfig {
  dark_mode: boolean;
  theme_color: string;
  eden_name: string;
  eden_personality: string;
  eden_greeting: string;
}

const THEME_COLORS = [
  { id: "violet", label: "Violet", css: "#8b5cf6" },
  { id: "blue", label: "Ocean Blue", css: "#3b82f6" },
  { id: "emerald", label: "Emerald", css: "#10b981" },
  { id: "rose", label: "Rose", css: "#f43f5e" },
  { id: "amber", label: "Amber", css: "#f59e0b" },
  { id: "cyan", label: "Cyan", css: "#06b6d4" },
  { id: "pink", label: "Pink", css: "#ec4899" },
  { id: "indigo", label: "Indigo", css: "#6366f1" },
];

export function EdenPanel() {
  const [config, setConfig] = useState<EdenConfig>({
    dark_mode: true,
    theme_color: "violet",
    eden_name: "EDEN",
    eden_personality: "",
    eden_greeting: "",
  });
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const r = await fetch("/api/eden/config");
        const data = await r.json();
        setConfig(data);
      } catch {
        // use defaults
      } finally {
        setLoading(false);
      }
    };
    fetchConfig();
  }, []);

  const saveConfig = async () => {
    try {
      await fetch("/api/eden/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      setSaved(true);
      // Apply dark mode immediately
      applyDarkMode(config.dark_mode);
      applyThemeColor(config.theme_color);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      // offline
    }
  };

  const applyDarkMode = (dark: boolean) => {
    if (dark) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  };

  const applyThemeColor = (colorId: string) => {
    document.documentElement.setAttribute("data-theme", colorId);
  };

  const updateField = <K extends keyof EdenConfig>(key: K, value: EdenConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
    // Live preview for dark mode
    if (key === "dark_mode") {
      applyDarkMode(value as boolean);
    }
    if (key === "theme_color") {
      applyThemeColor(value as string);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Sparkles className="h-6 w-6 text-primary animate-pulse" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="border-b border-border px-4 py-3 flex items-center gap-2">
        <Sparkles className="h-5 w-5 text-primary" />
        <h2 className="font-semibold text-foreground">EDEN Customization</h2>
        {saved && (
          <Badge variant="default" className="ml-auto text-[10px]">
            <Check className="h-2 w-2 mr-0.5" /> Saved
          </Badge>
        )}
      </div>

      <ScrollArea className="flex-1 p-4">
        <div className="space-y-4">
          {/* Appearance */}
          <Card>
            <CardHeader className="py-2 px-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <Palette className="h-4 w-4" /> Appearance
              </CardTitle>
            </CardHeader>
            <CardContent className="py-2 px-3 space-y-4">
              {/* Dark Mode Toggle */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {config.dark_mode ? (
                    <Moon className="h-4 w-4 text-primary" />
                  ) : (
                    <Sun className="h-4 w-4 text-amber-500" />
                  )}
                  <Label className="text-xs">Dark Mode</Label>
                </div>
                <Switch
                  checked={config.dark_mode}
                  onCheckedChange={(checked) => updateField("dark_mode", checked)}
                />
              </div>

              {/* Theme Color */}
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Theme Color</Label>
                <div className="grid grid-cols-4 gap-2">
                  {THEME_COLORS.map((tc) => (
                    <Button
                      key={tc.id}
                      variant={config.theme_color === tc.id ? "default" : "outline"}
                      size="sm"
                      className="h-8 text-[10px] gap-1.5"
                      onClick={() => updateField("theme_color", tc.id)}
                    >
                      <span
                        className="inline-block h-3 w-3 rounded-full flex-shrink-0"
                        style={{ backgroundColor: tc.css }}
                      />
                      {tc.label}
                    </Button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* EDEN Identity */}
          <Card>
            <CardHeader className="py-2 px-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <Bot className="h-4 w-4" /> EDEN Identity
              </CardTitle>
            </CardHeader>
            <CardContent className="py-2 px-3 space-y-3">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Name</Label>
                <Input
                  value={config.eden_name}
                  onChange={(e) => updateField("eden_name", e.target.value)}
                  placeholder="EDEN"
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Personality (System Prompt)</Label>
                <Textarea
                  value={config.eden_personality}
                  onChange={(e) => updateField("eden_personality", e.target.value)}
                  placeholder="You are EDEN, a creative AI world-building assistant…"
                  className="min-h-[80px] text-xs"
                  rows={4}
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground flex items-center gap-1">
                  <MessageCircle className="h-3 w-3" /> Greeting Message
                </Label>
                <Textarea
                  value={config.eden_greeting}
                  onChange={(e) => updateField("eden_greeting", e.target.value)}
                  placeholder="Welcome to EDEN. Let's create something extraordinary together."
                  className="min-h-[60px] text-xs"
                  rows={3}
                />
              </div>
            </CardContent>
          </Card>

          {/* Save Button */}
          <Button className="w-full" onClick={saveConfig} disabled={saved}>
            {saved ? (
              <Check className="h-4 w-4 mr-1" />
            ) : (
              <Save className="h-4 w-4 mr-1" />
            )}
            {saved ? "Saved" : "Save Changes"}
          </Button>
        </div>
      </ScrollArea>
    </div>
  );
}
