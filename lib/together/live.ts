import { openRoomChannel, type PeerState, type RoomChannel, type RoomEvent } from "./channel";
import type { Role } from "./link";

/**
 * One Together connection per tab (phase 7b), kept alive across Enter → Capture → Keep:
 *  - the room line (presence, ping/pong, host events),
 *  - a shared clock (offset to the host's clock, for the synced countdown, T5),
 *  - the WebRTC peer: both cameras as video, plus a data channel for the photos.
 *
 * WebRTC: the host makes every offer (photo line + one video line for both cameras), the
 * guest only answers, so offers never collide. Signals travel on the room line; a host
 * watchdog re-offers if the line doesn't come up.
 */

export const HELLO_MS = 2000;
export const GONE_AFTER_MS = 6500;
const PING_MS = 2500;
/** Data channel messages are cut into chunks (browsers cap one message at ~256 KB). */
const CHUNK = 60_000;

export type MyState = Omit<PeerState, "instance">;

export interface Partner {
  state: PeerState;
  /** Round trip over the room line, ms (null until measured). */
  latency: number | null;
  /** False after silence or a goodbye. */
  here: boolean;
}

/** Photos and clips sent over the data channel. */
export type DataMessage =
  | { t: "shot"; pose: number; take: number; url: string }
  | { t: "clip"; pose: number; take: number; frames: string[] };

export interface LiveSnapshot {
  partner: Partner | null;
  remoteStream: MediaStream | null;
  /** "new" | "connecting" | "connected" | "disconnected" | "failed" | "closed" */
  video: RTCPeerConnectionState | "none";
  dataOpen: boolean;
}

type Listener = () => void;

const randomId = () => Math.random().toString(36).slice(2, 10);

export class TogetherLive {
  readonly code: string;
  readonly role: Role;
  readonly instance = randomId();
  private channel: RoomChannel;
  private me: MyState | null = null;
  private lastSeen = 0;
  private pings = new Map<number, number>();
  private nextPing = 1;
  private offsets: number[] = [];
  private timers: number[] = [];
  private snapshot: LiveSnapshot = { partner: null, remoteStream: null, video: "none", dataOpen: false };
  private listeners = new Set<Listener>();
  private eventListeners = new Set<(e: RoomEvent) => void>();
  private dataListeners = new Set<(m: DataMessage) => void>();
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private partnerInstance: string | null = null;
  private pendingIce: (RTCIceCandidateInit | null)[] = [];
  private watchdog?: number;
  private localStream: MediaStream | null = null;
  private iceServers: RTCIceServer[] = [];
  private chunks = new Map<string, string[]>();

  constructor(code: string, role: Role, channel: RoomChannel = openRoomChannel(code, role)) {
    this.code = code;
    this.role = role;
    this.channel = channel;
    this.channel.listen((e) => this.onEvent(e));
    this.timers.push(
      window.setInterval(() => {
        this.hello();
        if (this.lastSeen && Date.now() - this.lastSeen > GONE_AFTER_MS) this.markGone();
      }, HELLO_MS),
      window.setInterval(() => this.ping(), PING_MS),
    );
  }

  /* ----- subscriptions (useSyncExternalStore) ----- */

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  getSnapshot = () => this.snapshot;
  onRoomEvent(l: (e: RoomEvent) => void) {
    this.eventListeners.add(l);
    return () => void this.eventListeners.delete(l);
  }
  onData(l: (m: DataMessage) => void) {
    this.dataListeners.add(l);
    return () => void this.dataListeners.delete(l);
  }
  private update(patch: Partial<LiveSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((l) => l());
  }

  /* ----- presence ----- */

  setMe(state: MyState | null) {
    const changed = JSON.stringify(state) !== JSON.stringify(this.me);
    this.me = state;
    if (changed) this.hello();
  }

  private hello() {
    if (this.me) this.channel.send({ type: "hello", from: this.role, state: { ...this.me, instance: this.instance }, sentAt: Date.now() });
  }

  private markGone() {
    const p = this.snapshot.partner;
    if (p?.here) this.update({ partner: { ...p, here: false } });
  }

  /** Room events from this side (host commands, consent). */
  send(e: RoomEvent) {
    this.channel.send(e);
  }

  /* ----- shared clock (T5) ----- */

  private ping() {
    const id = this.nextPing++;
    this.pings.set(id, performance.now());
    this.channel.send({ type: "ping", from: this.role, id, sentAt: Date.now() });
  }

  /** The host's clock as seen here (host: own clock). */
  hostNow(): number {
    if (this.role === "host" || this.offsets.length === 0) return Date.now();
    const sorted = [...this.offsets].sort((a, b) => a - b);
    return Date.now() + sorted[Math.floor(sorted.length / 2)];
  }

  /** ms from now until host-clock time `at`. */
  untilHostTime(at: number): number {
    return at - this.hostNow();
  }

  /* ----- incoming ----- */

  private onEvent(e: RoomEvent) {
    switch (e.type) {
      case "hello": {
        const fresh = Date.now() - this.lastSeen > GONE_AFTER_MS;
        this.lastSeen = Date.now();
        const p = this.snapshot.partner;
        // A new page load on their side: the old video line is dead.
        if (this.partnerInstance && this.partnerInstance !== e.state.instance) this.resetPeer();
        this.partnerInstance = e.state.instance;
        this.update({ partner: { state: e.state, latency: p?.latency ?? null, here: true } });
        if (fresh) this.hello();
        this.ensurePeer();
        break;
      }
      case "ping":
        this.channel.send({ type: "pong", from: this.role, id: e.id, sentAt: e.sentAt, at: Date.now() });
        break;
      case "pong": {
        const t0 = this.pings.get(e.id);
        this.pings.delete(e.id);
        if (t0 === undefined) break;
        const rtt = performance.now() - t0;
        // Their clock at the moment the pong arrived ≈ e.at + rtt / 2.
        if (e.from === "host") {
          this.offsets = [...this.offsets.slice(-6), e.at + rtt / 2 - Date.now()];
        }
        const p = this.snapshot.partner;
        if (p) this.update({ partner: { ...p, latency: Math.max(1, Math.round(rtt)) } });
        break;
      }
      case "leave":
        this.lastSeen = 0;
        this.markGone();
        this.resetPeer();
        break;
      case "signal":
        if (e.to === this.instance) void this.onSignal(e);
        break;
    }
    this.eventListeners.forEach((l) => l(e));
  }

  /* ----- WebRTC ----- */

  setIceServers(servers: RTCIceServer[]) {
    this.iceServers = servers;
  }

  /** The camera to send. Called whenever a page gets the stream. */
  setLocalStream(stream: MediaStream | null) {
    if (!stream || stream === this.localStream) return;
    this.localStream = stream;
    this.attachTrack();
  }

  /** Puts our camera on the one video line (no renegotiation needed). */
  private attachTrack() {
    const track = this.localStream?.getVideoTracks()[0];
    const tr = this.pc?.getTransceivers()[0];
    if (track && tr && tr.sender.track !== track) void tr.sender.replaceTrack(track).catch(() => undefined);
  }

  private ensurePeer() {
    if (this.pc || !this.partnerInstance) return this.pc;
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc = pc;
    this.pendingIce = [];
    const to = () => this.partnerInstance ?? "";

    pc.onicecandidate = (ev) => this.channel.send({ type: "signal", from: this.role, to: to(), candidate: ev.candidate?.toJSON() ?? null });
    pc.ontrack = (ev) => this.pc === pc && this.update({ remoteStream: ev.streams[0] ?? new MediaStream([ev.track]) });
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      this.update({ video: pc.connectionState });
      // A dropped line: the host starts over (the guest follows its new offer).
      if (this.role === "host" && pc.connectionState === "failed") this.restart();
    };

    if (this.role === "host") {
      // The host opens everything in one offer: the photo line and one video line
      // carrying both cameras (one each way). The guest only ever answers.
      this.useData(pc.createDataChannel("booth", { ordered: true }));
      pc.addTransceiver("video", { direction: "sendrecv" });
      this.attachTrack();
      pc.onnegotiationneeded = async () => {
        try {
          await pc.setLocalDescription();
          if (pc.localDescription) this.channel.send({ type: "signal", from: this.role, to: to(), description: pc.localDescription.toJSON() });
        } catch {
          // The watchdog below starts over if this never connects.
        }
      };
      // Watchdog: no line after a while (lost signal, closed tab) → new offer.
      window.clearTimeout(this.watchdog);
      this.watchdog = window.setTimeout(() => {
        if (this.pc === pc && pc.connectionState !== "connected") this.restart();
      }, 12_000);
    } else {
      pc.ondatachannel = (ev) => this.useData(ev.channel);
    }
    this.update({ video: pc.connectionState });
    return pc;
  }

  private useData(dc: RTCDataChannel) {
    // Events from a line we already dropped are ignored.
    dc.onopen = () => this.dc === dc && this.update({ dataOpen: true });
    dc.onclose = () => this.dc === dc && this.update({ dataOpen: false });
    dc.onmessage = (ev) => this.dc === dc && this.onChunk(String(ev.data));
    this.dc = dc;
    if (dc.readyState === "open") this.update({ dataOpen: true });
  }

  /** Host: tear the line down and offer again (the partner is still in the room). */
  private restart() {
    this.resetPeer();
    if (this.snapshot.partner?.here) this.ensurePeer();
  }

  private async onSignal(e: Extract<RoomEvent, { type: "signal" }>) {
    let pc = this.ensurePeer();
    if (!pc) return;
    try {
      if (e.description?.type === "offer" && this.role === "guest") {
        // The host offers once per line, so any second offer means it started over.
        if (pc.signalingState !== "stable" || pc.remoteDescription) {
          this.resetPeer();
          pc = this.ensurePeer()!;
        }
        await pc.setRemoteDescription(e.description);
        // Answer on the host's video line with our camera already on it.
        for (const tr of pc.getTransceivers()) if (tr.receiver.track.kind === "video" && tr.direction !== "sendrecv") tr.direction = "sendrecv";
        this.attachTrack();
        await pc.setLocalDescription();
        if (pc.localDescription) this.channel.send({ type: "signal", from: this.role, to: this.partnerInstance ?? "", description: pc.localDescription.toJSON() });
        await this.flushIce(pc);
      } else if (e.description?.type === "answer" && this.role === "host") {
        if (pc.signalingState !== "have-local-offer") return;
        await pc.setRemoteDescription(e.description);
        await this.flushIce(pc);
      } else if (e.candidate !== undefined) {
        // Candidates can arrive before the description they belong to: hold them.
        if (!pc.remoteDescription) this.pendingIce.push(e.candidate);
        else await pc.addIceCandidate(e.candidate ?? undefined).catch(() => undefined);
      }
    } catch {
      // Signalling hiccup: the host's watchdog starts over.
    }
  }

  private async flushIce(pc: RTCPeerConnection) {
    const queued = this.pendingIce;
    this.pendingIce = [];
    for (const c of queued) await pc.addIceCandidate(c ?? undefined).catch(() => undefined);
  }

  private resetPeer() {
    this.dc?.close();
    this.pc?.close();
    this.dc = null;
    this.pc = null;
    this.pendingIce = [];
    window.clearTimeout(this.watchdog);
    this.update({ remoteStream: null, video: "none", dataOpen: false });
  }

  /* ----- data channel: photos ----- */

  /** Sends a photo/clip to the other side; false if the line isn't open. */
  sendData(m: DataMessage): boolean {
    const dc = this.dc;
    if (!dc || dc.readyState !== "open") return false;
    const text = JSON.stringify(m);
    const id = randomId();
    const n = Math.ceil(text.length / CHUNK);
    for (let i = 0; i < n; i++) dc.send(JSON.stringify({ id, i, n, d: text.slice(i * CHUNK, (i + 1) * CHUNK) }));
    return true;
  }

  private onChunk(raw: string) {
    try {
      const c = JSON.parse(raw) as { id: string; i: number; n: number; d: string };
      const parts = this.chunks.get(c.id) ?? new Array<string>(c.n);
      parts[c.i] = c.d;
      this.chunks.set(c.id, parts);
      if (parts.filter((p) => p !== undefined).length < c.n) return;
      this.chunks.delete(c.id);
      const m = JSON.parse(parts.join("")) as DataMessage;
      this.dataListeners.forEach((l) => l(m));
    } catch {
      // A broken message is dropped; the sender retries on retake.
    }
  }

  close() {
    this.channel.send({ type: "leave", from: this.role });
    this.timers.forEach((t) => window.clearInterval(t));
    this.resetPeer();
    this.channel.close();
    this.listeners.clear();
    this.eventListeners.clear();
    this.dataListeners.clear();
  }
}

let live: TogetherLive | null = null;

/** This tab's connection for a room (created on first use, kept across pages). */
export function getLive(code: string, role: Role): TogetherLive {
  if (live && (live.code !== code || live.role !== role)) {
    live.close();
    live = null;
  }
  live ??= new TogetherLive(code, role);
  return live;
}

/** Leave the room for good (new strip, leaving the booth). */
export function closeLive() {
  live?.close();
  live = null;
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => live?.send({ type: "leave", from: live.role }));
}
