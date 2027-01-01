type Recognition = {
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onstart(): void;
  onerror(event: { error: string }): void;
  onend(): void;
  onresult(event: { results: ArrayLike<{ 0: { transcript: string } }> }): void;
};

const interrupted = "Recording interrupted. Return to the diary and tap the microphone again.";
const noSpeech = "No speech detected. Move closer to the microphone and try again.";
const network = "Connection lost. Check your connection and try recording again.";
const unsupported = "Voice input isn’t available here. Open this page in Safari or Chrome, or use keyboard dictation.";
const unavailable = "Microphone unavailable. Close other calls or recording apps and try again.";

function explanation(code: string) {
  switch (code) {
    case "NotAllowedError": return "Microphone access was blocked. Allow this website to use the microphone in your browser settings, then retry.";
    case "SecurityError": return "This browser blocked audio capture. Open the diary directly in Safari or Chrome.";
    case "not-allowed":
    case "service-not-allowed": return "The browser blocked speech recognition. Try keyboard dictation or open the diary in another browser.";
    case "audio-capture":
    case "NotFoundError":
    case "NotReadableError":
    case "OverconstrainedError": return unavailable;
    case "network": return network;
    case "no-speech": return noSpeech;
    case "AbortError":
    case "aborted":
    case "InvalidStateError": return interrupted;
    case "NotSupportedError":
    case "language-not-supported": return unsupported;
    default: return "Speech recognition failed. Try again or use keyboard dictation.";
  }
}

type Phase = "idle" | "starting" | "listening" | "transcribing";
type Callbacks = {
  phase(value: Phase): void;
  error(message: string): void;
  append(text: string): void;
  spent(remaining: number): void;
};

export function startVoice(scope: string, allowance: number, ui: Callbacks) {
  let done = false, listening = false, finishing = false;
  let timer: number, stream: MediaStream | undefined, context: AudioContext | undefined;
  let node: AudioWorkletNode | undefined, recognition: Recognition | undefined;
  const controller = new AbortController();
  const chunks: Int16Array[] = [];
  function timeout(ms: number, callback: () => void) {
    clearTimeout(timer);
    timer = window.setTimeout(callback, ms);
  }
  function release() {
    if (node) {
      node.port.onmessage = null;
      node.disconnect();
      node.port.close();
      node = undefined;
    }
    stream?.getTracks().forEach(track => track.stop());
    stream = undefined;
    void context?.close().catch(() => {});
    context = undefined;
  }
  function finish(message = "", text = "", unmount = false) {
    if (done) return;
    done = true;
    clearTimeout(timer);
    controller.abort();
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pagehide", interrupt);
    release();
    chunks.length = 0;
    try { recognition?.abort(); } catch { /* Already ended. */ }
    if (unmount) return;
    ui.phase("idle");
    if (message) ui.error(message);
    if (text) ui.append(text);
  }
  function interrupt() { finish(interrupted); }
  function visibility() { if (document.hidden) interrupt(); }
  function started() {
    if (done || listening || finishing) return;
    listening = true;
    ui.phase("listening");
    timeout(60000, stop);
  }
  async function send() {
    release();
    if (!chunks.length) return finish(noSpeech);
    timeout(45000, () => finish("Transcription timed out. Check your connection and try again."));
    try {
      const binary = chunks.map(chunk => String.fromCharCode(...new Uint8Array(chunk.buffer))).join("");
      chunks.length = 0;
      const response = await fetch("/api/analysis?action=transcribe", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, audio: btoa(binary) }),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (done) return;
      if (!response.ok || !data?.text) {
        return finish(data?.error || "Transcription failed. Please record again.");
      }
      ui.spent(data.remaining);
      finish("", data.text);
    } catch { finish(network); }
  }
  function stop() {
    if (done || finishing || !listening) return;
    finishing = true;
    ui.phase("transcribing");
    if (!recognition) return void send();
    timeout(8000, () => finish(noSpeech));
    try { recognition.stop(); } catch { interrupt(); }
  }

  async function capture() {
    // Start both operations in the tap handler. No permission preflight or
    // user-agent inference. A late stream after cancellation must be stopped.
    const ctx = context = new AudioContext();
    const mic = navigator.mediaDevices.getUserMedia({ audio: true }).then(input => {
      if (done) input.getTracks().forEach(track => track.stop());
      else stream = input;
      return input;
    });
    const [input] = await Promise.all([mic, ctx.resume(), ctx.audioWorklet.addModule("/assessment/diary-mic.js")]);
    if (done) return;
    const track = input.getAudioTracks()[0];
    if (!track || track.readyState !== "live") return finish(unavailable);
    track.onended = track.onmute = () => { if (!finishing) interrupt(); };
    ctx.onstatechange = () => {
      if (!finishing && ctx.state !== "running") interrupt();
    };
    node = new AudioWorkletNode(ctx, "diary-microphone");
    node.onprocessorerror = interrupt;
    node.port.onmessage = ({ data }: MessageEvent<Int16Array>) => {
      if (done || finishing) return;
      started();
      chunks.push(data);
      if (chunks.length >= 1200) stop();
    };
    // The worklet outputs silence, never microphone playback.
    ctx.createMediaStreamSource(input).connect(node).connect(ctx.destination);
    timeout(7000, () => finish(unavailable));
  }
  function fallback() {
    const w = window as Window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Speech) return finish(unsupported);
    const rec = recognition = new Speech();
    rec.lang = navigator.language || "en-GB";
    rec.onstart = started;
    rec.onerror = event => finish(explanation(event.error));
    rec.onend = () => finish(noSpeech);
    rec.onresult = event => {
      const text = Array.from(event.results, row => row[0].transcript).join(" ").trim();
      finish(text ? "" : noSpeech, text);
    };
    rec.start();
  }

  ui.error("");
  ui.phase("starting");
  window.addEventListener("pagehide", interrupt);
  document.addEventListener("visibilitychange", visibility);
  timeout(30000, () => finish("Microphone didn’t start. Return to the diary and try again."));
  if (!window.isSecureContext) finish("Open your secure https diary link to use the microphone.");
  else if (!navigator.onLine) finish(network);
  else if (allowance > 1 && typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof AudioContext === "function" && typeof AudioWorkletNode === "function") {
    void capture().catch(error => finish(explanation(error.name)));
  } else {
    try { fallback(); } catch (error) { finish(explanation((error as Error).name)); }
  }
  return { stop, cancel: () => finish("", "", true) };
}
