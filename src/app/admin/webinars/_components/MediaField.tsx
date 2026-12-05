"use client";

import { useId, useState } from "react";
import { safeMediaUrl } from "../../../../lib/webinarEditorModel";
import PreviewMedia from "./PreviewMedia";
import styles from "./WebinarEditor.module.css";

export default function MediaField({ label, value, localFile, video = false, onChange }: { label: string; value: string; localFile?: string; video?: boolean; onChange: (url: string, file?: string) => void }) {
  const id = useId();
  const [error, setError] = useState("");
  return <div className={styles.mediaField}>
    <label htmlFor={id}>{label} URL</label><input id={id} type="url" value={value.startsWith("blob:") ? "" : value} placeholder={video ? "https://…/video.mp4" : "https://…/cover.jpg"} onChange={(e) => { setError(""); onChange(e.target.value); }} aria-describedby={`${id}-help`} />
    {value && !safeMediaUrl(value) && <p className={styles.error}>Use an HTTPS media file URL or a local image/video path. API and tracking URLs are not supported.</p>}
    <div className={styles.mediaSample}><PreviewMedia key={value} url={value} title={label} video={video} /></div>
    <label className={styles.fileButton}>Choose local {video ? "video" : "image"}<input type="file" accept={video ? "video/mp4,video/webm,video/quicktime" : "image/png,image/jpeg,image/webp,image/avif,image/gif"} onChange={(e) => {
      const file = e.target.files?.[0]; if (!file) return;
      const allowed = video ? ["video/mp4", "video/webm", "video/quicktime"] : ["image/png", "image/jpeg", "image/webp", "image/avif", "image/gif"];
      if (!allowed.includes(file.type) || file.size > (video ? 250 : 10) * 1024 * 1024) { setError(`Choose a supported ${video ? "video under 250 MB" : "image under 10 MB"}.`); return; }
      setError(""); onChange(URL.createObjectURL(file), file.name); e.target.value = "";
    }} /></label>
    {(value || localFile) && <button type="button" className={styles.subtle} onClick={() => onChange("")}>Remove {label.toLowerCase()}</button>}
    <p id={`${id}-help`} className={styles.help}>Local files are preview-only and must be reattached after a reload. Uploads await backend integration.</p>
    {localFile && <p className={styles.help}>{value ? "Local file:" : "Reattach local file:"} {localFile}</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
  </div>;
}
