# Article Vocabulary Journey

A mobile-first English-to-Japanese vocabulary trainer using health/food/trend articles.

## Local development

```bash
npm install
npm run dev
```

- Web: http://localhost:5173 (or next available port)
- API: http://localhost:8787

## Deploy for use outside home Wi-Fi (Render)

This project is set up to deploy as a single service (frontend + API).

### 1. Push to GitHub

```bash
git add .
git commit -m "Prepare cloud deploy"
git branch -M main
git remote add origin <YOUR_GITHUB_REPO_URL>
git push -u origin main
```

### 2. Deploy on Render

1. Go to https://render.com
2. `New` -> `Blueprint`
3. Select your GitHub repository
4. Render reads `render.yaml` automatically
5. Click `Apply`

Render will:
- run `npm ci && npm run build`
- start with `npm run start`
- expose a public HTTPS URL

### 3. Share URL

Send the Render URL to your wife. She can use it from anywhere (mobile data or any Wi-Fi).

## Notes

- Daily article set refresh target: 06:40 JST
- Dictionary lookup uses public APIs; if those fail temporarily, fallback text is shown.
