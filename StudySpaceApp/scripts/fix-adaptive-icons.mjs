// @capacitor/assets wraps both adaptive-icon layers in a 16.7% inset, which shrinks the
// foreground emblem too much. Our foreground/background sources are already designed for
// the 108dp layer (emblem inside the 66dp safe circle), so use them full-bleed and add a
// monochrome layer for Android 13+ themed icons. Runs after `capacitor-assets generate`.
import { writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RES = join(ROOT, 'android', 'app', 'src', 'main', 'res', 'mipmap-anydpi-v26');

const xml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`;

for (const name of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
  await writeFile(join(RES, name), xml);
}
console.log('adaptive icon xml updated (full-bleed layers + monochrome)');
