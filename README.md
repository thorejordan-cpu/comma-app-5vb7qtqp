# Next Steps

A private daily dashboard with Today, Timeline, Inbox & Notes, and Sources. Dates/times use Europe/Berlin. The fictional Sample is replaced when a real brief is saved. A stale brief is labelled, and check-offs persist separately per date.

## Shortest path to real data

App management can deliver a brief without import: set backend secret
`BRIEF_SEED` to the brief JSON directly. `BRIEF_SEED_VIEWER_ID` is optional.
When set, only that host-authenticated viewer can receive the seed. When unset,
the first authenticated viewer with no saved backend brief claims it. Local
imports take precedence and do not call this backend fallback.

A persistent SQLite singleton row atomically reserves ownership, including
concurrent opens. It holds only the viewer ID. The validated brief is then
saved under that member's backend key (`members/<viewer>/briefs/<date>`),
and survives reload, redeployment and removal of the secret. If saving fails,
the same viewer can retry; other viewers cannot claim it. Saved briefs always
take precedence. Invalid JSON and unauthenticated requests cannot claim.
The unbound claim is permanent across secret updates/removal; changing the
secret does not create another claim. For later delivery use the bound mode
or the existing import/sync route.

**Privacy:** workspace visibility alone does not identify the owner. Another
workspace member could claim first. Use the optional viewer binding to prevent
that, or keep workspace membership restricted until the intended owner claims.
The request describes a single-member workspace; this task has no membership
listing tool to independently verify that. Backend keys and the claim row are
not exposed by any frontend app-storage API or backend listing route. No private
brief is committed to Git or embedded in frontend assets.

Declare/deploy the backend, configure `BRIEF_SEED` securely, leave
`BRIEF_SEED_VIEWER_ID` unset for claim-once mode, then publish. The next open or
Refresh claims and saves it. This is one-off delivery, not a daily pipeline.
`GET /briefs/identity` and the backend `Brief viewer` log still expose the
host-provided ID for optional future binding, without logging private content.

1. The daily assistant provides the member with the brief JSON in Comma.
2. In Next Steps, choose **Import**, paste that JSON, and choose **Import** in the sheet.

No GitHub account settings, app token, member ID, public endpoint, or backend connection is required for import. The app validates the JSON and saves it directly to **`comma.storage.user`**, private to the signed-in viewer and available on their other devices. It keeps one brief per date under `briefs/YYYY-MM-DD`, with optimistic version checks. Same-date imports replace that date; stable action IDs preserve check-offs. The latest non-future imported date is shown on reopening. All screens use the imported data immediately.

Automatic GitHub pulling is disabled. Refresh reloads saved data. If no imported brief exists, the app can still read a brief previously saved through the backend. The app does not automatically call `/briefs/pull`, so an unconfigured GitHub token no longer causes recurring 503 requests.

This is a manual handoff, not unattended daily delivery. A supported agent-to-app write tool would be needed to automate the final handoff without a member action. None is documented or available to this task.

## Publication

App ID: `acbce786-44da-47a9-9bda-021daf00a487`.

A preview works before publication. App management can publish the ready version with:

```json
{
  "app_id": "acbce786-44da-47a9-9bda-021daf00a487",
  "version": 5,
  "visibility": "workspace"
}
```

Tool: `im_api.internal.apps.publish`. Read `apps.get` first and use the current version actually returned by deployment. Publication accepts review, merges the deployed source and makes the version live. No owner action in the app UI is needed. Publishing does not by itself supply a public backend URL or configure backend secrets.

## Direct backend sync contract and limitations

The existing route remains **`PUT /briefs/sync`** with:

```http
Authorization: Bearer <BRIEF_SYNC_TOKEN>
Content-Type: application/json
```

Body: the brief JSON directly, without an envelope. Example: [`public/example-brief.json`](public/example-brief.json).

It also requires **`x-comma-viewer` supplied by the authenticated Comma host**. The route derives the member from that header; no GitHub delivery path is used. A cloud caller cannot safely supply an arbitrary viewer ID. Success:

```json
{
  "ok": true,
  "date": "YYYY-MM-DD",
  "viewer_id": "<host-provided app member ID>"
}
```

Responses: 400 invalid JSON/schema, 401 missing viewer or wrong token, 405 wrong method, 413 over 512 KiB, 415 wrong media type, 503 sync secret absent, 500 storage error. Requests upsert one backend brief per member per date under `members/<viewer>/briefs/<date>` in the template's persistent `env.STORAGE` KV API.

The documented app-side transport is:

```ts
await comma.backend.fetch("/briefs/sync", {
  method: "PUT",
  headers: {
    Authorization: "Bearer <securely supplied token>",
    "Content-Type": "application/json",
  },
  body: JSON.stringify(brief),
});
```

This illustrates the contract; the frontend never receives or stores the sync secret. **No external HTTPS URL or supported cloud agent backend-call tool has been documented or exposed to this task.** `https://app.invalid` is the internal request origin, not a callable server address. A bearer token alone does not establish a signed-in member or expose the worker to the internet. Do not claim a cloud `web.http_request` push works without a supported Comma gateway and authenticated member context.

`GET /briefs/latest` returns `{"brief": <latest brief or null>}` for the signed-in member. `GET /briefs/identity` returns the app-scoped viewer ID and legacy delivery metadata. These endpoints also require Comma's host viewer context.

## Why earlier versions returned 503

The earlier UI automatically called **`POST /briefs/pull`**. That route explicitly returns 503 when **`GITHUB_BRIEFS_TOKEN` is missing**. It is independent of whether a version is live. `BRIEF_SYNC_TOKEN` is a different secret and does not configure GitHub delivery. The automatic call has now been removed.

The preview manifest has declared both names since commit `8ad464c`:

```json
"backend": {
  "entry": "worker/index.ts",
  "egress": ["api.github.com"],
  "secrets": ["BRIEF_SYNC_TOKEN", "GITHUB_BRIEFS_TOKEN"]
}
```

The optional legacy pull route reads the raw GitHub Contents API for `daily-briefs/<host viewer>/latest.json` on `main` in `thorejordan-cpu/comma-app-5vb7qtqp`. It requires the backend-only `GITHUB_BRIEFS_TOKEN` with Contents: Read-only access. It is not needed for import and is not part of the recommended setup. The producer script `scripts/deliver-brief.mjs` refuses to write to a public repository because briefs contain personal data. No real brief has been committed by this task. The repository became public on 2026-12-27, so it must not be used to hold personal briefs.

## Brief format

Required: `schema_version: 1`, a real `date` in YYYY-MM-DD, `generated_at` as ISO8601 with offset, `timezone: "Europe/Berlin"`, a nonempty `summary`, and the arrays `focus`, `timeline`, `needs_reply`, `reminders`, `notes`, plus statuses for all four sources. See the complete example fixture above and `src/lib/brief.ts`.

Unknown fields are tolerated. Optional nullable timestamps, location and list fields can be omitted. `all_day` defaults to false. Arrays allow at most 500 items and require unique IDs within each array. Import accepts at most 512 KiB. Malformed saved data shows an error with retry instead of silently becoming a Sample.

## Build and verify

```sh
npm install
npm test
npm run build
npm run dev
CHROMIUM_BIN=/usr/local/bin/comma-chromium node scripts/capture.mjs
CHROMIUM_BIN=/usr/local/bin/comma-chromium node scripts/check-import-ui.mjs
```

Tests cover schema validation, worker auth/upserts/isolation, legacy GitHub failures, sample replacement, error recovery, validated private import and persistence after reopening. Browser checks cover all screens, reversible check-offs, phone/tablet/web widths, dark mode and paste-import using fictional fixture data. Screenshots in `public/` contain only fictional data.

Actual private brief preparation and token checks are reported in the Task. Local SDK-mock tests are not evidence of a successful deployed cloud push. The real prepared brief is attached in the Task and saved in that Task's files as `/next-steps/brief-2026-12-26.json`; it is never bundled into the public app source.
