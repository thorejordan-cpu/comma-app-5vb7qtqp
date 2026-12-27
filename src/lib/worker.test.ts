import { expect, test } from "vitest";
import { DatabaseSync } from "node:sqlite";
import worker, { type Env } from "../../worker/index";
import { sampleBrief } from "./brief";
function environment() {
  const store = new Map<string, unknown>();
  const sqlite = new DatabaseSync(":memory:");
  return {
    store,
    env: {
      BRIEF_SYNC_TOKEN: "test-only",
      STORAGE: {
        idFromName: (s: string) => s,
        get: () => ({
          async fetch(input: string, init?: RequestInit) {
            const url = new URL(input);
            if (url.pathname === "/sql") {
              const { query, params } = JSON.parse(String(init?.body));
              const rows = sqlite.prepare(query).all(...params);
              return Response.json({ rows });
            }
            if (url.pathname === "/kv") {
              const prefix = url.searchParams.get("prefix") ?? "";
              return Response.json({
                items: [...store.keys()]
                  .filter((k) => k.startsWith(prefix))
                  .map((key) => ({ key })),
                has_more: false,
              });
            }
            const key = decodeURIComponent(url.pathname.slice(4));
            if (init?.method === "PUT") {
              store.set(key, JSON.parse(String(init.body)));
              return Response.json({ ok: true });
            }
            return store.has(key)
              ? Response.json({ key, value: store.get(key) })
              : Response.json({}, { status: 404 });
          },
        }),
      },
    } as Env,
  };
}
const req = (
  path: string,
  viewer = "thore",
  body?: unknown,
  token = "test-only",
) =>
  new Request("https://app.invalid" + path, {
    method: body === undefined ? "GET" : "PUT",
    headers: {
      "x-comma-viewer": viewer,
      authorization: "Bearer " + token,
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
test("bound seed saves privately, reloads without secrets, and preserves saved briefs", async () => {
  const { env, store } = environment();
  const seed = { ...sampleBrief(), summary: "Secret-delivered test overview" };
  env.BRIEF_SEED = JSON.stringify(seed);
  env.BRIEF_SEED_VIEWER_ID = "thore";
  const read = (viewer = "thore") => worker.fetch(req("/briefs/latest", viewer), env);
  expect(await (await read("another-member")).json()).toEqual({ brief: null });
  expect(await (await read()).json()).toEqual({ brief: seed });
  expect(store.size).toBe(1);
  delete env.BRIEF_SEED;
  expect(await (await read()).json()).toEqual({ brief: seed });
  const saved = { ...seed, summary: "Saved overview" };
  await worker.fetch(req("/briefs/sync", "thore", saved), env);
  env.BRIEF_SEED = "not JSON";
  expect(await (await read()).json()).toEqual({ brief: saved });
});

test("unbound seed has exactly one claimant across concurrent opens and reload", async () => {
  const { env, store } = environment();
  const seed = { ...sampleBrief(), summary: "Claim-once fixture" };
  env.BRIEF_SEED = JSON.stringify(seed);
  const read = (viewer: string) => worker.fetch(req("/briefs/latest", viewer), env);
  const viewers = ["first", "second", "third"];
  const results = await Promise.all(viewers.map(async viewer =>
    ({ viewer, body: await (await read(viewer)).json() })));
  const winners = results.filter(r => r.body.brief);
  expect(winners).toHaveLength(1);
  const winner = winners[0]!.viewer;
  expect(winners[0]!.body).toEqual({ brief: seed });
  expect(store.size).toBe(1);
  delete env.BRIEF_SEED;
  expect(await (await read(winner)).json()).toEqual({ brief: seed });
  env.BRIEF_SEED = JSON.stringify({ ...seed, summary: "New secret cannot reset claim" });
  for (const viewer of viewers.filter(v => v !== winner))
    expect(await (await read(viewer)).json()).toEqual({ brief: null });
  // Even deleting the saved brief never releases ownership to another member.
  store.clear();
  expect(await (await read(viewers.find(v => v !== winner)!)).json()).toEqual({ brief: null });
  expect((await read(winner)).status).toBe(200);
});

test("anonymous, invalid and already-saved viewers cannot consume an unbound claim", async () => {
  const { env } = environment();
  env.BRIEF_SEED = "bad JSON";
  expect((await worker.fetch(req("/briefs/latest", "anonymous"), env)).status).toBe(401);
  expect((await worker.fetch(req("/briefs/latest", "invalid"), env)).status).toBe(503);
  const seed = sampleBrief();
  const saved = { ...seed, summary: "Existing brief" };
  await worker.fetch(req("/briefs/sync", "saved", saved), env);
  env.BRIEF_SEED = JSON.stringify(seed);
  expect(await (await worker.fetch(req("/briefs/latest", "saved"), env)).json()).toEqual({ brief: saved });
  expect(await (await worker.fetch(req("/briefs/latest", "eligible"), env)).json()).toEqual({ brief: seed });
  expect(await (await worker.fetch(req("/briefs/latest", "late"), env)).json()).toEqual({ brief: null });
});

test("sync validates, upserts by date, isolates members, and refuses unauthorised writes", async () => {
  const { env, store } = environment();
  const b = sampleBrief();
  expect(
    (await worker.fetch(req("/briefs/sync", "thore", b, "wrong"), env)).status,
  ).toBe(401);
  expect(
    (await worker.fetch(req("/briefs/sync", "thore", {}), env)).status,
  ).toBe(400);
  expect(
    (await worker.fetch(req("/briefs/sync", "thore", b), env)).status,
  ).toBe(200);
  b.summary = "Updated brief";
  await worker.fetch(req("/briefs/sync", "thore", b), env);
  expect(store.size).toBe(1);
  expect(
    await (await worker.fetch(req("/briefs/latest"), env)).json(),
  ).toMatchObject({ brief: { summary: "Updated brief" } });
  expect(
    await (
      await worker.fetch(req("/briefs/latest", "someone-else"), env)
    ).json(),
  ).toEqual({ brief: null });
  expect(
    (await worker.fetch(new Request("https://app.invalid/briefs/latest"), env))
      .status,
  ).toBe(401);
  delete env.BRIEF_SYNC_TOKEN;
  expect(
    (await worker.fetch(req("/briefs/sync", "thore", b), env)).status,
  ).toBe(503);
});

test("GitHub pull uses a host-derived path, validates before saving and preserves prior data on failure", async () => {
  const { env, store } = environment();
  env.GITHUB_BRIEFS_TOKEN = "read-only-test-token";
  const b = sampleBrief();
  let upstream = Response.json(b);
  const calls: { url: string; init?: RequestInit }[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return upstream;
  };
  const post = (viewer = "thore") =>
    new Request("https://app.invalid/briefs/pull", {
      method: "POST",
      headers: { "x-comma-viewer": viewer },
    });
  try {
    expect((await worker.fetch(post(), env)).status).toBe(200);
    expect(calls[0]?.url).toBe(
      "https://api.github.com/repos/thorejordan-cpu/comma-app-5vb7qtqp/contents/daily-briefs/thore/latest.json?ref=main",
    );
    expect(calls[0]?.init?.redirect).toBe("error");
    expect(calls[0]?.init?.headers).toMatchObject({
      Authorization: "Bearer read-only-test-token",
      Accept: "application/vnd.github.raw+json",
    });
    expect(store.size).toBe(1);
    upstream = Response.json({ wrong: true });
    expect((await worker.fetch(post(), env)).status).toBe(422);
    expect(
      await (await worker.fetch(req("/briefs/latest"), env)).json(),
    ).toMatchObject({ brief: { summary: b.summary } });
    upstream = new Response("", { status: 404 });
    expect((await worker.fetch(post(), env)).status).toBe(404);
    upstream = new Response("", { status: 403 });
    expect((await worker.fetch(post(), env)).status).toBe(502);
    upstream = new Response("a".repeat(512 * 1024 + 1));
    expect((await worker.fetch(post(), env)).status).toBe(422);
    upstream = Response.json(b);
    await worker.fetch(post("another-member"), env);
    expect(calls.at(-1)?.url).toContain(
      "/daily-briefs/another-member/latest.json",
    );
    delete env.GITHUB_BRIEFS_TOKEN;
    const count = calls.length;
    expect((await worker.fetch(post(), env)).status).toBe(503);
    expect(calls.length).toBe(count);
    const info = (await (
      await worker.fetch(req("/briefs/identity"), env)
    ).json()) as { delivery: { path: string; configured: boolean } };
    expect(info.delivery).toMatchObject({
      path: "daily-briefs/thore/latest.json",
      configured: false,
    });
    expect(JSON.stringify(info)).not.toContain("read-only-test-token");
  } finally {
    globalThis.fetch = original;
  }
});
