"use client";

import { useState, useSyncExternalStore } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Button } from "./ds/button";

type ConfirmRequest = {
  title: string;
  description?: string;
  confirmLabel?: string;
  /** Runs while the dialog stays open, so a failure is shown where it happened. */
  run?: () => Promise<unknown> | unknown;
};
type Pending = ConfirmRequest & { id: number; settle: (confirmed: boolean) => void };

let current: Pending | null = null;
let nextId = 0;
const listeners = new Set<() => void>();
const publish = (next: Pending | null) => {
  current = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** Ask before something that can't be undone. Resolves true once confirmed (and `run` succeeded). */
export function confirmAction(request: ConfirmRequest): Promise<boolean> {
  current?.settle(false);
  return new Promise((resolve) => {
    const id = ++nextId;
    publish({
      ...request,
      id,
      settle: (confirmed) => {
        if (current?.id === id) publish(null);
        resolve(confirmed);
      },
    });
  });
}

/** Mounted once, in the providers. */
export function ConfirmHost() {
  const request = useSyncExternalStore(subscribe, () => current, () => null);
  return request ? <ConfirmDialog key={request.id} request={request} /> : null;
}

function ConfirmDialog({ request }: { request: Pending }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirm = async () => {
    setError("");
    setBusy(true);
    try {
      await request.run?.();
      request.settle(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "That didn’t work. Please try again.");
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) request.settle(false); }}>
      <DialogContent
        role="alertdialog"
        showCloseButton={false}
        overlayClassName="z-[95]"
        className="z-[95] w-[min(400px,calc(100vw-32px))] p-6"
        {...(request.description ? {} : { "aria-describedby": undefined })}
      >
        <DialogTitle className="text-headline">{request.title}</DialogTitle>
        {request.description && <DialogDescription className="mt-2 whitespace-pre-line text-subhead">{request.description}</DialogDescription>}
        {error && <p role="alert" className="mt-3 text-footnote text-negative">{error}</p>}
        <div className="mt-6 flex gap-2.5">
          <Button type="button" variant="secondary" className="flex-1" disabled={busy} onClick={() => request.settle(false)}>Cancel</Button>
          <Button type="button" variant="destructive" className="flex-1" loading={busy} onClick={confirm}>{request.confirmLabel ?? "Delete"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
