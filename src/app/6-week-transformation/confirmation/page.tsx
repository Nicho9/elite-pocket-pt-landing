import PaymentStatus from "./PaymentStatus";

export const metadata = {
  title: "Transformation payment | Elite Pocket PT",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <main className="mx-auto max-w-xl px-6 py-20 text-[#0B1930]">
    <PaymentStatus />
  </main>;
}
