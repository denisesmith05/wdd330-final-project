# TrailMark

TrailMark is a small national-park discovery app. The browser requests park
data from the same-origin `/api/parks` endpoint; the Node server adds the NPS
API key so the key is never sent to or included in browser code.

## Run locally

Use Node.js 18 or newer:

```sh
export NPS_API_KEY="your-NPS-api-key"
npm start
```

Open `http://localhost:3000`. Get an NPS API key from the National Park
Service API portal and keep it in your environment; do not put it in JavaScript,
HTML, or a committed file. If the key is not configured, the app displays the
server's setup error rather than silently showing placeholder park data.

## Development checks

```sh
npm test
npm run lint
npm run build
npm start
```

## Deploy on Render

The NPS proxy requires a Render **Web Service** running Node.js; a static-site
service cannot keep the API key secret. The included `render.yaml` defines the
service and prompts for `NPS_API_KEY` as a secret environment variable. Configure
the Render service's repository to this app repository and its root directory
to the repository root. Add the NPS key in Render's environment settings, then
deploy.

## Park features

- Discover parks by name/keyword, state, and activity.
- View featured parks and full NPS details.
- Save favorite parks and plan trips in browser storage.
- View current park conditions and a seven-day forecast from Open-Meteo.
- Manage trip dates, preferences, notes, and trip-specific packing checklists.
- Use a local landscape illustration when an API park image is missing or fails
  to load.

Weather requests use the park coordinates and do not require an API key. Trips,
favorites, and packing progress are stored locally in the visitor's browser.
