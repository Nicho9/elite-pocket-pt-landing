import type { Metadata } from "next";
import ManagementShell from "./_components/ManagementShell";

export const metadata: Metadata = {
  title: "Management | Elite Pocket PT",
  robots: { index: false, follow: false },
};

// Existing pages and endpoints retain their own administrator checks.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <ManagementShell>{children}</ManagementShell>;
}
