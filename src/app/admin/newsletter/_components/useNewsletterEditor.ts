"use client";
import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type MouseEvent, type DragEvent } from "react";
import type { NewsletterDraftSession } from "../../../../lib/newsletterDraftStore";
import { buildResponsiveImageHtml, buildVideoLinkHtml, normalizeNewsletterBodyHtml, sanitizeNewsletterHtml } from "../../../../lib/newsletterHtml";

/** The DOM owns the editing buffer and native undo stack. React only initializes
 * it on mount or when the administrator explicitly chooses a recovery version. */
export function useNewsletterEditor(session: NewsletterDraftSession | null, bodyVersion = 0, locked = false) {
  const node = useRef<HTMLDivElement | null>(null);
  const range = useRef<Range | null>(null);
  const [editorMessage, setEditorMessage] = useState("");
  const editorRef = useCallback((element: HTMLDivElement | null) => {
    node.current = element;
    range.current = null;
    if (element) element.innerHTML = normalizeNewsletterBodyHtml(session?.getSnapshot().record.fields.body || "");
  }, [session]);
  useEffect(() => {
    // bodyVersion changes only on server initialization or explicit recovery.
    if (node.current) {
      const html = normalizeNewsletterBodyHtml(session?.getSnapshot().record.fields.body || "");
      if (normalizeNewsletterBodyHtml(node.current.innerHTML) !== html) {
        range.current = null;
        node.current.innerHTML = html;
      }
    }
  }, [session, bodyVersion]);
  const capture = useCallback(() => {
    const selection = window.getSelection();
    if (selection?.rangeCount && node.current?.contains(selection.anchorNode) && node.current.contains(selection.focusNode)) range.current = selection.getRangeAt(0).cloneRange();
  }, []);
  useEffect(() => {
    document.addEventListener("selectionchange", capture);
    return () => document.removeEventListener("selectionchange", capture);
  }, [capture]);
  function restore() {
    const editor = node.current, saved = range.current;
    if (locked) return false;
    if (!editor || !saved || !editor.contains(saved.startContainer) || !editor.contains(saved.endContainer)) {
      setEditorMessage("Choose an insertion point or select text in the email body, then try again.");
      return false;
    }
    editor.focus({ preventScroll: true });
    const selection = window.getSelection();
    selection?.removeAllRanges(); selection?.addRange(saved);
    setEditorMessage("");
    return true;
  }
  function syncEditorBody() {
    if (node.current && !locked) session?.setField("body", sanitizeNewsletterHtml(node.current.innerHTML));
    capture();
  }
  function runEditorCommand(command: string, value?: string) {
    if (!restore()) return;
    document.execCommand(command, false, value);
    syncEditorBody();
  }
  function protectToolbar(event: MouseEvent) { capture(); event.preventDefault(); }
  function insertHtml(html: string) { runEditorCommand("insertHTML", sanitizeNewsletterHtml(html)); }
  function createLink() {
    if (!restore()) return;
    const href = window.prompt("Enter link URL")?.trim();
    if (!href) return;
    if (!/^(https?:|mailto:)/i.test(href)) { setEditorMessage("Links must start with http://, https://, or mailto:"); return; }
    runEditorCommand("createLink", href);
  }
  function insertImage() {
    if (!restore()) return;
    const url = window.prompt("Image URL")?.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) { setEditorMessage("Image URLs must start with http:// or https://"); return; }
    const alt = window.prompt("Alt text for the image", "");
    if (alt === null) return;
    insertHtml(buildResponsiveImageHtml(url, alt.trim()));
  }
  function insertVideoLink() {
    if (!restore()) return;
    const url = window.prompt("Video URL")?.trim();
    if (!url) return;
    const thumbnail = window.prompt("Thumbnail image URL")?.trim();
    if (!thumbnail) return;
    if (!/^https?:\/\//i.test(url) || !/^https?:\/\//i.test(thumbnail)) { setEditorMessage("Video and thumbnail URLs must start with http:// or https://"); return; }
    const title = window.prompt("Video title", "Watch the video");
    if (title === null) return;
    insertHtml(buildVideoLinkHtml(url, thumbnail, title.trim()));
  }
  function applyFontSizeStyle(style: string) {
    if (!restore()) return;
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) { setEditorMessage("Select text to change its size."); return; }
    const holder = document.createElement("div");
    holder.append(selection.getRangeAt(0).cloneContents());
    insertHtml(`<span style="${style}">${holder.innerHTML}</span>`);
    // Keep the inserted text selected for consecutive size adjustments.
    const anchor = window.getSelection()?.anchorNode;
    const span = (anchor instanceof Element ? anchor : anchor?.parentElement)?.closest("span");
    if (span && node.current?.contains(span)) {
      const next = document.createRange(); next.selectNodeContents(span);
      selection.removeAllRanges(); selection.addRange(next); capture();
    }
  }
  function adjustSelectedFontSize(delta: number) {
    if (!restore()) return;
    const start = range.current?.startContainer;
    const element = start instanceof Element ? start : start?.parentElement;
    const current = parseFloat(element ? getComputedStyle(element).fontSize : "16") || 16;
    const size = Math.max(12, Math.min(34, current + delta));
    applyFontSizeStyle(`font-size:${size}px;line-height:${size <= 16 ? "1.7" : size <= 22 ? "1.55" : "1.3"};${size >= 20 ? `font-weight:${size >= 24 ? 800 : 700};` : ""}`);
  }
  function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    event.preventDefault(); capture();
    const html = event.clipboardData.getData("text/html");
    if (html) {
      const holder = document.createElement("template");
      holder.innerHTML = sanitizeNewsletterHtml(html);
      let unsupported = false;
      holder.content.querySelectorAll("img").forEach(img => {
        const src = img.getAttribute("src") || "";
        if (!/^https?:\/\//i.test(src)) { img.remove(); unsupported = true; }
        else img.outerHTML = buildResponsiveImageHtml(src, img.getAttribute("alt") || "");
      });
      insertHtml(holder.innerHTML);
      if (unsupported || (event.clipboardData.files.length && !holder.content.querySelector("img"))) setEditorMessage("This clipboard image has no hosted URL. Use Insert image with an http:// or https:// image URL.");
      return;
    }
    if (Array.from(event.clipboardData.items).some(item => item.type.startsWith("image/"))) {
      setEditorMessage("Clipboard image files need a hosted URL. Use Insert image with an http:// or https:// image URL."); return;
    }
    const text = event.clipboardData.getData("text/plain");
    if (/^https?:\/\/\S+\.(png|jpe?g|gif|webp)(\?\S*)?$/i.test(text.trim())) insertHtml(buildResponsiveImageHtml(text.trim(), ""));
    else runEditorCommand("insertText", text);
  }
  function onDrop(event: DragEvent<HTMLDivElement>) {
    if (event.dataTransfer.files.length) { event.preventDefault(); setEditorMessage("Image files need a hosted URL. Use Insert image with an http:// or https:// image URL."); }
  }
  return { editorRef, editorMessage, syncEditorBody, protectToolbar, onPaste, onDrop, runEditorCommand,
    applyParagraphFormat: (tag: string) => runEditorCommand("formatBlock", tag), applyFontSizeStyle, adjustSelectedFontSize, createLink, insertImage, insertVideoLink };
}
