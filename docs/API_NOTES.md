# API_NOTES.md: Verified integration notes for Primer

Verified 2026-12-07 against official docs, the npm registry (`npm view`), and package tarballs.
Items tagged **[ran]** were executed in a scratch dir on Node 22.23. Anything not confirmed is tagged **UNVERIFIED**.

## 0. Pin sheet (versions on npm as of 2026-12-07)

| Package | Latest | Pin | Notes |
|---|---|---|---|
| next / eslint-config-next | 16.5.0 | `16.5.x` | Repo is on 15.4.6, so this is a major upgrade (see section 7) |
| react / react-dom | 19.3.1 | `19.3.x` | |
| typescript | 7.0.2 | **`~6.0.3`** | typescript-eslint 8.74 and eslint-config-next 16.5 peer `typescript <6.1.0` |
| openai | 7.71.0 | `^7.71` | Has `realtime.clientSecrets.create` and `realtime.calls.{create,accept,hangup,refer,reject}` |
| @anthropic-ai/sdk | 1.17.0 | `^1.17` | Peer `zod ^3.25 \|\| ^4` |
| microsoft-cognitiveservices-speech-sdk | 1.53.0 | `^1.53` | |
| ts-fsrs | 6.0.1 | `^6.0.1` | **v6 rewrote the API.** `engines: node >=24` |
| @serwist/turbopack + serwist | 9.6.0 | `^9.6` | Plus `esbuild` as a dev dependency |
| @supabase/ssr / @supabase/supabase-js | 0.12.7 / 2.120.0 | `^0.12.7` / `^2.120` | |
| vitest | 5.1.2 | `^5.1` | `engines: ^22.12 \|\| ^24 \|\| >=26` |
| jsdom / happy-dom | 31.0.1 / 21.0.4 | jsdom `^31` | jsdom 31 needs Node `^22.22.2 \|\| ^24.15 \|\| >=26` |
| @vitejs/plugin-react / vite-tsconfig-paths / @testing-library/react | 6.3.1 / 6.1.1 / 16.3.3 | | |
| msw | 3.0.9 | `^3.0` | Node `>=22.12` |
| pinyin-pro / pitchy | 3.29.5 / 4.1.0 | | |
| @open-spaced-repetition/binding | 0.6.3 | optional | Native FSRS optimizer for Node |

**Runtime:** use Node 24 LTS (24.15+) locally and on Vercel. ts-fsrs 6, Vitest 5 and jsdom 31 all assume it, even though Next 16 itself only needs 20.9+.

---

## 1. OpenAI Realtime API (GA)

**Package:** `openai@7.71.0`. You can also call it with raw `fetch`, as shown below.

### Model names (important: the brief's model name is deprecated)
- `gpt-realtime-mini` (snapshot `gpt-realtime-mini-2025-12-15`) and `gpt-realtime` are **Deprecated. They shut down on 2027-01-20.** Their replacements are:
  - default: **`gpt-realtime-2.1-mini`** (a distilled reasoning model, 128K context, 32K max output)
  - premium: **`gpt-realtime-2.1`**
  - `gpt-realtime-2` is also deprecated and shuts down on 2027-06-01.
- Prices per 1M tokens:

| Model | Audio in / cached / out | Text in / cached / out |
|---|---|---|
| `gpt-realtime-2.1-mini` | $10 / $0.30 / $20 | $0.60 / $0.06 / $2.40 |
| `gpt-realtime-2.1` | $32 / $0.40 / $64 | $4 / $0.40 / $24 |

### Server: mint an ephemeral client secret
```ts
// app/api/realtime/session/route.ts (server only; OPENAI_API_KEY never reaches the browser)
const r = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    "Content-Type": "application/json",
    "OpenAI-Safety-Identifier": hashedUserId, // optional; bound to the token
  },
  body: JSON.stringify({
    expires_after: { anchor: "created_at", seconds: 60 }, // default 600, min 10, max 7200
    session: {
      type: "realtime", // required in GA
      model: "gpt-realtime-2.1-mini",
      instructions: "You are Primer, a patient Mandarin tutor…",
      output_modalities: ["audio"], // text and audio together is NOT allowed
      max_output_tokens: 1024, // 1..4096 or "inf"
      audio: {
        input: {
          format: { type: "audio/pcm", rate: 24000 },
          noise_reduction: { type: "near_field" },
          transcription: { model: "gpt-4o-mini-transcribe", language: "zh" }, // null = off (default)
          turn_detection: { type: "semantic_vad", eagerness: "low", create_response: true, interrupt_response: true },
          // or { type: "server_vad", threshold: 0.5, prefix_padding_ms: 300, silence_duration_ms: 500, idle_timeout_ms: 15000 }
        },
        output: { voice: "marin", speed: 0.9 }, // speed 0.25–1.5
      },
    },
  }),
});
const { value, expires_at } = await r.json(); // value = "ek_..."; return it to the browser
```
SDK equivalent: `await client.realtime.clientSecrets.create({ expires_after, session })`.

### Browser: WebRTC with the ephemeral key
```ts
const pc = new RTCPeerConnection();
const audioEl = new Audio(); audioEl.autoplay = true;
pc.ontrack = (e) => (audioEl.srcObject = e.streams[0]);
const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
pc.addTrack(mic.getTracks()[0]);
const dc = pc.createDataChannel("oai-events");
dc.onmessage = (e) => handleEvent(JSON.parse(e.data));
const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
const sdp = await fetch("https://api.openai.com/v1/realtime/calls", {
  method: "POST", body: offer.sdp,
  headers: { Authorization: `Bearer ${EPHEMERAL_KEY}`, "Content-Type": "application/sdp" },
});
await pc.setRemoteDescription({ type: "answer", sdp: await sdp.text() });
```
**Unified alternative (no key in the browser):** the browser POSTs its SDP to our `/api/realtime/call`. The server then POSTs multipart form data to `https://api.openai.com/v1/realtime/calls` with the real API key: `fd.set("sdp", offerSdp); fd.set("session", JSON.stringify(sessionConfig))`. Here the session config is **not** wrapped in a `session` key. This flow gives the server control, so it can call `client.realtime.calls.hangup(callId)`. Getting the `callId` from the `Location` header of the SDP response is **UNVERIFIED**.

### Events (data channel)
- **User transcript** (only if `audio.input.transcription` is set):
  - `conversation.item.input_audio_transcription.delta` with `{ item_id, content_index, delta }`
  - `conversation.item.input_audio_transcription.completed` with `{ item_id, content_index, transcript }`
  - `conversation.item.input_audio_transcription.failed` with `{ item_id, error }`
  - Completions from different turns can arrive **out of order**. Key them by `item_id`.
- **Tutor transcript:** `response.output_audio_transcript.delta` / `.done`. Audio arrives as `response.output_audio.delta` / `.done`. `response.done` closes the turn and carries `usage`, which the cost guard needs.
- **VAD:** `input_audio_buffer.speech_started`, `.speech_stopped`, `.committed`.
- **Mid-session changes:** send `session.update` with `{ session: { type: "realtime", instructions, … } }`. The voice **cannot change** after the model has produced audio in the session.

### Voices
`alloy, ash, ballad, coral, echo, sage, shimmer, verse, marin, cedar`. OpenAI recommends `marin` and `cedar`.

### Session limits and closing idle sessions
- The hard maximum session length is **60 minutes**. There is no setting for a shorter maximum, so enforce our own cap on the client (close `pc`) and on the server (`calls.hangup` in the unified flow).
- `idle_timeout_ms` (5000–30000, server_vad only) exists. The docs don't say what it does. My understanding is that it emits `input_audio_buffer.timeout_triggered` and prompts a response; it does **not** close the session (**UNVERIFIED**).
- Keep `expires_after.seconds` short (about 60). It only limits when the session can **start**, not how long it lasts.

### Differences from the old beta
- Remove the `OpenAI-Beta: realtime=v1` header. The beta was **shut down on 2026-05-12**, and the header now fails with `beta_api_shape_disabled`.
- `POST /v1/realtime/sessions` is replaced by `POST /v1/realtime/client_secrets`, and the response key is the top-level `value`, not `client_secret.value`.
- The WebRTC URL `/v1/realtime?model=…` is replaced by `/v1/realtime/calls`, with the model set in the session.
- `session.type` is now required. Voice and format move under `session.audio.output` / `session.audio.input`. `modalities` becomes `output_modalities`.
- Event renames: `response.text.delta` → `response.output_text.delta`; `response.audio.delta` → `response.output_audio.delta`; `response.audio_transcript.delta` → `response.output_audio_transcript.delta`. Content types: `text` → `output_text`, `audio` → `output_audio`.

**Sources:**
- https://developers.openai.com/api/docs/guides/realtime-webrtc
- https://developers.openai.com/api/reference/resources/realtime/subresources/client_secrets/methods/create
- https://developers.openai.com/api/docs/guides/realtime-conversations
- https://developers.openai.com/api/docs/guides/realtime-transcription
- https://developers.openai.com/api/docs/guides/realtime (beta→GA section)
- https://developers.openai.com/api/docs/deprecations
- https://developers.openai.com/api/docs/pricing
- Event renames: https://learn.microsoft.com/en-us/azure/ai-foundry/openai/how-to/realtime-audio-preview-api-migration-guide

---

## 2. Anthropic TypeScript SDK

**Package:** `@anthropic-ai/sdk@1.17.0` (1.x line).

### Models and pricing (USD per 1M tokens, Claude API first-party)

| Model ID | Input | 5m cache write | Cache read | Output | Context |
|---|---|---|---|---|---|
| `claude-sonnet-5-5` | $2.00 | $2.50 | **$0.10** (0.05x) | $10.00 | 1M |
| `claude-haiku-5-5` (prompt ≤100K tokens) | $0.10 | $0.125 | $0.01 | $0.50 | 1M |
| `claude-haiku-5-5` (prompt >100K tokens) | $0.50 | $0.625 | $0.05 | $2.50 | |

- Both IDs from the brief are **confirmed**. Use them exactly as written, with no date suffix.
- Other current IDs:
  - `claude-fable-5-2` ($8/$40)
  - `claude-opus-5-5` ($4/$20)
  - `claude-opus-5`, `claude-opus-4-8`, `claude-opus-4-7`, `claude-opus-4-6` ($5/$25)
  - `claude-sonnet-5` ($2/$10)
  - `claude-sonnet-4-6` ($3/$15)
  - `claude-haiku-4-5` ($1/$5)
- 1h cache writes cost 2x input. The Batch API is 50% off. `inference_geo: "us"` costs 1.1x.
- **Cost guard:** Haiku 5.5 prices each request by its whole prompt (cache reads and writes included). Once a prompt passes 100K tokens, the entire request is billed at the higher tier. Claude 4.7+ tokenizers count about 30% more tokens than older ones.
- Use `client.models.list()` for live capability lookups.

### messages.create
```ts
import Anthropic from "@anthropic-ai/sdk";
const client = new Anthropic(); // reads ANTHROPIC_API_KEY
const msg = await client.messages.create({
  model: "claude-sonnet-5-5",
  max_tokens: 2048,
  system: [{ type: "text", text: TUTOR_SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
  messages: [{ role: "user", content: "Grade this answer: …" }],
  output_config: { effort: "low" }, // low|medium|high|xhigh|max; Sonnet 5.5 default high, Haiku 5.5 default medium
});
if (msg.stop_reason === "refusal") { /* handle: msg.stop_details?.category */ }
const text = msg.content.find((b) => b.type === "text")?.text;
// cost guard: msg.usage.{input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens}
```

### Structured JSON (native, GA: no beta header, no tool-use trick needed)
```ts
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
const Feedback = z.object({ score: z.number(), errors: z.array(z.object({ hanzi: z.string(), note: z.string() })) });
const res = await client.messages.parse({
  model: "claude-haiku-5-5", max_tokens: 1024,
  messages: [{ role: "user", content: prompt }],
  output_config: { format: zodOutputFormat(Feedback) },
});
const data = res.parsed_output; // null if parsing failed: guard it
// Raw form: output_config: { format: { type: "json_schema", schema: {...} } }
```
- **Old `output_format` is deprecated.** Use `output_config.format`.
- For tools, `strict: true` on the tool definition gives schema-valid inputs.
- **Forced `tool_choice` (`any` or `tool`) returns a 400 on Sonnet 5.5,** so don't use the old "force a tool to get JSON" pattern.
- `output_config.format` cannot be combined with citations.

### Prompt caching
- Easiest form: put `cache_control: { type: "ephemeral" }` at the top level of `messages.create`, which caches the last cacheable block. Or set it per block, as in the snippet above. At most 4 breakpoints.
- Caching is a prefix match over tools → system → messages. Keep timestamps and per-user data after the last breakpoint.
- The minimum cacheable prefix is 512 tokens on Sonnet 5.5 and Haiku 5.5. Shorter prefixes don't cache, and no error tells you so.
- Check `usage.cache_read_input_tokens` to confirm the cache is working.

### Gotchas
- **No `temperature`, `top_p`, or `top_k`.** Non-default values return a 400 on Sonnet 5.5 and Haiku 5.5, and any value returns a 400 on API version `2026-10-21`.
- No assistant prefill (returns a 400).
- `budget_tokens` returns a 400. Thinking is adaptive by default. On Sonnet 5.5, `thinking: {type: "disabled"}` returns a 400; use `{ type: "between_tools" }` or low effort instead.
- Sonnet 5.5 can return `stop_reason: "refusal"`. Server-side fallback is available via beta `server-side-fallback-2026-07-01` with `fallbacks: "default"`. Haiku 5.5 has no server-side fallback.

**Sources:**
- https://platform.claude.com/docs/en/about-claude/pricing
- https://platform.claude.com/docs/en/about-claude/models/overview
- https://platform.claude.com/docs/en/build-with-claude/structured-outputs
- https://platform.claude.com/docs/en/build-with-claude/prompt-caching
- SDK typings: `resources/messages/messages.d.ts` (`OutputConfig`, `JSONOutputFormat`, `messages.parse`) and `helpers/zod.d.ts`

---

## 3. Azure Speech

**Package:** `microsoft-cognitiveservices-speech-sdk@1.53.0`.

### Pronunciation Assessment for zh-CN: what we actually get
- **Prosody: not available for zh-CN.** It is "only available in the en-US locale". `ProsodyScore` will be missing, and `PronScore` is computed without it.
- **Granularity:** `Phoneme` (the default) returns full-text, word and phoneme levels. **Syllable groups are en-US only**, so zh-CN gets no `Syllables` array.
- **Phoneme names:** zh-CN supports phoneme names **only with the SAPI alphabet**, which is the default. IPA, spoken-phoneme / `NBestPhonemes`, and syllable groups are en-US only.
- **Tone:** there is **no separate tone score or tone field.** A tone mistake only shows up as a lower phoneme or word `AccuracyScore`. The zh-CN SAPI phone set is pinyin plus a tone digit (`ni 3`). Whether the PA output's `Phoneme` field uses exactly that form (for example `"ao 3"`) is **UNVERIFIED**, so test it with a real call before building tone feedback on it.
- **Plan:** do tone detection ourselves with pitchy (section 9) plus pinyin-pro expected tones, and use Azure for accuracy, fluency and completeness scores and miscues.

### Browser SDK with a short-lived token
```ts
// server: app/api/speech/token/route.ts
const r = await fetch(`https://${process.env.AZURE_SPEECH_REGION}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
  method: "POST", headers: { "Ocp-Apim-Subscription-Key": process.env.AZURE_SPEECH_KEY!, "Content-Length": "0" },
});
return Response.json({ token: await r.text(), region: process.env.AZURE_SPEECH_REGION }); // JWT valid 10 min; reuse ~9 min

// browser
import * as sdk from "microsoft-cognitiveservices-speech-sdk";
const speechConfig = sdk.SpeechConfig.fromAuthorizationToken(token, region);
speechConfig.speechRecognitionLanguage = "zh-CN";
const audioConfig = sdk.AudioConfig.fromDefaultMicrophoneInput();
const pa = new sdk.PronunciationAssessmentConfig(referenceText,
  sdk.PronunciationAssessmentGradingSystem.HundredMark, sdk.PronunciationAssessmentGranularity.Phoneme, true /*miscue*/);
// or sdk.PronunciationAssessmentConfig.fromJSON('{"referenceText":"你好","gradingSystem":"HundredMark","granularity":"Phoneme","enableMiscue":true}')
const rec = new sdk.SpeechRecognizer(speechConfig, audioConfig);
pa.applyTo(rec);
rec.recognizeOnceAsync((result) => {
  const r = sdk.PronunciationAssessmentResult.fromResult(result); // accuracyScore, fluencyScore, completenessScore, pronunciationScore
  const json = JSON.parse(result.properties.getProperty(sdk.PropertyId.SpeechServiceResponse_JsonResult)); // words/phonemes
});
```
- Bearer tokens are tied to the host that issued them. Use the **regional** issueToken URL above with `fromAuthorizationToken(token, region)`. A token from `<resource>.cognitiveservices.azure.com` only works against that custom-subdomain host.
- When the token expires, set `recognizer.authorizationToken = newToken`.
- In JS, `enableProsodyAssessment` is a **setter** (`pa.enableProsodyAssessment = true`), not the method that the docs sample calls. It doesn't matter for zh-CN.
- REST short-audio alternative: `POST https://<region>.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=zh-CN`, with header `Pronunciation-Assessment: base64(JSON config)`. The audio must be WAV/OGG and at most 60 s (**UNVERIFIED** details; I didn't re-fetch them).

### Neural TTS (REST)
```http
POST https://<region>.tts.speech.microsoft.com/cognitiveservices/v1
Authorization: Bearer <token>           (or Ocp-Apim-Subscription-Key)
Content-Type: application/ssml+xml
X-Microsoft-OutputFormat: audio-24khz-48kbitrate-mono-mp3   (or webm-24khz-16bit-mono-opus / ogg-24khz-16bit-mono-opus)
User-Agent: primer

<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="zh-CN">
  <voice name="zh-CN-XiaoxiaoNeural"><mstts:express-as style="gentle">
    我们<phoneme alphabet="sapi" ph="yi 4 qi 3">一起</phoneme>学中文。
  </mstts:express-as></voice></speak>
```
- **Pinyin override:** `<phoneme alphabet="sapi" ph="ni 3 hao 3">你好</phoneme>`. Use `alphabet="sapi"` (not `pinyin`). Tone digits are 1 to 4 and 5 for neutral. Erhua is written as `hui r 4`.
- Phonemes are **not supported** on voices marked ^3^ in the docs, and DragonHD/MAI voices may differ. Use the standard `*Neural` voices for any SSML with phoneme overrides.
- Audio is capped at 10 minutes per request. Voice list: `GET https://<region>.tts.speech.microsoft.com/cognitiveservices/voices/list`.

**Recommended zh-CN standard neural voices (styles from the official table):**
- Female:
  - `zh-CN-XiaoxiaoNeural`: 20 styles, including chat, gentle, cheerful, calm, newscast, poetry-reading
  - `zh-CN-XiaoyiNeural`: affectionate, cheerful, gentle, serious…
  - `zh-CN-XiaochenNeural`: livecommercial
  - `zh-CN-XiaohanNeural`, `zh-CN-XiaomoNeural`: roles supported
- Male:
  - `zh-CN-YunxiNeural`: chat, assistant, cheerful, narration-relaxed, newscast…; roles Boy, Narrator, YoungAdultMale
  - `zh-CN-YunjianNeural`: narration-relaxed, documentary-narration, sports-commentary…
  - `zh-CN-YunyangNeural`: customerservice, narration-professional, newscast-casual
  - `zh-CN-YunzeNeural`, `zh-CN-YunfengNeural`, `zh-CN-YunyeNeural`
- No styles: `zh-CN-XiaoyanNeural`, `zh-CN-YunjieNeural`, `zh-CN-XiaoqiuNeural`.

### Pricing (Azure Retail Prices API, eastus, pay-as-you-go S0)
- Speech-to-text real-time: **$1.00 per audio hour**.
- "Speech to Text Enhanced Feature Audio": **$0.30 per hour**. Pronunciation Assessment is billed as STT plus this add-on, so about **$1.30/hr** (the mapping to the add-on is my reading of the pricing page; **UNVERIFIED**).
- Neural TTS: **$15 per 1M chars**. Neural HD: $22 per 1M.
- Free tier F0 each month: 5 STT hours and 0.5M TTS chars.

**Sources:**
- https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment ("Supported features per locale")
- https://learn.microsoft.com/en-us/azure/ai-services/speech-service/speech-ssml-phonetic-sets
- https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=tts
- https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-text-to-speech
- https://prices.azure.com/api/retail/prices (serviceName 'Foundry Tools')
- SDK typings: `SpeechConfig.d.ts`, `PronunciationAssessmentConfig.d.ts`

---

## 4. ts-fsrs (v6: breaking API rewrite)

**Package:** `ts-fsrs@6.0.1` (released 2026-11-22). Default model is **FSRS-7**. `engines: node >=24`; it ran on Node 22 with only an EBADENGINE warning **[ran]**. The last v5 is 5.4.2 (Node >=20).

**`createEmptyCard`, `fsrs()`, `generatorParameters`, `repeat` and `next` are gone in v6.** Snake-case `Card` and `ReviewLog` are still exported, but only as deprecated types. Use the scheduler API:
```ts
import { DefaultScheduler, Rating, State } from "ts-fsrs";
const scheduler = await DefaultScheduler({           // async!
  desiredRetention: 0.9,          // was request_retention
  enableFuzz: true,               // was enable_fuzz
  maximumInterval: 36500,         // was maximum_interval
  enableShortTerm: true, learningSteps: ["1m", "10m"], relearningSteps: ["10m"],
  // version: "FSRS-7" (default), weights: omit for preset
});
const card = scheduler.newCard({ now });
for (const { grade, card: c } of scheduler.preview({ card, now })) { /* c.dueAt per grade (Again..Easy) */ }
const { card: next, revlog } = scheduler.review({ card, grade: Rating.Good, now }); // pure; persist both
scheduler.rollback(...); scheduler.forget(...); // also exist
const R = scheduler.model.forgettingCurve(next, scheduler.chrono.difference(next.lastReviewAt!, now));
```
- `Rating = { Manual: 0, Again: 1, Hard: 2, Good: 3, Easy: 4 }`. `Grade` is 1 to 4.
- `State = { New: 0, Learning: 1, Review: 2, Relearning: 3 }`. Both are frozen const objects, not TS enums.
- **Card fields [ran], camelCase:** `cardId, stability, stabilityFast, difficulty, state, scheduleStatus ('new'|'learning'|'review'), dueAt, lastReviewAt, reps, lapses, scheduledDays, learningStep`.
  - FSRS-7 adds `stabilityFast`.
  - v5's `elapsed_days` field is gone.
- **Revlog fields [ran]:** `cardId, rating, state, scheduleStatus, stability, stabilityFast, difficulty, dueAt, lastReviewAt, reviewTime, scheduledDays, learningStep`.
  - These are the **pre-review** card values plus `rating` and `reviewTime`.
- DB schema: store the card as columns or jsonb. `dueAt` is a `Date`.
- Custom schedulers: `defineScheduler({ model: FSRS7Model, chrono: dateChrono }).use(middleware).create({ config })`. Model subpaths: `ts-fsrs/models/fsrs-7` (also fsrs-3, -4, -4dot5, -5, -6); middlewares are at `ts-fsrs/middlewares`.
- **Optimizer:** the official option is `@open-spaced-repetition/binding@0.6.3`, a native Node binding (fsrs-rs), linked from the ts-fsrs docs. It is server-only: run it in a Node route or cron, not in the browser. `fsrs-rs-nodejs@0.10.0` also exists (legacy). I found **no browser WASM optimizer** in the official docs (**UNVERIFIED** that none exists).

**Sources:**
- https://github.com/open-spaced-repetition/ts-fsrs (README v6)
- https://open-spaced-repetition.github.io/ts-fsrs/guide/migration
- https://open-spaced-repetition.github.io/ts-fsrs/guide/optimizer/

---

## 5. Serwist with Next 16 (Turbopack)

- `@serwist/next` is a **webpack plugin**. With Next 16's default Turbopack build it would need `next build --webpack`, so we don't use it.
- **Use `@serwist/turbopack@9.6.0`**, which is Turbopack-native and works through a route handler. The other option, configurator mode (`@serwist/next/config` + `serwist build`), also works with Turbopack but is a two-step build.
```bash
npm i -D @serwist/turbopack esbuild serwist
```
```ts
// next.config.ts
import { withSerwist } from "@serwist/turbopack";
export default withSerwist({ /* nextConfig */ }); // only adds esbuild/esbuild-wasm to serverExternalPackages
```
```ts
// app/serwist/[path]/route.ts
import { createSerwistRoute } from "@serwist/turbopack";
const revision = crypto.randomUUID(); // or git SHA (process.env.VERCEL_GIT_COMMIT_SHA)
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  additionalPrecacheEntries: [{ url: "/~offline", revision }],
  swSrc: "app/sw.ts",
  useNativeEsbuild: true,
});
```
```ts
// app/sw.ts
import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { Serwist } from "serwist";
declare global { interface WorkerGlobalScope extends SerwistGlobalConfig { __SW_MANIFEST: (PrecacheEntry | string)[] | undefined } }
declare const self: ServiceWorkerGlobalScope;
const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST, skipWaiting: true, clientsClaim: true, navigationPreload: true,
  runtimeCaching: defaultCache,
  fallbacks: { entries: [{ url: "/~offline", matcher: ({ request }) => request.destination === "document" }] },
});
serwist.addEventListeners();
```
```tsx
// app/layout.tsx (inside <body>)
import { SerwistProvider } from "@serwist/turbopack/react";
<SerwistProvider swUrl="/serwist/sw.js">{children}</SerwistProvider>
```
```ts
// app/manifest.ts (installability: name, icons 192+512, start_url, display)
import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Primer", short_name: "Primer", description: "Mandarin tutor",
    start_url: "/", display: "standalone", background_color: "#ffffff", theme_color: "#ffffff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
```
**Gotchas:**
- The SW is served at `/serwist/sw.js` with `Service-Worker-Allowed: /`. The provider registers it with scope `/` and `type: "module"` by default.
- **Exclude `/serwist/`, `/manifest.webmanifest` and `/icons/` from the Supabase `proxy.ts` matcher.** Otherwise the auth redirect breaks SW registration.
- The route source says it is "for when NOT using `cacheComponents`", so keep `cacheComponents` off.
- In `tsconfig`, add `"webworker"` to `lib` for `app/sw.ts`. Better: give the SW its own tsconfig so DOM and WebWorker types don't clash (the Turbopack guide doesn't cover this).
- Serwist 10+ will need Next >= 15.

**Sources:**
- https://serwist.pages.dev/docs/next/turbo
- https://serwist.pages.dev/docs/next/config
- https://serwist.pages.dev/docs/next/getting-started
- `@serwist/turbopack@9.6.0` `src/index.ts` and `src/index.react.tsx`
- https://nextjs.org/docs/app/api-reference/file-conventions/metadata/manifest

---

## 6. Supabase SSR auth (@supabase/ssr 0.12.7)

**Env vars:**
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_…`)
- `SUPABASE_SECRET_KEY` (`sb_secret_…`), server only.

**Key notes:**
- Legacy `anon` and `service_role` JWT keys are **deprecated in early 2027**. They keep working until you disable them in the dashboard.
- A secret key sent from a browser (matched by User-Agent) returns **401**.
- The new keys go in the `apikey` header, not `Authorization: Bearer`, because they aren't JWTs.
```ts
// lib/supabase/client.ts
import { createBrowserClient } from "@supabase/ssr";
export const createClient = () =>
  createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);

// lib/supabase/server.ts
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
export async function createClient() {
  const cookieStore = await cookies(); // async in Next 15+/16
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll() { return cookieStore.getAll(); },
      setAll(cookiesToSet, _headers) {
        try { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)); }
        catch { /* called from a Server Component; proxy refreshes sessions */ }
      },
    },
  });
}
```
```ts
// lib/supabase/proxy.ts
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
export async function updateSession(request: NextRequest) {
  let res = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(cookiesToSet, headers) {             // NOTE: 2nd arg `headers` (cache-control) is new; copy it
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        res = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        Object.entries(headers).forEach(([k, v]) => res.headers.set(k, v));
      },
    },
  });
  const { data } = await supabase.auth.getClaims(); // no code between createServerClient and this
  if (!data?.claims && !request.nextUrl.pathname.startsWith("/login") && !request.nextUrl.pathname.startsWith("/auth")) {
    const url = request.nextUrl.clone(); url.pathname = "/login"; return NextResponse.redirect(url);
  }
  return res; // return THIS response object (cookies!)
}

// proxy.ts (project root; Next 16 name; middleware.ts is deprecated)
import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";
export async function proxy(request: NextRequest) { return updateSession(request); }
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|serwist/|manifest.webmanifest|icons/|api/cron/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
```
**Magic link:**
```ts
await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: `${origin}/auth/confirm?next=/learn`, shouldCreateUser: true } });
```
- In the dashboard, set the email template link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`.
- Rate limit: one email per 60 s. Links expire after 1 h.
```ts
// app/auth/confirm/route.ts
import { type EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const token_hash = sp.get("token_hash"); const type = sp.get("type") as EmailOtpType | null;
  const nextParam = sp.get("next") ?? "/"; const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/"; // prevent open redirect
  if (token_hash && type) {
    const { error } = await (await createClient()).auth.verifyOtp({ type, token_hash });
    if (!error) redirect(next);
  }
  redirect("/auth/error");
}
```
**Rules:**
- Protect data with `getClaims()`, never `getSession()` on the server.
- `getUser()` makes a network round-trip and is only needed for fresh user records.
- `proxy.ts` runs **Node.js only**. Edge is not supported.

**Sources:**
- https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=nextjs
- https://supabase.com/docs/guides/api/api-keys
- https://supabase.com/docs/guides/auth/auth-email-passwordless
- https://github.com/supabase/supabase/tree/master/examples/auth/nextjs
- https://github.com/vercel/next.js/tree/canary/examples/with-supabase

---

## 7. Next.js 16 (latest 16.5.0, released 2026-12-02): breaking changes that affect us

### Requirements and tooling
- **Requirements:** Node >= 20.9, TypeScript >= 5.1. Browsers: Chrome/Edge/Firefox 111+, Safari 16.4+.
- **Turbopack is the default** for `next dev` and `next build`.
  - Drop `--turbopack` from our scripts.
  - A custom `webpack` config (including one injected by a plugin) makes `next build` **fail**, unless we pass `--webpack`.
  - `experimental.turbopack` moves to the top-level `turbopack` key.
- **Upgrade codemod:** `npx @next/codemod@canary upgrade latest`. Also run `npx @next/codemod@canary next-async-request-api .`.
- **`next lint` is removed,** and `next build` no longer lints. Our `"lint": "next lint"` script must become `"lint": "eslint ."` (codemod: `npx @next/codemod@canary next-lint-to-eslint-cli .`). The `eslint` key in next.config is removed too. ESLint config is flat config.

### Request APIs
- **Sync request APIs are removed.** `cookies()`, `headers()`, `draftMode()`, `params` and `searchParams` must be awaited.
  - Use the generated helpers: `PageProps<'/x/[id]'>`, `LayoutProps`, `RouteContext` (from `npx next typegen`).
  - `params` and `id` in `opengraph-image` and `icon`, and `id` in `sitemap`, are now Promises.
- **`middleware.ts` becomes `proxy.ts`** and the `export function middleware` becomes `proxy`. Proxy runs Node.js only and the runtime can't be configured. `skipMiddlewareUrlNormalize` is renamed `skipProxyUrlNormalize`.

### Caching
- `revalidateTag(tag)` needs a second argument, for example `revalidateTag(tag, 'max')`.
- New `updateTag()` (Server Actions only; read-your-writes) and `refresh()`.
- `cacheLife` and `cacheTag` are stable (no `unstable_` prefix).
- PPR is now opted into via `cacheComponents: true`. `experimental.dynamicIO` and `experimental.useCache` are removed. **Leave `cacheComponents` off** because of Serwist (section 5).

### Images, config and routing
- `next/image` defaults changed: `minimumCacheTTL` is 4h, `qualities` is `[75]` only, 16 is removed from `imageSizes`, local images with query strings need `localPatterns.search`, and redirects max out at 3.
- `serverRuntimeConfig` and `publicRuntimeConfig` are removed (use env vars). AMP is removed.
- Parallel-route slots require `default.js`.
- `next dev` outputs to `.next/dev`.
- `reactCompiler` is stable but opt-in.

### TypeScript recommendation
- Since 16.3, `next build` type-checks by running the **project-local `tsc` CLI** (`experimental.useTypeScriptCli`, on by default). That supports TS 6 and TS 7. Turning it off on TS 7 makes the build exit.
- **But** `typescript-eslint@8.74` and `eslint-config-next@16.5` peer `typescript >=4.8.4 <6.1.0`.
- **Decision: pin `typescript ~6.0.3`.** Revisit TS 7 when typescript-eslint supports it.
- Vitest doesn't use tsc, so TS 7 wouldn't block tests.

**Sources:**
- https://nextjs.org/docs/app/guides/upgrading/version-16
- https://nextjs.org/docs/app/api-reference/config/next-config-js/useTypeScriptCli
- https://nextjs.org/blog/next-16-5
- `npm view typescript-eslint peerDependencies`

---

## 8. Vitest 5 + MSW 3

```bash
npm i -D vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/dom vite-tsconfig-paths @types/node@24 msw
```
```ts
// vitest.config.mts (official Next.js guide)
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: { environment: "jsdom", setupFiles: ["./vitest.setup.ts"] }, // per-file: // @vitest-environment node
});
```
- jsdom 31 needs Node 24.15+ or 22.22.2+. happy-dom 21 (Node >= 20) is a lighter alternative but isn't the documented path.
- Vitest **does not support async Server Components**. Test those with Playwright E2E.
- jsdom doesn't run App Router navigation.

**MSW 3** (Node >= 22.12) **[ran]**:
```ts
import { http, HttpResponse } from "msw/http";   // v3 subpath (root "msw" still re-exports http in 3.0.9, but docs move it)
import { setupServer } from "msw/node";           // unchanged; browser: setupWorker from "msw/browser"
export const server = setupServer(http.post("https://api.anthropic.com/v1/messages", () => HttpResponse.json({ /* … */ })));
// vitest.setup.ts
beforeAll(() => server.listen({ onUnhandledFrame: "error" })); // v2 name was onUnhandledRequest
afterEach(() => server.resetHandlers()); afterAll(() => server.close());
```
**Other v2 → v3 changes:**
- GraphQL handlers move to `graphql.link()`.
- `handleRequest` is replaced by `getResponse(handlers, request)`.
- `await worker.stop()` now returns a promise.
- Calling `listen()` twice throws.
- The WS `connection` event is renamed `websocket:connection`.
- New `msw/vite` plugin.

**Sources:**
- https://nextjs.org/docs/app/guides/testing/vitest
- https://mswjs.io/docs/migrations/2.x-to-3.x
- npm engines fields

---

## 9. pinyin-pro, Intl.Segmenter, pitchy (all [ran])

### pinyin-pro@3.29.5
```ts
import { pinyin, segment, OutputFormat } from "pinyin-pro";
pinyin("我们一起学中文");                       // "wǒ men yì qǐ xué zhōng wén"  (tone marks, 一/不 sandhi ON by default)
pinyin("学中文", { toneType: "num" });          // "xue2 zhong1 wen2"   toneType: "symbol"(default)|"num"|"none"
pinyin("学中文", { type: "array" });            // ["xué","zhōng","wén"]
pinyin("银行", { type: "all" })[0];             // { origin, pinyin, initial, final, num: 2, polyphonic: [...], isZh, ... }
pinyin(text, { toneSandhi: { yi: true, bu: true, thirdTone: false } }); // thirdTone sandhi default off
segment("我在银行工作", { format: OutputFormat.ZhSegment }); // ["我","在","银行","工","作"]  (only groups dict words)
```
- **Gotcha:** `segment()` only groups polyphone-dictionary words (工作 came back as separate characters), so it is **not a word segmenter**.
- Tone sandhi is applied by default. For the "expected tone" in tone drills, decide whether to use citation tones (`toneSandhi: false`) or spoken tones.
- `segmentit`: 1 = reverse max-match (default), 2 = max probability, 3 = min words.

### Intl.Segmenter (word boundaries)
```ts
const seg = new Intl.Segmenter("zh", { granularity: "word" });
[...seg.segment("我们一起学中文吧")].filter((s) => s.isWordLike).map((s) => s.segment); // isWordLike=false for punctuation/spaces
```
- Node 22 (full ICU) gives `我们/一起/学/中文/吧` **[ran]**.
- Baseline "widely available" since Apr 2024. Chrome and Chrome Android have supported it since 87 (MDN BCD; the version number wasn't re-fetched).
- ICU dictionary segmentation is decent but not HSK-aware. Prefer dictionary longest-match against CC-CEDICT/HSK when splitting vocabulary.

### pitchy@4.1.0 (ESM-only)
```ts
import { PitchDetector } from "pitchy";
const detector = PitchDetector.forFloat32Array(analyser.fftSize); // inputLength must match buffer length
const buf = new Float32Array(detector.inputLength);
analyser.getFloatTimeDomainData(buf);
const [pitchHz, clarity] = detector.findPitch(buf, audioCtx.sampleRate); // 220 Hz sine → [220.00005, 0.99999]
```
- Ignore frames with `clarity < ~0.9`. Optional: `detector.minVolumeDecibels`.
- To grade tones, normalise F0 to semitones relative to the speaker's median and compare the contour shape per syllable.

**Sources:**
- https://github.com/zh-lx/pinyin-pro (and its typings)
- https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Segmenter
- https://github.com/ianprime0509/pitchy

---

## 10. Open data (all URLs returned HTTP 200 on 2026-12-07)

### CC-CEDICT
- **URL:** https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz (a `.zip` is also available)
- Size about 4.0 MB gz. 125,552 entries. Header date 2026-12-06.
- **License: CC BY-SA 4.0.** We must give attribution, and any **derived dictionary data we redistribute must be BY-SA**. App code is not affected.
- Line format: `Trad Simp [pin1 yin1] /gloss1/gloss2/`.

### HSK 3.0 word lists (levels 1 to 9, with 7 to 9 combined as one band)

**Option A (primary, MIT):** `ivankra/hsk30`
- URL: https://raw.githubusercontent.com/ivankra/hsk30/master/hsk30.csv
- 11,092 rows.
- Columns: `ID,Simplified,Traditional,Pinyin,POS,Level,WebNo,WebPinyin,OCR,Variants,CEDICT`.
- `Level` values: `1`(500) `2`(772) `3`(973) `4`(1000) `5`(1071) `6`(1140) `7-9`(5636).
- The repo is MIT. Its copyright lines include "Pleco Inc.", and the source is the official 2021 standard (GF0025-2021).

**Option B (MIT, richer JSON):** `drkameleon/complete-hsk-vocabulary`
- Per-level files (exclusive), with `new/7.json` = 7–9:
  - https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/wordlists/exclusive/new/1.json
  - … up to `…/exclusive/new/7.json`
- Full file: https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json
- Each entry has `simplified, radical, frequency, pos[], forms[{traditional, transcriptions{pinyin,numeric,…}, meanings[]}]`.
- Its `meanings` are derived from CC-CEDICT, so the **BY-SA terms apply to the glosses** even though the repo is MIT.

**Sources:**
- https://www.mdbg.net/chinese/dictionary?page=cc-cedict
- https://github.com/ivankra/hsk30
- https://github.com/drkameleon/complete-hsk-vocabulary

---

## 11. Vercel Cron (daily job)

```json
// vercel.json
{ "$schema": "https://openapi.vercel.sh/vercel.json",
  "crons": [{ "path": "/api/cron/daily", "schedule": "17 3 * * *" }] }
```
```ts
// app/api/cron/daily/route.ts
import type { NextRequest } from "next/server";
export const dynamic = "force-dynamic"; // avoid cached response (cached/redirect responses don't run or log)
export const maxDuration = 300;         // subject to plan function limits
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  // idempotent, reconciliation-based work here
  return Response.json({ ok: true });
}
```
**Gotchas:**
- Vercel sends `Authorization: Bearer $CRON_SECRET` automatically. Use 16+ alphanumeric characters with no whitespace.
- The secret is captured at **build time**. After rotating it, redeploy.
- Requests are `GET` and also carry `x-vercel-cron-schedule`.
- Schedules are in **UTC**.
- Crons run **only on the production deployment**.
- Cron does **not follow redirects.** Exclude `/api/cron/` from the auth `proxy.ts` matcher, and watch out for `trailingSlash`.
- No retries. Delivery is best-effort and can be duplicated, so make the job idempotent and take a lock.
- **Hobby plan:** at most once per day, and it fires anywhere within the scheduled hour.
- Vercel now labels Cron Jobs "legacy, will be migrated to Schedules", but `vercel.json` crons still work.

**Sources:**
- https://vercel.com/docs/cron-jobs/manage-cron-jobs
- https://vercel.com/docs/cron-jobs/usage-and-pricing

---

## UNVERIFIED summary
1. OpenAI: what `idle_timeout_ms` does, and getting `call_id` from the `Location` header for `calls.hangup`.
2. Azure: the exact string format of zh-CN SAPI phonemes in Pronunciation Assessment results (assumed pinyin+tone such as `ni 3`), PA billing as STT plus the $0.30/hr enhanced add-on, and REST short-audio limits.
3. FSRS: whether any browser/WASM optimizer exists.
4. Intl.Segmenter: the exact Chrome Android first version (87).
