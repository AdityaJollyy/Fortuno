import Link from "next/link";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";

export default function DashboardLayout({ children }) {
  return (
    <div className="space-y-6 md:space-y-7">
      {/* The heading row owns the page's primary action below md, where the
          header's labelled "Add transaction" button is hidden and the link
          otherwise lives only inside the menu sheet. */}
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-h2 font-heading text-foreground font-extrabold tracking-tight">
          Dashboard
        </h1>

        {/* size="icon" is 44px below md — the hit-target floor — and the whole
            button is hidden from md up, where the header already shows it. */}
        <Button
          size="icon"
          aria-label="Add transaction"
          className="md:hidden"
          nativeButton={false}
          render={<Link href="/transaction/create" />}
        >
          <Plus />
        </Button>
      </div>

      {children}
    </div>
  );
}
