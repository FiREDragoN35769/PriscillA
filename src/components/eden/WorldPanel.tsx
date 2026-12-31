import React, { useState, useEffect, useCallback } from "react";
import type { WorldCategory, WorldItem, ProviderInfo } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Trash2, Sparkles, Loader2, Mountain, Map, Globe2, Building2, Film, Users, Bug, Box } from "lucide-react";

const CATEGORY_META: Record<WorldCategory, { label: string; icon: React.ElementType; description: string }> = {
  terrain: { label: "Terrain", icon: Mountain, description: "Mountains, valleys, rivers, caves" },
  map: { label: "Maps", icon: Map, description: "World maps, region maps, dungeon layouts" },
  region: { label: "Regions", icon: Globe2, description: "Kingdoms, territories, biomes" },
  settlement: { label: "Settlements", icon: Building2, description: "Cities, towns, villages, outposts" },
  scene: { label: "Scenes", icon: Film, description: "Key moments, encounters, events" },
  character: { label: "Characters", icon: Users, description: "Heroes, villains, NPCs" },
  creature: { label: "Creatures", icon: Bug, description: "Monsters, beasts, familiars" },
  asset3d: { label: "3D Assets", icon: Box, description: "3D models, textures, meshes" },
};

interface WorldPanelProps {
  category: WorldCategory;
  providers: ProviderInfo[];
}

export function WorldPanel({ category, providers }: WorldPanelProps) {
  const [items, setItems] = useState<WorldItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genPrompt, setGenPrompt] = useState("");
  const [genProvider, setGenProvider] = useState(providers[0]?.id || "lmstudio");

  const meta = CATEGORY_META[category];

  const fetchItems = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/world/${category}`);
      const data = await r.json();
      if (data.items) setItems(data.items);
    } catch {
      // offline
    } finally {
      setLoading(false);
    }
  }, [category]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const addItem = async () => {
    if (!name.trim()) return;
    try {
      await fetch(`/api/world/${category}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, name, description: desc, data: {} }),
      });
      setName("");
      setDesc("");
      fetchItems();
    } catch {
      // offline
    }
  };

  const deleteItem = async (index: number) => {
    try {
      await fetch(`/api/world/${category}/${index}`, { method: "DELETE" });
      fetchItems();
    } catch {
      // offline
    }
  };

  const generateItem = async () => {
    setGenerating(true);
    try {
      const r = await fetch(`/api/world/${category}/generate?provider=${genProvider}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: genPrompt }),
      });
      const data = await r.json();
      if (data.error) {
        alert(`Generation failed: ${data.error}`);
      }
      setGenPrompt("");
      fetchItems();
    } catch {
      alert("Generation failed — is your provider running?");
    } finally {
      setGenerating(false);
    }
  };

  const Icon = meta.icon;

  return (
    <div className="flex flex-col h-full">
      <div className="border-b border-border px-4 py-3 flex items-center gap-2">
        <Icon className="h-5 w-5 text-primary" />
        <h2 className="font-semibold text-foreground">{meta.label}</h2>
        <Badge variant="outline" className="text-xs">{items.length}</Badge>
      </div>

      <ScrollArea className="flex-1 p-4">
        {/* Items list */}
        {loading ? (
          <div className="text-sm text-muted-foreground text-center py-8">Loading…</div>
        ) : items.length === 0 ? (
          <div className="text-sm text-muted-foreground text-center py-8">
            No {meta.label.toLowerCase()} yet. Add one below or generate with AI.
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((item, i) => (
              <Card key={i}>
                <CardHeader className="py-2 px-3 flex flex-row items-center justify-between space-y-0">
                  <CardTitle className="text-sm font-medium">{item.name}</CardTitle>
                  <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => deleteItem(i)}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </CardHeader>
                <CardContent className="py-1 px-3">
                  <p className="text-xs text-muted-foreground">{item.description || "No description"}</p>
                  {item.data && Object.keys(item.data).length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {Object.entries(item.data).slice(0, 5).map(([k, v]) => (
                        <Badge key={k} variant="secondary" className="text-[10px]">
                          {k}: {String(v).slice(0, 20)}
                        </Badge>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </ScrollArea>

      {/* Add form */}
      <div className="border-t border-border p-3 space-y-2">
        <div className="text-xs font-medium text-muted-foreground mb-1">Add {meta.label.slice(0, -1)}</div>
        <div className="flex gap-2">
          <Input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} className="h-8 text-sm" />
          <Button size="sm" onClick={addItem} disabled={!name.trim()}>
            <Plus className="h-3 w-3 mr-1" /> Add
          </Button>
        </div>
        <Textarea placeholder="Description (optional)" value={desc} onChange={(e) => setDesc(e.target.value)} className="h-16 text-sm resize-none" />

        {/* AI generate */}
        <div className="border-t border-border pt-2 mt-2">
          <div className="text-xs font-medium text-muted-foreground mb-1">AI Generate</div>
          <div className="flex gap-2">
            <Select value={genProvider} onValueChange={setGenProvider}>
              <SelectTrigger className="h-7 w-[100px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {providers.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.id.charAt(0).toUpperCase() + p.id.slice(1)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" onClick={generateItem} disabled={generating}>
              {generating ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Sparkles className="h-3 w-3 mr-1" />}
              Generate
            </Button>
          </div>
          <Input
            placeholder="Prompt (optional)"
            value={genPrompt}
            onChange={(e) => setGenPrompt(e.target.value)}
            className="h-7 text-xs mt-1"
          />
        </div>
      </div>
    </div>
  );
}
