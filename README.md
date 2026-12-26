# Next Steps

A private daily dashboard for a signed-in Comma member: Today, Timeline, Inbox & Notes, and Sources. All dates and times use Europe/Berlin. The clearly labelled, fictional sample is a preview only; any real brief returned by the backend replaces it automatically. Hide sample shows the first-sync empty state.

## Run and verify

```sh
npm install
npm test
npm run build
npm run dev
CHROMIUM_BIN=/usr/local/bin/comma-chromium node scripts/capture.mjs
```

The browser script exercises the actual UI, including reversible check-offs, all tabs, sample/empty states, phone/tablet/web widths, and dark mode. It refreshes `public/cover.jpg` and `public/screenshots/`. These files ship in each build. The standalone development mock has no remote backend, so it displays the sample. Backend tests invoke the real worker handler with a fake implementation of the documented storage API.

## Sync contract

- App ID: `acbce786-44da-47a9-9bda-021daf00a487`
- Worker path: **`PUT /briefs/sync`**
- Header: **`Authorization: Bearer <BRIEF_SYNC_TOKEN>`**
- Header: **`Content-Type: application/json`**
- Secret name in `comma-app.json`: **`BRIEF_SYNC_TOKEN`**. The Workspace owner must set it in Comma; no secret is stored in this repository.
- Body: the brief JSON directly, without an envelope. A complete example is [`public/example-brief.json`](public/example-brief.json).
- A signed-in Comma host supplies `x-comma-viewer`. It is the app-scoped member ID, not an email. The body cannot select a member. Never expose this worker directly on the public internet with a client-controlled viewer header.
- Success: `200 {"ok":true,"date":"2026-12-26","viewer_id":"<host-provided member ID>"}`.
- Error responses: `400` invalid JSON/schema (field in error), `401` absent viewer or wrong token, `405` wrong method, `413` over 512 KiB, `415` wrong media type, `503` secret not configured, `500` storage error. Unknown paths return `404`.
- A write upserts one brief per member per date. Retrying the same body is safe. Replacing a brief on the same date replaces its whole content. Stable focus IDs preserve check-offs across revisions.
- `GET /briefs/latest` reads the latest brief dated today or earlier for the signed-in member; response is `{"brief": <brief or null>}`. A future brief is retained but does not hide today. `GET /briefs/identity` returns the signed-in member's app-scoped ID.

### Transport limitation — agent integration still needs provisioning

The template explicitly says its worker is reached **only through Comma**. Its internal request origin `https://app.invalid` is a placeholder, not a public hostname. No public backend URL or agent backend-call tool is documented or exposed to this build task. Consequently **there is no verified external HTTPS endpoint URL to give the daily producer yet**, and an end-to-end push to the deployed preview has not succeeded. Declaring a bearer secret alone does not expose the worker publicly.

The implemented, documented frontend transport is:

```ts
const response = await comma.backend.fetch('/briefs/sync', {
  method: 'PUT',
  headers: {
    'Authorization': 'Bearer <secret injected securely by trusted caller>',
    'Content-Type': 'application/json',
  },
  body: JSON.stringify(brief),
});
```

This is a contract illustration for a trusted caller; the app UI intentionally never requests, stores or bundles the sync secret. It is **not** an agent integration. Before scheduling the daily producer, Comma must provide a supported authenticated agent-to-app backend transport (including a trusted member identity), or an externally reachable gateway bound to that member. The owning agent can then set the secret, push the fixture, read it back, and record the real transport URL. Do not point curl at `app.invalid` or claim the sample is a successful live sync.

Once Comma supplies such a gateway, the producer's HTTP call is:

```sh
# COMMA_BACKEND_BASE must be a real, provisioned HTTPS base URL.
# BRIEF_SYNC_TOKEN must come from secure runtime secret injection.
curl --fail-with-body --request PUT \
  "$COMMA_BACKEND_BASE/briefs/sync" \
  --header "Authorization: Bearer $BRIEF_SYNC_TOKEN" \
  --header 'Content-Type: application/json' \
  --data-binary @public/example-brief.json
```

### Request shape

Required top-level properties are `schema_version: 1`, `date` (a real YYYY-MM-DD date), `generated_at` (ISO8601 with offset), `timezone: "Europe/Berlin"`, a nonempty `summary`, `focus`, `timeline`, `needs_reply`, `reminders`, `notes`, and `sources`. Arrays may be empty, contain at most 500 items, and must have unique IDs within each array. Unknown fields are tolerated. Nullable time, location and list fields may also be omitted; `all_day` defaults to false.

```json
{
  "schema_version": 1,
  "date": "2026-12-26",
  "generated_at": "2026-12-26T07:15:00+01:00",
  "timezone": "Europe/Berlin",
  "summary": "A quiet day. Start with the project outline.",
  "focus": [{"id":"outline","title":"Draft the outline","why":"Prepare the next review.","source":"notes","when":null,"priority":1}],
  "timeline": [],
  "needs_reply": [],
  "reminders": [],
  "notes": [{"id":"planning","title":"Planning","snippet":"Outline the next milestone.","mentioned_at":null}],
  "sources": {
    "mail":{"status":"ok","count":0,"last_synced":"2026-12-26T07:15:00+01:00"},
    "calendar":{"status":"ok","count":0,"last_synced":"2026-12-26T07:15:00+01:00"},
    "reminders":{"status":"ok","count":0,"last_synced":"2026-12-26T07:15:00+01:00"},
    "notes":{"status":"ok","count":1,"last_synced":"2026-12-26T07:15:00+01:00"}
  }
}
```

## Data and privacy

Backend briefs use the template's persistent `env.STORAGE` KV API, under `members/<host viewer>/briefs/<date>`. Every backend route requires a host viewer, including reads. No shared brief or client-selected member is used. The app declares `user` storage for check-offs, stored with optimistic version checks under `checks/<date>` (sample uses its own namespace). Brief history persists across deploys. No source is contacted by this frontend; the separate daily assistant produces the data. Errors remain visible with retry, and malformed stored briefs never masquerade as samples.

## Verification record

- `npm run build`: frontend and worker build successfully.
- `npm test`: validation, actual worker sync/upsert/readback, isolation, auth failures, and UI flows.
- Local worker push: complete sample brief, valid test-only token, viewer `thore`: HTTP 200. A second push with changed summary: HTTP 200, one stored date, updated summary read back. Another member: `brief:null`. Wrong token: 401. Bad JSON shape: 400. Missing configured secret: 503.
- Live preview push: **not yet performed successfully**; no supported agent transport or secret-setting tool is exposed to this task. See transport limitation above. This is distinct from the passing worker tests.
