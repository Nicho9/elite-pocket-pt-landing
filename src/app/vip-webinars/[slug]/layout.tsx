import CommercialPage from "../../_components/CommercialPage";

export default async function Layout({ children, params }: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  return (await params).slug === "post-workout-nutrition"
    ? <CommercialPage>{children}</CommercialPage>
    : children;
}
