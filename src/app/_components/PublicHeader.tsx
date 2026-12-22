"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { publicNavigation } from "../../lib/publicNavigation";
import styles from "./PublicHeader.module.css";

export default function PublicHeader({ tone = "light", active, home = false, systemAnchor }: {
  tone?: "light" | "dark"; active?: string; home?: boolean; systemAnchor?: string;
}) {
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const menuId = useId();
  const header = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const moreToggle = useRef<HTMLButtonElement>(null);
  const links = publicNavigation(home, systemAnchor);
  const close = () => { setOpen(false); setMore(false); };
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!header.current?.contains(event.target as Node)) close();
    };
    const desktop = window.matchMedia("(min-width: 1180px)");
    document.addEventListener("pointerdown", outside);
    desktop.addEventListener("change", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      desktop.removeEventListener("change", close);
    };
  }, []);
  useEffect(() => {
    // A pointer click in WebKit may leave focus on the document.
    if (!open && !more) return;
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (more) { setMore(false); moreToggle.current?.focus(); }
      else { setOpen(false); toggle.current?.focus(); }
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open, more]);

  function link(item: typeof links[number]) {
    const current = active === item.label || (active === "VIP Webinars" && item.key === "webinars");
    return <Link key={item.key} href={item.href} className={item.key === "ways" ? styles.cta : undefined}
      aria-current={current ? "page" : undefined} onClick={close}>{item.label}</Link>;
  }
  return <header ref={header} className={styles.header + (tone === "dark" ? " " + styles.dark : "")} data-public-header
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close(); }}>
    <div className={styles.inner}>
      <Link href="/" className={styles.brand} onClick={close}>Elite Pocket PT</Link>
      <button ref={toggle} type="button" className={styles.toggle} aria-expanded={open} aria-controls={menuId}
        onClick={() => open ? close() : setOpen(true)}>{open ? "Close" : "Menu"}<span aria-hidden="true">{open ? "×" : "☰"}</span></button>
      <nav id={menuId} aria-label="Main navigation" className={styles.navigation + (open ? " " + styles.open : "")}>
        {links.filter(item => !item.more && item.key !== "login").map(link)}
        <div className={styles.more}>
          <button type="button" ref={moreToggle} aria-controls={menuId + "-more"} aria-expanded={more}
            onClick={() => setMore(value => !value)}>More <span aria-hidden="true">{more ? "−" : "+"}</span></button>
          <div hidden={!more} className={styles.submenu} id={menuId + "-more"}>{links.filter(item => item.more).map(link)}</div>
        </div>
        {links.filter(item => item.key === "login").map(link)}
      </nav>
    </div>
  </header>;
}
