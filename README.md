# RANGPUR DEPOT — Website & Android Mobile App

This project package includes:
- **Live Website (React + Vite + PWA)** — source code in `src/` and built static site in `dist/`
- **Android Mobile App (Capacitor 8)** — ready-to-build native project in `android/` (with web assets already synced and `rangpurdepot://google-auth` deep link configured)
- **Automated GitHub Build & Deploy** — `.github/workflows/deploy.yml` builds both the **Live Website** (GitHub Pages) and **Android APK** (`RangpurDepot.apk`)

---

## Option 1: Automatic Live Website + Android APK (GitHub — Recommended)

1. Extract this `.zip` and push/upload all files (including `.github/workflows/deploy.yml` and `android/`) to your GitHub repository's `main` branch.
2. In your GitHub repo, go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**. *(On GitHub Free plan, Pages requires the repo to be Public.)*
3. GitHub Actions (`deploy.yml`) will automatically run both jobs:
   - **`build-apk`**: builds the website and compiles `RangpurDepot.apk` (available as an Artifact & under **Releases → latest**).
   - **`deploy-pages`**: publishes the live website and places the direct APK download at `<your-site-url>/download/RangpurDepot.apk`.

---

## Option 2: Run / Build the Website Locally

```bash
npm install
npm run build
npm run preview
```

For full-stack Express mode:

```bash
npm run start
```

---

## Option 3: Build the Android APK Locally (Android Studio)

Requires **Node.js**, **Java 21**, and **Android Studio**:

```bash
npm install
npm run android:sync
npm run android:open
```

Then in Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
The generated APK will be saved at `android/app/build/outputs/apk/debug/app-debug.apk`.
