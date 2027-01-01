"use client";

// Never store a bearer credential or an email in script-accessible storage.
type Binding = { key: CryptoKey; certificate: string };
const store = "authorisation";
const timeout = 2500;

function record(mode: "get" | "put" | "delete", value?: Binding): Promise<Binding | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("eppt-diary-device", 1);
    const timer = setTimeout(() => reject(Error("Browser storage unavailable")), timeout);
    open.onupgradeneeded = () => open.result.createObjectStore(store);
    open.onerror = () => { clearTimeout(timer); reject(open.error); };
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(store, mode === "get" ? "readonly" : "readwrite");
        const table = tx.objectStore(store);
        const op = mode === "get" ? table.get("current")
          : mode === "put" ? table.put(value, "current") : table.delete("current");
        tx.oncomplete = () => { clearTimeout(timer); resolve(mode === "get" ? op.result : undefined); };
        tx.onabort = () => { clearTimeout(timer); reject(tx.error); };
      } catch (error) {
        clearTimeout(timer);
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

function encode(data: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(data)))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function enrol() {
  try {
    const keys = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"],
    );
    const publicKey = encode(await crypto.subtle.exportKey("spki", keys.publicKey));
    return { key: keys.privateKey, publicKey };
  } catch {
    return undefined;
  }
}

export async function clearBinding() {
  await record("delete").catch(() => undefined);
}

export async function saveBinding(key?: CryptoKey, certificate?: string) {
  // A different verified link replaces the local identity, just like the cookies.
  if (!key || !certificate) return clearBinding();
  await record("put", { key, certificate }).catch(clearBinding);
}

async function binding() {
  const saved = await record("get").catch(() => undefined);
  if (!saved) return;
  if (saved.key?.extractable !== false || !(Number(saved.certificate?.split(".")[2]) > Date.now())) {
    await clearBinding();
    return;
  }
  return saved;
}

export async function hasBinding() {
  return !!(await binding());
}

export async function makeProof(action: "access" | "forget", email = "") {
  const saved = await binding();
  if (!saved) return;
  const response = await fetch("/api/analysis?action=challenge", {
    method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
    body: "{}", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("Couldn’t verify this browser. Please try again.");
  const { challenge } = await response.json();
  const payload = JSON.stringify(["eppt48/v1", action, email.trim().toLowerCase(), saved.certificate, challenge]);
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, saved.key, new TextEncoder().encode(payload),
  );
  return { certificate: saved.certificate, signature: encode(signature) };
}
