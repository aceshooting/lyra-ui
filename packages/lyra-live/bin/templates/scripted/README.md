# Lyra Live starter (scripted mode)

A static page answered by a choice tree: no model, no API key, no backend and no request to another
host. `<lr-live-chat mode="scripted">` shows each step's choices as suggestion chips and draws the
matching Lyra Gen dashboard beside the transcript.

## Run it

```sh
npm install
npm run dev        # open the URL Vite prints and pick "Show sales" or "Show costs"
npm run build      # dist/ is a static site any host can serve
npm run preview    # serves dist/ on 127.0.0.1 (vite preview --host 127.0.0.1 --strictPort)
```

Edit `demo.js` to change the steps, choices and dashboards. A tree has 3 to 256 steps, all reachable
from `start`; a step offers 2 to 16 choices, or none at the end of a branch.

`main.js` loads the element and catalog after the first paint, so the page shell appears before the
dashboard code arrives; keep that dynamic `import()` when you extend the page.

## Content Security Policy

`index.html` carries a strict policy meta tag: scripts, styles, images, workers and `connect-src`
allow `'self'` only (plus `data:`/`blob:` for images and workers). No external host is permitted or
contacted. `npm run dev` serves the page without the tag (the dev server injects inline styles and a
reload socket); the built page and `npm run preview` enforce it.

## Testing the page with Playwright

Scaffold with `npx @aceshooting/lyra-live init --mode scripted --smoke` to get `playwright.config.ts`
and `tests/smoke.spec.ts`. The test blocks every off-origin request, walks "Show sales", Back,
"Show costs" and Start over, and checks that both dashboards render with no Content Security Policy
violations. Run it against the built page:

```sh
npm run build
npx playwright install chromium   # keep this browser download on the version of @playwright/test in package.json
npm test                          # playwright serves `vite preview --host 127.0.0.1 --strictPort` itself
```

## Moving to a live model later

Switch `mode="scripted"` to `mode="browser"` for bring-your-own-key pages, or `mode="server"` with
`endpoint` pointing at a `lyra-live/1` backend (`npx @aceshooting/lyra-live init --mode browser` or
`--mode server`). You can also offer scripted mode alongside a live mode with `chat.modes = ['scripted', 'browser']`.
