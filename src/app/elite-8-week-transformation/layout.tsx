import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "8-week Transformation archive | Registration closed | Elite Pocket PT",
  description: "The September 2026 programme ended on 1 November 2026. Registration is closed.",
  robots: { index: false, follow: true },
};

export default function ArchiveLayout({ children }: { children: ReactNode }) {
  return children;
}
