/** Lossless JSON interning: large programmes repeat writer/session/library data,
 * and the baseline and draft usually share almost every row. No programme keys
 * are dropped, and no tokens or credentials are added to the recovery record. */
type Value = string | number | boolean | null | { ref: number };
type Node = { kind: "object"; entries: [string, Value][] } | { kind: "array"; values: Value[] } | { kind: "string"; value: string };
export function encodeRecovery(value: unknown): string {
  const nodes: Node[] = [], seen = new Map<string, number>();
  function intern(node: Node): Value {
    const key = JSON.stringify(node); const existing = seen.get(key);
    if (existing !== undefined) return { ref: existing };
    const index = nodes.length; nodes.push(node); seen.set(key, index); return { ref: index };
  }
  function encode(item: unknown): Value {
    if (typeof item === "string") return item.length > 80 ? intern({ kind: "string", value: item }) : item;
    if (item === null || item === undefined) return null;
    if (typeof item === "number" || typeof item === "boolean") return item;
    if (Array.isArray(item)) return intern({ kind: "array", values: item.map(encode) });
    if (typeof item === "object") return intern({ kind: "object", entries: Object.entries(item).filter(([,v]) => v !== undefined).map(([k,v]) => [k,encode(v)]) });
    throw new Error("Unsupported recovery value");
  }
  const root = encode(value);
  return JSON.stringify({ codec: "vip-json-refs-v1", root, nodes });
}
export function decodeRecovery(raw: string): unknown {
  const data = JSON.parse(raw);
  if (data?.codec !== "vip-json-refs-v1") return data; // Existing v1 copies.
  if (!Array.isArray(data.nodes) || data.nodes.length > 200000) throw new Error("Invalid recovery nodes");
  const decoded: unknown[] = [];
  function read(value: Value): unknown {
    if (value === null || typeof value !== "object") return value;
    if (!Number.isInteger(value.ref) || value.ref < 0 || value.ref >= decoded.length) throw new Error("Invalid recovery reference");
    return decoded[value.ref];
  }
  for (const node of data.nodes as Node[]) {
    if (node.kind === "string" && typeof node.value === "string") decoded.push(node.value);
    else if (node.kind === "array" && Array.isArray(node.values)) decoded.push(node.values.map(read));
    else if (node.kind === "object" && Array.isArray(node.entries)) decoded.push(Object.fromEntries(node.entries.map(([k,v]) => [k,read(v)])));
    else throw new Error("Invalid recovery node");
  }
  // JSON has value semantics: equal empty arrays/objects must not become aliases.
  return JSON.parse(JSON.stringify(read(data.root)));
}
