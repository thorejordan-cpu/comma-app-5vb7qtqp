export const sources = ["mail", "calendar", "reminders", "notes"] as const;
export type Source = (typeof sources)[number];
export interface Brief {
  schema_version: 1;
  date: string;
  generated_at: string;
  timezone: "Europe/Berlin";
  summary: string;
  focus: {
    id: string;
    title: string;
    why: string;
    source: Source;
    when?: string | null;
    priority: number;
  }[];
  timeline: {
    id: string;
    title: string;
    kind: "event" | "reminder" | "email";
    start: string;
    end?: string | null;
    all_day?: boolean;
    location?: string | null;
  }[];
  needs_reply: {
    id: string;
    from: string;
    subject: string;
    received_at: string;
    summary: string;
    suggested_action: string;
  }[];
  reminders: {
    id: string;
    title: string;
    due?: string | null;
    list?: string | null;
  }[];
  notes: {
    id: string;
    title: string;
    snippet: string;
    mentioned_at?: string | null;
  }[];
  sources: Record<
    Source,
    { status: "ok" | "unavailable"; count: number; last_synced?: string | null }
  >;
}
export const berlinDate = (d = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
export const time = (v: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(v));
export const dateLabel = (v: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(v + "T12:00:00Z"));
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const iso = (v: unknown) =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$/.test(v) &&
  Number.isFinite(Date.parse(v));
export function validateBrief(value: unknown): Brief {
  const fail = (s: string): never => {
    throw new Error("Invalid brief: " + s);
  };
  if (!record(value)) return fail("expected an object");
  const b = value;
  if (b.schema_version !== 1 || b.timezone !== "Europe/Berlin")
    fail("schema_version must be 1 and timezone Europe/Berlin");
  if (
    typeof b.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(b.date) ||
    !Number.isFinite(Date.parse(b.date)) ||
    new Date(b.date).toISOString().slice(0, 10) !== b.date
  )
    fail("date must be YYYY-MM-DD");
  if (
    !iso(b.generated_at) ||
    typeof b.summary !== "string" ||
    !b.summary.trim()
  )
    fail("generated_at or summary");
  const fields: Record<string, string[]> = {
    focus: ["id", "title", "why", "source"],
    timeline: ["id", "title", "kind"],
    needs_reply: ["id", "from", "subject", "summary", "suggested_action"],
    reminders: ["id", "title"],
    notes: ["id", "title", "snippet"],
  };
  for (const [key, strings] of Object.entries(fields)) {
    if (!Array.isArray(b[key]) || b[key].length > 500)
      fail(key + " must be an array (max 500)");
    const ids = new Set();
    for (const row of b[key] as unknown[]) {
      if (!record(row)) return fail(key + " item must be an object");
      for (const k of strings)
        if (typeof row[k] !== "string" || (k === "id" && !row[k]))
          fail(key + "." + k);
      if (ids.has(row.id)) fail(key + " has duplicate ids");
      ids.add(row.id);
      for (const k of ["when", "end", "due", "mentioned_at"])
        if (row[k] != null && !iso(row[k]))
          fail(key + "." + k + " must be ISO8601");
      if (
        key === "focus" &&
        (!sources.includes(row.source as Source) ||
          !Number.isInteger(row.priority) ||
          Number(row.priority) < 1)
      )
        fail("focus source or priority");
      if (
        key === "timeline" &&
        (!["event", "reminder", "email"].includes(String(row.kind)) ||
          !iso(row.start) ||
          (row.all_day != null && typeof row.all_day !== "boolean") ||
          (row.end != null &&
            Date.parse(String(row.end)) < Date.parse(String(row.start))))
      )
        fail("timeline kind, time or all_day");
      if (key === "needs_reply" && !iso(row.received_at))
        fail("needs_reply.received_at");
      for (const k of ["location", "list"])
        if (row[k] != null && typeof row[k] !== "string") fail(key + "." + k);
    }
  }
  if (!record(b.sources)) fail("sources");
  for (const s of sources) {
    const r = (b.sources as Record<string, unknown>)[s];
    if (
      !record(r) ||
      !["ok", "unavailable"].includes(String(r.status)) ||
      !Number.isInteger(r.count) ||
      Number(r.count) < 0 ||
      (r.last_synced != null && !iso(r.last_synced))
    )
      fail("sources." + s);
  }
  return b as unknown as Brief;
}
export function sampleBrief(): Brief {
  const date = berlinDate();
  const offset =
    new Intl.DateTimeFormat("en", {
      timeZone: "Europe/Berlin",
      timeZoneName: "shortOffset",
    })
      .formatToParts(new Date(date + "T12:00:00Z"))
      .find((p) => p.type === "timeZoneName")?.value === "GMT+2"
      ? "+02:00"
      : "+01:00";
  const at = (h: string) =>
    new Date(date + "T" + h + ":00" + offset).toISOString();
  return {
    schema_version: 1,
    date,
    generated_at: at("07:15"),
    timezone: "Europe/Berlin",
    summary:
      "Reply to Lena before the morning review, then protect the late morning for focused work. The small admin tasks can wait until the afternoon.",
    focus: [
      {
        id: "reply",
        title: "Send Lena your feedback",
        why: "Unblock the proposal before your morning review.",
        source: "mail",
        when: at("09:00"),
        priority: 1,
      },
      {
        id: "review",
        title: "Prepare for the project review",
        why: "Bring the three decisions from your planning note.",
        source: "calendar",
        when: at("09:30"),
        priority: 2,
      },
      {
        id: "draft",
        title: "Finish the first project outline",
        why: "Your quietest window is after the review.",
        source: "notes",
        when: null,
        priority: 3,
      },
      {
        id: "invoice",
        title: "Send the outstanding invoice",
        why: "Clear the admin before the end of the day.",
        source: "reminders",
        when: at("16:00"),
        priority: 4,
      },
    ],
    timeline: [
      {
        id: "followup",
        title: "Feedback to Lena",
        kind: "email",
        start: at("09:00"),
        end: null,
        all_day: false,
        location: null,
      },
      {
        id: "meeting",
        title: "Project review",
        kind: "event",
        start: at("09:30"),
        end: at("10:15"),
        all_day: false,
        location: "Studio / video call",
      },
      {
        id: "walk",
        title: "Lunch with Max",
        kind: "event",
        start: at("12:30"),
        end: at("13:30"),
        all_day: false,
        location: "Café around the corner",
      },
      {
        id: "invoice",
        title: "Send the outstanding invoice",
        kind: "reminder",
        start: at("16:00"),
        end: null,
        all_day: false,
        location: null,
      },
    ],
    needs_reply: [
      {
        id: "lena",
        from: "Lena Weber",
        subject: "Your thoughts on the proposal?",
        received_at: at("07:00"),
        summary:
          "Lena is ready to move forward and needs your feedback on the revised scope.",
        suggested_action:
          "Reply with your preferred scope and confirm the next milestone.",
      },
      {
        id: "max",
        from: "Max Fischer",
        subject: "Lunch today",
        received_at: at("07:05"),
        summary: "Max suggested meeting at the café at 12:30.",
        suggested_action: "Confirm the café and time.",
      },
    ],
    reminders: [
      {
        id: "invoice",
        title: "Send the outstanding invoice",
        due: at("16:00"),
        list: "Work",
      },
      {
        id: "book",
        title: "Book a dentist appointment",
        due: null,
        list: "Personal",
      },
    ],
    notes: [
      {
        id: "plan",
        title: "Project planning",
        snippet:
          "Decide on scope, milestones and who owns the next draft. Use these three points in the review.",
        mentioned_at: at("07:10"),
      },
    ],
    sources: Object.fromEntries(
      sources.map((s, i) => [
        s,
        { status: "ok", count: [12, 2, 2, 1][i]!, last_synced: at("07:15") },
      ]),
    ) as Brief["sources"],
  };
}
