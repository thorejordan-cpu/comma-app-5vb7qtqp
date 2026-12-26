import { useCallback, useEffect, useState } from "react";
import { comma } from "../comma/sdk";
import { Sheet } from "./sheet";
import { ErrorState, LoadingList } from "./state";
import { List, ListItem, ListSection } from "./list";
interface DeliveryIdentity {
  viewer_id: string;
  delivery: {
    repository: string;
    branch: string;
    path: string;
    configured: boolean;
  };
}
export function DeliverySheet({
  open,
  onClose,
  onRefresh,
}: {
  open: boolean;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const [identity, setIdentity] = useState<DeliveryIdentity | null>(null),
    [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      if (!comma.supports("backend.fetch"))
        throw Error(
          "Delivery setup is available when this app is opened in Comma.",
        );
      const r = await comma.backend.fetch("/briefs/identity");
      if (!r.ok) throw Error("Delivery setup could not be loaded.");
      setIdentity((await r.json()) as DeliveryIdentity);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Delivery setup could not be loaded.",
      );
    }
  }, []);
  useEffect(() => {
    if (open) void load();
  }, [open, load]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Daily delivery"
      confirm={{
        label: "Check now",
        onConfirm: () => {
          onClose();
          onRefresh();
        },
        disabled: !identity?.delivery.configured,
      }}
    >
      <p className="text-body">
        Your daily assistant delivers a private file to GitHub. This app checks
        for it when opened or refreshed, and every five minutes while open.
      </p>
      {error ? (
        <ErrorState detail={error} onRetry={() => void load()} />
      ) : !identity ? (
        <LoadingList rows={2} />
      ) : (
        <>
          <ListSection header="Connection">
            <List>
              <ListItem
                title="Delivery"
                description={
                  identity.delivery.configured
                    ? "Connected · ready to check for a brief"
                    : "Needs setup · ask your app manager to connect read-only GitHub access"
                }
              />
              <ListItem
                title="Repository"
                description={identity.delivery.repository}
              />
              <ListItem title="Branch" trailing={identity.delivery.branch} />
            </List>
          </ListSection>
          <ListSection
            header="Give this path to your daily assistant"
            footer="This path belongs to your signed-in account. Each member has a separate delivery file."
          >
            <p className="select-text break-all rounded-lg bg-muted p-3 text-footnote">
              {identity.delivery.path}
            </p>
          </ListSection>
          <p className="text-footnote text-muted-foreground">
            The assistant uses the connected GitHub account to update this JSON
            file. The app keeps its saved brief if delivery is unavailable.
            Repository access is configured securely by your app manager; no
            token belongs in a chat.
          </p>
        </>
      )}
    </Sheet>
  );
}
