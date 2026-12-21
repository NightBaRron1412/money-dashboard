"use client";
import { useState, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { Modal } from "./money-ui";

export type EditAction = { label: string; icon?: ReactNode; onSelect: () => Promise<unknown> | unknown; destructive?: boolean };

/** Things you can do to the record you are editing, below its fields. */
export function EditActions({ actions, disabled }: { actions: EditAction[]; disabled?: boolean }) {
  if (actions.length === 0) return null;
  return (
    <div className="overflow-hidden rounded-tile bg-bg-elevated">
      {actions.map((action, index) => (
        <button key={action.label} type="button" disabled={disabled} onClick={() => action.onSelect()}
          className={`flex min-h-12 w-full items-center gap-3 px-4 text-left text-subhead font-medium transition-colors hover:bg-text-primary/[0.05] active:bg-text-primary/[0.08] disabled:opacity-50 [&_svg]:h-[18px] [&_svg]:w-[18px] ${index > 0 ? "border-t border-border-subtle" : ""} ${action.destructive ? "text-negative" : "text-text-primary"}`}>
          {action.icon}{action.label}
        </button>
      ))}
    </div>
  );
}

export function TransactionEditDialog({open, title, saving, onClose, onSave, onDelete, deleteLabel = "Delete", actions = [], children}: {
  open: boolean; title: string; saving: boolean; onClose: () => void;
  onSave: () => Promise<void>;
  /** Asks first; the dialog closes when the record is gone. */
  onDelete?: () => Promise<unknown>;
  deleteLabel?: string;
  actions?: EditAction[];
  children: ReactNode;
}) {
  const [error, setError] = useState("");
  const all: EditAction[] = onDelete ? [...actions, { label: deleteLabel, icon: <Trash2 aria-hidden />, destructive: true, onSelect: onDelete }] : actions;
  return <Modal open={open} onClose={() => { if (!saving) {setError(""); onClose();} }} title={title} className="money-transaction-dialog max-w-2xl">
    <form className="transaction-editor" onSubmit={async event => {event.preventDefault(); setError(""); try {await onSave();} catch(error) {setError(error instanceof Error ? error.message : "Could not save your changes. Please try again.");} }}>
      {children}
      <EditActions disabled={saving} actions={all.map(action => ({ ...action, onSelect: async () => {
        setError("");
        try { await action.onSelect(); } catch (reason) { setError(reason instanceof Error ? reason.message : "That didn’t work. Please try again."); }
      } }))} />
      {error && <p role="alert" className="text-sm text-negative">{error}</p>}
      <div className="transaction-editor-actions">
        <button type="button" disabled={saving} onClick={() => {setError(""); onClose();}} className="rounded-full border border-border-subtle px-5 py-3 text-sm font-medium text-text-primary">Cancel</button>
        <button type="submit" disabled={saving} className="rounded-full bg-text-primary px-6 py-3 text-sm font-semibold text-bg-main disabled:opacity-50">{saving ? "Saving…" : "Save"}</button>
      </div>
    </form>
  </Modal>;
}
export function EditField({label, children}: {label: string; children: ReactNode}) {
 return <div className="transaction-editor-field"><span className="money-label">{label}</span>{children}</div>;
}
