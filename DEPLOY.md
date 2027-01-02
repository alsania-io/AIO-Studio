# Deploying AIO Studio on Google Hosting

Google's retired **Google Pages** service was replaced by **Google Sites** (which cannot host custom web apps) and **Firebase Hosting** (Google's modern web hosting for static apps and PWAs). This repo is configured for Firebase Hosting targeting project `gen-lang-client-0407147707`.

## 1. Deploy to Firebase Hosting (Frontend + PWA + Google Picker/Drive)

```bash
npm run build
npx firebase-tools login
npx firebase-tools deploy --only hosting
```

Your hosted URLs will be:
- `https://gen-lang-client-0407147707.web.app`
- `https://gen-lang-client-0407147707.firebaseapp.com`

## 2. Authorized OAuth Domains

For **Sign in with Google** and **Google Picker** to work on a custom domain, make sure that domain is listed under **Firebase Console → Authentication → Settings → Authorized domains** and in your Google Cloud OAuth client's authorized JavaScript origins. (The default `.web.app` and `.firebaseapp.com` domains are pre-authorized.)

## 3. Server-Side API Routes (`/api/*`)

Firebase Hosting serves the static client app, IndexedDB library, local Web Audio engine, encrypted Secret Store, and direct browser-side **Google Picker / Google Drive** flows. The Node/Express server routes (`/api/*` for server-side Gemini, the 25-provider HTTPS-allowlisted BYOK proxy, capability-based `@alsania-io/ai-router` routing, and role skill composition) require a Node host (such as the **Publish** button in AI Studio or Google Cloud Run).

Production Express serves protective headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `x-powered-by` disabled) and returns structured JSON `404` responses for unknown `/api/*` paths instead of falling back to `index.html`.

To run the full-stack server locally or on a container host:

```bash
npm run build
npm start
```
