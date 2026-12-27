import {
  deliveryBranch,
  deliveryRepository,
  deliveryPath,
  pullBrief,
  DeliveryError,
} from "./github";
import { validateBrief, berlinDate } from "../src/lib/brief";
interface StorageStub {
  fetch(input: string, init?: RequestInit): Promise<Response>;
}
export interface Env {
  STORAGE: { idFromName(name: string): unknown; get(id: unknown): StorageStub };
  BRIEF_SYNC_TOKEN?: string;
  GITHUB_BRIEFS_TOKEN?: string;
  BRIEF_SEED?: string;
  BRIEF_SEED_VIEWER_ID?: string;
}
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (
      ![
        "/briefs/sync",
        "/briefs/latest",
        "/briefs/identity",
        "/briefs/pull",
      ].includes(path)
    )
      return json({ error: "not_found" }, 404);
    const viewer = request.headers.get("x-comma-viewer");
    // The host supplies this ID. A bearer credential never chooses another member.
    if (!viewer || viewer === "anonymous")
      return json({ error: "A signed-in Comma viewer is required" }, 401);
    if (path === "/briefs/identity")
      return request.method === "GET"
        ? json({
            viewer_id: viewer,
            delivery: {
              repository: deliveryRepository,
              branch: deliveryBranch,
              path: deliveryPath(viewer),
              configured: Boolean(env.GITHUB_BRIEFS_TOKEN),
            },
          })
        : json({ error: "Use GET" }, 405);
    const db = env.STORAGE.get(env.STORAGE.idFromName("app"));
    const key = (suffix: string) =>
      "https://storage/kv/" +
      encodeURIComponent("members/" + viewer + "/" + suffix);
    try {
      if (path === "/briefs/pull") {
        // Operational metadata only: never log credentials or brief contents.
        console.info(
          "Daily delivery check",
          JSON.stringify({
            viewer_id: viewer,
            path: deliveryPath(viewer),
            configured: Boolean(env.GITHUB_BRIEFS_TOKEN),
          }),
        );
        if (request.method !== "POST") return json({ error: "Use POST" }, 405);
        if (!env.GITHUB_BRIEFS_TOKEN)
          return json(
            {
              error:
                "Daily delivery is not connected yet. Open Sources → Delivery for setup.",
              code: "not_configured",
            },
            503,
          );
        try {
          const brief = await pullBrief(viewer, env.GITHUB_BRIEFS_TOKEN);
          const saved = await db.fetch(key("briefs/" + brief.date), {
            method: "PUT",
            body: JSON.stringify(brief),
          });
          if (!saved.ok) throw new Error("Brief could not be saved");
          return json({ ok: true, date: brief.date });
        } catch (e) {
          if (e instanceof DeliveryError)
            return json({ error: e.message, code: e.code }, e.status);
          throw e;
        }
      }
      if (path === "/briefs/latest") {
        if (request.method !== "GET") return json({ error: "Use GET" }, 405);
        // Setup metadata only. Never log the seed or a saved brief.
        console.info("Brief viewer", JSON.stringify({ viewer_id: viewer }));
        // ISO day keys sort lexically. Future briefs never hide today's brief.
        const result = await db.fetch(
          "https://storage/kv?prefix=" +
            encodeURIComponent("members/" + viewer + "/briefs/") +
            "&limit=1000",
        );
        if (!result.ok) throw new Error("Storage unavailable");
        const data = (await result.json()) as {
          items: { key: string; value?: unknown }[];
          has_more?: boolean;
        };
        // Page through the documented KV API.
        let items = data.items;
        let more = data.has_more;
        while (more && items.length) {
          const next = await db.fetch(
            "https://storage/kv?prefix=" +
              encodeURIComponent("members/" + viewer + "/briefs/") +
              "&after=" +
              encodeURIComponent(items.at(-1)!.key) +
              "&limit=1000",
          );
          if (!next.ok) throw new Error("Storage unavailable");
          const p = (await next.json()) as typeof data;
          items = items.concat(p.items);
          more = p.has_more;
        }
        const latest = items
          .filter((i) => i.key.split("/").at(-1)! <= berlinDate())
          .sort((a, b) => b.key.localeCompare(a.key))[0];
        if (!latest) {
          // Existing future briefs also make this member ineligible for a seed.
          if (!env.BRIEF_SEED || items.length) return json({ brief: null });
          if (env.BRIEF_SEED_VIEWER_ID && viewer !== env.BRIEF_SEED_VIEWER_ID)
            return json({ brief: null });
          let seed;
          try {
            seed = validateBrief(JSON.parse(env.BRIEF_SEED));
          } catch {
            return json({ error: "The delivered brief is invalid. Ask your assistant to replace it." }, 503);
          }
          if (!env.BRIEF_SEED_VIEWER_ID) {
            // A persistent singleton, not an in-memory lock: concurrent viewers
            // compete in SQLite. Store only ownership here, never brief contents.
            const sql = async (query: string, params: unknown[] = []) => {
              const response = await db.fetch("https://storage/sql", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ query, params }),
              });
              if (!response.ok) throw new Error("Seed claim storage unavailable");
              return await response.json() as { rows: { viewer_id: string }[] };
            };
            await sql("CREATE TABLE IF NOT EXISTS brief_seed_claim (id INTEGER PRIMARY KEY CHECK (id = 1), viewer_id TEXT NOT NULL)");
            await sql("INSERT INTO brief_seed_claim (id, viewer_id) VALUES (1, ?) ON CONFLICT(id) DO NOTHING", [viewer]);
            const claim = await sql("SELECT viewer_id FROM brief_seed_claim WHERE id = 1");
            if (claim.rows[0]?.viewer_id !== viewer) return json({ brief: null });
          }
          // Save before returning. A failed save keeps the claim reserved for
          // the same viewer, who can retry; nobody else can take it over.
          const saved = await db.fetch(key("briefs/" + seed.date), {
            method: "PUT",
            body: JSON.stringify(seed),
          });
          if (!saved.ok) throw new Error("Seed could not be saved");
          return json({ brief: seed });
        }
        const stored = await db.fetch(
          "https://storage/kv/" + encodeURIComponent(latest.key),
        );
        if (!stored.ok) throw new Error("Stored brief unavailable");
        const body = (await stored.json()) as { value: unknown };
        return json({ brief: validateBrief(body.value) });
      }
      if (request.method !== "PUT") return json({ error: "Use PUT" }, 405);
      if (!env.BRIEF_SYNC_TOKEN)
        return json(
          { error: "Sync is not configured: owner must set BRIEF_SYNC_TOKEN" },
          503,
        );
      if (
        request.headers.get("authorization") !==
        "Bearer " + env.BRIEF_SYNC_TOKEN
      )
        return json({ error: "Invalid bearer token" }, 401);
      if (!request.headers.get("content-type")?.includes("application/json"))
        return json({ error: "Use Content-Type: application/json" }, 415);
      const body = await request.text();
      if (new TextEncoder().encode(body).length > 512 * 1024)
        return json({ error: "Brief exceeds 512 KiB" }, 413);
      let brief;
      try {
        brief = validateBrief(JSON.parse(body));
      } catch (e) {
        return json(
          { error: e instanceof Error ? e.message : "Invalid JSON" },
          400,
        );
      }
      const saved = await db.fetch(key("briefs/" + brief.date), {
        method: "PUT",
        body: JSON.stringify(brief),
      });
      if (!saved.ok) throw new Error("Brief could not be saved");
      return json({ ok: true, date: brief.date, viewer_id: viewer });
    } catch {
      return json(
        { error: "The stored brief could not be read or saved. Try again." },
        500,
      );
    }
  },
};
