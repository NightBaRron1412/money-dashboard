"use client";

import * as React from "react";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Drawer } from "@base-ui/react/drawer";
import { Menu as BaseMenu } from "@base-ui/react/menu";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

type OverlayProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Sticky action bar at the bottom (Save, Cancel). */
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** Field to focus when opened on desktop. Phones never auto-focus, so the keyboard does not cover the sheet. */
  initialFocus?: React.RefObject<HTMLElement | null>;
};

function Header({ title, description, Title, Description, Close }: {
  title: React.ReactNode;
  description?: React.ReactNode;
  Title: React.ElementType;
  Description: React.ElementType;
  Close: React.ElementType;
}) {
  return (
    <div className="flex items-start gap-3 px-6 pb-2 pt-5">
      <div className="min-w-0 flex-1">
        <Title className="font-display text-title-2 text-text-primary">{title}</Title>
        {description ? <Description className="mt-1 text-subhead text-text-secondary">{description}</Description> : null}
      </div>
      <Close
        aria-label="Close"
        className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-bg-elevated hover:text-text-primary"
      >
        <X className="h-[18px] w-[18px]" />
      </Close>
    </div>
  );
}

function Footer({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <div className="flex shrink-0 justify-end gap-2.5 border-t border-border-subtle px-6 pb-[max(16px,env(safe-area-inset-bottom))] pt-4 [&>*]:max-sm:flex-1">
      {children}
    </div>
  );
}

/** Centered dialog for desktop. Scales in from 0.96 with a light blur; closes faster than it opens. */
export function Dialog({ open, onOpenChange, title, description, footer, children, className, initialFocus }: OverlayProps) {
  return (
    <BaseDialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="ds-dialog-backdrop" />
        <BaseDialog.Popup className={cn("ds-dialog-popup", className)} initialFocus={initialFocus}>
          <Header title={title} description={description} Title={BaseDialog.Title} Description={BaseDialog.Description} Close={BaseDialog.Close} />
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6 pt-3">{children}</div>
          <Footer>{footer}</Footer>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

/**
 * Bottom sheet for phones. Tracks the finger, dismisses on a downward fling
 * (velocity aware), and the backdrop fades with the drag.
 */
export function Sheet({ open, onOpenChange, title, description, footer, children, className }: OverlayProps) {
  return (
    <Drawer.Root open={open} onOpenChange={(next) => onOpenChange(next)} swipeDirection="down">
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal>
          <Drawer.Backdrop className="ds-sheet-backdrop" />
          <Drawer.Viewport className="ds-sheet-viewport">
            <Drawer.Popup className={cn("ds-sheet-popup", className)} initialFocus={false}>
              <div className="ds-sheet-grabber" aria-hidden />
              <Header title={title} description={description} Title={Drawer.Title} Description={Drawer.Description} Close={Drawer.Close} />
              <Drawer.Content className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6 pt-3">{children}</Drawer.Content>
              <Footer>{footer}</Footer>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  );
}

function usePhone() {
  const [phone, setPhone] = React.useState(false);
  React.useEffect(() => {
    const query = window.matchMedia("(max-width: 639px), (pointer: coarse) and (max-width: 1023px)");
    const sync = () => setPhone(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return phone;
}

/** The form container to reach for: a draggable sheet on phones, a dialog elsewhere. */
export function AdaptiveDialog(props: OverlayProps) {
  return usePhone() ? <Sheet {...props} /> : <Dialog {...props} />;
}

export type MenuItem = {
  label: string;
  icon?: React.ReactNode;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
};

/** A glass menu that grows from its trigger. Items are groups separated by hairlines. */
export function Menu({
  trigger,
  groups,
  align = "end",
}: {
  /** A button element; it becomes the trigger. */
  trigger: React.ReactElement;
  groups: MenuItem[][];
  align?: "start" | "center" | "end";
}) {
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger render={trigger} />
      <BaseMenu.Portal>
        <BaseMenu.Positioner sideOffset={8} align={align} className="z-[90] outline-none">
          <BaseMenu.Popup className="ds-pop ds-material min-w-[220px] rounded-tile p-1.5 shadow-e2 outline-none">
            {groups.map((group, g) => (
              <React.Fragment key={g}>
                {g > 0 ? <BaseMenu.Separator className="mx-2 my-1.5 h-px bg-border-subtle" /> : null}
                {group.map((item) => (
                  <BaseMenu.Item
                    key={item.label}
                    disabled={item.disabled}
                    onClick={item.onSelect}
                    className={cn(
                      "flex min-h-[40px] cursor-default select-none items-center gap-3 rounded-[10px] px-3 text-subhead outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-text-primary/[0.07] [&_svg]:h-[18px] [&_svg]:w-[18px]",
                      item.destructive ? "text-negative" : "text-text-primary"
                    )}
                  >
                    {item.icon}
                    {item.label}
                  </BaseMenu.Item>
                ))}
              </React.Fragment>
            ))}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}
