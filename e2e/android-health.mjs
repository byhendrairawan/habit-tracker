// Periksa hasil build Android: Health Connect harus bisa diminta izinnya di Android 13 dan 14+.
//   node e2e/android-health.mjs            (setelah `gradlew assembleDebug` di apps/client/android)
// Gagal bila izin baca hilang, izin tulis ikut, layar alasan izin / alias VIEW_PERMISSION_USAGE tidak ada,
// atau plugin Health tidak terdaftar di Capacitor.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const android = resolve(import.meta.dirname, '../apps/client/android/app');
const find = (dir, name) => {
  let out = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out = out.concat(find(p, name));
    else if (f === name) out.push(p);
  }
  return out;
};
const manifest = find(join(android, 'build/intermediates'), 'AndroidManifest.xml').find((p) => /merged_manifests?[\\/]debug/.test(p));
if (!manifest) throw new Error('Manifest gabungan debug tidak ditemukan. Jalankan gradlew assembleDebug dulu.');
const xml = readFileSync(manifest, 'utf8');
const errors = [];
const need = (ok, msg) => ok || errors.push(msg);

const perms = [...xml.matchAll(/android:name="android\.permission\.health\.([A-Z_]+)"/g)].map((m) => m[1]);
for (const p of ['READ_STEPS', 'READ_DISTANCE', 'READ_ACTIVE_CALORIES_BURNED', 'READ_TOTAL_CALORIES_BURNED', 'READ_SLEEP', 'READ_MINDFULNESS', 'READ_EXERCISE']) need(perms.includes(p), `izin ${p} hilang`);
need(!perms.some((p) => p.startsWith('WRITE_')), `izin tulis ikut: ${perms.filter((p) => p.startsWith('WRITE_')).join(', ')}`);
need(xml.includes('<package android:name="com.google.android.apps.healthdata" />'), 'queries Health Connect hilang');

const rationale = xml.match(/<activity[^>]*android:name="([^"]+)"[^>]*>(?:(?!<\/activity>)[\s\S])*androidx\.health\.ACTION_SHOW_PERMISSIONS_RATIONALE/);
need(rationale, 'activity ACTION_SHOW_PERMISSIONS_RATIONALE (Android 13) hilang');
const alias = xml.match(/<activity-alias([^>]*)>(?:(?!<\/activity-alias>)[\s\S])*android\.intent\.action\.VIEW_PERMISSION_USAGE(?:(?!<\/activity-alias>)[\s\S])*android\.intent\.category\.HEALTH_PERMISSIONS/);
need(alias, 'activity-alias VIEW_PERMISSION_USAGE + HEALTH_PERMISSIONS (Android 14+) hilang');
if (alias && rationale) {
  const target = alias[1].match(/android:targetActivity="([^"]+)"/)?.[1];
  need(target === rationale[1], `alias menunjuk ${target}, bukan ${rationale[1]}`);
  need(/android:exported="true"/.test(alias[1]), 'alias tidak exported');
  need(/android:permission="android\.permission\.START_VIEW_PERMISSION_USAGE"/.test(alias[1]), 'alias tanpa START_VIEW_PERMISSION_USAGE');
}

const plugins = JSON.parse(readFileSync(join(android, 'src/main/assets/capacitor.plugins.json'), 'utf8'));
need(plugins.some((p) => p.classpath === 'app.capgo.plugin.health.HealthPlugin'), 'plugin Health tidak terdaftar di capacitor.plugins.json');

if (errors.length) {
  console.error(`Health Connect di ${manifest}:\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log(`Health Connect OK (${perms.length} izin baca, alasan izin ${rationale[1]})`);
