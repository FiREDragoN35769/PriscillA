export interface VoicePreset {
  id: string
  label: string
  gender: "woman"
  pitch: number
  rate: number
  voiceHints: string[]
}

// Pitch stays close to a natural speaking voice so the speech does not sound thin or robotic.
export const VOICE_PRESETS: VoicePreset[] = [
  { id: "woman-aria", label: "Aria - Woman", gender: "woman", pitch: 1.02, rate: 0.98, voiceHints: ["aria", "zira", "jenny", "samantha", "female", "woman"] },
  { id: "woman-nova", label: "Nova - Woman", gender: "woman", pitch: 1.0, rate: 1.0, voiceHints: ["nova", "susan", "karen", "female", "woman"] },
  { id: "woman-selene", label: "Selene - Woman", gender: "woman", pitch: 0.98, rate: 0.95, voiceHints: ["selene", "victoria", "hazel", "female", "woman"] },
  { id: "woman-lyra", label: "Lyra - Woman", gender: "woman", pitch: 1.06, rate: 0.99, voiceHints: ["lyra", "zira", "female", "woman"] },
  { id: "woman-eve", label: "Eve - Woman", gender: "woman", pitch: 1.0, rate: 0.93, voiceHints: ["eve", "emma", "female", "woman"] },
  { id: "woman-mira", label: "Mira - Woman", gender: "woman", pitch: 1.01, rate: 0.97, voiceHints: ["mira", "moira", "female", "woman"] },
  { id: "woman-iris", label: "Iris - Woman", gender: "woman", pitch: 1.08, rate: 0.98, voiceHints: ["iris", "fiona", "female", "woman"] },
  { id: "woman-rhea", label: "Rhea - Woman", gender: "woman", pitch: 0.96, rate: 0.92, voiceHints: ["rhea", "heera", "female", "woman"] },
  { id: "woman-violet", label: "Violet - Woman", gender: "woman", pitch: 1.04, rate: 0.95, voiceHints: ["violet", "zira", "female", "woman"] },
  { id: "woman-sera", label: "Sera - Woman", gender: "woman", pitch: 1.03, rate: 1.0, voiceHints: ["sera", "sara", "female", "woman"] },
  { id: "woman-aurora", label: "Aurora - Woman", gender: "woman", pitch: 1.02, rate: 0.96, voiceHints: ["aurora", "samantha", "jenny", "female"] },
  { id: "woman-celeste", label: "Celeste - Woman", gender: "woman", pitch: 0.99, rate: 0.97, voiceHints: ["celeste", "zira", "fiona", "female"] },
  { id: "woman-freya", label: "Freya - Woman", gender: "woman", pitch: 1.04, rate: 0.98, voiceHints: ["freya", "emma", "karen", "female"] },
  { id: "woman-isla", label: "Isla - Woman", gender: "woman", pitch: 1.0, rate: 0.94, voiceHints: ["isla", "susan", "hazel", "female"] },
  { id: "woman-luna", label: "Luna - Woman", gender: "woman", pitch: 1.07, rate: 0.97, voiceHints: ["luna", "zira", "victoria", "female"] },
  { id: "woman-elara", label: "Elara - Woman", gender: "woman", pitch: 0.99, rate: 0.9, voiceHints: ["elara", "aria", "moira", "female"] },
  { id: "woman-nia", label: "Nia - Woman", gender: "woman", pitch: 1.03, rate: 1.02, voiceHints: ["nia", "jenny", "sara", "female"] },
  { id: "woman-opal", label: "Opal - Woman", gender: "woman", pitch: 0.97, rate: 0.94, voiceHints: ["opal", "hazel", "fiona", "female"] },
  { id: "woman-solara", label: "Solara - Woman", gender: "woman", pitch: 1.05, rate: 0.99, voiceHints: ["solara", "aria", "karen", "female"] },
  { id: "woman-willow", label: "Willow - Woman", gender: "woman", pitch: 0.98, rate: 0.96, voiceHints: ["willow", "emma", "samantha", "female"] },
]

export function getVoicePreset(id?: string): VoicePreset {
  return VOICE_PRESETS.find((preset) => preset.id === id) || VOICE_PRESETS[0]
}

/** Higher quality installed voices win over compact, robotic ones. */
export function voiceQualityScore(name: string): number {
  const value = name.toLowerCase()
  let score = 0
  if (/neural|natural|enhanced|premium|studio|wavenet|journey/.test(value)) score -= 40
  if (/compact|espeak|pico|festival|flite/.test(value)) score += 40
  if (value.includes("google")) score -= 6
  return score
}

export function pickInstalledVoice(preset: VoicePreset, voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const english = voices.filter((voice) => voice.lang.toLowerCase().startsWith("en") && !isExplicitlyMaleVoice(voice.name))
  const pool = english.length ? english : voices.filter((voice) => !isExplicitlyMaleVoice(voice.name))
  if (!pool.length) return null
  const rank = (voice: SpeechSynthesisVoice) => {
    const name = voice.name.toLowerCase()
    const hint = preset.voiceHints.findIndex((item) => name.includes(item))
    return (hint >= 0 ? hint * 2 : 60) + voiceQualityScore(name) + (voice.localService ? 0 : 25)
      + (voice.lang.toLowerCase().startsWith("en-us") ? 0 : 3) + (voice.default ? -1 : 0)
  }
  return [...pool].sort((a, b) => rank(a) - rank(b))[0] || null
}

/** Some Android voice IDs do not expose gender, so this only excludes clearly male-named entries. */
export function isExplicitlyMaleVoice(name: string): boolean {
  const value = name.toLowerCase()
  if (value.includes("female")) return false
  return /(?:^|[^a-z])male(?:[^a-z]|$)|masculine|david|daniel|george|thomas|ryan|\bguy\b/.test(value)
}
