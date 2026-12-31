export interface VoicePreset {
  id: string
  label: string
  gender: "woman"
  pitch: number
  rate: number
  voiceHints: string[]
}

export const VOICE_PRESETS: VoicePreset[] = [
  { id: "woman-aria", label: "Aria - Woman", gender: "woman", pitch: 1.18, rate: 1.0, voiceHints: ["aria", "zira", "jenny", "samantha", "female", "woman"] },
  { id: "woman-nova", label: "Nova - Woman", gender: "woman", pitch: 1.12, rate: 1.03, voiceHints: ["nova", "susan", "karen", "female", "woman"] },
  { id: "woman-selene", label: "Selene - Woman", gender: "woman", pitch: 1.05, rate: 0.96, voiceHints: ["selene", "victoria", "hazel", "female", "woman"] },
  { id: "woman-lyra", label: "Lyra - Woman", gender: "woman", pitch: 1.24, rate: 1.06, voiceHints: ["lyra", "zira", "female", "woman"] },
  { id: "woman-eve", label: "Eve - Woman", gender: "woman", pitch: 1.09, rate: 0.92, voiceHints: ["eve", "emma", "female", "woman"] },
  { id: "woman-mira", label: "Mira - Woman", gender: "woman", pitch: 1.16, rate: 0.98, voiceHints: ["mira", "moira", "female", "woman"] },
  { id: "woman-iris", label: "Iris - Woman", gender: "woman", pitch: 1.28, rate: 1.0, voiceHints: ["iris", "fiona", "female", "woman"] },
  { id: "woman-rhea", label: "Rhea - Woman", gender: "woman", pitch: 1.02, rate: 0.9, voiceHints: ["rhea", "heera", "female", "woman"] },
  { id: "woman-violet", label: "Violet - Woman", gender: "woman", pitch: 1.2, rate: 0.94, voiceHints: ["violet", "zira", "female", "woman"] },
  { id: "woman-sera", label: "Sera - Woman", gender: "woman", pitch: 1.14, rate: 1.08, voiceHints: ["sera", "sara", "female", "woman"] },
  { id: "woman-aurora", label: "Aurora - Woman", gender: "woman", pitch: 1.15, rate: 0.96, voiceHints: ["aurora","samantha","jenny","female"] },
  { id: "woman-celeste", label: "Celeste - Woman", gender: "woman", pitch: 1.07, rate: 1, voiceHints: ["celeste","zira","fiona","female"] },
  { id: "woman-freya", label: "Freya - Woman", gender: "woman", pitch: 1.2, rate: 1.04, voiceHints: ["freya","emma","karen","female"] },
  { id: "woman-isla", label: "Isla - Woman", gender: "woman", pitch: 1.12, rate: 0.94, voiceHints: ["isla","susan","hazel","female"] },
  { id: "woman-luna", label: "Luna - Woman", gender: "woman", pitch: 1.27, rate: 0.98, voiceHints: ["luna","zira","victoria","female"] },
  { id: "woman-elara", label: "Elara - Woman", gender: "woman", pitch: 1.1, rate: 0.89, voiceHints: ["elara","aria","moira","female"] },
  { id: "woman-nia", label: "Nia - Woman", gender: "woman", pitch: 1.18, rate: 1.11, voiceHints: ["nia","jenny","sara","female"] },
  { id: "woman-opal", label: "Opal - Woman", gender: "woman", pitch: 1.04, rate: 0.93, voiceHints: ["opal","hazel","fiona","female"] },
  { id: "woman-solara", label: "Solara - Woman", gender: "woman", pitch: 1.23, rate: 1.07, voiceHints: ["solara","aria","karen","female"] },
  { id: "woman-willow", label: "Willow - Woman", gender: "woman", pitch: 1.08, rate: 0.97, voiceHints: ["willow","emma","samantha","female"] },
]

export function getVoicePreset(id?: string): VoicePreset {
  return VOICE_PRESETS.find((preset) => preset.id === id) || VOICE_PRESETS[0]
}

export function pickInstalledVoice(preset: VoicePreset, voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const localVoices = voices.filter((voice) => voice.lang.toLowerCase().startsWith("en") && !isExplicitlyMaleVoice(voice.name))
  const candidates = localVoices.length ? localVoices : voices.filter(voice => !isExplicitlyMaleVoice(voice.name))
  const match = candidates.find((voice) => {
    const name = voice.name.toLowerCase()
    return preset.voiceHints.some((hint) => name.includes(hint))
  })
  if (match) return match
  return candidates[0] || null
}

/** Some Android voice IDs do not expose gender, so this only excludes clearly male-named entries. */
export function isExplicitlyMaleVoice(name: string): boolean {
  const value = name.toLowerCase()
  if (value.includes("female")) return false
  return /(?:^|[^a-z])male(?:[^a-z]|$)|masculine|david|daniel|george|thomas|ryan|\bguy\b/.test(value)
}
