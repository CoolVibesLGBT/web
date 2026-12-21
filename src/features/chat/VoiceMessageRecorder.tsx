import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Mic, RotateCcw, Square, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import TelegramIcon from './TelegramIcon';
import VoiceMessagePlayer from './VoiceMessagePlayer';

const recordingFormats = [
  { mimeType: 'audio/mp4', extension: 'm4a' },
  { mimeType: 'audio/webm', extension: 'webm' },
  { mimeType: 'audio/ogg', extension: 'ogg' },
];

type RecordingSession = { recorder?: MediaRecorder; stoppedAt?: number };
type Phase = 'idle' | 'requesting' | 'recording' | 'stopping' | 'preview' | 'error';

function releaseRecorder(recorder?: MediaRecorder) {
  if (!recorder) return;
  recorder.onstop = recorder.ondataavailable = recorder.onerror = null;
  if (recorder.state !== 'inactive') recorder.stop();
  recorder.stream.getTracks().forEach(track => track.stop());
}

export default function VoiceMessageRecorder({ children, canRecord, disabled, busy, onStart, onSend }: {
  children: ReactNode;
  canRecord: boolean;
  disabled: boolean;
  busy: boolean;
  onStart: () => void;
  onSend: (file: File) => Promise<boolean | undefined>;
}) {
  const { t } = useTranslation('common');
  const [phase, setPhase] = useState<Phase>('idle');
  const [draft, setDraft] = useState<{ file: File; url: string; duration: number } | null>(null);
  const [sendFailed, setSendFailed] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const sessionRef = useRef<RecordingSession | null>(null);
  const sendingRef = useRef(false);
  const micRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => () => {
    const session = sessionRef.current;
    sessionRef.current = null;
    releaseRecorder(session?.recorder);
  }, []);
  useEffect(() => () => { if (draft) URL.revokeObjectURL(draft.url); }, [draft]);
  useEffect(() => {
    if (phase !== 'recording') return;
    const startedAt = performance.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((performance.now() - startedAt) / 1000)), 250);
    return () => window.clearInterval(timer);
  }, [phase]);

  const reset = useCallback(() => {
    const session = sessionRef.current;
    sessionRef.current = null;
    releaseRecorder(session?.recorder);
    setDraft(null);
    setSendFailed(false);
    setPhase('idle');
  }, []);

  useEffect(() => {
    if (!canRecord) reset();
  }, [canRecord, reset]);

  useEffect(() => {
    if (phase === 'requesting') cancelRef.current?.focus();
  }, [phase]);

  const cancel = () => {
    if (sendingRef.current) return;
    reset();
    requestAnimationFrame(() => micRef.current?.focus());
  };

  const start = async () => {
    if (sessionRef.current) return;
    onStart();
    const session: RecordingSession = {};
    sessionRef.current = session;
    setSeconds(0);
    setPhase('requesting');

    let stream: MediaStream | undefined;
    try {
      const format = typeof MediaRecorder !== 'undefined'
        ? recordingFormats.find(({ mimeType }) => MediaRecorder.isTypeSupported(mimeType))
        : undefined;
      if (!format || !navigator.mediaDevices?.getUserMedia) throw new Error('Audio recording unavailable');
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (sessionRef.current !== session) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const recorder = new MediaRecorder(stream, { mimeType: format.mimeType });
      const startedAt = performance.now();
      session.recorder = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        releaseRecorder(recorder);
        sessionRef.current = null;
        setPhase('error');
      };
      recorder.onstop = () => {
        releaseRecorder(recorder);
        sessionRef.current = null;
        if (!chunks.length) {
          setPhase('error');
          return;
        }
        const file = new File(chunks, `voice-message.${format.extension}`, { type: format.mimeType });
        const duration = ((session.stoppedAt ?? performance.now()) - startedAt) / 1000;
        setDraft({ file, url: URL.createObjectURL(file), duration });
        setPhase('preview');
      };
      recorder.start();
      setPhase('recording');
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      if (sessionRef.current !== session) return;
      releaseRecorder(session.recorder);
      sessionRef.current = null;
      setPhase('error');
    }
  };

  const stop = () => {
    const session = sessionRef.current;
    const recorder = session?.recorder;
    if (!session || recorder?.state !== 'recording') return;
    session.stoppedAt = performance.now();
    setPhase('stopping');
    recorder.stop();
  };

  const send = async () => {
    if (!draft || sendingRef.current) return;
    sendingRef.current = true;
    setSendFailed(false);
    try {
      if (await onSend(draft.file)) {
        reset();
        requestAnimationFrame(() => micRef.current?.focus());
      }
      else setSendFailed(true);
    } catch {
      setSendFailed(true);
    } finally {
      sendingRef.current = false;
    }
  };

  const voiceLabel = t('messages.voice_message');
  if (phase === 'idle') return (
    <>
      {children}
      {canRecord && <button ref={micRef} type="button" className="cv-chat-mic" aria-label={voiceLabel} disabled={disabled} onClick={() => void start()}>
        <Mic aria-hidden="true" />
      </button>}
    </>
  );

  const isPreview = phase === 'preview';
  const hasError = phase === 'error';
  const isStopping = phase === 'stopping';
  const actionLabel = isPreview ? t('messages.send') : hasError ? t('emoticons.retry') : t('messages.voice_stop');
  const handleAction = isPreview ? () => void send() : hasError ? () => void start() : stop;

  return (
    <div className="cv-chat-voice-controls" role="group" aria-label={voiceLabel} aria-busy={busy}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); cancel(); } }}>
      <button ref={cancelRef} type="button" className="cv-chat-voice-cancel" aria-label={t('app.cancel')} disabled={busy} onClick={cancel}>
        <X aria-hidden="true" />
      </button>
      {(phase === 'requesting' || phase === 'stopping') && <p role="status">{t('emoticons.loading')}</p>}
      {phase === 'recording' && <p className="cv-chat-voice-status"><span aria-hidden="true" />{t('messages.voice_recording')} <bdi>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</bdi></p>}
      {draft && <VoiceMessagePlayer url={draft.url} blob={draft.file} recordedDuration={draft.duration} />}
      {phase === 'error' && <p role="alert">{t('messages.voice_recording_error')}</p>}
      {phase !== 'requesting' && (
        <button type="button" className={isPreview ? 'cv-chat-send' : hasError ? undefined : 'cv-chat-voice-stop'}
          aria-label={actionLabel} aria-disabled={isStopping || undefined} disabled={busy} onClick={isStopping ? undefined : handleAction}>
          {isPreview ? <TelegramIcon name="logo" /> : hasError ? <RotateCcw aria-hidden="true" /> : <Square aria-hidden="true" fill="currentColor" />}
        </button>
      )}
      {sendFailed && <p className="cv-chat-voice-error" role="alert">{t('chat_actions.action_failed')}</p>}
    </div>
  );
}
