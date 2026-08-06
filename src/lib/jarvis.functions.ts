import { createServerFn } from "@tanstack/react-start";

export const transcribeAudio = createServerFn({ method: "POST" })
  .inputValidator((input: { audioBase64: string; mimeType?: string }) => input)
  .handler(async ({ data }) => {
    const { transcribeBase64Audio } = await import("./jarvis.server");
    const text = await transcribeBase64Audio(data.audioBase64, data.mimeType ?? "audio/wav");
    return { text };
  });

export const askJarvis = createServerFn({ method: "POST" })
  .inputValidator((input: { message: string }) => input)
  .handler(async ({ data }) => {
    const { callJarvisWebhook } = await import("./jarvis.server");
    const reply = await callJarvisWebhook(data.message);
    return { reply };
  });

export const speakJarvis = createServerFn({ method: "POST" })
  .inputValidator((input: { text: string; voiceId?: string }) => input)
  .handler(async ({ data }) => {
    const { synthesizeSpeech } = await import("./jarvis.server");
    const audioBase64 = await synthesizeSpeech(
      data.text.slice(0, 4000),
      data.voiceId ?? "N2lVS1w4EtoT3dr4eOWO",
    );
    return { audioBase64 };
  });
