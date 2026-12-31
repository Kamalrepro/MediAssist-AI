# Android app (Google Play) — Trusted Web Activity

The Play Store app is a thin Android wrapper (Trusted Web Activity) around the hosted web app, built with Google's
Bubblewrap tool. All features, updates and security fixes ship through the website; the Android app only needs a new
release when the icon, name or Android settings change.

Prerequisites: the web app live on HTTPS at your domain (see docs/GO_LIVE.md), Node 18+, a Google Play developer account.

```bash
npm i -g @bubblewrap/cli
# edit twa-manifest.json: replace app.yourdomain.in with your domain
bubblewrap init --manifest https://app.yourdomain.in/manifest.webmanifest   # answers come from the web manifest
bubblewrap build                                                             # -> app-release-bundle.aab (upload this to Play)
```

Bubblewrap downloads a JDK and the Android command-line tools on first run, and creates the upload keystore.
**Back up the keystore and its passwords**: without them you cannot update the app.

Then put both certificate fingerprints into `frontend/public/.well-known/assetlinks.json` (Play Console → Setup →
App signing shows the "App signing key" SHA-256; `keytool -list -v -keystore mediassist-upload.keystore` shows the
upload key's), redeploy the website, and check `https://app.yourdomain.in/.well-known/assetlinks.json` opens.
If the fingerprints are wrong, the app opens with a browser bar at the top instead of full screen.
