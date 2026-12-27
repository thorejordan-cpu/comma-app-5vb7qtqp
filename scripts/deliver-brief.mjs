// Run using a fresh, runtime-injected GitHub credential. Never write a token here.
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { build } from "esbuild";
const { values } = parseArgs({
  options: {
    viewer: { type: "string" },
    file: { type: "string" },
    "validate-only": { type: "boolean", default: false },
  },
});
if (
  !values.viewer ||
  !values.file ||
  !/^[A-Za-z0-9_.-]{1,128}$/.test(values.viewer) ||
  [".", ".."].includes(values.viewer)
)
  throw Error(
    "Usage: node scripts/deliver-brief.mjs --viewer <app member ID> --file <brief.json> [--validate-only]",
  );
const compiled = await build({
  entryPoints: [new URL("../src/lib/brief.ts", import.meta.url).pathname],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const { validateBrief } = await import(
  "data:text/javascript;base64," +
    Buffer.from(compiled.outputFiles[0].contents).toString("base64")
);
const body = await readFile(values.file, "utf8");
if (Buffer.byteLength(body) > 512 * 1024) throw Error("Brief exceeds 512 KiB");
const brief = validateBrief(JSON.parse(body));
const repository = "thorejordan-cpu/comma-app-5vb7qtqp";
const branch = "main";
const path = `daily-briefs/${values.viewer}/latest.json`;
if (values["validate-only"]) {
  console.log(
    JSON.stringify({ valid: true, date: brief.date, repository, branch, path }),
  );
  process.exit(0);
}
if (!process.env.GH_TOKEN)
  throw Error(
    "Inject GH_TOKEN with comma exec --credential github/github=GH_TOKEN",
  );
const headers = {
  Authorization: `Bearer ${process.env.GH_TOKEN}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "Comma-Next-Steps-Delivery",
};
// A brief contains private mail/calendar data. Check the destination before any write.
const repositoryResponse = await fetch(
  `https://api.github.com/repos/${repository}`,
  {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  },
);
if (!repositoryResponse.ok)
  throw Error(
    `Repository privacy check failed: HTTP ${repositoryResponse.status}`,
  );
const repositoryInfo = await repositoryResponse.json();
if (repositoryInfo.private !== true)
  throw Error(
    "Delivery refused: the repository is public. Personal briefs require a private delivery repository.",
  );
const url = `https://api.github.com/repos/${repository}/contents/${path}`;
// SHA guards concurrent deliveries. Retry a conflict using the latest SHA.
for (let attempt = 0; attempt < 3; attempt++) {
  const existing = await fetch(url + "?ref=" + branch, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (existing.status !== 404 && !existing.ok)
    throw Error(`GitHub file lookup failed: HTTP ${existing.status}`);
  const sha = existing.ok ? (await existing.json()).sha : undefined;
  const response = await fetch(url, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({
      message: `Deliver daily brief for ${brief.date}`,
      branch,
      content: Buffer.from(JSON.stringify(brief, null, 2) + "\n").toString(
        "base64",
      ),
      ...(sha ? { sha } : {}),
    }),
  });
  if ((response.status === 409 || response.status === 422) && attempt < 2)
    continue;
  if (!response.ok)
    throw Error(`GitHub brief delivery failed: HTTP ${response.status}`);
  const result = await response.json();
  console.log(
    JSON.stringify({
      ok: true,
      date: brief.date,
      repository,
      branch,
      path,
      commit: result.commit?.sha,
      status: response.status,
    }),
  );
  process.exit(0);
}
