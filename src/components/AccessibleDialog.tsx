import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

type AccessibleDialogProps = {
  titleId: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  closeOnBackdrop?: boolean;
  openerRef?: RefObject<HTMLElement | null>;
};

const focusableSelector = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

const modalStack: symbol[] = [];
let priorBodyOverflow = "";
let priorRootInert = false;

function removeFromStack(token: symbol) {
  const index = modalStack.lastIndexOf(token);
  if (index >= 0) modalStack.splice(index, 1);
}

export function useModalSurface(
  open: boolean,
  onClose: () => void,
  surfaceRef: RefObject<HTMLElement | null>,
  openerRef?: RefObject<HTMLElement | null>,
  options: { closeOnEscape?: boolean } = {},
) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const token = Symbol("modal-surface");
    const opener = openerRef?.current ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const appRoot = document.getElementById("root");
    const isFirstSurface = modalStack.length === 0;
    if (isFirstSurface) {
      priorBodyOverflow = document.body.style.overflow;
      priorRootInert = appRoot?.inert ?? false;
      document.body.style.overflow = "hidden";
      if (appRoot) appRoot.inert = true;
    }
    modalStack.push(token);

    const surface = surfaceRef.current;
    const focusable = () => [...(surface?.querySelectorAll<HTMLElement>(focusableSelector) ?? [])];
    const focusInitialControl = () => {
      if (modalStack.at(-1) !== token) return;
      const preferred = surface?.querySelector<HTMLElement>("[data-autofocus], [autofocus]");
      (preferred ?? focusable()[0] ?? surface)?.focus();
    };
    focusInitialControl();

    const onKeyDown = (event: KeyboardEvent) => {
      if (modalStack.at(-1) !== token) return;
      if (event.key === "Escape" && document.querySelector("[data-escape-dismiss]")) return;
      if (event.key === "Escape" && options.closeOnEscape !== false) {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) {
        event.preventDefault();
        surface?.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      const wasTopmost = modalStack.at(-1) === token;
      removeFromStack(token);
      if (modalStack.length === 0) {
        document.body.style.overflow = priorBodyOverflow;
        if (appRoot) appRoot.inert = priorRootInert;
      }
      if (wasTopmost && opener?.isConnected) opener.focus();
    };
  }, [open, surfaceRef, openerRef, options.closeOnEscape]);
}

export function AccessibleDialog({
  titleId,
  onClose,
  children,
  className = "",
  closeOnBackdrop = true,
  openerRef,
}: AccessibleDialogProps) {
  const dialogRef = useRef<HTMLElement>(null);
  useModalSurface(true, onClose, dialogRef, openerRef);

  return createPortal(
    <div className="modal-backdrop feedback-dialog-backdrop" onMouseDown={(event) => { if (closeOnBackdrop && event.target === event.currentTarget) onClose(); }}>
      <section ref={dialogRef} className={"demo-disclosure feedback-dialog " + className} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        {children}
      </section>
    </div>,
    document.body,
  );
}