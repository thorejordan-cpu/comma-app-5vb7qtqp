const headers = {
  Authorization: `Bearer ${process.env.GH_TOKEN}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "Comma-Next-Steps-Test",
};
const root = "https://api.github.com/repos/thorejordan-cpu/comma-app-5vb7qtqp";
const meta = await fetch(root, { headers, redirect: "error" });
if (!meta.ok) throw Error(`Repository lookup: HTTP ${meta.status}`);
const repository = await meta.json();
console.log(
  JSON.stringify({
    repository: repository.full_name,
    private: repository.private,
    status: meta.status,
  }),
);
const file = await fetch(
  root + "/contents/public/example-brief.json?ref=comma%2F2481811456",
  {
    headers: { ...headers, Accept: "application/vnd.github.raw+json" },
    redirect: "error",
  },
);
if (!file.ok) throw Error(`Contents API: HTTP ${file.status}`);
const brief = await file.json();
if (brief.schema_version !== 1)
  throw Error("Raw Contents API did not return the fixture JSON");
console.log(
  JSON.stringify({
    api: "GitHub Contents API, raw JSON media type",
    status: file.status,
    date: brief.date,
    schema_version: brief.schema_version,
  }),
);
