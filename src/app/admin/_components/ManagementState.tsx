import styles from "./Management.module.css";

export default function ManagementState({ error, onRetry }: { error?: string; onRetry?: () => void }) {
  return (
    <div className={styles.state} role={error ? "alert" : "status"}>
      {!error && <span className={styles.loader} aria-hidden="true" />}
      <p>{error || "Checking administrator access…"}</p>
      {error && onRetry && <button type="button" className={styles.button} onClick={onRetry}>Try again</button>}
    </div>
  );
}
