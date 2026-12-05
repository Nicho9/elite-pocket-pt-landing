# Newsletter queue and worker reliability — separate development backlog

Status: investigation complete; implementation deferred. Not part of the editor reliability release.

## Evidence from the 3 December 2026 read-only audit

- The deployed `process-pending-emails` Edge Function, version 68, is byte-identical to the backend repository's function source. It selects any pending `email_log` row, without checking the campaign status or whether preparation is complete. Its processing update filters by row ID only, so concurrent workers can both deliver the same row. Isolated executions reproduced both partial preparation delivery and two provider calls for one row; every provider call was mocked.
- Production queue creation inserts recipient batches and updates the campaign in separate requests. It does not atomically exclude competing editors/queue requests or make the operation resumable after interruption.
- The existing senders lack provider idempotency keys and processing leases. An interrupted send or ambiguous provider acknowledgement has no safe automatic recovery protocol. Production has no campaign/revision/recipient uniqueness constraint.
- The manual sender ignores some row-update and count-query failures. A failed acknowledgement can strand processing rows, and failed count queries can be interpreted as zero when determining completion.
- Supabase cron job 3 (`process-pending-emails-every-5-min`) is active but its request has no authorization header. Corresponding HTTP responses were 401. SQL cron success only means the HTTP request was submitted. The worker requires gateway JWT verification, but its handler does not perform an independent administrator/worker authorization check.
- There were 41 queued campaigns and no queued campaigns with null `scheduled_date` at the audit snapshot. That observation is not a permanent compatibility guarantee.

## Rejected prototype — do not reintroduce

The earlier editor task proposed using null `scheduled_date` as a queue-preparation marker. Only the manual sender respected it; the Edge worker did not. Finalization also compared an application timestamp with `updated_date`, which the enabled database trigger replaces with database `now()`. Isolated execution reproduced a 503 and a stranded queued campaign after a successful recipient insert. These prototype API changes have been removed from the editor release.

## Follow-up acceptance criteria

1. Define one explicit preparation/delivery contract used by every sender, including retained deployment endpoints. Specify compatibility for legacy queued records without overloading scheduling semantics.
2. Make revision claiming and recipient preparation atomic, or implement a durable, idempotent, resumable preparation operation. Use server-confirmed revisions and account for the existing update trigger.
3. Enforce unique delivery identities and atomic pending-to-processing claims. Specify lease expiry, provider idempotency and reconciliation of ambiguous acknowledgements without blindly retrying delivery.
4. Require the approved saved revision and audience/recipient review at the server boundary. The editor's read-only preflight cannot remove the existing race between the final check and the legacy queue request.
5. Reconcile interruption and completion states, handle every database error, and add operational visibility and a reviewed recovery procedure.
6. Audit worker authorization and repair scheduling only after the worker contract is safe. Test every consumer with concurrent workers, partial batches, process termination, lost responses and legacy records in isolated infrastructure.

Any schema change, worker deployment, schedule change or production reconciliation requires its own reviewed release. No such action is authorized or performed by the editor reliability release. Subscriber delivery remains an explicit user action in the editor; existing production worker/scheduler behavior is unchanged.
