import { comma } from "../comma/sdk";
import { berlinDate, validateBrief, type Brief } from "./brief";

export async function readImportedBrief(): Promise<Brief | null> {
  let after: string | undefined;
  let latest: { key: string; value: unknown } | undefined;
  do {
    const page = await comma.storage.user.list({
      prefix: "briefs/",
      limit: 100,
      ...(after ? { after } : {}),
    });
    for (const item of page.items) {
      const date = item.key.slice("briefs/".length);
      if (
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        date <= berlinDate() &&
        (!latest || item.key > latest.key)
      )
        latest = item;
    }
    after = page.hasMore ? page.items.at(-1)?.key : undefined;
  } while (after);
  return latest ? validateBrief(latest.value) : null;
}
export async function importBrief(text: string): Promise<Brief> {
  if (new TextEncoder().encode(text).length > 512 * 1024)
    throw Error("The brief exceeds 512 KiB.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw Error(
      "Paste the complete brief JSON, starting with { and ending with }.",
    );
  }
  const brief = validateBrief(parsed);
  const key = "briefs/" + brief.date;
  const previous = await comma.storage.user.get(key);
  await comma.storage.user.put(key, brief, {
    ifVersion: previous?.version ?? 0,
  });
  return brief;
}
