/**
 * Browser side of an OpenAI Realtime (GA) voice session over WebRTC (API_NOTES §1):
 * mic track → RTCPeerConnection, model audio → an <audio> element, JSON events over
 * the "oai-events" data channel, SDP exchanged with /v1/realtime/calls using only
 * the ephemeral `ek_…` secret minted by /api/realtime/session.
 *
 * Client-enforced limits (the API's own max is 60 min, so we must cap ourselves):
 *  - idle: close after `idleSeconds` (90) with no speech from either side,
 *  - cap:  close after `maxSeconds` (15 min, or the scene's 4-minute budget).
 * Push-to-talk and mute both work by toggling the mic track, so no audio leaves the
 * device while muted. A dropped connection is reported as "dropped": ephemeral keys
 * are single-use, so the caller mints a new one and reconnects with a recap.
 */
import { applyEvent, emptyTranscript, type Emitted, type TranscriptState } from "./events";

export type ConnState = "idle" | "connecting" | "live" | "dropped" | "closed";
export type CloseReason = "user" | "idle" | "cap" | "dropped" | "error";

export type RealtimeHandlers = {
  onState?: (s: ConnState) => void;
  onTranscript?: (t: TranscriptState) => void;
  onEmitted?: (e: Emitted) => void;
  onSpeaking?: (who: "user" | "assistant" | null) => void;
  onClosed?: (reason: CloseReason, seconds: number) => void;
};

export type ConnectOptions = {
  clientSecret: string;
  idleSeconds: number;
  maxSeconds: number;
  pushToTalk?: boolean;
  /** Earlier lines to replay after a reconnect, so the character keeps the thread. */
  recap?: { role: "user" | "assistant"; text: string }[];
  /** Override for tests. */
  endpoint?: string;
};

export class RealtimeConnection {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private mic: MediaStream | null = null;
  private audio: HTMLAudioElement | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private transcript: TranscriptState = emptyTranscript();
  private startedAt = 0;
  private lastActivity = 0;
  private muted = false;
  private pttHeld = false;
  private opts: ConnectOptions | null = null;
  private closed = false;
  state: ConnState = "idle";

  constructor(private h: RealtimeHandlers = {}) {}

  private set(s: ConnState) { this.state = s; this.h.onState?.(s); }

  get seconds(): number { return this.startedAt ? (Date.now() - this.startedAt) / 1000 : 0; }

  async connect(o: ConnectOptions): Promise<void> {
    this.opts = o;
    this.set("connecting");
    const pc = new RTCPeerConnection();
    this.pc = pc;
    this.audio = new Audio();
    this.audio.autoplay = true;
    pc.ontrack = (e) => { if (this.audio) this.audio.srcObject = e.streams[0] ?? null; };
    pc.onconnectionstatechange = () => {
      if (this.closed) return;
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected") this.drop();
    };
    this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const track = this.mic.getAudioTracks()[0]!;
    pc.addTrack(track, this.mic);
    this.applyMic();
    const dc = pc.createDataChannel("oai-events");
    this.dc = dc;
    dc.onmessage = (e) => this.onEvent(e.data);
    dc.onopen = () => {
      // Replay the recap (reconnects) as plain conversation items, then let him speak.
      for (const line of o.recap ?? []) {
        this.send({ type: "conversation.item.create", item: { type: "message", role: line.role, content: [{ type: line.role === "user" ? "input_text" : "output_text", text: line.text }] } });
      }
    };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const res = await fetch(o.endpoint ?? "https://api.openai.com/v1/realtime/calls", {
      method: "POST",
      body: offer.sdp,
      headers: { Authorization: `Bearer ${o.clientSecret}`, "Content-Type": "application/sdp" },
    });
    if (!res.ok) { this.close("error"); throw new Error(`Realtime connect failed (${res.status})`); }
    await pc.setRemoteDescription({ type: "answer", sdp: await res.text() });
    this.startedAt ||= Date.now();
    this.lastActivity = Date.now();
    this.set("live");
    this.timer ??= setInterval(() => this.tick(), 1000);
  }

  private tick() {
    if (!this.opts || this.state !== "live") return;
    if (this.seconds >= this.opts.maxSeconds) this.close("cap");
    else if ((Date.now() - this.lastActivity) / 1000 >= this.opts.idleSeconds) this.close("idle");
  }

  private onEvent(data: unknown) {
    let ev: unknown;
    try { ev = typeof data === "string" ? JSON.parse(data) : data; } catch { return; }
    const type = (ev as { type?: string }).type ?? "";
    if (type === "response.output_audio.delta" || type === "input_audio_buffer.speech_started") this.lastActivity = Date.now();
    if (type === "input_audio_buffer.speech_started") this.h.onSpeaking?.("user");
    if (type === "response.output_audio.delta") this.h.onSpeaking?.("assistant");
    if (type === "response.output_audio.done" || type === "input_audio_buffer.speech_stopped") this.h.onSpeaking?.(null);
    const { state, emitted } = applyEvent(this.transcript, ev);
    if (state !== this.transcript) { this.transcript = state; this.h.onTranscript?.(state); }
    for (const e of emitted) this.h.onEmitted?.(e);
  }

  send(event: Record<string, unknown>) {
    if (this.dc?.readyState === "open") this.dc.send(JSON.stringify(event));
  }

  /** A system nudge (scene wrap-up) followed by a response, so the character acts on it now. */
  nudge(text: string) {
    this.send({ type: "conversation.item.create", item: { type: "message", role: "system", content: [{ type: "input_text", text }] } });
    this.send({ type: "response.create" });
  }

  private applyMic() {
    const track = this.mic?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !this.muted && (!this.opts?.pushToTalk || this.pttHeld);
  }

  setMuted(m: boolean) { this.muted = m; this.applyMic(); }
  setPushToTalk(on: boolean) { if (this.opts) this.opts.pushToTalk = on; this.applyMic(); }
  /** Push-to-talk: the mic is live only while held; on release the VAD closes the turn. */
  pttDown() { this.pttHeld = true; this.lastActivity = Date.now(); this.send({ type: "response.cancel" }); this.applyMic(); }
  pttUp() { this.pttHeld = false; this.applyMic(); }

  private drop() {
    if (this.closed) return;
    this.teardown();
    this.set("dropped");
  }

  private teardown() {
    this.dc?.close();
    this.pc?.close();
    this.mic?.getTracks().forEach((t) => t.stop());
    if (this.audio) { this.audio.pause(); this.audio.srcObject = null; }
    this.dc = null; this.pc = null; this.mic = null;
  }

  close(reason: CloseReason = "user") {
    if (this.closed) return;
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.teardown();
    this.set("closed");
    this.h.onClosed?.(reason, this.seconds);
  }

  /** Reuse this object after a drop: new secret, same clock and transcript. */
  async reconnect(clientSecret: string, recap: ConnectOptions["recap"]): Promise<void> {
    if (!this.opts || this.closed) return;
    await this.connect({ ...this.opts, clientSecret, recap });
  }
}

export function webrtcSupported(): boolean {
  return typeof window !== "undefined" && typeof RTCPeerConnection !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}
