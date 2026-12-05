# Newsletter workflow repair — 4 December 2026

Local implementation and deployment candidate only. Deployment requires lead developer approval. No production database writes, migration, customer registration, email, queue, worker or cron operation was performed.

## Behavior

- Every New Campaign link creates a fresh UUID route and mounted composition, with an empty subject and body. Legacy browser recovery and sent campaigns cannot become its initial state.
- Editors own their session for the lifetime of the mount. Opening a database draft starts from the selected row, while same-session auth/focus events preserve the editing buffers and DOM. Opening a different draft creates a separate session.
- Manual save and autosave retain the existing serialized POST/PATCH coordinator, frozen first-create payload, idempotent UUID and optimistic database revision checks. Browser storage failure no longer blocks database creation. Only matching database confirmation marks the content saved.
- After the first save, the URL remembers the confirmed draft ID without changing the pathname or remounting the shared administrator guard. Reloading follows that ID to the database draft. No editor navigation or body replacement occurs during saving.
- Saved Drafts queries only `status = 'draft'`. The existing analytics/history view explicitly requests `scope=history`; exact historical detail and delivery management remain accessible. Historical rows are not rewritten.
- Test email uses the existing save-before-send path and confirmed database revision. Successful and failed tests retain the editable draft. Queue endpoints, worker logic, cron jobs, provider integration and authentication rules are unchanged.
- Recovery runs in the background. Unsaved copies are offered separately and applied only by an explicit choice. Copies cannot replace an opened draft's identity or revision, nor attach a new composition to a sent/queued campaign. Existing recovery data is retained, including acknowledged, corrupt and legacy copies; automatic pruning was removed.

## Validation

Validation evidence is recorded in the release manifest and local logs. The focused browser regression exercises the complete operator journey plus blank repeated New actions, independent campaigns, exact database selection despite a newer browser copy, tab/focus/auth stability, cursor/scroll, image placement, formatting, undo/redo, save failures, quota failures, lost acknowledgements, concurrent editors and historical campaign protection.

`scripts/test-newsletter-workflow.py` builds an isolated source candidate with synthetic configuration, starts disposable PostgreSQL, and runs the Chromium editor/authentication suites and the connected database browser test. The connected test uses the actual Next.js draft/test-email handlers and Supabase/Resend SDKs. Auth and PostgREST transport are localhost fixtures backed by PostgreSQL; Resend is a localhost mock. The table fixture mirrors the API contract and uses a real timestamp trigger. It is not a production migration or verification of live production credentials/policies. Provider delivery beyond the mocked boundary is not claimed.

Run the gate against an isolated source directory, never the dirty working tree or a directory containing `.env` files:

```sh
python3 scripts/test-newsletter-workflow.py /path/to/isolated/candidate
```

`--reuse-build` is allowed only when the runner's recorded application/configuration hash still matches the validated production build.

## Release boundary

The baseline was retrieved read-only from the current `www.elitepocketpt.com` deployment, `dpl_4PvKDBnTEnBucuN75WTcg3ai3AfG`. Every retrieved source file was verified against the deployment's SHA-1 identifier; the baseline manifest also records SHA-256 hashes. The candidate overlays only the files in the release allowlist. All pre-existing edited newsletter files matched this deployed baseline before this task. Unrelated local consultation, webinar, app, subscription and public-site work is excluded.

The deployment candidate is source-only. Rebuild it with the approved deployment environment after lead developer approval; do not deploy the synthetic validation `.next` output. No SQL migration is required. Check that the production deployment still matches the recorded baseline immediately before release; rebase and revalidate if another release has intervened.

The broad local unit run found nine post-workout media-test failures. The same nine failures reproduce against untouched production source; they are outside this newsletter change. They must remain visible in release review rather than being represented as passing checks.
