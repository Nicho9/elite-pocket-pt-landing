import "server-only";
import { aiCap } from "./analyze";
import { Problem, rpc } from "./server";

const silent = "No speech detected. Move closer to the microphone and try again.";

// Only raw mono 16 kHz signed PCM is accepted. Wrap it here so neither a file
// header nor a client-supplied duration can override the one-minute limit.
function recording(audio: unknown) {
  if (typeof audio !== "string" || audio.length > 2560000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(audio)) {
    throw new Problem("Invalid recording. Please record again.");
  }
  const samples = Buffer.from(audio, "base64");
  if (samples.length % 2 || samples.length > 60 * 32000 || samples.toString("base64") !== audio) {
    throw new Problem("Invalid recording. Please record again.");
  }
  let audible = 0;
  for (let i = 0; i < samples.length; i += 2) {
    if (Math.abs(samples.readInt16LE(i)) > 100) audible++;
    if (audible >= 320) break;
  }
  if (samples.length < 8000 || audible < 320) throw new Problem(silent);
  const header = Buffer.alloc(44);
  header.write("RIFF");
  header.writeUInt32LE(36 + samples.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16000, 24);
  header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(samples.length, 40);
  return new Blob([header, samples], { type: "audio/wav" });
}

export async function transcribe(id: string, audio: unknown) {
  const cap = aiCap();
  if (!cap) throw new Problem("Transcription unavailable. Use keyboard dictation or type below.", 503);
  const file = recording(audio);
  // Same atomic participant and campaign reservation as photo and text analysis.
  const { remaining } = await rpc<{ remaining: number }>("ai", { id, cap });
  const form = new FormData();
  form.set("model", "gpt-4o-mini-transcribe");
  form.set("file", file, "voice.wav");
  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    headers: { Authorization: "Bearer " + process.env.OPENAI_API_KEY },
    signal: AbortSignal.timeout(30000),
    body: form,
  }).catch(() => {
    throw new Problem("Couldn’t reach the transcription service. Please try again.", 503);
  });
  const result = response.ok ? await response.json().catch(() => null) : null;
  if (typeof result?.text !== "string") {
    throw new Problem("Transcription failed. Try again or use keyboard dictation.", 502);
  }
  const text = result.text.trim();
  if (!text) throw new Problem(silent);
  return { text, remaining };
}
