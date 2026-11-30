"use client";

import { OverflowLabel } from "@/components/ui/overflow-label";

export function SidebarLabel({ children }: { children: string }) {
  return (
    <OverflowLabel className="group-data-[collapsible=icon]:sr-only">
      {children}
    </OverflowLabel>
  );
}
