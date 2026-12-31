import { mkdir, copyFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export async function installPriscillAIcon(project) {
  const res = join(project, "android/app/src/main/res");
  const art = fileURLToPath(new URL("../public/priscilla-icon.webp", import.meta.url));
  for (const folder of ["drawable-nodpi", "mipmap-nodpi", "mipmap-anydpi-v26"]) {
    await mkdir(join(res, folder), {recursive:true});
  }
  await copyFile(art, join(res,"drawable-nodpi/priscilla_portrait.webp"));
  // Legacy launchers use the original circular artwork without additional padding.
  await writeFile(join(res,"mipmap-nodpi/priscilla_launcher.xml"), `<bitmap xmlns:android="http://schemas.android.com/apk/res/android"
    android:src="@drawable/priscilla_portrait" android:gravity="fill" android:filter="true" />
`);
  // Center the round frame inside the 66 dp safe circle of the 108 dp layer.
  await writeFile(join(res,"mipmap-anydpi-v26/priscilla_launcher.xml"), `<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@android:color/black" />
    <foreground>
        <inset android:drawable="@drawable/priscilla_portrait" android:inset="19.5%" />
    </foreground>
</adaptive-icon>
`);
}

export function usePriscillAIcon(manifest) {
  return manifest.replace(/<application\b[^>]*>/, tag => {
    const clean = tag.replace(/\s+android:(?:icon|roundIcon)\s*=\s*(?:"[^"]*"|'[^']*')/g,"");
    return clean.replace("<application", '<application android:icon="@mipmap/priscilla_launcher" android:roundIcon="@mipmap/priscilla_launcher"');
  });
}
