# PriscillA · SIN companion
Your financial adviser for bargains, finding things you need, realistic money-making opportunities, research, investing basics, approval-gated bank-card actions, pricing and selling websites, apps and games, and getting apps and games started on Google Play.

## Implemented foundation
- Android React/Capacitor app with independent `com.firedragon.priscilla` package ID and PriscillA title artwork.
- EdeN-compatible 3D stage, character/background GLB import, optional on-device model chat, voice, camera/video mode, and permission-based floating bubble. These inherited systems still require phone testing.
- Own local-first persona, independent app storage, 16 reviewed offline finance notes and official reference URLs, plus profit-margin, break-even, savings-goal, unit-price and compound-estimate calculators and an approval-gated card action list under **Skills**.
- Card actions are local proposals only. Nothing is sent to a bank, card network, merchant or payment service. A proposal stays `pending` until the owner taps **Approve**; nothing is executed without that approval.
- Local chat checks `Download/PriscillA/PriscillAs Models/priscilla-q4_k_m.gguf` first, then any GGUF model in the linked folders, then the shared Garden chat model at `Download/GardeN of EdeN/GardeN of EdeN ModeLs/qwen3-4b-abl-q4_0.gguf` (with older `Download/EdeN` and SIN paths as fallbacks). Image-generation files such as FLUX, Z-Image, VAE and mmproj files are ignored as chat models. Android file access is owner-controlled and model files are read in place.

## Garden voice input (Wispr Flow)
- The shared SIN_CORE voice-input module (`src/lib/sinVoiceInput.ts`) is copied unchanged from `SIN_CORE/modules/sin-voice-input/`. See **Settings → Voice input (Wispr Flow)**.
- Wispr Flow is the preferred voice input. The app does not assume or call a Wispr Flow API. Dictation arrives through the Android keyboard into the focused chat box, or through Android's share sheet (`SinVoiceShareActivity`). The owner chooses the keyboard in Android's own picker; the app cannot switch it silently.
- If Wispr Flow is not installed, not enabled, or not the active keyboard, the microphone button falls back to the existing Android on-device voice input. No new microphone permission is required for the Wispr Flow path, and no speech or text is sent to an extra cloud service.
- The native bridge is `SinVoiceInputPlugin` in `native/android/com/firedragon/priscilla/`; `scripts/install-android-assets.mjs` registers it and adds the share activity and package queries.
- Real Wispr Flow recognition accuracy, keyboard switching, permissions and a Samsung Galaxy Note 20 Ultra have not been tested here. They need a physical phone.

## Scope and limits
PriscillA is not a licensed financial, tax or legal adviser. She never promises or guarantees investment returns, income or profits. She never asks for card PINs, bank passwords, full card numbers or one-time codes; card actions use a nickname only. She has no bank connection and never moves money or makes purchases. Prices, fees, Google Play rules and legal terms change; verify official current sources before acting. The reference pack is an initial specialist foundation, not an exhaustive training corpus. Voice/camera/model capabilities may vary by installed Android services and compatible models. App build success is not proof of successful device integration.

## Build
Run `npm install --no-audit --no-fund`, `node --test tests/domainKnowledge.test.mjs`, `node --test tests/sinVoiceInput.test.mjs`, `node --test tests/install-android-assets.test.mjs`, `npm run build`, then `npx cap add android && npx cap sync android && node scripts/install-android-assets.mjs`, followed by Android Gradle assembleRelease. CI automates those steps and publishes an APK, its SHA-256 and an APK ZIP under the rolling `priscilla-release-latest` GitHub release.

## Art
Source banner: `assets/priscilla-title.webp`. Installed title: `public/companion-title.webp`. Icon: `public/priscilla-icon.webp`.
