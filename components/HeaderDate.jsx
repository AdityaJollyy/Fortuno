"use client";

import { useSyncExternalStore } from "react";
import { format } from "date-fns";

// The month chip in the header.
//
// It cannot be rendered on the server: the header sits in the root layout, so
// a server-side `new Date()` would opt every route out of static rendering —
// and on a route that *is* cached it would freeze to whatever month the page
// was built in.
//
// useSyncExternalStore is React's supported way to render one value on the
// server and another on the client. getServerSnapshot (the third argument) is
// used for the SSR pass and for the first hydration render, so the markup
// matches and there is no hydration warning; React then swaps in the client
// snapshot as part of hydration rather than as a second render scheduled
// after it. A useEffect + setState pair does the same job one render later and
// trips react-hooks/set-state-in-effect.
//
// There is nothing to subscribe to — the value is fixed once the page is live —
// but subscribe is required and must be stable across renders, so all three
// callbacks live at module scope.
const subscribe = () => () => {};
const getSnapshot = () => true;
const getServerSnapshot = () => false;

export function HeaderDate({ className }) {
  const hydrated = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  // A non-breaking space holds the chip's height and padding before hydration,
  // so the header does not reflow when the text arrives.
  return (
    <span className={className}>
      {hydrated ? format(new Date(), "MMM yyyy") : "\u00A0"}
    </span>
  );
}
