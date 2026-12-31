import type { EdeNAction } from "./edenMotion";

const APPROACH = /\b(?:to me|toward me|towards me|come (?:closer|over|here|to me|toward me|towards me)|approach me|walk (?:here|over here|closer)|move (?:here|closer)|step closer)\b/i;

/** True when the owner asks the companion to walk toward the viewer. */
export function requestsApproach(message: string): boolean {
  return APPROACH.test(message);
}

export function commandFromChat(message: string): EdeNAction | null {
  const text = message.toLowerCase().replace(/[!?.,]/g, " ").replace(/\s+/g, " ").trim();
  // Only intercept body requests. General conversation still goes to her AI.
  if (!text || text.length > 240) return null;
  const addressed = /\b(you|your|eden|priscilla|eve|lydia|please)\b/.test(text);
  const direct = /^(?:please |try (?:to )?|start |go ahead and |show me (?:how )?|i want you to )?(?:walk|move|moving|come|approach|dance|fly|flap|wave|turn|look|stop|fold|kneel|crouch|squat|sit|stand|rise|get down|take a step)\b/.test(text);
  if (!addressed && !direct) return null;
  if (/\b(stop|freeze|hold still|stand still|don't move|quit moving)\b/.test(text)) return "stop";
  // Prefer an explicit floor/standing posture over a generic move command.
  // Questions about how the feature works remain conversational.
  if (/\b(explain|describe|tell me about|how (do|does|would)|what is)\b/.test(text)) return null;
  if (/\b(kneel|kneeling|on (?:your |the )?knees|down (?:onto|on) (?:your |the )?knees)\b/.test(text)) return "kneel";
  if (/\b(crouch|squat)\b/.test(text)) return "crouch";
  if (/\b(sit|have a seat|take a seat)\b/.test(text)) return "sit";
  if (/\b(stand (?:back )?up|stand straight|stand again|get (?:back )?up|rise to your feet)\b/.test(text)) return "stand";
  if (/\b(fold|close|tuck|rest)\b.*\bwings?\b/.test(text)) return "fold";
  if (/\b(flap|spread|beat|move)\b.*\bwings?\b/.test(text)) return "flap";
  if (/\b(fly|take off|lift off)\b/.test(text)) return "fly";
  if (/\b(wave|say hello with your hand)\b/.test(text)) return "wave";
  if (/\bdance\b/.test(text)) return "dance";
  if (/\b(turn|spin)\b/.test(text)) return "turn";
  if (/\blook (?:around|at me)\b/.test(text)) return "look";
  if (/\b(raise|lift|move|bend|stretch|swing)\b.*\b(arms?|hands?)\b/.test(text)) return "arms";
  if (/\b(kick|move|bend|lift|step|swing)\b.*\b(legs?|knees?|feet)\b/.test(text)) return "legs";
  if (/\b(walk|move|moving|step|come (?:closer|here|over|to me|toward me|towards me)|approach me|run|step closer|moving around)\b/.test(text)) return "walk";
  return null;
}
