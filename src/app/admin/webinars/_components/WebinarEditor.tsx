"use client";

import Link from "next/link";
import { useState } from "react";
import { blockKinds, duplicateSection, localId, moveItem, newBlock, newQuestion, newSection, publicationIssues, type EditorSection, type Publication } from "../../../../lib/webinarEditorModel";
import ManagementState from "../../_components/ManagementState";
import { useWebinarDocument } from "./useWebinarDocument";
import MediaField from "./MediaField";
import dynamic from "next/dynamic";
import styles from "./WebinarEditor.module.css";

const WebinarPreview = dynamic(() => import("./WebinarPreview"), { loading: () => <p role="status">Preparing preview…</p> });

const tabs = ["Details", "Content", "Quizzes", "Publishing", "Insights"] as const;
const labels = { text: "Text", image: "Image", infographic: "Infographic", video: "Video", dropdown: "Dropdown" };
const states: { id: Publication; title: string; body: string }[] = [
  { id: "draft", title: "Draft", body: "Prepare privately before release." },
  { id: "coming-soon", title: "Coming soon", body: "Plan an announcement before content opens." },
  { id: "scheduled", title: "Scheduled", body: "Choose a future release date and time." },
  { id: "published", title: "Published", body: "Plan to make the complete webinar available." },
];
function localDate(iso: string) { const d = new Date(iso); return Number.isFinite(d.getTime()) ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ""; }

export default function WebinarEditor({ id }: { id: string }) {
  const editor = useWebinarDocument(id);
  const [showRecovery, setShowRecovery] = useState(false);
  const { snapshot, change, ui } = editor;
  if (editor.access.status !== "authorized") return <ManagementState error={editor.access.error} onRetry={editor.access.retry} />;
  if (editor.error || !snapshot) return <ManagementState error={editor.error} onRetry={editor.retry} />;
  const doc = snapshot.document;
  const selected = doc.sections.find((s) => s.id === snapshot.sectionId) || doc.sections[0];
  const issues = publicationIssues(doc);
  const tab = tabs.includes(snapshot.tab as typeof tabs[number]) ? snapshot.tab : "Details";
  function updateSection(edit: (section: EditorSection) => EditorSection) {
    if (!selected) return;
    change((d) => ({ ...d, sections: d.sections.map((s) => s.id === selected.id ? edit(s) : s) }));
  }
  function exportDraft() {
    const data = JSON.stringify(doc, (_key, value) => typeof value === "string" && value.startsWith("blob:") ? "" : value, 2);
    const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = `webinar-${doc.id}.json`; a.click(); URL.revokeObjectURL(url);
  }
  function addSection() { const section = newSection(); change((d) => ({ ...d, sections: [...d.sections, section] })); ui({ sectionId: section.id }); }

  return <main className={styles.editor} data-webinar-editor>
    <div className={styles.editorInner}>
      <div className={styles.breadcrumb}><Link href="/admin/webinars">Webinars</Link><span>/</span><span>{doc.protected ? "Protected webinar" : doc.sourceId ? "Local working copy" : "New local draft"}</span></div>
      <header className={styles.editorHeading}><div><p className={styles.eyebrow}>{snapshot.preview ? "Preview your experience" : "Webinar studio"}</p><h1>{snapshot.preview ? "Webinar preview" : doc.title || "Create your next webinar"}</h1><p>{snapshot.preview ? "Explore every section. Registration, emails and progress saving are disabled." : "Shape the lesson. Build the experience."}</p></div>
        <div className={styles.actions}><button className={styles.secondary} type="button" onClick={exportDraft}>Export draft</button><button className={styles.primary} type="button" onClick={() => ui({ preview: !snapshot.preview })}>{snapshot.preview ? "Back to editor" : "Preview webinar"}</button></div>
      </header>
      <div className={styles.draftBar}><span className={styles.draftBadge}>{doc.protected ? "Protected source" : "Browser draft"}</span><span role="status">{snapshot.storageError ? "Recovery needs attention" : doc.protected ? "Original content and IDs are protected" : snapshot.recovered ? "Recovered your browser draft" : snapshot.savedAt ? "Changes saved on this browser" : "Your changes will stay on this browser"}</span><span className={styles.localOnly}>Not saved to server</span></div>
      {snapshot.storageError && <p className={styles.warning} role="alert">{snapshot.storageError}</p>}
      {doc.protected && <p className={styles.notice}>The Post-Workout Nutrition Blueprint uses specialised lessons and media. Editing and duplication are protected in this phase. Preview retains its calculator, protein lesson and app section.</p>}
      {editor.alternatives.length > 0 && !doc.protected && <div className={styles.recovery}><button className={styles.subtle} type="button" onClick={() => setShowRecovery(!showRecovery)} aria-expanded={showRecovery}>Review browser recovery copies ({editor.alternatives.length})</button>{showRecovery && <div><p>Other copies never overwrite this editor. Opening one is an explicit choice.</p>{editor.alternatives.map((r) => <button className={styles.secondary} key={r.branch} type="button" onClick={() => { editor.restore(r); setShowRecovery(false); }}>{r.document.title || "Untitled webinar"} · {new Date(r.updated).toLocaleString()}</button>)}</div>}</div>}

      {snapshot.preview ? <section className={styles.previewArea} aria-label="Webinar preview">
        <div className={styles.previewTools}><div className={styles.segmented} aria-label="Preview viewport"><button type="button" aria-pressed={snapshot.viewport === "desktop"} onClick={() => ui({ viewport: "desktop" })}>Desktop</button><button type="button" aria-pressed={snapshot.viewport === "mobile"} onClick={() => ui({ viewport: "mobile" })}>Mobile</button></div><span>All sections open · preview only</span></div>
        <div className={styles.previewFrame} data-viewport={snapshot.viewport}><WebinarPreview document={doc} /></div>
      </section> : <>
        <div role="tablist" aria-label="Webinar editor" className={styles.tabs}>{tabs.map((name, index) => <button type="button" key={name} role="tab" id={`tab-${name}`} aria-selected={tab === name} tabIndex={tab === name ? 0 : -1} aria-controls="editor-panel" onClick={() => ui({ tab: name })} onKeyDown={(event) => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault(); const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
          ui({ tab: tabs[next] }); document.getElementById(`tab-${tabs[next]}`)?.focus();
        }}>{name}</button>)}</div>
        <section id="editor-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className={styles.tabPanel}>
          {tab === "Details" && <fieldset disabled={doc.protected} className={styles.detailsGrid}><div className={styles.panel}><div className={styles.panelTitle}><h2>The essentials</h2><p>Introduce the webinar and set the learning expectations.</p></div>
            <label>Webinar title<input value={doc.title} maxLength={200} placeholder="Give your webinar a clear, compelling title" onChange={(e) => change((d) => ({ ...d, title: e.target.value }))} /></label>
            <label>Short description<textarea rows={3} maxLength={600} value={doc.shortDescription} placeholder="A concise introduction for the catalogue" onChange={(e) => change((d) => ({ ...d, shortDescription: e.target.value }))} /></label>
            <label>Full description<textarea rows={7} maxLength={30000} value={doc.fullDescription} placeholder="What will your audience learn?" onChange={(e) => change((d) => ({ ...d, fullDescription: e.target.value }))} /></label>
            <div className={styles.fieldRow}><label>Duration (minutes)<input type="number" min="1" max="1440" step="1" value={doc.duration} placeholder="30" onChange={(e) => change((d) => ({ ...d, duration: e.target.value }))} /></label><label>Access tier<select aria-label="Access tier" value={doc.access} onChange={(e) => change((d) => ({ ...d, access: e.target.value }))}>{!["free", "vip"].includes(doc.access) && <option value={doc.access}>{doc.access || "Choose access"}</option>}<option value="free">Free</option><option value="vip">VIP</option></select></label></div>
            <p className={styles.help}>Access changes apply to this local draft only. Existing registration and subscriber access stay unchanged.</p>
            {doc.sourceId && <p className={styles.sourceId}>Source ID: {doc.sourceId}<br />Public slug: {doc.slug}</p>}
          </div><aside className={styles.panel}><div className={styles.panelTitle}><h2>Cover image</h2><p>Set the first impression.</p></div><MediaField label="Cover image" value={doc.cover} localFile={doc.localCover} onChange={(cover, localCover) => change((d) => ({ ...d, cover, localCover }))} /><p className={styles.help}>Recommended: a landscape image in a 16:9 ratio.</p></aside></fieldset>}

          {(tab === "Content" || tab === "Quizzes") && <div className={styles.contentGrid}>
            <aside className={styles.outline}><div className={styles.outlineHeading}><h2>Sections</h2><span>{doc.sections.length}</span></div><nav aria-label="Webinar sections">{doc.sections.map((section, index) => <div className={styles.outlineRow} key={section.id} data-active={selected?.id === section.id || undefined}><button type="button" onClick={() => ui({ sectionId: section.id })} aria-current={selected?.id === section.id ? "true" : undefined}><span className={styles.sectionNumber}>{String(index + 1).padStart(2, "0")}</span><span>{section.title || "Untitled section"}<small>{section.blocks.length} blocks · {section.questions.length} questions</small></span></button><div className={styles.orderButtons}><button type="button" aria-label={`Move section ${index + 1} up`} disabled={doc.protected || index === 0} onClick={() => change((d) => ({ ...d, sections: moveItem(d.sections, index, -1) }))}>Move up</button><button type="button" aria-label={`Move section ${index + 1} down`} disabled={doc.protected || index === doc.sections.length - 1} onClick={() => change((d) => ({ ...d, sections: moveItem(d.sections, index, 1) }))}>Move down</button></div></div>)}</nav>
              <button type="button" className={styles.outlineAdd} disabled={doc.protected} onClick={addSection}>+ Add section</button>
            </aside>
            {!selected ? <div className={`${styles.panel} ${styles.empty}`}><span className={styles.emptyGlyph}>＋</span><h2>Build your first lesson</h2><p>Start with a section, then add teaching content and questions.</p><button type="button" className={styles.primary} onClick={addSection} disabled={doc.protected}>Add first section</button></div> : <fieldset disabled={doc.protected} className={styles.sectionEditor}>
              <div className={styles.panel}><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>{tab === "Content" ? "Lesson content" : "Knowledge checks"}</p><h2>{selected.title || "Untitled section"}</h2></div><div className={styles.actions}><button type="button" className={styles.subtle} onClick={() => { const copy = duplicateSection(selected); change((d) => { const sections = [...d.sections]; sections.splice(sections.findIndex((s) => s.id === selected.id) + 1, 0, copy); return { ...d, sections }; }); ui({ sectionId: copy.id }); }}>Duplicate section</button><button type="button" className={styles.danger} onClick={() => { if (window.confirm("Remove this section and its blocks and questions from this local draft?")) change((d) => ({ ...d, sections: d.sections.filter((s) => s.id !== selected.id) })); }}>Remove section</button></div></div>
                {tab === "Content" && <><label>Section title<input value={selected.title} maxLength={200} onChange={(e) => updateSection((s) => ({ ...s, title: e.target.value }))} /></label><label>Section description<textarea rows={3} value={selected.description} onChange={(e) => updateSection((s) => ({ ...s, description: e.target.value }))} /></label></>}
                {tab === "Quizzes" && <p className={styles.help}>Create single-choice questions or preserve existing written reflections. Quiz results in preview are never recorded.</p>}
              </div>
              {tab === "Content" && <>
                <div className={styles.blockPalette}><h3>Add content</h3><div>{blockKinds.map((kind) => <button type="button" key={kind} onClick={() => updateSection((s) => ({ ...s, blocks: [...s.blocks, newBlock(kind)] }))}><span aria-hidden="true">{({ text: "T", image: "▧", infographic: "▥", video: "▷", dropdown: "≡" })[kind]}</span>{labels[kind]}</button>)}</div></div>
                {!selected.blocks.length && <div className={`${styles.panel} ${styles.empty}`}><h3>A clear space for your ideas</h3><p>Add text, media or a dropdown to shape this lesson.</p></div>}
                {selected.blocks.map((block, index) => <details className={styles.blockCard} key={block.id} open={index === 0}><summary><span className={styles.blockType}>{block.kind === "unsupported" ? "Specialised" : labels[block.kind]}</span><span>{block.title || `Untitled ${block.kind} block`}</span></summary><div className={styles.blockBody}>
                  <div className={styles.itemTools}><span>Block {index + 1}</span><button type="button" disabled={index === 0} onClick={() => updateSection((s) => ({ ...s, blocks: moveItem(s.blocks, index, -1) }))}>Move up</button><button type="button" disabled={index === selected.blocks.length - 1} onClick={() => updateSection((s) => ({ ...s, blocks: moveItem(s.blocks, index, 1) }))}>Move down</button><button type="button" className={styles.danger} onClick={() => { if (window.confirm("Remove this block from the local draft?")) updateSection((s) => ({ ...s, blocks: s.blocks.filter((b) => b.id !== block.id) })); }}>Remove block</button></div>
                  <label>Block title<input value={block.title} onChange={(e) => updateSection((s) => ({ ...s, blocks: s.blocks.map((b) => b.id === block.id ? { ...b, title: e.target.value } : b) }))} /></label>
                  {block.kind === "unsupported" && <p className={styles.notice}>This specialised block is preserved as received. Its type cannot be changed in this editor.</p>}
                  {["image", "infographic", "video"].includes(block.kind) && <MediaField label={block.kind === "video" ? "Video" : "Image"} value={block.mediaUrl} localFile={block.localFile} video={block.kind === "video"} onChange={(mediaUrl, localFile) => updateSection((s) => ({ ...s, blocks: s.blocks.map((b) => b.id === block.id ? { ...b, mediaUrl, localFile } : b) }))} />}
                  <label>{block.kind === "text" ? "Educational text" : "Supporting text"}<textarea aria-label={block.kind === "text" ? "Educational text" : "Supporting text"} rows={block.kind === "text" ? 8 : 4} value={block.body} onChange={(e) => updateSection((s) => ({ ...s, blocks: s.blocks.map((b) => b.id === block.id ? { ...b, body: e.target.value } : b) }))} /></label>
                  {block.kind === "dropdown" && <div className={styles.dropdownEditor}>{block.items.map((item, itemIndex) => <div key={item.id}><label>Dropdown {itemIndex + 1} title<input value={item.title} onChange={(e) => updateSection((s) => ({ ...s, blocks: s.blocks.map((b) => b.id === block.id ? { ...b, items: b.items.map((v) => v.id === item.id ? { ...v, title: e.target.value } : v) } : b) }))} /></label><label>Dropdown {itemIndex + 1} text<textarea rows={4} value={item.body} onChange={(e) => updateSection((s) => ({ ...s, blocks: s.blocks.map((b) => b.id === block.id ? { ...b, items: b.items.map((v) => v.id === item.id ? { ...v, body: e.target.value } : v) } : b) }))} /></label><button type="button" className={styles.danger} onClick={() => updateSection((s) => ({ ...s, blocks: s.blocks.map((b) => b.id === block.id ? { ...b, items: b.items.filter((v) => v.id !== item.id) } : b) }))}>Remove dropdown item</button></div>)}<button type="button" className={styles.secondary} onClick={() => updateSection((s) => ({ ...s, blocks: s.blocks.map((b) => b.id === block.id ? { ...b, items: [...b.items, { id: localId(), title: "", body: "" }] } : b) }))}>Add dropdown item</button></div>}
                </div></details>)}
              </>}
              {tab === "Quizzes" && <>
                {selected.questions.map((question, index) => <article className={styles.panel} key={question.id}><div className={styles.itemTools}><h3>Question {index + 1}</h3><button type="button" disabled={index === 0} onClick={() => updateSection((s) => ({ ...s, questions: moveItem(s.questions, index, -1) }))}>Move up</button><button type="button" disabled={index === selected.questions.length - 1} onClick={() => updateSection((s) => ({ ...s, questions: moveItem(s.questions, index, 1) }))}>Move down</button><button type="button" className={styles.danger} onClick={() => { if (window.confirm("Remove this question from the local draft?")) updateSection((s) => ({ ...s, questions: s.questions.filter((q) => q.id !== question.id) })); }}>Remove question</button></div>
                  <label>Question {index + 1} text<textarea rows={3} value={question.text} onChange={(e) => updateSection((s) => ({ ...s, questions: s.questions.map((q) => q.id === question.id ? { ...q, text: e.target.value } : q) }))} /></label>
                  {question.options.length === 0 && <p className={styles.notice}>Written reflection. This question is not automatically graded.</p>}
                  {question.options.map((option, optionIndex) => <div className={styles.optionRow} key={optionIndex}><label>Option {optionIndex + 1}<input value={option} aria-label={`Question ${index + 1} option ${optionIndex + 1}`} onChange={(e) => updateSection((s) => ({ ...s, questions: s.questions.map((q) => q.id === question.id ? { ...q, options: q.options.map((v, i) => i === optionIndex ? e.target.value : v), answer: q.answer === option && option ? e.target.value : q.answer } : q) }))} /></label><button type="button" className={styles.danger} disabled={question.options.length <= 2} aria-label={`Remove question ${index + 1} option ${optionIndex + 1}`} onClick={() => updateSection((s) => ({ ...s, questions: s.questions.map((q) => q.id === question.id ? { ...q, options: q.options.filter((_, i) => i !== optionIndex), answer: q.answer === option ? "" : q.answer } : q) }))}>Remove</button></div>)}
                  <button type="button" className={styles.secondary} disabled={question.options.length >= 8} onClick={() => updateSection((s) => ({ ...s, questions: s.questions.map((q) => q.id === question.id ? { ...q, options: q.options.length ? [...q.options, ""] : ["", ""] } : q) }))}>{question.options.length ? "Add answer option" : "Use multiple choice"}</button>
                  {question.options.length > 0 && <label>Correct answer<select aria-label={`Question ${index + 1} correct answer`} value={question.answer ? question.options.indexOf(question.answer) : ""} onChange={(e) => updateSection((s) => ({ ...s, questions: s.questions.map((q) => q.id === question.id ? { ...q, answer: q.options[Number(e.target.value)] || "" } : q) }))}><option value="" disabled>Select the correct answer</option>{question.options.map((option, i) => <option key={i} value={i} disabled={!option.trim()}>{option || `Option ${i + 1} is empty`}</option>)}</select></label>}
                  <label>Answer explanation<textarea rows={3} value={question.explanation} onChange={(e) => updateSection((s) => ({ ...s, questions: s.questions.map((q) => q.id === question.id ? { ...q, explanation: e.target.value } : q) }))} /></label><p className={styles.help}>Explanation persistence awaits a verified backend field.</p>
                </article>)}
                {!selected.questions.length && <div className={`${styles.panel} ${styles.empty}`}><h3>Turn learning into understanding</h3><p>Add a question to help your audience apply this lesson.</p></div>}
                <button type="button" className={styles.primary} onClick={() => updateSection((s) => ({ ...s, questions: [...s.questions, newQuestion()] }))}>+ Add question</button>
              </>}
            </fieldset>}
          </div>}

          {tab === "Publishing" && <div className={styles.detailsGrid}><div className={styles.panel}><div className={styles.panelTitle}><h2>Plan the release</h2><p>Choose an intended state for this browser draft.</p></div><fieldset disabled={doc.protected} className={styles.stateChoices}><legend>Intended publication state</legend>{states.map((s) => <label key={s.id} data-selected={doc.publication === s.id || undefined}><input type="radio" name="publication" value={s.id} checked={doc.publication === s.id} onChange={() => change((d) => ({ ...d, publication: s.id }))} /><span><strong>{s.title}</strong><small>{s.body}</small></span></label>)}</fieldset>
            {doc.publication === "scheduled" && <label>Scheduled release<input type="datetime-local" disabled={doc.protected} value={localDate(doc.scheduledAt)} onChange={(e) => change((d) => ({ ...d, scheduledAt: e.target.value ? new Date(e.target.value).toISOString() : "" }))} /><span className={styles.help}>Time zone: {Intl.DateTimeFormat().resolvedOptions().timeZone}. Stored locally as UTC.</span></label>}
            <p className={styles.notice} id="publishing-unavailable">Publication is unavailable. State changes here are planning only; no webinar is created, scheduled, published or unpublished. Server persistence and release enforcement await backend integration.</p><button type="button" className={styles.primary} disabled aria-describedby="publishing-unavailable">Publish webinar</button>
          </div><aside className={styles.panel}><div className={styles.panelTitle}><h2>Draft review</h2><p>Editorial checks for the local working copy.</p></div>{issues.length ? <ul className={styles.checks}>{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul> : <p className={styles.notice}>The basic editorial checks are complete. This does not verify backend readiness or publish the webinar.</p>}<p className={styles.help}>Live content remains unchanged. Free registration, protected media and scheduled access require verified backend contracts.</p></aside></div>}
          {tab === "Insights" && <div><div className={styles.panelTitle}><h2>Understand the learning journey</h2><p>Verified reporting will appear here when the backend contracts are connected.</p></div><div className={styles.metrics}>{[{ title: "Registrations", body: "A webinar-specific registration report is not connected. Newsletter contacts are not treated as registrations." }, { title: "Completions", body: "A verified completion report is not connected. Guest browser progress is not included in account statistics." }].map((metric) => <article className={styles.panel} key={metric.title}><p className={styles.eyebrow}>{metric.title}</p><p className={styles.metric} data-metric="unavailable">Unavailable</p><p className={styles.help}>{metric.body}</p></article>)}</div><p className={styles.notice}>No registration counts, completion rates or quiz statistics are fabricated. Preview activity never contributes to analytics.</p></div>}
        </section>
        <footer className={styles.editorFooter}><div><strong>Browser-only workspace</strong><p id="save-unavailable">Server saves, uploads and publication await backend integration. Export a draft for an additional backup.</p></div><button type="button" className={styles.primary} disabled aria-describedby="save-unavailable">Save to server</button></footer>
      </>}
    </div>
  </main>;
}
