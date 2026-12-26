import { validateBrief, type Brief } from "../src/lib/brief";

export const deliveryRepository = "thorejordan-cpu/comma-app-5vb7qtqp";
export const deliveryBranch = "main";
export const deliveryPath = (viewer: string) =>
  `daily-briefs/${viewer}/latest.json`;
export const deliveryUrl = (viewer: string) =>
  `https://api.github.com/repos/${deliveryRepository}/contents/${deliveryPath(viewer).split("/").map(encodeURIComponent).join("/")}?ref=${deliveryBranch}`;

export class DeliveryError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
  ) {
    super(message);
  }
}
export async function pullBrief(viewer: string, token: string): Promise<Brief> {
  let response: Response;
  try {
    response = await fetch(deliveryUrl(viewer), {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.raw+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "Comma-Next-Steps",
      },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new DeliveryError(
      "Daily delivery could not reach GitHub. Your saved brief is unchanged.",
      502,
      "upstream_unavailable",
    );
  }
  if (response.status === 404)
    throw new DeliveryError(
      "No delivered brief was found. Check the delivery path and repository access in Sources.",
      404,
      "not_found",
    );
  if (!response.ok)
    throw new DeliveryError(
      "GitHub could not deliver your brief. Check repository access or try again later.",
      502,
      "upstream_unavailable",
    );
  if (Number(response.headers.get("content-length")) > 512 * 1024)
    throw new DeliveryError(
      "The delivered brief exceeds 512 KiB.",
      422,
      "invalid_brief",
    );
  // Bound the actual stream as well: content-length may be absent or inaccurate.
  const reader = response.body?.getReader();
  if (!reader)
    throw new DeliveryError(
      "The delivered brief is empty.",
      422,
      "invalid_brief",
    );
  let length = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > 512 * 1024) {
        await reader.cancel();
        throw new DeliveryError(
          "The delivered brief exceeds 512 KiB.",
          422,
          "invalid_brief",
        );
      }
      chunks.push(part.value);
    }
  } catch (e) {
    if (e instanceof DeliveryError) throw e;
    throw new DeliveryError(
      "The brief download was interrupted. Try again.",
      502,
      "upstream_unavailable",
    );
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return validateBrief(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    throw new DeliveryError(
      "The delivered file is not a valid daily brief. Your saved brief is unchanged.",
      422,
      "invalid_brief",
    );
  }
}
