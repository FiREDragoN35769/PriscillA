import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Palette, Code, FolderOpen, Image, Layers, FileCode } from "lucide-react";

export function GraphicsPanel() {
  return (
    <div className="flex flex-col h-full">
      <div className="border-b border-border px-4 py-3 flex items-center gap-2">
        <Palette className="h-5 w-5 text-primary" />
        <h2 className="font-semibold text-foreground">Graphics Tools</h2>
      </div>

      <ScrollArea className="flex-1 p-4">
        <div className="space-y-3">
          <Card>
            <CardHeader className="py-2 px-3">
              <CardTitle className="text-sm">Image Generation</CardTitle>
            </CardHeader>
            <CardContent className="py-2 px-3 space-y-1">
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("AI image generation — configure a provider in Settings, then use the chat to generate images.")}>
                <Image className="h-3 w-3 mr-2" /> Generate Image
              </Button>
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("Style transfer — coming soon. Apply artistic styles to world assets.")}>
                Style Transfer
              </Button>
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("Texture generation — coming soon. Create seamless textures for 3D assets.")}>
                Texture Generator
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="py-2 px-3">
              <CardTitle className="text-sm">Visual Effects</CardTitle>
            </CardHeader>
            <CardContent className="py-2 px-3 space-y-1">
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("Particle systems — coming soon. Add weather, magic, and environmental effects.")}>
                Particle Systems
              </Button>
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("Lighting editor — coming soon. Configure scene lighting and ambiance.")}>
                Lighting Editor
              </Button>
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("Post-processing — coming soon. Apply bloom, depth-of-field, and color grading.")}>
                Post-Processing
              </Button>
            </CardContent>
          </Card>
        </div>
      </ScrollArea>
    </div>
  );
}

export function CodePanel() {
  return (
    <div className="flex flex-col h-full">
      <div className="border-b border-border px-4 py-3 flex items-center gap-2">
        <Code className="h-5 w-5 text-primary" />
        <h2 className="font-semibold text-foreground">Code Tools</h2>
      </div>

      <ScrollArea className="flex-1 p-4">
        <div className="space-y-3">
          <Card>
            <CardHeader className="py-2 px-3">
              <CardTitle className="text-sm">Script Editor</CardTitle>
            </CardHeader>
            <CardContent className="py-2 px-3 space-y-1">
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("Lua scripting — coming soon. Script world events and NPC behavior.")}>
                <FileCode className="h-3 w-3 mr-2" /> Lua Scripts
              </Button>
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("Python scripting — coming soon. Automate world generation and data processing.")}>
                <FileCode className="h-3 w-3 mr-2" /> Python Scripts
              </Button>
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("Shader editor — coming soon. Write custom shaders for visual effects.")}>
                <Layers className="h-3 w-3 mr-2" /> Shader Editor
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="py-2 px-3">
              <CardTitle className="text-sm">AI Code Assist</CardTitle>
            </CardHeader>
            <CardContent className="py-2 px-3">
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("Use the EDEN Chat panel to ask the AI for code help, world generation scripts, and more.")}>
                <Code className="h-3 w-3 mr-2" /> Ask EDEN for Code Help
              </Button>
            </CardContent>
          </Card>
        </div>
      </ScrollArea>
    </div>
  );
}

export function FilesPanel() {
  return (
    <div className="flex flex-col h-full">
      <div className="border-b border-border px-4 py-3 flex items-center gap-2">
        <FolderOpen className="h-5 w-5 text-primary" />
        <h2 className="font-semibold text-foreground">File & Project Tools</h2>
      </div>

      <ScrollArea className="flex-1 p-4">
        <div className="space-y-3">
          <Card>
            <CardHeader className="py-2 px-3">
              <CardTitle className="text-sm">Project Management</CardTitle>
            </CardHeader>
            <CardContent className="py-2 px-3 space-y-1">
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("New project — coming soon. Create a new world project.")}>
                New Project
              </Button>
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("Open project — coming soon. Load an existing world project.")}>
                Open Project
              </Button>
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("Export world — coming soon. Export your world data as JSON.")}>
                Export World
              </Button>
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs" onClick={() => alert("Import data — coming soon. Import world data from JSON or CSV.")}>
                Import Data
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="py-2 px-3">
              <CardTitle className="text-sm">Sin3DGen Repository</CardTitle>
            </CardHeader>
            <CardContent className="py-2 px-3">
              <p className="text-xs text-muted-foreground">
                Sin3DGen is cloned in the project directory. Access its tools via the SIN Integration panel.
              </p>
              <Button variant="ghost" size="sm" className="w-full justify-start text-xs mt-1" onClick={() => alert("Sin3DGen is available at ./Sin3DGen/. Requires CUDA GPU for inference.")}>
                <FolderOpen className="h-3 w-3 mr-2" /> Browse Sin3DGen
              </Button>
            </CardContent>
          </Card>
        </div>
      </ScrollArea>
    </div>
  );
}
