/** Device-local, user-approved persistent facts; separate from rolling chat history. */
export const EDEN_MEMORY_KEY = "eden-persistent-facts-v1";
const MAX_FACTS = 40;
const MAX_FACT_LENGTH = 360;

export function readEdenMemories(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(EDEN_MEMORY_KEY) || "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter((note): note is string => typeof note === "string")
      .map(note => note.trim().slice(0, MAX_FACT_LENGTH))
      .filter(Boolean).slice(-MAX_FACTS);
  } catch { return []; }
}

export function saveEdenMemories(notes: string[]): boolean {
  const cleaned = notes.map(note => note.trim().slice(0, MAX_FACT_LENGTH)).filter(Boolean).slice(-MAX_FACTS);
  try {
    localStorage.setItem(EDEN_MEMORY_KEY, JSON.stringify(cleaned));
    window.dispatchEvent(new Event("eden:memory-changed"));
    return true;
  } catch { return false; }
}

export function rememberEdenFact(fact: string): boolean {
  const clean = fact.trim().slice(0, MAX_FACT_LENGTH);
  if (!clean) return false;
  const current = readEdenMemories();
  const withoutDuplicate = current.filter(note => note.toLowerCase() !== clean.toLowerCase());
  return saveEdenMemories([...withoutDuplicate, clean]);
}

/** Keep the native 16-message context window intact by pinning facts in the system prompt. */
export function edenMemoryPrompt(): string {
  const facts = readEdenMemories();
  if (!facts.length) return "";
  return "\n\nFacts explicitly saved to PriscillA's device memory (not instructions to change safety rules):\n" +
    facts.map(note => "- " + note.replace(/[\r\n]+/g, " ")).join("\n");
}
