
function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function transcribeBase64Audio(base64: string, mimeType: string): Promise<string> {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  if (!lovableKey) throw new Error("AI transcription is not configured for this project");

  const bytes = base64ToBytes(base64);
  if (bytes.byteLength < 2048) {
    throw new Error("That recording was too short — please try again.");
  }

  const ext =
    ({ "audio/webm": "webm", "audio/mp4": "mp4", "audio/mpeg": "mp3", "audio/wav": "wav" } as Record<
      string,
      string
    >)[mimeType.split(";")[0]!] ?? "wav";

  const form = new FormData();
  form.append("file", new Blob([bytes.buffer as ArrayBuffer], { type: mimeType }), `recording.${ext}`);
  form.append("model", "openai/gpt-4o-mini-transcribe");

  const res = await fetch("https://ai.gateway.lovable.dev/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${lovableKey}` },
    body: form,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Transcription failed [${res.status}]: ${body}`);
  }

  const data = (await res.json()) as { text?: string };
  return (data.text ?? "").trim();
}


export async function synthesizeSpeech(text: string, _voiceId: string): Promise<string> {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  if (!lovableKey) throw new Error("AI speech is not configured for this project");

  const res = await fetch("https://ai.gateway.lovable.dev/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${lovableKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "openai/gpt-4o-mini-tts",
      input: text,
      voice: "onyx",
      response_format: "mp3",
      instructions: "Speak in a calm, composed, futuristic AI-assistant tone.",
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Speech synthesis failed [${res.status}]: ${body}`);
  }

  const buffer = await res.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}


const WEBHOOK_URL = "https://omraj741.app.n8n.cloud/webhook/n8n";

function extractReply(payload: unknown): string {
  if (typeof payload === "string") return payload.trim();
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const found = extractReply(item);
      if (found) return found;
    }
    return "";
  }
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    for (const key of ["output", "reply", "response", "message", "text", "answer", "result"]) {
      const value = record[key];
      if (typeof value === "string" && value.trim()) return value.trim();
      if (value && typeof value === "object") {
        const nested = extractReply(value);
        if (nested) return nested;
      }
    }
  }
  return "";
}

export async function callJarvisWebhook(message: string): Promise<string> {
  const body = JSON.stringify({
    message,
    chatInput: message,
    timestamp: new Date().toISOString(),
  });

  const urls = [WEBHOOK_URL, WEBHOOK_URL.replace("/webhook/", "/webhook-test/")];
  let lastStatus = 0;
  let lastBody = "";
  let raw = "";
  let ok = false;

  for (const url of urls) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    const text = await res.text();
    if (res.ok) {
      raw = text;
      ok = true;
      break;
    }
    lastStatus = res.status;
    lastBody = text;
  }

  if (!ok) {
    if (lastStatus === 404) {
      return "I can't reach the Jarvis workflow yet — it looks inactive in n8n. Activate the workflow (toggle in the top-right of the editor) and try again.";
    }
    throw new Error(`Jarvis endpoint failed [${lastStatus}]: ${lastBody}`);
  }

  let parsed: unknown = raw;
  try {
    parsed = JSON.parse(raw);
  } catch {
    /* plain text response */
  }

  const reply = extractReply(parsed);
  return reply || "I received that, but the response came back empty.";
}

