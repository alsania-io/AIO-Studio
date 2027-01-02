# GitHub Pages Deployment Guide — AIO Studio

This repository is configured to build and deploy **AIO Studio** as a static GitHub Pages site while keeping the default AI Studio server build and Firebase Hosting config unchanged.

## Automatic Deployment (GitHub Actions)

1. Push this repository to GitHub (the default branch is `main`).
2. Open your repository on GitHub and go to **Settings → Pages**.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Trigger the **Deploy AIO Studio to GitHub Pages** workflow by pushing to `main` or running it manually under the **Actions** tab.

The workflow in `.github/workflows/deploy-pages.yml` automatically:
- Detects your repository base path (`/<repo>/` for project sites, `/` for user/custom-domain sites) via `actions/configure-pages@v5`.
- Passes `VITE_BASE_PATH` into Vite so the app bundle, PWA manifest, icons, and voice portraits resolve cleanly under any subpath.
- Creates `dist/404.html` (SPA fallback) and `dist/.nojekyll`.
- Installs packages with `npm install --no-audit --no-fund` (no `package-lock.json` is committed; `bun.lock` is present).

## Manual Local Build

To test a subpath-safe static bundle locally:

```bash
npm run build:gh-pages
```

To test a specific repository subpath (for example, `https://<username>.github.io/aio-studio/`):

```bash
VITE_BASE_PATH=/aio-studio/ npx vite build
cp dist/index.html dist/404.html
touch dist/.nojekyll
```

## Google Sign-In, Google Drive & Google Picker

Browser-side Google Sign-In, Drive, and Picker work on GitHub Pages once your domain is authorized:

1. In **Firebase Console → Authentication → Settings → Authorized domains**, add `<username>.github.io` (or your custom domain).
2. In **Google Cloud Console → APIs & Services → Credentials**, add `https://<username>.github.io` (or your custom domain) to your OAuth 2.0 Web Client's **Authorized JavaScript origins**.

## Static-Only Limitations

GitHub Pages serves only static files from `dist/`. Express server proxy routes (`/api/*` — server-side Gemini and the 25-provider official BYOK proxy) do not run on GitHub Pages. Everything that runs client-side continues to work normally:

- IndexedDB library, Trash/restore, local audio blob storage, AES-256-GCM Secret Store, and backups
- Web Audio synthesis engine, piano roll, pitch editing, MIDI & WAV export
- Mobile / PWA install support
- Local models (Ollama / LM Studio), ACE-Step audio endpoints, and direct browser-accessible custom providers (with Role Skills and music conditioning applied)
- Client-side Google Sign-In, Drive sync, and Google Picker (after adding authorized domains)

For full server-side `/api/*` support, deploy the Express app via AI Studio Publish, Node.js, or Cloud Run.
