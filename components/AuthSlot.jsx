"use client";

import { useAuth } from "@clerk/nextjs";

// Clerk's <Show> resolves `auth()` during the server render. The header lives in
// the root layout, and Next does not re-render a layout during the client-side
// navigation Clerk performs after sign-in — so a server-resolved header keeps
// whatever auth state it had on the last full page load until you hit refresh.
//
// This reads the client session instead, which flips the instant Clerk's session
// changes. The header no longer calls auth() on the server at all — that one
// call forced every route, the marketing page included, into a dynamic render.
// Until Clerk has loaded, neither branch renders; `when="loading"` fills the
// gap with a placeholder so the bar does not resize underneath the user.
export function AuthSlot({ when, children }) {
  const { isLoaded, isSignedIn } = useAuth();

  if (when === "loading") return isLoaded ? null : children;
  if (!isLoaded) return null;

  return (when === "signed-in") === isSignedIn ? children : null;
}
