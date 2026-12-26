import { expect, test } from "vitest";
import worker, { type Env } from "../../worker/index";
import { sampleBrief } from "./brief";
function environment() {
  const store = new Map<string, unknown>();
  return {
    store,
    env: {
      BRIEF_SYNC_TOKEN: "test-only",
      STORAGE: {
        idFromName: (s: string) => s,
        get: () => ({
          async fetch(input: string, init?: RequestInit) {
            const url = new URL(input);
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
