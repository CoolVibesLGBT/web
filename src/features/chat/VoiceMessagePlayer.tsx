import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Pause, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const waveformBarCount = 40;
const maxWaveformBytes = 2 * 1024 * 1024;
let waveformDecoder: OfflineAudioContext | undefined;

async function readWaveform(blob: Blob) {
  waveformDecoder ??= new OfflineAudioContext(1, 1, 12000);
  const buffer = await waveformDecoder.decodeAudioData(await blob.arrayBuffer());
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
  const peaks = Array.from({ length: waveformBarCount }, (_, index) => {
    const start = Math.floor(index * buffer.length / waveformBarCount);
    const end = Math.floor((index + 1) * buffer.length / waveformBarCount);
    const step = Math.max(1, Math.floor((end - start) / 64));
    let peak = 0;
    for (const samples of channels) {
      for (let sample = start; sample < end; sample += step) {
        peak = Math.max(peak, Math.abs(samples[sample]));
      }
    }
    return peak;
  });
  const maxPeak = Math.max(.01, ...peaks);
  return { duration: buffer.duration, bars: peaks.map(peak => 10 + 90 * Math.sqrt(peak / maxPeak)) };
}

function formatTime(seconds: number) {
  const wholeSeconds = Math.floor(seconds);
  return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, '0')}`;
}

export default function VoiceMessagePlayer({ url, blob, recordedDuration = 0, variant = 'composer', unavailable = false, selecting = false, meta }: {
  url?: string;
  blob?: Blob;
  recordedDuration?: number;
  variant?: 'composer' | 'bubble';
  unavailable?: boolean;
  selecting?: boolean;
  meta?: ReactNode;
}) {
  const { t } = useTranslation('common');
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [mediaDuration, setMediaDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [waveform, setWaveform] = useState<Awaited<ReturnType<typeof readWaveform>>>();
  const duration = mediaDuration || waveform?.duration || recordedDuration;
  const progress = duration > 0 ? position / duration : 0;
  const hasError = failed || unavailable;

  useEffect(() => {
    const audio = audioRef.current;
    return () => { audio?.pause(); };
  }, [url]);

  useEffect(() => {
    if (!blob || blob.size > maxWaveformBytes || typeof OfflineAudioContext === 'undefined') return;
    let active = true;
    void readWaveform(blob).then(result => {
      if (active) setWaveform(result);
    }).catch(() => {});
    return () => { active = false; };
  }, [blob]);

  const syncDuration = (audio: HTMLAudioElement) => {
    // Some MediaRecorder WebM blobs report Infinity even though the recording is complete.
    setMediaDuration(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0);
  };

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    try {
      await audio.play();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setFailed(true);
    }
  };

  return (
    <div className="cv-chat-voice-player" data-variant={variant} data-selecting={selecting || undefined}
      role="group" aria-label={t('messages.voice_message')} aria-busy={!url && !unavailable}
      onClick={event => event.stopPropagation()}
      onTouchStart={event => { if (!selecting && event.target instanceof Element && event.target.closest('button, input')) event.stopPropagation(); }}>
      {url && <audio ref={audioRef} src={url} preload="metadata" hidden
        onLoadedMetadata={event => { syncDuration(event.currentTarget); setReady(true); }}
        onDurationChange={event => syncDuration(event.currentTarget)}
        onTimeUpdate={event => setPosition(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={event => { event.currentTarget.currentTime = 0; setPosition(0); setPlaying(false); }}
        onError={() => setFailed(true)} />}
      {!hasError && (
        <button type="button" className="cv-chat-voice-play" aria-label={t(playing ? 'messages.voice_pause' : 'messages.voice_play')}
          disabled={!url} tabIndex={selecting ? -1 : undefined}
          onClick={() => void togglePlayback()}>
          {playing ? <Pause aria-hidden="true" fill="currentColor" strokeWidth={0} /> : <Play aria-hidden="true" fill="currentColor" strokeWidth={0} />}
        </button>
      )}
      <div className="cv-chat-voice-track">
        {hasError ? <span className="cv-chat-voice-error-label" role="alert">{t('messages.media_load_error')}</span> : (
          <div className="cv-chat-voice-timeline" style={{ '--cv-voice-progress': `${Math.min(progress, 1) * 100}%` } as CSSProperties}>
            {waveform ? <div className="cv-chat-voice-waveform" aria-hidden="true">
              {waveform.bars.map((height, index) => <span key={index} style={{ height: `${height}%` }}
                data-played={progress >= (index + .5) / waveformBarCount || undefined} />)}
            </div> : <span className="cv-chat-voice-track-line" aria-hidden="true" />}
            <input type="range" className="cv-chat-voice-seek" min={0} max={duration} step="any"
              value={Math.min(position, duration)} disabled={!ready || duration <= 0} tabIndex={selecting ? -1 : undefined}
              aria-label={t('messages.voice_seek')} aria-valuetext={`${formatTime(position)} / ${formatTime(duration)}`}
              onChange={event => {
                if (!audioRef.current) return;
                audioRef.current.currentTime = event.currentTarget.valueAsNumber;
                setPosition(audioRef.current.currentTime);
              }} />
          </div>
        )}
        {(!hasError || meta) && <div className="cv-chat-voice-caption">
          {!hasError && <bdi className="cv-chat-voice-time" aria-hidden="true">
            {playing || position > 0 ? formatTime(position) : duration > 0 ? formatTime(duration) : '–:––'}
          </bdi>}
          {meta}
        </div>}
      </div>
    </div>
  );
}
