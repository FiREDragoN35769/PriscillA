import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Brain, Plus, Trash2 } from "lucide-react";
import { readEdenMemories, saveEdenMemories, rememberEdenFact } from "@/lib/edenMemory";

interface ChatMemory { role: string; content: string }

export function MemoryPanel() {
  const [facts, setFacts] = useState<string[]>(readEdenMemories);
  const [note, setNote] = useState("");
  const [history, setHistory] = useState<ChatMemory[]>([]);
  const [message, setMessage] = useState("");
  const refresh = () => {
    setFacts(readEdenMemories());
    try {
      const stored: unknown = JSON.parse(localStorage.getItem("eden-chat-history-v1") || "[]");
      setHistory(Array.isArray(stored) ? stored.filter((item): item is ChatMemory =>
        item && typeof item.content === "string" && ["user", "assistant"].includes(item.role)).slice(-100) : []);
    } catch { setHistory([]); }
  };
  useEffect(() => {
    refresh();
    window.addEventListener("eden:memory-changed", refresh);
    return () => window.removeEventListener("eden:memory-changed", refresh);
  }, []);
  const addFact = () => {
    if (!note.trim()) return;
    if (rememberEdenFact(note)) { setNote("");setMessage("Saved on this device.");refresh(); }
    else setMessage("Could not write memory to device storage.");
  };
  const deleteFact = (index: number) => {
    if (saveEdenMemories(facts.filter((_, i) => i !== index))) refresh();
    else setMessage("Could not update device storage.");
  };
  const clearHistory = () => {
    try {
      localStorage.removeItem("eden-chat-history-v1");
      window.dispatchEvent(new Event("eden:clear-chat-history"));
      setHistory([]);
    } catch { setMessage("Could not clear chat history."); }
  };
  return (
    <div className="flex h-full min-h-0 flex-col bg-black text-amber-100">
      <div className="border-b border-amber-800 px-3 py-2 font-serif font-semibold"><Brain className="mr-2 inline-block h-4 w-4"/>PriscillA's local memory</div>
      <ScrollArea className="min-h-0 flex-1 p-3">
        <p className="mb-2 text-xs text-amber-200/80">Saved facts are used in future chats, even after restarting the app. They stay on this device unless app data is cleared.</p>
        <div className="mb-3 flex gap-2">
          <Input aria-label="Fact for PriscillA to remember" value={note} onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === "Enter") addFact(); }} placeholder="What should PriscillA remember?" maxLength={360} className="min-w-0 border-amber-700 bg-zinc-900"/>
          <Button size="sm" onClick={addFact} disabled={!note.trim()}><Plus className="mr-1 h-4 w-4"/>Save</Button>
        </div>
        {message && <p role="status" className="mb-2 text-xs text-amber-300">{message}</p>}
        <h3 className="mb-2 text-sm font-semibold">Long-term facts ({facts.length})</h3>
        {facts.length === 0 && <p className="mb-3 text-xs text-amber-100/60">No facts saved yet. Add one above or tell PriscillA “remember that…” in chat.</p>}
        <div className="mb-5 space-y-2">
          {facts.map((fact, i) => <div key={i} className="flex items-start gap-2 rounded border border-amber-800 bg-zinc-950 p-2 text-sm">
            <span className="min-w-0 flex-1 break-words">{fact}</span>
            <Button variant="ghost" size="icon" className="h-7 w-7 text-amber-300" aria-label={"Forget fact " + (i+1)} onClick={() => deleteFact(i)}><Trash2 className="h-4 w-4"/></Button>
          </div>)}
        </div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold">Recent conversation ({history.length})</h3>
          <Button variant="outline" size="sm" className="h-7 border-amber-800 text-xs" onClick={clearHistory}>Clear chat only</Button>
        </div>
        <p className="mb-2 text-xs text-amber-100/60">Chat history is separate from the long-term facts above.</p>
        {history.map((entry, i) => <p key={i} className="mb-2 rounded bg-zinc-900 p-2 text-xs">
          <strong className="text-amber-300">{entry.role === "user" ? "You" : "PriscillA"}: </strong>{entry.content}
        </p>)}
      </ScrollArea>
    </div>
  );
}
