import { useState } from "react";
import { Sheet } from "./sheet";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { ErrorState } from "./state";
import { importBrief } from "../lib/local-briefs";
import { type Brief } from "../lib/brief";
export function ImportBriefSheet({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: (brief: Brief) => void;
}) {
  const [text, setText] = useState(""),
    [error, setError] = useState<string | null>(null),
    [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    setError(null);
    try {
      const brief = await importBrief(text);
      onImported(brief);
      setText("");
      onClose();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "The brief could not be saved. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <Sheet
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title="Import brief"
      confirm={{
        label: saving ? "Saving…" : "Import",
        disabled: saving || !text.trim(),
        onConfirm: () => void save(),
      }}
    >
      <p className="text-body">
        Paste the daily brief JSON from your Comma assistant. It stays private
        to your Comma account and syncs across your devices.
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="brief-json">Brief JSON</Label>
        <Textarea
          id="brief-json"
          value={text}
          disabled={saving}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          aria-invalid={!!error}
          aria-describedby={error ? "brief-import-error" : undefined}
          placeholder="Paste the complete brief JSON"
          className="max-h-64 overflow-y-auto"
          rows={8}
        />
      </div>
      {error ? (
        <div id="brief-import-error">
          <ErrorState title="The brief could not be imported" detail={error} />
        </div>
      ) : null}
      <p className="text-footnote text-muted-foreground">
        Importing the same date replaces that day’s brief. Saved check-offs are
        kept for matching action IDs.
      </p>
    </Sheet>
  );
}
