"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { publicNavigation } from "../../lib/publicNavigation";
import styles from "./PublicHeader.module.css";

export default function PublicHeader({ tone = "light", active, home = false, systemAnchor }: {
  tone?: "light" | "dark"; active?: string; home?: boolean; systemAnchor?: string;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  return <header className={`${styles.header} ${tone === "dark" ? styles.dark : ""}`} data-public-header
    onKeyDown={event => { if (event.key === "Escape" && open) { setOpen(false); toggle.current?.focus(); } }}>
    <div className={styles.inner}>
      <Link href="/" className={styles.brand} onClick={() => setOpen(false)}>Elite Pocket PT</Link>
      <button ref={toggle} type="button" className={styles.toggle} aria-expanded={open} aria-controls={menuId}
        onClick={() => setOpen(!open)}>{open ? "Close" : "Menu"}<span aria-hidden="true">{open ? "×" : "☰"}</span></button>
      <nav id={menuId} aria-label="Main navigation" className={`${styles.navigation} ${open ? styles.open : ""}`}>
        {publicNavigation(home, systemAnchor).map(item => <Link key={item.label} href={item.href}
          className={item.label === "Get Started" ? styles.cta : undefined}
          aria-current={active === item.label ? "page" : undefined}
          onClick={() => setOpen(false)}>{item.label}</Link>)}
      </nav>
    </div>
  </header>;
}
