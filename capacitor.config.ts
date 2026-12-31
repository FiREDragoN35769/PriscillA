import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.firedragon.priscilla",
  appName: "PriscillA",
  webDir: "dist",
  bundledWebRuntime: false,
  android: { allowMixedContent: false },
};

export default config;
