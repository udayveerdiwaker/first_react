import { useEffect, useRef } from "react";

interface UseModalA11yOptions {
  lockScroll?: boolean;
  closeOnEscape?: boolean;
  restoreFocus?: boolean;
}

/**
 * Shared modal accessibility & lifecycle hook:
 * - Closes on Escape key
 * - Locks background body scroll safely (supports nested modals)
 * - Restores focus to the triggering element on close
 */
export function useModalA11y(
  isOpen: boolean,
  onClose: () => void,
  options: UseModalA11yOptions = {}
) {
  const {
    lockScroll = true,
    closeOnEscape = true,
    restoreFocus = true,
  } = options;

  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return;

    if (restoreFocus) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
    }

    const prevOverflow = document.body.style.overflow;
    if (lockScroll) {
      document.body.style.overflow = "hidden";
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (closeOnEscape && e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (lockScroll) {
        document.body.style.overflow = prevOverflow;
      }
      if (restoreFocus && previousFocusRef.current && typeof previousFocusRef.current.focus === "function") {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen, lockScroll, closeOnEscape, restoreFocus]);
}
