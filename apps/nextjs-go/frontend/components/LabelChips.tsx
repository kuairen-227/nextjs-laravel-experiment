import type { Label } from "@/lib/types";

export function LabelChip({ label }: { label: Label }) {
  return (
    <span className="chip" data-testid="label-chip" style={label.color ? { borderColor: label.color, background: label.color + "33" } : undefined}>
      {label.color && <span className="dot" style={{ background: label.color }} aria-hidden="true" />}
      {label.name}
    </span>
  );
}

/** Issueに付与されたラベルの一覧（付与済みのものだけを含む）。 */
export function IssueLabels({ labels }: { labels: Label[] }) {
  return (
    <span className="row" data-testid="issue-labels" style={{ display: "inline-flex", gap: 4 }}>
      {labels.map((l) => (
        <LabelChip key={l.id} label={l} />
      ))}
    </span>
  );
}
