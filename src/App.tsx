import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  CalendarDays,
  Check,
  CheckCheck,
  Clock3,
  Inbox,
  Mail,
  NotebookPen,
  RefreshCw,
  Sun,
  Unplug,
  ListChecks,
} from "lucide-react";
import { DeliverySheet } from "./components/delivery";
import { AppShell } from "./components/navigation";
import { Screen } from "./components/screen";
import { List, ListItem, ListSection } from "./components/list";
import { EmptyState, ErrorState, LoadingList } from "./components/state";
import { Button } from "./components/ui/button";
import { Badge } from "./components/ui/badge";
import { Checkbox } from "./components/ui/checkbox";
import { comma } from "./comma/sdk";
import {
  berlinDate,
  dateLabel,
  sampleBrief,
  sources,
  time,
  validateBrief,
  type Brief,
  type Source,
} from "./lib/brief";
const icons = {
  mail: Mail,
  calendar: CalendarDays,
  reminders: ListChecks,
  notes: NotebookPen,
};
const names = {
  mail: "Mail",
  calendar: "Calendar",
  reminders: "Reminders",
  notes: "Notes",
};
function SourceBadge({ source }: { source: Source }) {
  const Icon = icons[source];
  return (
    <Badge variant="secondary" className="gap-1 font-normal">
      <Icon className="size-3" />
      {names[source]}
    </Badge>
  );
}
const detailTime = (s: string) =>
  `${dateLabel(berlinDate(new Date(s)))} · ${time(s)}`;
export function App() {
  const [brief, setBrief] = useState<Brief | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<string | null>(null),
    [sample, setSample] = useState(true);
  const [done, setDone] = useState<Record<string, boolean>>({}),
    [saving, setSaving] = useState(false),
    [checkError, setCheckError] = useState<string | null>(null);
  const [today, setToday] = useState(berlinDate());
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [checkReload, setCheckReload] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setToday(berlinDate()), 60000);
    return () => clearInterval(id);
  }, []);
  const reload = useCallback(async () => {
    setError(null);
    setRefreshing(true);
    setCheckReload((n) => n + 1);
    try {
      // The standalone development mock has no worker. Production always reads the worker.
      if (import.meta.env.DEV && !comma.supports("backend.fetch")) {
        setBrief(null);
        return;
      }
      try {
        const delivery = await comma.backend.fetch("/briefs/pull", {
          method: "POST",
        });
        const result = (await delivery.json()) as { error?: string };
        setSyncMessage(
          delivery.ok
            ? null
            : result.error ||
                "Daily delivery could not be checked. Showing your saved brief.",
        );
      } catch {
        setSyncMessage(
          "Daily delivery could not be checked. Showing your saved brief.",
        );
      }
      const response = await comma.backend.fetch("/briefs/latest");
      if (response.status === 501 && import.meta.env.DEV) {
        setBrief(null);
        return;
      }
      const body = (await response.json()) as {
        brief?: unknown;
        error?: string;
      };
      if (response.status !== 200)
        throw new Error(body.error || "The brief could not be loaded.");
      setBrief(body.brief ? validateBrief(body.brief) : null);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The brief could not be loaded.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    void reload();
    const focus = () => void reload();
    window.addEventListener("focus", focus);
    const id = setInterval(focus, 300000);
    return () => {
      window.removeEventListener("focus", focus);
      clearInterval(id);
    };
  }, [reload]);
  const data = brief ?? (sample ? sampleBrief() : null),
    isSample = !brief && !!data;
  const doneKey = `checks/${isSample ? "sample/" : ""}${data?.date ?? today}`;
  useEffect(() => {
    setDone({});
    setCheckError(null);
    void comma.storage.user.get<Record<string, boolean>>(doneKey).then(
      (r) => {
        if (r?.value && typeof r.value === "object") setDone(r.value);
      },
      () =>
        setCheckError("Saved check-offs could not be loaded. Try refreshing."),
    );
  }, [doneKey, checkReload]);
  async function toggle(id: string) {
    if (saving) return;
    setSaving(true);
    setCheckError(null);
    try {
      const stored =
        await comma.storage.user.get<Record<string, boolean>>(doneKey);
      const next = { ...stored?.value, [id]: !done[id] };
      await comma.storage.user.put(doneKey, next, {
        ifVersion: stored?.version ?? 0,
      });
      setDone(next);
    } catch {
      setCheckError("Check-off could not be saved. Refresh and try again.");
    } finally {
      setSaving(false);
    }
  }
  const refresh = (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Refresh brief"
      disabled={refreshing}
      onClick={() => void reload()}
    >
      <RefreshCw className="size-5" />
    </Button>
  );
  function frame(
    title: string,
    children: ReactNode,
    actions: ReactNode = refresh,
  ) {
    return (
      <Screen title={title} actions={actions}>
        {loading ? (
          <LoadingList />
        ) : error ? (
          <ErrorState
            title="Your brief could not be read"
            detail={error}
            onRetry={() => void reload()}
          />
        ) : (
          <>
            {isSample ? (
              <div className="flex items-center justify-between gap-3 text-footnote text-muted-foreground">
                <span>
                  <Badge variant="outline">Sample</Badge> Fictional preview
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSample(false)}
                >
                  Hide sample
                </Button>
              </div>
            ) : null}
            {!data ? (
              <>
                <EmptyState
                  icon={<Sun />}
                  title="Your next day starts here"
                  description="Your first brief will arrive after the Comma daily assistant syncs your Mac sources."
                  action={
                    <Button onClick={() => setSample(true)}>
                      Explore sample brief
                    </Button>
                  }
                />
                <ListSection header="What’s coming">
                  <List>
                    <ListItem
                      title="A clear start"
                      description="A short overview and your most useful next steps."
                    />
                    <ListItem
                      title="Your day, together"
                      description="Meetings, follow-ups, reminders and useful notes."
                    />
                  </List>
                </ListSection>
              </>
            ) : (
              children
            )}
          </>
        )}
      </Screen>
    );
  }
  const completed = data?.focus.filter((i) => done[i.id]).length ?? 0;
  const stale =
    data &&
    (data.date !== today || berlinDate(new Date(data.generated_at)) !== today);
  const todayScreen = frame(
    "Today",
    data && (
      <>
        <div className="flex flex-col gap-3">
          <p className="text-subheadline text-muted-foreground">
            {dateLabel(today)} · Berlin
          </p>
          <p className="text-body max-w-prose">{data.summary}</p>
          <p
            className={`text-footnote ${stale ? "text-warning" : "text-muted-foreground"}`}
          >
            {stale ? "Stale brief · " : ""}
            {data.date !== today
              ? `For ${dateLabel(data.date)} · `
              : ""}Updated {detailTime(data.generated_at)}
            {isSample ? " · Sample data" : ""}
          </p>
        </div>
        {syncMessage ? (
          <p role="status" className="text-footnote text-muted-foreground">
            {syncMessage}
          </p>
        ) : null}
        <ListSection
          header={
            <span className="flex justify-between">
              <span>Next steps</span>
              <span>
                {completed} of {data.focus.length} done
              </span>
            </span>
          }
          footer="A small list. One good next step at a time."
        >
          {checkError ? (
            <ErrorState detail={checkError} onRetry={() => void reload()} />
          ) : null}
          {data.focus.length ? (
            <List>
              {[...data.focus]
                .sort((a, b) => a.priority - b.priority)
                .map((item, index) => (
                  <div
                    key={item.id}
                    className="flex items-start gap-3 border-b border-border-subtle p-4 last:border-0"
                  >
                    <Checkbox
                      className="mt-1"
                      aria-label={`Mark ${item.title} ${done[item.id] ? "not done" : "done"}`}
                      checked={!!done[item.id]}
                      disabled={saving}
                      onCheckedChange={() => void toggle(item.id)}
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <p
                        className={`text-body font-medium ${done[item.id] ? "line-through text-muted-foreground" : ""}`}
                      >
                        <span className="mr-2 text-footnote text-muted-foreground tabular-nums">
                          {index + 1}.
                        </span>
                        {item.title}
                      </p>
                      <p className="text-footnote text-muted-foreground">
                        {item.why}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <SourceBadge source={item.source} />
                        {item.when ? (
                          <span className="text-caption-1 text-muted-foreground tabular-nums">
                            {time(item.when)}
                          </span>
                        ) : null}
                        {done[item.id] ? (
                          <span className="text-caption-1 text-success">
                            Done
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ))}
            </List>
          ) : (
            <EmptyState
              icon={<CheckCheck />}
              title="Nothing urgent"
              description="No next steps were included in this brief."
            />
          )}
        </ListSection>
      </>
    ),
  );
  const timelineScreen = frame(
    "Timeline",
    data && (
      <>
        <p className="text-subheadline text-muted-foreground">
          {dateLabel(data.date)} · Berlin
        </p>
        <p className="text-body">The commitments. The space between.</p>
        <DayTimeline brief={data} />
      </>
    ),
  );
  const inboxScreen = frame(
    "Inbox & Notes",
    data && (
      <>
        <ListSection header={`Needs your reply · ${data.needs_reply.length}`}>
          {data.needs_reply.length ? (
            <List>
              {data.needs_reply.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-col gap-2 border-b border-border-subtle p-4 last:border-0"
                >
                  <div className="flex justify-between gap-3">
                    <p className="text-headline">{m.from}</p>
                    <span className="text-caption-1 text-muted-foreground tabular-nums">
                      {time(m.received_at)}
                    </span>
                  </div>
                  <p className="text-body font-medium">{m.subject}</p>
                  <p className="text-footnote text-muted-foreground">
                    {m.summary}
                  </p>
                  <div className="flex gap-2 rounded-lg bg-muted p-3">
                    <Mail className="mt-1 size-4 shrink-0" />
                    <p className="text-footnote">{m.suggested_action}</p>
                  </div>
                </div>
              ))}
            </List>
          ) : (
            <EmptyState
              title="Replies are clear"
              description="No emails need action in this brief."
            />
          )}
        </ListSection>
        <ListSection header="Reminders & notes">
          {data.reminders.length + data.notes.length ? (
            <List>
              {data.reminders.map((r) => (
                <ListItem
                  key={r.id}
                  leading={<ListChecks className="size-5" />}
                  title={r.title}
                  description={[
                    r.list,
                    r.due ? detailTime(r.due) : "No due date",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                />
              ))}
              {data.notes.map((n) => (
                <div
                  key={n.id}
                  className="flex gap-3 p-4 border-t border-border-subtle"
                >
                  <NotebookPen className="size-5 shrink-0" />
                  <div className="flex flex-col gap-2">
                    <p className="text-body font-medium">{n.title}</p>
                    <p className="text-footnote text-muted-foreground">
                      {n.snippet}
                    </p>
                    {n.mentioned_at ? (
                      <p className="text-caption-1 text-muted-foreground">
                        Mentioned {detailTime(n.mentioned_at)}
                      </p>
                    ) : null}
                  </div>
                </div>
              ))}
            </List>
          ) : (
            <EmptyState
              title="No extra loose ends"
              description="Reminders and relevant notes will appear here."
            />
          )}
        </ListSection>
      </>
    ),
  );
  const sourceScreen = frame(
    "Sources",
    data && (
      <>
        <p className="text-body">Four sources. One clearer day.</p>
        <ListSection
          header={isSample ? "Sample source status" : "Latest sync status"}
        >
          <List>
            {sources.map((s) => {
              const status = data.sources[s];
              const Icon = icons[s];
              return (
                <ListItem
                  key={s}
                  leading={<Icon className="size-5" />}
                  title={names[s]}
                  description={`${status.count} items · ${status.last_synced ? detailTime(status.last_synced) : "Not synced yet"}`}
                  trailing={
                    <Badge
                      variant="outline"
                      className={
                        status.status === "ok" ? "text-success" : "text-warning"
                      }
                    >
                      {status.status === "ok" ? (
                        <Check className="size-3" />
                      ) : (
                        <Unplug className="size-3" />
                      )}
                      {status.status === "ok" ? "OK" : "Unavailable"}
                    </Badge>
                  }
                />
              );
            })}
          </List>
        </ListSection>
        <ListSection
          header="How your brief arrives"
          footer="Your brief is private to your signed-in Comma account. Check-offs stay in this app and never change your Apple apps."
        >
          <p className="text-body">
            The Comma daily assistant reads your connected mail and calendar,
            plus Reminders and Notes when available, then delivers a private
            daily brief for this app to collect.
          </p>
          <p className="mt-3 text-body">
            Connect mail and calendar in Comma and keep the daily assistant
            enabled. Reminders and Notes need a supported Mac connection. Open
            Delivery to see your connection and delivery path. Refresh to check
            for a new brief.
          </p>
        </ListSection>
      </>
    ),
    <div className="flex gap-2">
      <Button variant="ghost" onClick={() => setDeliveryOpen(true)}>
        Delivery
      </Button>
      {refresh}
    </div>,
  );
  return (
    <>
      <AppShell
        destinations={[
          { id: "today", title: "Today", icon: <Sun />, root: todayScreen },
          {
            id: "timeline",
            title: "Timeline",
            icon: <Clock3 />,
            root: timelineScreen,
          },
          {
            id: "inbox",
            title: "Inbox & Notes",
            icon: <Inbox />,
            root: inboxScreen,
          },
          {
            id: "sources",
            title: "Sources",
            icon: <Unplug />,
            root: sourceScreen,
          },
        ]}
      />
      <DeliverySheet
        open={deliveryOpen}
        onClose={() => setDeliveryOpen(false)}
        onRefresh={() => void reload()}
      />
    </>
  );
}
function DayTimeline({ brief }: { brief: Brief }) {
  const rows = [...brief.timeline];
  // Include time-bound focus follow-ups and reminders if the producer omitted them from timeline.
  for (const r of brief.reminders)
    if (
      r.due &&
      !rows.some(
        (t) => t.id === r.id || (t.title === r.title && t.start === r.due),
      )
    )
      rows.push({ id: r.id, title: r.title, kind: "reminder", start: r.due });
  for (const f of brief.focus)
    if (
      f.source === "mail" &&
      f.when &&
      !rows.some(
        (t) => t.id === f.id || (t.kind === "email" && t.start === f.when),
      )
    )
      rows.push({ id: f.id, title: f.title, kind: "email", start: f.when });
  const allDay = rows.filter((r) => r.all_day),
    timed = rows
      .filter((r) => !r.all_day && berlinDate(new Date(r.start)) === brief.date)
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const chunks: ReactNode[] = [];
  let cursor: number | null = null;
  for (const r of timed) {
    const start = Date.parse(r.start);
    if (cursor !== null && start - cursor >= 15 * 60000)
      chunks.push(
        <div
          key={"gap-" + r.id}
          className="flex gap-3 py-4 pl-4 text-muted-foreground"
        >
          <Clock3 className="size-4" />
          <span className="text-footnote">
            {time(new Date(cursor).toISOString())}–{time(r.start)} ·{" "}
            {Math.round((start - cursor) / 60000)} min free
          </span>
        </div>,
      );
    chunks.push(
      <div key={r.id} className="flex gap-4 border-l-2 border-border py-4 pl-4">
        <div className="w-12 shrink-0 text-footnote tabular-nums">
          <p className="font-medium">{time(r.start)}</p>
          {r.end ? (
            <p className="text-muted-foreground">{time(r.end)}</p>
          ) : null}
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-body font-medium">{r.title}</p>
          <SourceBadge
            source={
              r.kind === "event"
                ? "calendar"
                : r.kind === "email"
                  ? "mail"
                  : "reminders"
            }
          />
          {r.location ? (
            <p className="text-footnote text-muted-foreground">{r.location}</p>
          ) : null}
        </div>
      </div>,
    );
    cursor = Math.max(cursor ?? start, r.end ? Date.parse(r.end) : start);
  }
  return (
    <div>
      {allDay.length ? (
        <ListSection header="All day">
          <List>
            {allDay.map((r) => (
              <ListItem
                key={r.id}
                title={r.title}
                description={r.location ?? undefined}
              />
            ))}
          </List>
        </ListSection>
      ) : null}
      {chunks.length ? (
        chunks
      ) : !allDay.length ? (
        <EmptyState
          icon={<CalendarDays />}
          title="An open day"
          description="No timed commitments in this brief."
        />
      ) : null}
      <p className="mt-4 text-footnote text-muted-foreground">
        Free gaps are based only on this brief’s timed items.
      </p>
    </div>
  );
}
