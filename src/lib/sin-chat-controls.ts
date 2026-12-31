export type EdenMotion = "idle" | "look" | "walk" | "crawl" | "fly" | "reach" | "flap" | "tail" | "stand" | "sit" | "kneel" | "crouch" | "wave" | "dance" | "turn" | "fold" | "arms" | "legs"
export type EdenBodyState = {
  representation: "loading" | "unavailable" | "picture" | "3d"
  actions: EdenMotion[]
  action: EdenMotion
  location: "desk" | "moving"
}
export const EMPTY_EDEN_BODY: EdenBodyState = { representation: "loading", actions: [], action: "idle", location: "desk" }
const motionNames = ["idle", "look", "walk", "crawl", "fly", "reach", "flap", "tail", "stand", "sit", "kneel", "crouch", "wave", "dance", "turn", "fold", "arms", "legs"] as const
const motions = new Set<EdenMotion>(motionNames)
const motionList = motionNames.join("|")

/** Controls are consumed by the scene, never displayed, remembered, or spoken. */
export function readEdenReply(reply: string, available: EdenMotion[] = [...motions]) {
  const actions: EdenMotion[] = []
  const consume = (plan: string) => {
    for (const raw of plan.toLowerCase().split(/[+,]/)) {
      const action = raw.trim() as EdenMotion
      if (motions.has(action) && available.includes(action) && !actions.includes(action)) actions.push(action)
    }
    return ""
  }
  const text = reply
    .replace(/`*\[\s*motion(?:[_ -]intent)?\s*(?::\s*|\s+)([^\]\n]*)(?:\]|$)`*/gi, (_marker, plan: string) => consume(plan))
    .replace(new RegExp("`*\\[\\s*((?:" + motionList + ")(?:\\s*[+,]\\s*(?:" + motionList + "))*)\\s*\\]`*", "gi"), (_marker, plan: string) => consume(plan))
    .trim()
  // A body cannot walk and crawl at once. Overlays such as reach remain independent.
  let primary = false
  return { text, actions: actions.filter(action => {
    if (!["idle", "walk", "crawl", "fly", "stand", "sit", "kneel", "crouch", "dance", "turn"].includes(action)) return true
    if (primary) return false
    primary = true
    return true
  }) }
}

export function edenBodyPrompt(body: EdenBodyState): string {
  const facts = body.representation === "3d"
    ? `Your virtual 3D body is ${body.location === "desk" ? "seated at your desk, phone in its holder" : "away from the desk, carrying the call"}; current action=${body.action}. Available body controls: ${body.actions.join(", ")}. You can use these controls; they move your on-screen body.`
    : body.representation === "picture"
      ? "Your rendered picture is visible. Available controls: idle, look (camera pivot). Camera pivot/zoom work; articulated walking needs a 3D body."
      : "Your body view is still loading or unavailable. Do not claim a movement occurred."
  return `${facts}\nYour virtual body and the owner's real body are separate. Requests about your body refer to Eden; questions about the owner's appearance require camera evidence. Use only available controls, without claiming unsupported movement. Reply naturally; append [MOTION: action] silently when choosing a control. Compatible actions may use +. Walk leaves your desk with the phone; stand rises; sit, crouch and kneel are reversible body postures. Never show or read control codes aloud.`
}

export function needsFreshCameraObservation(question: string): boolean {
  return /\b(?:what (?:do i|i) (?:(?:really|actually) )?look like|(?:look|looking) at me|(?:can|do) you see|what (?:can|do) you see|describe (?:me|my (?:face|appearance|clothes))|(?:see|show you) (?:me|my face|what i)|what (?:am i|i am) (?:wearing|holding))\b/i.test(question)
}

export function edenSightPrompt(observation: string, source: "attachment" | "camera" | "none", ageMs = 0): string {
  if (!observation.trim() || source === "none") return "Visual input: no image observation for this turn. Camera preview alone is not sight. Past assistant guesses are not image evidence. Do not guess the owner's face, hair, clothes, surroundings, or what an unreceived image contains."
  const origin = source === "attachment" ? "the attached image" : `a camera frame ${Math.round(Math.max(0, ageMs) / 1000)} seconds ago`
  return `Visual evidence from ${origin}. Use only visible details; do not invent obscured details or treat old observations as a current live view. Past guesses are not evidence.\n${observation.slice(0, 650)}`
}
