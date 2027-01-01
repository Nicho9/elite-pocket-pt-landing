import Image from "next/image";
import s from "./app.module.css";

const glyphs = {
  person: 0xf0071,
  bar_chart: 0xf5a9,
  monitor_weight: 0xf1e2,
  straighten: 0xf01e3,
  track_changes: 0xf0248,
  calendar_today: 0xef11,
  fitness_center: 0xf767,
  restaurant_menu: 0xf0107,
  mic_none: 0xf8bb,
  camera_alt: 0xef1e,
  photo_camera_back: 0xf299,
  edit_note: 0xf030f,
  search: 0xf013d,
  photo_library: 0xf29d,
  add: 0xf537,
  add_circle_outline: 0xf52c,
  delete_outline: 0xf696,
  edit: 0xf00d,
  expand_more: 0xf720,
  expand_less: 0xf71f,
  check: 0xf636,
  bolt: 0xf5ca,
  stop: 0xf01dc,
  close: 0xf647,
  access_time: 0xf51a,
  info_outline: 0xf815,
  remove: 0xf00f1,
  male: 0xf89d,
  female: 0xf73d,
  directions_walk: 0xf6bd,
  directions_run: 0xf6b8,
  sports_gymnastics: 0xf06d0,
  lock_outline: 0xf888,
  chevron_right: 0xf63b,
  arrow_back: 0xf572,
  arrow_forward: 0xf57a,
  local_fire_department: 0xf86b,
};

export type Glyph = keyof typeof glyphs;
export function Icon({ name }: { name: Glyph }) {
  return <span className={s.icon} aria-hidden="true">{String.fromCodePoint(glyphs[name])}</span>;
}

export function Masthead({ back, exit }: { back?: () => void; exit?: () => void }) {
  return <header className={s.brand}>
    {back && <button type="button" aria-label="Back" onClick={back}><Icon name="arrow_back" /></button>}
    <Image src="/assessment/ep_header_logo.png" alt="Elite Pocket PT" width={188} height={125} priority />
    {exit && <button type="button" className={s.exit} onClick={exit}>Exit Diary</button>}
  </header>;
}
