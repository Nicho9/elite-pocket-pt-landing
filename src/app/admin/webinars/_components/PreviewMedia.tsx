"use client";

import { useState } from "react";
import { safeMediaUrl } from "../../../../lib/webinarEditorModel";
import styles from "./WebinarEditor.module.css";

export default function PreviewMedia({ url, title, video = false }: { url: string; title: string; video?: boolean }) {
  const [failed, setFailed] = useState(false);
  const safe = safeMediaUrl(url);
  if (!safe || failed) return <div className={styles.mediaPlaceholder}>{failed ? "Media could not be displayed" : "Media preview"}<span>{!safe ? "Add a media URL or choose a local file in the editor." : "Check the file or URL in the editor."}</span></div>;
  return video ? <video src={safe} controls preload="metadata" onError={() => setFailed(true)} aria-label={title || "Webinar video"} />
    // Editor URLs and object URLs cannot use the Next image optimiser.
    // eslint-disable-next-line @next/next/no-img-element
    : <img src={safe} alt={title || "Webinar image"} onError={() => setFailed(true)} loading="lazy" />;
}

