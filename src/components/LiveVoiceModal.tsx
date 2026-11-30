import React, { useEffect, useRef, useState, useCallback } from 'react';
import { LiveTranscriptTurn, MaleVoiceId } from '../types';
import {
  MALE_VOICE_OPTIONS,
  SpeechPlayer,
  base64Pcm16ToFloat32,
  float32To16kPcmBase64,
} from '../utils/speech';
import { getWorkspaceClientId } from '../utils/workspaceStorage';
import { HuskyLogo } from './HuskyLogo';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  Volume2,
  Volume1,
  MessageSquareText,
  Send,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';

interface LiveVoiceModalProps {
  isOpen: boolean;
  onClose: (turns: LiveTranscriptTurn[]) => void;
  voiceId: MaleVoiceId;
  onChangeVoice: (voiceId: MaleVoiceId) => void;
  loudBoost: boolean;
  onToggleLoudBoost: () => void;
  authToken?: string | null;
}

type ConnectionState = 'connecting' | 'listening' | 'speaking' | 'muted' | 'error';

function stripLiveThinking(text: string): string {
  return text
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
}

export const LiveVoiceModal: React.FC<LiveVoiceModalProps> = ({
  isOpen,
  onClose,
  voiceId,
  onChangeVoice,
  loudBoost,
  onToggleLoudBoost,
  authToken,
}) => {
  const [connState, setConnState] = useState<ConnectionState>('connecting');
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOn, setIsVideoOn] = useState(false);
  const [showCaptions, setShowCaptions] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [turns, setTurns] = useState<LiveTranscriptTurn[]>([]);
  const [liveUserDraft, setLiveUserDraft] = useState('');
  const [liveModelDraft, setLiveModelDraft] = useState('');
  const [quickText, setQuickText] = useState('');
  const [isFallbackMode, setIsFallbackMode] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  // Mutable refs for real-time audio & video callbacks (zero stale closures)
  const isMutedRef = useRef(isMuted);
  const loudBoostRef = useRef(loudBoost);
  const isVideoOnRef = useRef(isVideoOn);
  const voiceIdRef = useRef(voiceId);
  const isFallbackModeRef = useRef(false);
  const sentReadyRef = useRef(false);
  const fallbackBusyRef = useRef(false);
  const speechRecognitionRef = useRef<any>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoIntervalRef = useRef<any>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const turnsRef = useRef<LiveTranscriptTurn[]>([]);
  const userDraftRef = useRef('');
  const modelDraftRef = useRef('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const captionsEndRef = useRef<HTMLDivElement | null>(null);
  const sessionSeqRef = useRef(0);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isVideoOnRef.current = isVideoOn;
  }, [isVideoOn]);

  useEffect(() => {
    voiceIdRef.current = voiceId;
  }, [voiceId]);

  useEffect(() => {
    loudBoostRef.current = loudBoost;
    if (gainNodeRef.current && outputCtxRef.current) {
      gainNodeRef.current.gain.setTargetAtTime(
        loudBoost ? 2.35 : 1.0,
        outputCtxRef.current.currentTime,
        0.04
      );
    }
  }, [loudBoost]);

  useEffect(() => {
    captionsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, liveUserDraft, liveModelDraft]);

  const stopAllPlayback = useCallback(() => {
    SpeechPlayer.stop();
    if (chatAbortRef.current) {
      try {
        chatAbortRef.current.abort();
      } catch {
        // Ignore abort error
      }
      chatAbortRef.current = null;
    }
    fallbackBusyRef.current = false;
    for (const src of activeSourcesRef.current) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped source
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextPlayTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextPlayTimeRef.current = 0;
    }
  }, []);

  const stopCameraStream = useCallback(() => {
    if (videoIntervalRef.current) {
      clearInterval(videoIntervalRef.current);
      videoIntervalRef.current = null;
    }
    if (videoStreamRef.current) {
      videoStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore
        }
      });
      videoStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCameraStream = useCallback(async () => {
    try {
      stopCameraStream();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera access requires a secure browser context.');
      }
      const vStream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: 'user' },
        audio: false,
      });
      videoStreamRef.current = vStream;
      if (videoRef.current) {
        videoRef.current.srcObject = vStream;
        videoRef.current.play().catch(() => {});
      }
      setIsVideoOn(true);

      // Stream frames at ~1 FPS (1000ms) for smooth real-time vision
      const offscreenCanvas = document.createElement('canvas');
      offscreenCanvas.width = 480;
      offscreenCanvas.height = 360;
      const oCtx = offscreenCanvas.getContext('2d');

      videoIntervalRef.current = setInterval(() => {
        if (!isVideoOnRef.current || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
          return;
        }
        const videoEl = videoRef.current;
        if (!videoEl || videoEl.paused || videoEl.ended || !oCtx) return;

        try {
          oCtx.drawImage(videoEl, 0, 0, 480, 360);
          const dataUrl = offscreenCanvas.toDataURL('image/jpeg', 0.72);
          const base64Jpeg = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
          if (base64Jpeg.length > 100) {
            wsRef.current.send(JSON.stringify({ type: 'video', data: base64Jpeg }));
          }
        } catch {
          // Ignore canvas frame capture error
        }
      }, 1000);
    } catch (err: any) {
      console.warn('Camera access error:', err);
      setIsVideoOn(false);
      setErrorMsg(err?.message || 'Unable to access camera.');
    }
  }, [stopCameraStream]);

  const stopSpeechRecognition = useCallback(() => {
    if (speechRecognitionRef.current) {
      try {
        speechRecognitionRef.current.onresult = null;
        speechRecognitionRef.current.onend = null;
        speechRecognitionRef.current.onerror = null;
        speechRecognitionRef.current.stop();
      } catch {
        // Ignore stop error
      }
      speechRecognitionRef.current = null;
    }
  }, []);

  const stopWsAudioPipeline = useCallback(() => {
    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }

    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore
        }
      });
      micStreamRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }

    if (inputCtxRef.current && inputCtxRef.current.state !== 'closed') {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current && outputCtxRef.current.state !== 'closed') {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    inputAnalyserRef.current = null;
    outputAnalyserRef.current = null;
    gainNodeRef.current = null;
  }, []);

  const teardownSession = useCallback(() => {
    sessionSeqRef.current += 1;
    sentReadyRef.current = false;
    isFallbackModeRef.current = false;
    setIsFallbackMode(false);
    setFallbackNotice(null);
    stopSpeechRecognition();
    stopAllPlayback();
    stopCameraStream();
    stopWsAudioPipeline();
  }, [stopAllPlayback, stopCameraStream, stopSpeechRecognition, stopWsAudioPipeline]);

  const commitDraftTurn = useCallback((role: 'user' | 'model', text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const entry: LiveTranscriptTurn = {
      id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role,
      text: clean,
      timestamp: Date.now(),
    };
    turnsRef.current = [...turnsRef.current, entry];
    setTurns(turnsRef.current);
  }, []);

  const enqueueOutputPcm = useCallback((base64Data: string) => {
    const ctx = outputCtxRef.current;
    const targetNode = gainNodeRef.current;
    if (!ctx || !targetNode) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const float32 = base64Pcm16ToFloat32(base64Data);
    if (float32.length === 0) return;

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(targetNode);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, nextPlayTimeRef.current);
    nextPlayTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    setConnState((prev) => (prev === 'muted' ? 'speaking' : 'speaking'));

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setConnState(isMutedRef.current ? 'muted' : 'listening');
      }
    };

    source.start(startAt);
  }, []);

  const captureCameraFrameAttachment = useCallback(() => {
    if (!isVideoOnRef.current || !videoRef.current) return [];
    const videoEl = videoRef.current;
    if (videoEl.paused || videoEl.ended || videoEl.videoWidth === 0) return [];
    try {
      const c = document.createElement('canvas');
      c.width = 480;
      c.height = 360;
      const ctx = c.getContext('2d');
      if (!ctx) return [];
      ctx.drawImage(videoEl, 0, 0, 480, 360);
      const dataUrl = c.toDataURL('image/jpeg', 0.72);
      return [
        {
          data: dataUrl,
          mimeType: 'image/jpeg',
          name: 'live-camera.jpg',
          kind: 'image' as const,
        },
      ];
    } catch {
      return [];
    }
  }, []);

  const sendFallbackTurnRef = useRef<(text: string) => Promise<void>>(async () => {});

  const startFallbackSpeechRecognition = useCallback(
    (seq: number) => {
      stopSpeechRecognition();
      if (
        typeof window === 'undefined' ||
        !isFallbackModeRef.current ||
        isMutedRef.current ||
        fallbackBusyRef.current ||
        seq !== sessionSeqRef.current
      ) {
        return;
      }
      const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SpeechRec) return;

      try {
        const rec = new SpeechRec();
        rec.continuous = false;
        rec.interimResults = true;
        rec.lang = 'en-US';
        speechRecognitionRef.current = rec;

        rec.onresult = (event: any) => {
          if (seq !== sessionSeqRef.current || !isFallbackModeRef.current) return;
          let interim = '';
          let finalText = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const piece = event.results[i]?.[0]?.transcript || '';
            if (event.results[i]?.isFinal) {
              finalText += piece;
            } else {
              interim += piece;
            }
          }
          if (interim.trim()) {
            userDraftRef.current = interim.trim();
            setLiveUserDraft(userDraftRef.current);
          }
          if (finalText.trim()) {
            userDraftRef.current = '';
            setLiveUserDraft('');
            void sendFallbackTurnRef.current(finalText.trim());
          }
        };

        rec.onerror = (ev: any) => {
          if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
            setFallbackNotice('Microphone dictation unavailable — type below to converse in Voice Mode.');
          }
        };

        rec.onend = () => {
          if (speechRecognitionRef.current === rec) {
            speechRecognitionRef.current = null;
          }
          if (
            seq === sessionSeqRef.current &&
            isFallbackModeRef.current &&
            !isMutedRef.current &&
            !fallbackBusyRef.current &&
            !SpeechPlayer.isSpeaking()
          ) {
            setTimeout(() => startFallbackSpeechRecognition(seq), 250);
          }
        };

        rec.start();
      } catch {
        // Ignore browsers that reject programmatic SpeechRecognition start
      }
    },
    [stopSpeechRecognition]
  );

  const sendFallbackTurn = useCallback(
    async (userText: string) => {
      const clean = userText.trim();
      const seq = sessionSeqRef.current;
      if (!clean || fallbackBusyRef.current) return;

      fallbackBusyRef.current = true;
      stopSpeechRecognition();
      SpeechPlayer.stop();
      setErrorMsg(null);
      commitDraftTurn('user', clean);
      setConnState('connecting');

      const ctrl = new AbortController();
      chatAbortRef.current = ctrl;
      const attachedCamera = captureCameraFrameAttachment();
      const historyMsgs = turnsRef.current.slice(-10).map((t, idx, arr) => ({
        role: t.role,
        text: t.text,
        ...(idx === arr.length - 1 && t.role === 'user' && attachedCamera.length > 0
          ? { images: attachedCamera }
          : {}),
      }));

      let fullReply = '';
      let streamErr = '';
      try {
        const res = await fetch('/api/rio/chat', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Husk9-Workspace-Id': getWorkspaceClientId(),
            'X-Requested-With': 'XMLHttpRequest',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          signal: ctrl.signal,
          body: JSON.stringify({
            modelType: 'rio-flash',
            messages: historyMsgs,
            customSystemInstruction:
              'You are RIO 9.0 in HUSKGENIX Voice Mode. Reply in natural spoken conversational tone, crisp and under 3 sentences unless asked for detail, and avoid raw markdown symbols.',
          }),
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }

        const reader = res.body?.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        const parseLine = (rawLine: string) => {
          const trimmed = rawLine.trim();
          if (!trimmed.startsWith('data:')) return;
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === '[DONE]') return;
          try {
            const parsed = JSON.parse(payload);
            if (parsed.error) {
              streamErr = String(parsed.error);
            } else if (typeof parsed.text === 'string' && parsed.text) {
              fullReply += parsed.text;
              const visible = stripLiveThinking(fullReply);
              modelDraftRef.current = visible;
              setLiveModelDraft(visible);
            }
          } catch {
            // Ignore transient SSE chunk
          }
        };

        if (reader) {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';
            lines.forEach(parseLine);
          }
          buffer += decoder.decode();
          if (buffer.trim()) {
            buffer.split('\n').forEach(parseLine);
          }
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          streamErr = err?.message || 'Unable to generate voice response.';
        }
      } finally {
        if (chatAbortRef.current === ctrl) {
          chatAbortRef.current = null;
        }
        fallbackBusyRef.current = false;
      }

      if (seq !== sessionSeqRef.current) return;

      const cleanReply = stripLiveThinking(fullReply);
      modelDraftRef.current = '';
      setLiveModelDraft('');

      if (streamErr && !cleanReply) {
        setErrorMsg(streamErr);
        setConnState(isMutedRef.current ? 'muted' : 'listening');
        startFallbackSpeechRecognition(seq);
        return;
      }

      if (cleanReply) {
        commitDraftTurn('model', cleanReply);
        setConnState('speaking');
        SpeechPlayer.play(
          cleanReply,
          (playing) => {
            if (seq !== sessionSeqRef.current) return;
            if (playing) {
              setConnState('speaking');
            } else {
              setConnState(isMutedRef.current ? 'muted' : 'listening');
              startFallbackSpeechRecognition(seq);
            }
          },
          { voiceId: voiceIdRef.current, loudBoost: loudBoostRef.current }
        );
      } else {
        setConnState(isMutedRef.current ? 'muted' : 'listening');
        startFallbackSpeechRecognition(seq);
      }
    },
    [authToken, captureCameraFrameAttachment, commitDraftTurn, startFallbackSpeechRecognition, stopSpeechRecognition]
  );

  useEffect(() => {
    sendFallbackTurnRef.current = sendFallbackTurn;
  }, [sendFallbackTurn]);

  const activateFallbackMode = useCallback(
    (reason?: string) => {
      stopWsAudioPipeline();
      isFallbackModeRef.current = true;
      setIsFallbackMode(true);
      setErrorMsg(null);
      setFallbackNotice(
        reason ||
          'Standard Voice Mode Active — speak or type below; camera frames attach automatically when enabled.'
      );
      setConnState(isMutedRef.current ? 'muted' : 'listening');
      startFallbackSpeechRecognition(sessionSeqRef.current);
    },
    [startFallbackSpeechRecognition, stopWsAudioPipeline]
  );

  const startLiveConnection = useCallback(
    async (selectedVoice: MaleVoiceId) => {
      teardownSession();
      const currentSeq = sessionSeqRef.current;

      setErrorMsg(null);
      setConnState('connecting');

      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('Microphone access requires a secure browser context.');
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        if (currentSeq !== sessionSeqRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        micStreamRef.current = stream;

        const AudioClass = window.AudioContext || (window as any).webkitAudioContext;
        const inputCtx: AudioContext = new AudioClass({ sampleRate: 16000 });
        const outputCtx: AudioContext = new AudioClass({ sampleRate: 24000 });
        inputCtxRef.current = inputCtx;
        outputCtxRef.current = outputCtx;

        if (inputCtx.state === 'suspended') await inputCtx.resume();
        if (outputCtx.state === 'suspended') await outputCtx.resume();

        // Output chain: BufferSource -> Gain (Loud Speak boost) -> Compressor -> Analyser -> Speakers
        const compressor = outputCtx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-16, outputCtx.currentTime);
        compressor.knee.setValueAtTime(18, outputCtx.currentTime);
        compressor.ratio.setValueAtTime(6, outputCtx.currentTime);
        compressor.attack.setValueAtTime(0.004, outputCtx.currentTime);
        compressor.release.setValueAtTime(0.18, outputCtx.currentTime);

        const gainNode = outputCtx.createGain();
        gainNode.gain.setValueAtTime(loudBoostRef.current ? 2.35 : 1.0, outputCtx.currentTime);
        gainNodeRef.current = gainNode;

        const outAnalyser = outputCtx.createAnalyser();
        outAnalyser.fftSize = 128;
        outAnalyser.smoothingTimeConstant = 0.78;
        outputAnalyserRef.current = outAnalyser;

        gainNode.connect(compressor);
        compressor.connect(outAnalyser);
        outAnalyser.connect(outputCtx.destination);

        // Input chain: Mic -> InputAnalyser + ScriptProcessor -> WS
        const source = inputCtx.createMediaStreamSource(stream);
        const inAnalyser = inputCtx.createAnalyser();
        inAnalyser.fftSize = 128;
        inAnalyser.smoothingTimeConstant = 0.78;
        inputAnalyserRef.current = inAnalyser;

        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        const silentMonitor = inputCtx.createGain();
        silentMonitor.gain.setValueAtTime(0, inputCtx.currentTime);

        source.connect(inAnalyser);
        inAnalyser.connect(processor);
        processor.connect(silentMonitor);
        silentMonitor.connect(inputCtx.destination);

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(
          `${protocol}//${window.location.host}/api/live-ws?voice=${encodeURIComponent(
            selectedVoice
          )}&wsId=${encodeURIComponent(getWorkspaceClientId())}`
        );
        wsRef.current = ws;

        ws.onopen = () => {
          if (currentSeq !== sessionSeqRef.current) return;
          setConnState(isMutedRef.current ? 'muted' : 'listening');
        };

        ws.onmessage = (event) => {
          if (currentSeq !== sessionSeqRef.current) return;
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'ready') {
              sentReadyRef.current = true;
              setConnState(isMutedRef.current ? 'muted' : 'listening');
            } else if (msg.type === 'fallback') {
              activateFallbackMode(msg.message);
            } else if (msg.type === 'audio' && msg.data) {
              enqueueOutputPcm(msg.data);
            } else if (msg.type === 'inputTranscript' && msg.text) {
              if (modelDraftRef.current.trim()) {
                commitDraftTurn('model', modelDraftRef.current);
                modelDraftRef.current = '';
                setLiveModelDraft('');
              }
              userDraftRef.current += msg.text;
              setLiveUserDraft(userDraftRef.current);
            } else if (msg.type === 'outputTranscript' && msg.text) {
              if (userDraftRef.current.trim()) {
                commitDraftTurn('user', userDraftRef.current);
                userDraftRef.current = '';
                setLiveUserDraft('');
              }
              modelDraftRef.current += msg.text;
              setLiveModelDraft(modelDraftRef.current);
            } else if (msg.type === 'interrupted') {
              stopAllPlayback();
              if (modelDraftRef.current.trim()) {
                commitDraftTurn('model', modelDraftRef.current);
                modelDraftRef.current = '';
                setLiveModelDraft('');
              }
              setConnState(isMutedRef.current ? 'muted' : 'listening');
            } else if (msg.type === 'turnComplete') {
              if (userDraftRef.current.trim()) {
                commitDraftTurn('user', userDraftRef.current);
                userDraftRef.current = '';
                setLiveUserDraft('');
              }
              if (modelDraftRef.current.trim()) {
                commitDraftTurn('model', modelDraftRef.current);
                modelDraftRef.current = '';
                setLiveModelDraft('');
              }
            } else if (msg.type === 'error') {
              setErrorMsg(msg.message || 'Live connection interrupted.');
              setConnState('error');
            }
          } catch {
            // Ignore unparseable WS packet
          }
        };

        ws.onerror = () => {
          if (currentSeq !== sessionSeqRef.current) return;
          if (!sentReadyRef.current) {
            activateFallbackMode('Cloud live audio stream unavailable — switched to Standard Voice Mode & Camera.');
          } else {
            setErrorMsg('Unable to reach live voice server.');
            setConnState('error');
          }
        };

        ws.onclose = () => {
          if (currentSeq !== sessionSeqRef.current || isFallbackModeRef.current) return;
          if (!sentReadyRef.current) {
            activateFallbackMode('Switched to Standard Voice Mode & Camera.');
          } else {
            setErrorMsg((prev) => prev || 'Live voice connection closed. Tap Retry to reconnect.');
            setConnState('error');
          }
        };

        processor.onaudioprocess = (e) => {
          if (currentSeq !== sessionSeqRef.current) return;
          if (isMutedRef.current) return;
          if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;

          const inputData = e.inputBuffer.getChannelData(0);
          const base64Pcm = float32To16kPcmBase64(inputData, inputCtx.sampleRate);
          wsRef.current.send(JSON.stringify({ type: 'audio', data: base64Pcm }));
        };
      } catch (err: any) {
        if (currentSeq !== sessionSeqRef.current) return;
        const friendly =
          err?.name === 'NotAllowedError'
            ? 'Microphone permission denied — using text & camera turn mode instead.'
            : 'Switched to Standard Voice Mode & Camera.';
        activateFallbackMode(friendly);
      }
    },
    [activateFallbackMode, commitDraftTurn, enqueueOutputPcm, stopAllPlayback, teardownSession]
  );

  useEffect(() => {
    if (!isOpen) {
      teardownSession();
      turnsRef.current = [];
      userDraftRef.current = '';
      modelDraftRef.current = '';
      setTurns([]);
      setLiveUserDraft('');
      setLiveModelDraft('');
      setErrorMsg(null);
      setIsMuted(false);
      setIsVideoOn(false);
      return;
    }

    startLiveConnection(voiceId);
    return () => {
      teardownSession();
    };
  }, [isOpen, voiceId, startLiveConnection, teardownSession]);

  // Real-time Canvas Visualizer driven by actual Audio AnalyserNodes
  useEffect(() => {
    if (!isOpen) return;
    let rafId = 0;

    const getRms = (analyser: AnalyserNode | null): number => {
      if (!analyser) return 0;
      const buf = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i];
      return Math.min(1, sum / (buf.length * 140));
    };

    const draw = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          const size = 260;
          if (canvas.width !== size * dpr) {
            canvas.width = size * dpr;
            canvas.height = size * dpr;
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, size, size);

          const outLevel = getRms(outputAnalyserRef.current);
          const inLevel = isMutedRef.current ? 0 : getRms(inputAnalyserRef.current);
          const isSpeaking = outLevel > 0.04 || activeSourcesRef.current.size > 0;
          const level = isSpeaking ? outLevel : inLevel;

          const cx = size / 2;
          const cy = size / 2;
          const baseRadius = 56;
          const activeRadius = baseRadius + level * 36;

          const grad = ctx.createRadialGradient(cx, cy, baseRadius * 0.6, cx, cy, activeRadius + 38);
          if (isSpeaking) {
            grad.addColorStop(0, 'rgba(67, 139, 255, 0.42)');
            grad.addColorStop(0.55, 'rgba(98, 217, 255, 0.20)');
            grad.addColorStop(1, 'rgba(67, 139, 255, 0)');
          } else {
            grad.addColorStop(0, `rgba(67, 139, 255, ${0.15 + level * 0.28})`);
            grad.addColorStop(0.65, `rgba(98, 217, 255, ${0.07 + level * 0.15})`);
            grad.addColorStop(1, 'rgba(67, 139, 255, 0)');
          }

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cx, cy, activeRadius + 38, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = isSpeaking
            ? `rgba(67, 139, 255, ${0.55 + level * 0.42})`
            : `rgba(98, 217, 255, ${0.26 + level * 0.50})`;
          ctx.lineWidth = 2 + level * 2.5;
          ctx.beginPath();
          ctx.arc(cx, cy, activeRadius + 10, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = `rgba(98, 217, 255, ${0.14 + level * 0.32})`;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(cx, cy, activeRadius + 24, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen]);

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    isMutedRef.current = next;
    if (isFallbackModeRef.current) {
      if (next) {
        stopSpeechRecognition();
      } else {
        startFallbackSpeechRecognition(sessionSeqRef.current);
      }
    }
    if (activeSourcesRef.current.size === 0 && !SpeechPlayer.isSpeaking()) {
      setConnState(next ? 'muted' : 'listening');
    }
  };

  const handleToggleVideo = async () => {
    if (isVideoOn) {
      stopCameraStream();
      setIsVideoOn(false);
    } else {
      await startCameraStream();
    }
  };

  const handleSendQuickText = (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickText.trim();
    if (!text) return;
    if (isFallbackModeRef.current) {
      setQuickText('');
      void sendFallbackTurn(text);
      return;
    }
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'text', text }));
    commitDraftTurn('user', text);
    setQuickText('');
  };

  const handleEndSession = () => {
    if (userDraftRef.current.trim()) {
      commitDraftTurn('user', userDraftRef.current);
      userDraftRef.current = '';
    }
    if (modelDraftRef.current.trim()) {
      commitDraftTurn('model', modelDraftRef.current);
      modelDraftRef.current = '';
    }
    const finalTurns = [...turnsRef.current];
    teardownSession();
    onClose(finalTurns);
  };

  if (!isOpen) return null;

  const activeVoice = MALE_VOICE_OPTIONS.find((v) => v.id === voiceId) || MALE_VOICE_OPTIONS[0];
  const statusLabel =
    connState === 'connecting'
      ? 'Connecting Live Voice & Vision...'
      : connState === 'speaking'
      ? `${activeVoice.name} is speaking`
      : connState === 'muted'
      ? 'Microphone muted'
      : connState === 'error'
      ? 'Connection paused'
      : isVideoOn
      ? 'Live Voice & Video Active'
      : 'Listening — speak naturally';

  return (
    <div
      className="fixed inset-0 z-50 h-[100dvh] w-full overflow-hidden flex flex-col justify-between bg-[var(--husk-bg)] husk-canvas-texture text-[var(--husk-text)]"
      role="dialog"
      aria-modal="true"
      aria-label="Voice Mode · HUSKGENIX"
    >
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6 py-3 border-b border-[var(--husk-border)] husk-glass-panel shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <HuskyLogo size={28} />
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight truncate">Voice Mode · HUSKGENIX</div>
            <div className="text-[11px] text-[#2563EB] dark:text-[#62D9FF] truncate">
              {statusLabel}
            </div>
          </div>
        </div>

        {/* Voice Selector & Loud Boost */}
        <div className="flex items-center gap-1.5 sm:gap-2 max-w-full overflow-x-auto no-scrollbar shrink-0">
          <div className="flex items-center rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] p-0.5">
            {MALE_VOICE_OPTIONS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => onChangeVoice(v.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs transition-colors whitespace-nowrap ${
                  voiceId === v.id
                    ? 'husk-btn-primary'
                    : 'font-medium text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)]'
                }`}
                title={`${v.name} — ${v.description}`}
              >
                {v.name}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleLoudBoost}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              loudBoost
                ? 'bg-[#438BFF]/15 border-[#438BFF]/50 text-[#2563EB] dark:text-[#62D9FF]'
                : 'bg-[var(--husk-surface-2)] border-[var(--husk-border)] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
            }`}
            title={loudBoost ? 'Loud Speak boost active' : 'Standard volume'}
          >
            {loudBoost ? <Volume2 className="w-4 h-4" /> : <Volume1 className="w-4 h-4" />}
            <span className="hidden sm:inline">{loudBoost ? 'Loud Speak' : 'Normal'}</span>
          </button>
        </div>
      </div>

      {/* Center Stage: Reactive Voice Orb or Camera Preview + Live Transcript */}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-3 sm:px-4 py-3 sm:py-4 gap-3 sm:gap-4 overflow-y-auto overflow-x-hidden overscroll-contain">
        {/* Stage Container: Voice Orb or Live Camera Feed */}
        <div className="relative w-[176px] h-[176px] sm:w-[260px] sm:h-[260px] flex items-center justify-center shrink-0">
          <canvas
            ref={canvasRef}
            className="absolute inset-0 w-full h-full pointer-events-none z-0"
          />

          {/* Live Camera Preview PiP */}
          <div
            className={`absolute inset-4 rounded-full overflow-hidden border-2 border-[#438BFF]/60 shadow-[0_0_24px_rgba(67,139,255,0.24)] bg-[#09090B] transition-opacity duration-300 z-10 ${
              isVideoOn ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="w-full h-full object-cover -scale-x-100"
            />
            <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-[#09090B]/85 border border-[#438BFF]/40 backdrop-blur-md px-2.5 py-0.5 rounded-full text-[9px] font-bold text-[#62D9FF] uppercase tracking-wider">
              Live Cam
            </div>
          </div>

          {/* Center Voice Avatar Button (visible when camera is off) */}
          <button
            type="button"
            onClick={() => {
              if (connState === 'speaking') {
                stopAllPlayback();
                setConnState(isMuted ? 'muted' : 'listening');
              } else {
                handleToggleMute();
              }
            }}
            className={`relative z-20 w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-[var(--husk-surface)] border border-[#438BFF]/40 shadow-xl flex flex-col items-center justify-center gap-1 hover:scale-[1.03] active:scale-[0.98] transition-[opacity,transform,border-color] cursor-pointer ${
              isVideoOn ? 'opacity-25 hover:opacity-100' : 'opacity-100'
            }`}
            title={connState === 'speaking' ? 'Tap to interrupt RIO 9.0 ULTRA' : 'Tap to mute/unmute'}
          >
            <HuskyLogo size={48} className={connState === 'speaking' ? 'scale-105 transition-transform' : ''} />
            <span className="text-[11px] font-bold text-[#2563EB] dark:text-[#62D9FF]">
              {activeVoice.name}
            </span>
          </button>
        </div>

        {/* Status or Error Banner */}
        {errorMsg ? (
          <div className="max-w-md w-full rounded-2xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-500 dark:text-rose-300 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => startLiveConnection(voiceId)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500 text-white font-semibold shrink-0 hover:bg-rose-600 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : isFallbackMode && fallbackNotice ? (
          <div className="max-w-lg w-full rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2 text-[11px] text-emerald-300 text-center leading-relaxed">
            {fallbackNotice}
          </div>
        ) : (
          <p className="text-xs text-[var(--husk-text-muted)] text-center max-w-md">
            <span className="text-[#2563EB] dark:text-[#62D9FF] font-semibold">{activeVoice.name}</span> · {activeVoice.tagline} — Talk naturally or turn on the camera for live visual reasoning.
          </p>
        )}

        {/* Live Transcript Feed */}
        {showCaptions && (
          <div className="w-full max-w-2xl flex-1 min-h-[100px] max-h-[220px] overflow-y-auto overscroll-contain rounded-2xl husk-glass-panel p-3.5 space-y-2.5 text-sm">
            {turns.length === 0 && !liveUserDraft && !liveModelDraft ? (
              <div className="h-full flex items-center justify-center text-xs text-[var(--husk-text-muted)] text-center py-6">
                Live conversation captions and visual insights appear here...
              </div>
            ) : (
              <>
                {turns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed ${
                        turn.role === 'user'
                          ? 'bg-[var(--husk-bubble-user)] text-[var(--husk-text)] border border-[#438BFF]/30'
                          : 'bg-[var(--husk-surface-2)] text-[var(--husk-text)] border border-[var(--husk-border)]'
                      }`}
                    >
                      <span className="block text-[10px] font-semibold text-[#2563EB] dark:text-[#62D9FF] mb-0.5">
                        {turn.role === 'user' ? 'You' : `RIO 9.0 ULTRA (${activeVoice.name})`}
                      </span>
                      {turn.text}
                    </div>
                  </div>
                ))}

                {liveUserDraft && (
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed bg-[var(--husk-bubble-user)] text-[var(--husk-text)] border border-[#438BFF]/45">
                      <span className="block text-[10px] font-semibold text-[#2563EB] dark:text-[#62D9FF] mb-0.5">You</span>
                      {liveUserDraft}
                    </div>
                  </div>
                )}

                {liveModelDraft && (
                  <div className="flex justify-start">
                    <div className="max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed bg-[var(--husk-surface-2)] text-[var(--husk-text)] border border-[#438BFF]/35">
                      <span className="block text-[10px] font-semibold text-[#2563EB] dark:text-[#62D9FF] mb-0.5">
                        RIO 9.0 ULTRA ({activeVoice.name})
                      </span>
                      {liveModelDraft}
                    </div>
                  </div>
                )}
              </>
            )}
            <div ref={captionsEndRef} />
          </div>
        )}
      </div>

      {/* Bottom Controls Dock */}
      <div className="border-t border-[var(--husk-border)] husk-glass-panel px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3">
        {/* Quick Text Input */}
        <form
          onSubmit={handleSendQuickText}
          className="max-w-xl mx-auto flex items-center gap-2 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] focus-within:border-[#438BFF] px-3 py-1.5 transition-colors"
        >
          <input
            type="text"
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            placeholder="Type a message or ask about your camera view..."
            className="flex-1 bg-transparent text-xs sm:text-sm text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] outline-none min-w-0"
          />
          <button
            type="submit"
            disabled={!quickText.trim()}
            className="p-2 rounded-xl husk-btn-primary disabled:opacity-40 transition-colors shrink-0"
            title="Send text"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>

        {/* Call Controls */}
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-5">
          <button
            type="button"
            onClick={() => setShowCaptions((v) => !v)}
            className={`min-w-[48px] min-h-[48px] px-3 rounded-2xl border flex items-center justify-center gap-2 text-xs font-medium transition-colors ${
              showCaptions
                ? 'bg-[#438BFF]/15 border-[#438BFF]/50 text-[#2563EB] dark:text-[#62D9FF]'
                : 'bg-[var(--husk-surface-2)] border-[var(--husk-border)] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
            }`}
            title={showCaptions ? 'Hide captions' : 'Show captions'}
          >
            <MessageSquareText className="w-5 h-5" />
            <span className="hidden sm:inline">Captions</span>
          </button>

          <button
            type="button"
            onClick={handleToggleVideo}
            className={`min-w-[52px] min-h-[52px] px-4 rounded-2xl flex items-center justify-center gap-2 text-xs font-semibold transition-colors shadow-md ${
              isVideoOn
                ? 'husk-btn-primary'
                : 'bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-[var(--husk-text)]'
            }`}
            title={isVideoOn ? 'Turn camera off' : 'Turn camera on for live video feed'}
          >
            {isVideoOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5 text-[#438BFF] dark:text-[#62D9FF]" />}
            <span className="hidden sm:inline">{isVideoOn ? 'Cam On' : 'Camera'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            className={`min-w-[52px] min-h-[52px] px-4 rounded-2xl flex items-center justify-center gap-2 text-xs font-semibold transition-colors shadow-md ${
              isMuted
                ? 'bg-amber-500/20 border border-amber-500/50 text-amber-400'
                : 'bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-[var(--husk-text)]'
            }`}
            title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5 text-[#438BFF] dark:text-[#62D9FF]" />}
            <span className="hidden sm:inline">{isMuted ? 'Muted' : 'Mic On'}</span>
          </button>

          <button
            type="button"
            onClick={handleEndSession}
            className="min-w-[52px] min-h-[52px] px-5 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center gap-2 text-xs font-semibold shadow-md transition-colors"
            title="End live session"
          >
            <PhoneOff className="w-5 h-5" />
            <span>End</span>
          </button>
        </div>
      </div>
    </div>
  );
};
