/**
 * Installed recorded animation clips from GardeN video packs.
 * An imported pack clip is named "<pack> / <clip name>" (older imports may
 * keep a repeated file segment). The last segment is the name the owner gave
 * the animation in GardeN Video to Animation.
 */
let installed: string[] = [];

export function setEdenAnimationClips(names: readonly string[]): void {
  installed = names.filter(name => typeof name === "string" && name.trim().length > 0).slice();
}

export function getEdenAnimationClips(): readonly string[] {
  return installed;
}

export function edenClipLabel(name: string): string {
  const parts = String(name).split(" / ").map(part => part.trim()).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : String(name).trim();
}

const normalize = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const BUILT_IN_COMMANDS = new Set([
  "idle", "walk", "move", "run", "come", "approach", "dance", "wave", "turn", "spin", "look", "stop",
  "fold", "flap", "fly", "kneel", "crouch", "squat", "sit", "stand", "rise", "arms", "legs",
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Match a request to play one installed named clip, for example
 * "play the Wave hello animation" or "do a little dance".
 * Ordinary movement requests ("walk to me", "wave at me") stay with the
 * built-in body controls unless the owner clearly asks to play a clip.
 */
export function clipFromChat(message: string, clips: readonly string[] = installed): string | null {
  const raw = String(message || "").trim();
  if (!raw || raw.length > 200) return null;
  const text = normalize(raw);
  if (!text) return null;
  if (/\b(?:stop|freeze|hold still|stand still|cancel|quit|never mind|do not|don t)\b/.test(text)) return null;
  if (/\b(?:explain|describe|how do|how does|what is|what does|why)\b/.test(text)) return null;
  const sorted = clips
    .filter(name => typeof name === "string" && name.trim())
    .map(name => ({ name, label: normalize(edenClipLabel(name)) }))
    .filter(item => item.label.length >= 2)
    .sort((a, b) => b.label.length - a.label.length);
  for (const { name, label } of sorted) {
    const phrase = new RegExp(`(?:^| )${escapeRegex(label)}(?: |$)`);
    if (!phrase.test(text)) continue;
    if (text === label && !BUILT_IN_COMMANDS.has(label)) return name;
    const verb = new RegExp(`\\b(?:play|perform|run|start|show|use|watch|try|do)\\b(?:\\s+(?:me|us|the|your|my|a|an|little|named|new))*\\s+(?:animation\\s+|clip\\s+|motion\\s+)?${escapeRegex(label)}\\b`);
    if (verb.test(text)) return name;
    const noun = new RegExp(`^${escapeRegex(label)}\\s+(?:animation|clip|motion)\\b`);
    const nounAfterVerb = new RegExp(`\\b(?:play|perform|run|start|show|use|watch|try|do)\\b[^.!?]*\\b${escapeRegex(label)}\\s+(?:animation|clip|motion)\\b`);
    if (noun.test(text) || nounAfterVerb.test(text)) return name;
  }
  return null;
}
