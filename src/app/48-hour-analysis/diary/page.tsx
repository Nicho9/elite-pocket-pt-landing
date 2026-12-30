import CommercialPage from "../../_components/CommercialPage";
import Diary from "./Diary";
import s from "./app.module.css";
export const metadata = {
  title: "My private diary | Elite Pocket PT",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default function DiaryPage() {
  return (
    <main className={s.app}>
      <CommercialPage><Diary /></CommercialPage>
    </main>
  );
}
