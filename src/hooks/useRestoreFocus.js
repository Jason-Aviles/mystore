import { useEffect } from 'react';

/* Dialogs hand focus back to whatever opened them (a header icon, a card's
   quick-view button) when they close — otherwise keyboard and screen-reader
   users land on <body> and start over from the top of the page.
   Call it BEFORE the dialog's own focus-moving effect so the opener is
   captured first. */
export default function useRestoreFocus(open, rootRef) {
  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    return () => {
      const a = document.activeElement;
      if (opener?.isConnected && (!a || a === document.body || rootRef.current?.contains(a))) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open, rootRef]);
}
