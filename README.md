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

## Daily delivery — GitHub pull

**Current delivery blocker (2026-12-27):** the app repository was made public. Both credentials can now read the branches, but this does not establish access to private repositories. Do not commit personal briefs there: the producer now checks `private: true` before any write and refuses a public destination. Restore a private destination with the required credential access before real delivery. No personal brief has been committed by this task.

The daily Comma task can deliver data without a user session: it writes a JSON file to the private GitHub repository using the Workspace's connected GitHub account. When the member opens this app, presses Refresh, returns to it, or leaves it open for five minutes, the app calls its own backend. The backend reads that member's file from GitHub, validates it and upserts the brief into app storage by date. Check-offs remain private Comma user storage. This does not require a public app backend URL.

**App ID:** `acbce786-44da-47a9-9bda-021daf00a487`.

### One-time owner setup

1. Set the backend-only app secret **`GITHUB_BRIEFS_TOKEN`** through Comma's app-secret management. Use a fine-grained GitHub token restricted to **`thorejordan-cpu/comma-app-5vb7qtqp`**, with repository **Contents: Read-only** (Metadata read access is implicit). Approve it for the repository's owner if GitHub requires approval. Never send it through a chat, commit it, or bundle it in the frontend. A suitable GitHub App installation token with equivalent permission also works but needs an external renewal mechanism.
2. Open the preview in Comma, go to **Sources → Delivery**, and give its displayed file path to the daily task. The path is `daily-briefs/<app-scoped member ID>/latest.json`; it is based on the authenticated host viewer, not an email. Different members cannot choose one another's paths.
3. Configure the daily producer to update that exact file on **`main`**. Open/refresh the app to collect it. The existing `BRIEF_SYNC_TOKEN` can remain configured; GitHub pull does not use it.

The manifest declares **`backend.egress: ["api.github.com"]`** and **`backend.secrets: ["BRIEF_SYNC_TOKEN", "GITHUB_BRIEFS_TOKEN"]`**. No other egress hosts are needed; the backend reads raw JSON directly through GitHub's Contents API and rejects redirects. It never fetches `download_url` or contacts `raw.githubusercontent.com`.

Delivered files are committed to the private repository and remain in its Git history. They live outside `public/`, so they are not included in the app bundle or screenshots. The repository's GitHub access controls also apply to this copy of the brief.

### Exact backend read

```http
GET https://api.github.com/repos/thorejordan-cpu/comma-app-5vb7qtqp/contents/daily-briefs/<app-scoped-member-ID>/latest.json?ref=main
Authorization: Bearer <GITHUB_BRIEFS_TOKEN>
Accept: application/vnd.github.raw+json
X-GitHub-Api-Version: 2022-11-28
User-Agent: Comma-Next-Steps
```

**`POST /briefs/pull`**, invoked through `comma.backend.fetch`, derives the member ID solely from Comma's `x-comma-viewer` header. It takes no body and no client-supplied path or credential. Success: `200 {"ok":true,"date":"YYYY-MM-DD"}`. Missing setup: 503; no file or no repository access: 404; upstream failure: 502; malformed or over-512-KiB brief: 422. Failed pulls preserve the previous stored brief and the app continues showing it with an explanatory status. The UI displays a Sample until the first real brief is collected.

### Daily producer command

From this repository (Node 22.18+ and `npm install`):

```sh
# The member ID comes from Sources → Delivery; it is not a credential.
# The brief is the raw JSON shape shown below, without an envelope.
comma exec --credential github/github=GH_TOKEN -- \
  node scripts/deliver-brief.mjs \
  --viewer '<app-scoped member ID>' --file '/path/to/brief.json'
```

The Workspace's connected GitHub account is already available as credential provider/alias **`github/github`**. The command receives a fresh token for just that process. It validates the brief using the same validator as the backend, looks up the file SHA, creates or updates the file on `main`, and retries GitHub SHA conflicts. It prints the resulting commit and never the token. `--validate-only` validates and prints the destination without writing. In a cloud task without this checkout, use the following Contents API contract with the Workspace's secure GitHub credential injection instead.

```http
GET https://api.github.com/repos/thorejordan-cpu/comma-app-5vb7qtqp/contents/daily-briefs/<member-ID>/latest.json?ref=main
Authorization: Bearer <runtime-injected Workspace GitHub token>
Accept: application/vnd.github+json
```

Take `sha` from the 200 response, or omit it when the file does not yet exist (404). Then:

```http
PUT https://api.github.com/repos/thorejordan-cpu/comma-app-5vb7qtqp/contents/daily-briefs/<member-ID>/latest.json
Authorization: Bearer <runtime-injected Workspace GitHub token>
Accept: application/vnd.github+json
Content-Type: application/json

{"message":"Deliver daily brief for YYYY-MM-DD","branch":"main","content":"<base64-encoded UTF-8 brief JSON>","sha":"<existing file SHA; omit for first delivery>"}
```

The producer needs **Contents: Read and write** on this private repository; the app backend needs only **Contents: Read-only**. A completed GitHub write is 200 (update) or 201 (create). The app collects the brief on its next check; it does not run or receive pushes while closed. No code changes or app redeploy are needed for subsequent briefs.

### What was checked about direct push and credential binding

- `AGENTS.md`, Backend: `comma.backend.fetch` reaches the worker at the placeholder origin `https://app.invalid`; outbound `fetch` is explicitly permitted to HTTPS hosts in the egress allowlist. The original template worker says it is reached only through Comma.
- `src/comma/frame.ts` implements backend and user-storage operations through the app's host `invoke` bridge. It contains no external agent endpoint.
- The original template manifest documentation and SDK capability list expose no GitHub/OAuth grant, backend credential reference, or connected-account binding. App capability grants cover declared SDK operations, not arbitrary server-side credentials.
- The installed `comma tools` list exposes neither an app-backend-call tool nor an external app `user`-storage writer. `comma describe im_api.internal.apps.backend.fetch` and `comma describe im_api.internal.apps.grants.set` report that those tools are unavailable here. This establishes what is documented/available to this task, not that every possible internal Comma service lacks such an API.
- `oauth.list_credentials` and `comma exec` support GitHub credential injection into **agent processes**. This is sufficient for the daily producer but is not a documented credential binding for deployed app backends. No app grant or capability ID for that use was found.

### Existing direct-push route

**`PUT /briefs/sync`** remains implemented for a future supported Comma agent backend transport. Header: `Authorization: Bearer <BRIEF_SYNC_TOKEN>`; media type: `application/json`; body: the raw brief, for example [`public/example-brief.json`](public/example-brief.json). It also requires the trusted Comma viewer header. The app owner reported that `BRIEF_SYNC_TOKEN` is configured. This task has not independently read or changed its value.

No public HTTPS app-backend URL is documented or available here. `app.invalid` is a placeholder, not a callable URL. Do not claim that the direct-push route is publicly reachable or verified against the deployed preview. If Comma later provides a supported gateway, its curl contract is:

```sh
curl --fail-with-body --request PUT \
  "$COMMA_BACKEND_BASE/briefs/sync" \
  --header "Authorization: Bearer $BRIEF_SYNC_TOKEN" \
  --header 'Content-Type: application/json' \
  --data-binary @public/example-brief.json
```

`GET /briefs/latest` returns the signed-in member's latest brief dated today or earlier as `{"brief": <brief or null>}`. `GET /briefs/identity` returns that member's app-scoped viewer ID and delivery repository, branch, path and configured boolean. No credential value is exposed. Future-dated briefs are retained without hiding today. Replacing the same date replaces its content; stable focus IDs preserve check-offs.

### Request shape

Required top-level properties are `schema_version: 1`, `date` (a real YYYY-MM-DD date), `generated_at` (ISO8601 with offset), `timezone: "Europe/Berlin"`, a nonempty `summary`, `focus`, `timeline`, `needs_reply`, `reminders`, `notes`, and `sources`. Arrays may be empty, contain at most 500 items, and must have unique IDs within each array. Unknown fields are tolerated. Nullable time, location and list fields may also be omitted; `all_day` defaults to false.

```json
{
  "schema_version": 1,
  "date": "2026-12-26",
  "generated_at": "2026-12-26T07:15:00+01:00",
  "timezone": "Europe/Berlin",
  "summary": "A quiet day. Start with the project outline.",
  "focus": [
    {
      "id": "outline",
      "title": "Draft the outline",
      "why": "Prepare the next review.",
      "source": "notes",
      "when": null,
      "priority": 1
    }
  ],
  "timeline": [],
  "needs_reply": [],
  "reminders": [],
  "notes": [
    {
      "id": "planning",
      "title": "Planning",
      "snippet": "Outline the next milestone.",
      "mentioned_at": null
    }
  ],
  "sources": {
    "mail": {
      "status": "ok",
      "count": 0,
      "last_synced": "2026-12-26T07:15:00+01:00"
    },
    "calendar": {
      "status": "ok",
      "count": 0,
      "last_synced": "2026-12-26T07:15:00+01:00"
    },
    "reminders": {
      "status": "ok",
      "count": 0,
      "last_synced": "2026-12-26T07:15:00+01:00"
    },
    "notes": {
      "status": "ok",
      "count": 1,
      "last_synced": "2026-12-26T07:15:00+01:00"
    }
  }
}
```

## Data and privacy

Backend briefs use the template's persistent `env.STORAGE` KV API, under `members/<host viewer>/briefs/<date>`. Every backend route requires a host viewer, including reads. No shared brief or client-selected member is used. The app declares `user` storage for check-offs, stored with optimistic version checks under `checks/<date>` (sample uses its own namespace). Brief history persists across deploys. No Apple source is contacted by this frontend; the separate daily assistant produces the data and the app backend collects its private GitHub delivery. Errors remain visible with retry, and malformed stored briefs never masquerade as samples.

## Verification record

- `npm run build`: frontend and worker build successfully.
- `npm test`: validation, actual worker sync/upsert/readback, GitHub pull success/failure, isolation, auth failures, and UI flows (5 tests).
- Local worker push: complete sample brief, valid test-only token, viewer `thore`: HTTP 200. A second push with changed summary: HTTP 200, one stored date, updated summary read back. Another member: `brief:null`. Wrong token: 401. Bad JSON shape: 400. Missing configured secret: 503.
- Real GitHub read: the connected Workspace account returned **HTTP 200** for the repository metadata (`private: true`) and **HTTP 200** for the example brief using the exact raw-JSON Contents API media type. Command: `comma exec --credential github/github=GH_TOKEN --env NODE_USE_SYSTEM_CA=1 -- node scripts/check-github.mjs`. Node's system trust store is needed for this sandbox's TLS proxy; certificate verification remains enabled. The deployed Cloudflare runtime uses its own trust store.
- Producer: `node scripts/deliver-brief.mjs --viewer test-member --file public/example-brief.json --validate-only` passed without writing a fake member's brief.
- Pull tests invoke the actual worker with controlled GitHub responses: successful import, wrong/missing file, upstream failure, malformed/oversize payload, separate member paths, preserved previous data, and no token exposure. Redirects are prohibited.
- Browser check: `node scripts/check-delivery-ui.mjs` exercises an SDK-mocked delivery, sample replacement, the member-specific setup sheet, and Check now. `public/screenshots/delivery.jpg` uses a fictional browser member.
- **Deployed GitHub pull still needs owner setup and verification:** configure `GITHUB_BRIEFS_TOKEN`, obtain the real member's delivery path in Sources, deliver a real file, then refresh in Comma. No live deployed pull is claimed by the local worker/API/browser tests.
