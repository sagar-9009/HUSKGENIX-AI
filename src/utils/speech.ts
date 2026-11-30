import { MaleVoiceId } from '../types';
import { getWorkspaceClientId } from './workspaceStorage';

export interface MaleVoiceOption {
  id: MaleVoiceId;
  name: string;
  tagline: string;
  description: string;
}

export const MALE_VOICE_OPTIONS: MaleVoiceOption[] = [
  {
    id: 'orion',
    name: 'Orion',
    tagline: 'Warm Charismatic',
    description: 'Smooth, resonant baritone with calm confidence',
  },
  {
    id: 'atlas',
    name: 'Atlas',
    tagline: 'Deep Studio',
    description: 'Rich, grounded cinematic male presence',
  },
  {
    id: 'leo',
    name: 'Leo',
    tagline: 'Crisp & Confident',
    description: 'Articulate modern male tone with upbeat warmth',
  },
];

// ==========================================
// PCM 16-bit Encoding & Decoding (Live Chat)
// ==========================================

/**
 * Downsamples Float32 audio from `inputSampleRate` to 16kHz mono 16-bit LE PCM base64.
 */
export function float32To16kPcmBase64(input: Float32Array, inputSampleRate: number): string {
  const targetRate = 16000;
  let samples: Float32Array;

  if (inputSampleRate === targetRate) {
    samples = input;
  } else {
    const ratio = inputSampleRate / targetRate;
    const outputLength = Math.max(1, Math.floor(input.length / ratio));
    samples = new Float32Array(outputLength);
    for (let i = 0; i < outputLength; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = input[idx] ?? 0;
      const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
      samples[i] = s0 + (s1 - s0) * frac;
    }
  }

  const pcmBuffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(pcmBuffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }

  const bytes = new Uint8Array(pcmBuffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Decodes base64 raw 16-bit little-endian PCM (24kHz) into Float32Array [-1, 1].
 */
export function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLength = binary.length - (binary.length % 2);
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = byteLength / 2;
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

// ==========================================
// Neural TTS + Loud Speak Web Audio Amplifier
// ==========================================

export type SpeechStatus = 'idle' | 'loading' | 'playing';

type StatusSubscriber = (status: SpeechStatus, messageId?: string | null) => void;

export class SpeechPlayer {
  private static audioCtx: AudioContext | null = null;
  private static gainNode: GainNode | null = null;
  private static compressorNode: DynamicsCompressorNode | null = null;
  private static activeSource: AudioBufferSourceNode | null = null;
  private static activeAbort: AbortController | null = null;
  private static activeUtterance: SpeechSynthesisUtterance | null = null;
  private static currentToggleCb: ((playing: boolean) => void) | null = null;
  private static currentMessageId: string | null = null;
  private static status: SpeechStatus = 'idle';
  private static activeVoiceId: MaleVoiceId = 'orion';
  private static loudBoostEnabled = true;
  private static playSessionCounter = 0;
  private static audioCache = new Map<string, ArrayBuffer>();
  private static subscribers = new Set<StatusSubscriber>();
  private static authToken: string | null = null;

  static setAuthToken(token: string | null) {
    this.authToken = token || null;
  }

  static subscribe(fn: StatusSubscriber): () => void {
    this.subscribers.add(fn);
    fn(this.status, this.currentMessageId);
    return () => {
      this.subscribers.delete(fn);
    };
  }

  private static notify(status: SpeechStatus, messageId: string | null = null) {
    this.status = status;
    this.currentMessageId = messageId;
    for (const fn of this.subscribers) {
      try {
        fn(status, messageId);
      } catch {
        // Ignore subscriber error
      }
    }
  }

  static setPreferences(voiceId: MaleVoiceId, loudBoost: boolean) {
    this.activeVoiceId = voiceId;
    this.loudBoostEnabled = loudBoost;
    if (this.gainNode && this.audioCtx) {
      this.gainNode.gain.setTargetAtTime(loudBoost ? 2.25 : 1.0, this.audioCtx.currentTime, 0.03);
    }
  }

  static getStatus(): { status: SpeechStatus; messageId: string | null } {
    return { status: this.status, messageId: this.currentMessageId };
  }

  private static ensureAudioGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioClass) return null;

    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      this.audioCtx = new AudioClass();
      this.compressorNode = this.audioCtx.createDynamicsCompressor();
      this.compressorNode.threshold.setValueAtTime(-16, this.audioCtx.currentTime);
      this.compressorNode.knee.setValueAtTime(18, this.audioCtx.currentTime);
      this.compressorNode.ratio.setValueAtTime(6, this.audioCtx.currentTime);
      this.compressorNode.attack.setValueAtTime(0.004, this.audioCtx.currentTime);
      this.compressorNode.release.setValueAtTime(0.18, this.audioCtx.currentTime);

      this.gainNode = this.audioCtx.createGain();
      this.gainNode.gain.setValueAtTime(this.loudBoostEnabled ? 2.25 : 1.0, this.audioCtx.currentTime);

      this.compressorNode.connect(this.gainNode);
      this.gainNode.connect(this.audioCtx.destination);
    }

    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }

    if (this.gainNode) {
      this.gainNode.gain.setTargetAtTime(
        this.loudBoostEnabled ? 2.25 : 1.0,
        this.audioCtx.currentTime,
        0.03
      );
    }

    return this.audioCtx;
  }

  static cleanSpeechText(text: string): string {
    return text
      .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/```[\s\S]*?```/g, ' Code block omitted for listening. ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[*_#~>|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  static async play(
    text: string,
    onToggle?: (isPlaying: boolean) => void,
    options?: { voiceId?: MaleVoiceId; loudBoost?: boolean; messageId?: string }
  ) {
    if (typeof window === 'undefined') {
      onToggle?.(false);
      return;
    }

    const cleanText = this.cleanSpeechText(text);
    if (!cleanText) {
      onToggle?.(false);
      return;
    }

    const voiceId = options?.voiceId ?? this.activeVoiceId;
    const loudBoost = options?.loudBoost ?? this.loudBoostEnabled;
    const messageId = options?.messageId ?? null;
    this.loudBoostEnabled = loudBoost;

    this.stop();
    const sessionToken = ++this.playSessionCounter;
    this.currentToggleCb = onToggle ?? null;
    this.notify('loading', messageId);

    // Initialize AudioContext synchronously inside user gesture if possible
    const ctx = this.ensureAudioGraph();
    const cacheKey = `${voiceId}::${cleanText.slice(0, 2400)}`;

    const abortController = new AbortController();
    this.activeAbort = abortController;

    try {
      let wavArrayBuffer = this.audioCache.get(cacheKey);

      if (!wavArrayBuffer) {
        const res = await fetch('/api/rio/tts', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Husk9-Workspace-Id': getWorkspaceClientId(),
            'X-Requested-With': 'XMLHttpRequest',
            ...(this.authToken ? { Authorization: `Bearer ${this.authToken}` } : {}),
          },
          signal: abortController.signal,
          body: JSON.stringify({ text: cleanText, voiceId }),
        });

        if (!res.ok) {
          throw new Error(`TTS HTTP ${res.status}`);
        }

        const payload = await res.json();
        if (!payload?.audio) {
          throw new Error('Missing audio payload');
        }

        const binary = atob(payload.audio);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        wavArrayBuffer = bytes.buffer;

        if (this.audioCache.size >= 15) {
          const oldestKey = this.audioCache.keys().next().value;
          if (oldestKey) this.audioCache.delete(oldestKey);
        }
        this.audioCache.set(cacheKey, wavArrayBuffer);
      }

      if (sessionToken !== this.playSessionCounter || abortController.signal.aborted) {
        return;
      }

      if (!ctx || !this.compressorNode) {
        throw new Error('Web Audio context unavailable');
      }

      // Decode a fresh copy because decodeAudioData detaches the ArrayBuffer
      const decoded = await ctx.decodeAudioData(wavArrayBuffer.slice(0));

      if (sessionToken !== this.playSessionCounter || abortController.signal.aborted) {
        return;
      }

      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.connect(this.compressorNode);

      source.onended = () => {
        if (sessionToken !== this.playSessionCounter) return;
        this.activeSource = null;
        this.activeAbort = null;
        const cb = this.currentToggleCb;
        this.currentToggleCb = null;
        this.notify('idle', null);
        cb?.(false);
      };

      this.activeSource = source;
      this.notify('playing', messageId);
      onToggle?.(true);
      source.start(0);
    } catch (err: any) {
      if (abortController.signal.aborted || sessionToken !== this.playSessionCounter) {
        return;
      }
      // Graceful browser SpeechSynthesis fallback with male voice selection
      this.playBrowserMaleFallback(cleanText, sessionToken, messageId, onToggle);
    }
  }

  private static playBrowserMaleFallback(
    cleanText: string,
    sessionToken: number,
    messageId: string | null,
    onToggle?: (isPlaying: boolean) => void
  ) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.notify('idle', null);
      onToggle?.(false);
      return;
    }

    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(cleanText);
    u.rate = 0.98;
    u.pitch = 0.88; // Deeper warm male pitch
    u.volume = 1.0;

    const speakWithVoices = () => {
      if (sessionToken !== this.playSessionCounter) return;
      const voices = window.speechSynthesis.getVoices();
      const preferredMaleNames = ['daniel', 'alex', 'david', 'mark', 'matthew', 'arthur', 'oliver', 'guy', 'christopher', 'ryan', 'male'];
      const maleVoice =
        voices.find(
          (v) =>
            v.lang.startsWith('en') &&
            preferredMaleNames.some((name) => v.name.toLowerCase().includes(name))
        ) || voices.find((v) => v.lang.startsWith('en'));

      if (maleVoice) {
        u.voice = maleVoice;
      }

      u.onstart = () => {
        if (sessionToken !== this.playSessionCounter) return;
        this.notify('playing', messageId);
        onToggle?.(true);
      };

      u.onend = () => {
        if (sessionToken !== this.playSessionCounter) return;
        this.activeUtterance = null;
        const cb = this.currentToggleCb;
        this.currentToggleCb = null;
        this.notify('idle', null);
        cb?.(false);
      };

      u.onerror = () => {
        if (sessionToken !== this.playSessionCounter) return;
        this.activeUtterance = null;
        const cb = this.currentToggleCb;
        this.currentToggleCb = null;
        this.notify('idle', null);
        cb?.(false);
      };

      this.activeUtterance = u;
      window.speechSynthesis.speak(u);
    };

    const initialVoices = window.speechSynthesis.getVoices();
    if (initialVoices.length === 0 && typeof window.speechSynthesis.addEventListener === 'function') {
      let started = false;
      const startOnce = () => {
        if (started) return;
        started = true;
        window.speechSynthesis.removeEventListener('voiceschanged', startOnce);
        speakWithVoices();
      };
      window.speechSynthesis.addEventListener('voiceschanged', startOnce);
      setTimeout(startOnce, 160);
    } else {
      speakWithVoices();
    }
  }

  static stop() {
    this.playSessionCounter += 1;

    if (this.activeAbort) {
      try {
        this.activeAbort.abort();
      } catch {
        // Ignore abort errors
      }
      this.activeAbort = null;
    }

    if (this.activeSource) {
      try {
        this.activeSource.onended = null;
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Ignore stop errors
      }
      this.activeSource = null;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      this.activeUtterance = null;
    }

    const cb = this.currentToggleCb;
    this.currentToggleCb = null;
    if (this.status !== 'idle') {
      this.notify('idle', null);
    }
    cb?.(false);
  }

  static isSpeaking(): boolean {
    return (
      this.status === 'playing' ||
      this.status === 'loading' ||
      (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking)
    );
  }
}

// Speech Recognition (Voice input for chat prompt)
export class VoiceDictation {
  private recognition: any = null;
  private isListening: boolean = false;

  constructor(
    private onResult: (transcript: string) => void,
    private onStatus: (listening: boolean) => void,
    private onError?: (message: string) => void
  ) {
    try {
      if (typeof window === 'undefined') return;
      const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRec) {
        this.recognition = new SpeechRec();
        this.recognition.continuous = true;
        this.recognition.interimResults = true;
        this.recognition.lang = 'en-US';

        this.recognition.onstart = () => {
          this.isListening = true;
          this.onStatus(true);
        };

        this.recognition.onresult = (event: any) => {
          let transcript = '';
          for (let i = event.resultIndex; i < event.results.length; ++i) {
            transcript += event.results[i][0].transcript;
          }
          if (transcript.trim()) {
            this.onResult(transcript);
          }
        };

        this.recognition.onerror = (e: any) => {
          console.warn('Speech recognition error', e);
          this.isListening = false;
          this.onStatus(false);
        };

        this.recognition.onend = () => {
          this.isListening = false;
          this.onStatus(false);
        };
      }
    } catch {
      this.recognition = null;
    }
  }

  toggle() {
    if (!this.recognition) {
      this.onError?.('Voice dictation is not supported in this browser.');
      return;
    }

    if (this.isListening) {
      try {
        this.recognition.stop();
      } catch {
        // Ignore stop error
      }
      this.isListening = false;
      this.onStatus(false);
    } else {
      try {
        this.recognition.start();
      } catch (e) {
        console.error('Failed to start recognition', e);
        this.isListening = false;
        this.onStatus(false);
        this.onError?.('Unable to start microphone dictation.');
      }
    }
  }

  stop() {
    if (this.recognition && this.isListening) {
      try {
        this.recognition.stop();
      } catch {
        // Ignore stop error
      }
      this.isListening = false;
      this.onStatus(false);
    }
  }
}
