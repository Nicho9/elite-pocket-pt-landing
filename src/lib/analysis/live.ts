import "server-only";
import WebSocket from "ws";
import { aiCap } from "./analyze";
import { rpc } from "./server";

// One authenticated recording, one provider turn. Never forward client JSON or
// expose provider session credentials. Audio stays in transit on this relay.
export function relay(client: WebSocket, id: string, scope: string) {
  let upstream: WebSocket | undefined;
  let state: "scope" | "connecting" | "recording" | "finishing" | "closed" = "scope";
  let frames = 0, item = "", draft = "";
  const timer = setTimeout(close, 8000);
  let deadline: ReturnType<typeof setTimeout> | undefined;

  function close() {
    if (state === "closed") return;
    state = "closed";
    clearTimeout(timer);
    clearTimeout(deadline);
    upstream?.close();
    client.close();
  }
  function tell(event: object) {
    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(event));
  }
  function send(event: object) {
    if (upstream?.readyState === WebSocket.OPEN) upstream.send(JSON.stringify(event));
    else close();
  }
  function event(raw: WebSocket.RawData) {
    if (state === "closed") return;
    try {
      const data = JSON.parse(raw.toString());
      if (data.type === "session.updated" && state === "connecting") {
        const input = data.session?.audio?.input;
        if (data.session?.type !== "transcription" || input?.transcription?.model !== "gpt-live-transcribe" ||
          input.format?.type !== "audio/pcm" || input.format.rate !== 24000 || input.turn_detection != null) {
          return close();
        }
        state = "recording";
        clearTimeout(timer);
        deadline = setTimeout(close, 66000);
        tell({ ready: true });
      } else if (data.type === "error" || data.type === "conversation.item.input_audio_transcription.failed") {
        close();
      } else if (data.type === "conversation.item.input_audio_transcription.delta" ||
        data.type === "conversation.item.input_audio_transcription.completed") {
        if (!data.item_id || (item && item !== data.item_id)) return close();
        item = data.item_id;
        if (data.type.endsWith(".delta")) {
          if (typeof data.delta !== "string" || draft.length + data.delta.length > 8000) return close();
          draft += data.delta;
          tell({ partial: draft });
        } else {
          if (state === "finishing" && typeof data.transcript === "string") {
            tell({ final: data.transcript.trim() });
          }
          close();
        }
      }
    } catch { close(); }
  }
  async function connect() {
    const cap = aiCap();
    if (!cap) return close();
    // The existing atomic reservation rejects unregistered, expired, submitted
    // and over-budget diaries before any paid connection is made.
    const { remaining } = await rpc<{ remaining: number }>("ai", { id, cap });
    if (state !== "connecting") return;
    tell({ remaining });
    upstream = new WebSocket("wss://api.openai.com/v1/realtime?intent=transcription", {
      headers: { Authorization: "Bearer " + process.env.OPENAI_API_KEY },
      handshakeTimeout: 5000,
      perMessageDeflate: false,
    });
    upstream.on("error", close);
    upstream.on("close", close);
    upstream.on("message", event);
    upstream.on("open", () => send({
      type: "session.update",
      session: {
        type: "transcription",
        audio: { input: {
          format: { type: "audio/pcm", rate: 24000 },
          transcription: { model: "gpt-live-transcribe", delay: "minimal" },
          turn_detection: null,
        } },
      },
    }));
  }
  client.on("close", close);
  client.on("error", close);
  client.on("message", (raw, binary) => {
    if (state === "scope" && !binary && raw.toString() === scope) {
      state = "connecting";
      void connect().catch(close);
      return;
    }
    if (state !== "recording") return close();
    if (!binary && raw.toString() === "stop" && frames >= 2) {
      state = "finishing";
      clearTimeout(deadline);
      deadline = setTimeout(close, 10000);
      send({ type: "input_audio_buffer.commit" });
      return;
    }
    // 1,200 fixed 50 ms frames of mono 24 kHz signed PCM, enforced server-side.
    if (!binary || !Buffer.isBuffer(raw) || raw.length !== 2400 || ++frames > 1200) return close();
    send({ type: "input_audio_buffer.append", audio: raw.toString("base64") });
  });
}
