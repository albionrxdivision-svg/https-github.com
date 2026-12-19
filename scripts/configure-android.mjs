import fs from 'node:fs';
import path from 'node:path';

const androidRoot = path.resolve(process.cwd(), 'android');
const manifestPath = path.join(androidRoot, 'app', 'src', 'main', 'AndroidManifest.xml');
const buildGradlePath = path.join(androidRoot, 'app', 'build.gradle');

if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');

  if (!manifest.includes('android.permission.INTERNET')) {
    manifest = manifest.replace(
      '<application',
      '    <uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />\n\n    <application'
    );
  } else if (!manifest.includes('android.permission.ACCESS_NETWORK_STATE')) {
    manifest = manifest.replace(
      '<uses-permission android:name="android.permission.INTERNET" />',
      '<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />'
    );
  }

  if (!manifest.includes('android:scheme="rangpurdepot"')) {
    const deepLinkIntent = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="rangpurdepot" android:host="google-auth" />
            </intent-filter>`;

    manifest = manifest.replace('</activity>', `${deepLinkIntent}\n        </activity>`);
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('Configured AndroidManifest.xml with Internet permission and rangpurdepot:// deep link.');
}

const runNumber = Number.parseInt(process.env.GITHUB_RUN_NUMBER || '1', 10) || 1;
if (fs.existsSync(buildGradlePath)) {
  let gradle = fs.readFileSync(buildGradlePath, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${Math.max(1, runNumber)}`);
  gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "1.0.${Math.max(1, runNumber)}"`);
  fs.writeFileSync(buildGradlePath, gradle, 'utf8');
  console.log(`Updated Android versionCode to ${Math.max(1, runNumber)}.`);
}
