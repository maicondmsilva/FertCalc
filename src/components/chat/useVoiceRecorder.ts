import { useCallback, useEffect, useRef, useState } from 'react';

/** Duração máxima de uma mensagem de voz (segundos). */
export const MAX_VOICE_SECONDS = 300;

// Chrome/Firefox gravam webm/ogg (opus); Safari grava mp4 (aac).
const PREFERRED_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
];

const EXTENSION: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/aac': 'aac',
};

/** Tipo sem os codecs ("audio/webm;codecs=opus" → "audio/webm"), como o armazenamento aceita. */
export const baseMimeType = (type: string) => type.split(';')[0].trim().toLowerCase();

export const voiceRecordingSupported = () =>
  typeof window !== 'undefined' &&
  typeof window.MediaRecorder !== 'undefined' &&
  Boolean(navigator.mediaDevices?.getUserMedia);

export type VoiceRecorderState = 'idle' | 'recording' | 'error';

/**
 * Grava uma mensagem de voz pelo microfone. `stop` devolve o arquivo pronto para
 * enviar como anexo; `cancel` descarta. Para sozinho ao chegar em 5 minutos.
 */
export function useVoiceRecorder(onLimitReached?: (file: File) => void) {
  const [state, setState] = useState<VoiceRecorderState>('idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const recorderRef = useRef<globalThis.MediaRecorder | null>(null);
  const streamRef = useRef<globalThis.MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const resolveRef = useRef<((file: File | null) => void) | null>(null);
  const discardRef = useRef(false);
  const limitRef = useRef(onLimitReached);
  limitRef.current = onLimitReached;

  const cleanup = useCallback(() => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
    setSeconds(0);
    setState('idle');
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const finish = useCallback((): Promise<File | null> => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      cleanup();
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      resolveRef.current = resolve;
      recorder.stop();
    });
  }, [cleanup]);

  const start = useCallback(async () => {
    if (!voiceRecordingSupported()) {
      setError('Este navegador não grava áudio.');
      setState('error');
      return;
    }
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = PREFERRED_TYPES.find((type) =>
        globalThis.MediaRecorder.isTypeSupported(type)
      );
      const recorder = new globalThis.MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      discardRef.current = false;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const type = baseMimeType(recorder.mimeType || mimeType || 'audio/webm');
        const blob = new Blob(chunksRef.current, { type });
        const file =
          discardRef.current || blob.size === 0
            ? null
            : new File([blob], `audio-${Date.now()}.${EXTENSION[type] ?? 'webm'}`, { type });
        cleanup();
        const resolve = resolveRef.current;
        resolveRef.current = null;
        if (resolve) resolve(file);
        else if (file) limitRef.current?.(file);
      };
      recorder.start(250);
      setState('recording');
      setSeconds(0);
      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        setSeconds(elapsed);
        if (elapsed >= MAX_VOICE_SECONDS && recorder.state === 'recording') recorder.stop();
      }, 250);
    } catch {
      cleanup();
      setError('Não foi possível usar o microfone. Libere o acesso no navegador.');
      setState('error');
    }
  }, [cleanup]);

  const cancel = useCallback(() => {
    discardRef.current = true;
    void finish();
  }, [finish]);

  return { state, seconds, error, start, stop: finish, cancel };
}

/** "1:05" */
export const formatDuration = (totalSeconds: number) => {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
};
