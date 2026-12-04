import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { formatDuration } from './useVoiceRecorder';

const BARS = 34;

/** Barras fixas por mensagem (a onda é só visual; a altura vem do id). */
function waveHeights(seed: string): number[] {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return Array.from({ length: BARS }, (_, index) => {
    hash = (hash * 1103515245 + 12345 + index) >>> 0;
    return 5 + (hash % 18);
  });
}

/** Player de mensagem de voz: play/pausa, onda com o andamento e tempo. */
export default function ChatAudioPlayer({
  id,
  src,
  mine,
}: {
  id: string;
  src: string;
  mine: boolean;
}) {
  const audioRef = useRef<globalThis.HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const heights = useMemo(() => waveHeights(id), [id]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => setCurrent(audio.currentTime);
    const onEnd = () => {
      setPlaying(false);
      setCurrent(0);
    };
    const onMeta = () => {
      // Áudio gravado no Chrome (webm) chega sem duração: força o cálculo uma vez.
      if (!Number.isFinite(audio.duration)) {
        audio.currentTime = 1e7;
        const fix = () => {
          audio.removeEventListener('timeupdate', fix);
          setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
          audio.currentTime = 0;
        };
        audio.addEventListener('timeupdate', fix);
      } else {
        setDuration(audio.duration);
      }
    };
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnd);
    audio.addEventListener('loadedmetadata', onMeta);
    return () => {
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnd);
      audio.removeEventListener('loadedmetadata', onMeta);
    };
  }, [src]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      void audio.play().then(
        () => setPlaying(true),
        () => setPlaying(false)
      );
    }
  };

  const progress = duration > 0 ? Math.min(1, current / duration) : 0;
  const played = Math.round(progress * BARS);

  return (
    <div className="flex w-64 max-w-full items-center gap-2 py-1">
      <audio ref={audioRef} src={src} preload="metadata" />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'Pausar áudio' : 'Ouvir áudio'}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
          mine ? 'bg-white text-emerald-700' : 'bg-sky-600 text-white'
        }`}
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
      </button>
      <button
        type="button"
        aria-label="Avançar ou voltar o áudio"
        className="flex h-7 min-w-0 flex-1 items-center gap-[2px]"
        onClick={(event) => {
          const audio = audioRef.current;
          if (!audio || !(duration > 0)) return;
          const box = event.currentTarget.getBoundingClientRect();
          audio.currentTime = ((event.clientX - box.left) / box.width) * duration;
        }}
      >
        {heights.map((height, index) => (
          <span
            key={index}
            className={`w-[3px] rounded-full ${
              index < played
                ? mine
                  ? 'bg-white'
                  : 'bg-sky-600'
                : mine
                  ? 'bg-white/40'
                  : 'bg-stone-300'
            }`}
            style={{ height }}
          />
        ))}
      </button>
      <span
        className={`shrink-0 text-[11px] tabular-nums ${mine ? 'text-emerald-100' : 'text-stone-500'}`}
      >
        {playing || current > 0
          ? `${formatDuration(current)} / ${formatDuration(duration)}`
          : formatDuration(duration)}
      </span>
    </div>
  );
}
