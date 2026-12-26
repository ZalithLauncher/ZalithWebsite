import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Download, FileAudio, Loader2, Upload, X } from 'lucide-react';
import {
  AUDIO_TRANSCRIBE_MAX_FILE_SIZE,
  AUDIO_TRANSCRIBE_MAX_SECONDS,
  TranscribeError,
  transcribeAudioToNbs,
} from '../../lib/nbs/transcribe';
import type { TranscribeMode, TranscribeSensitivity } from '../../lib/nbs/transcribe';

interface SelectedAudio {
  file: File;
  fileName: string;
  size: number;
}

interface ConvertedNbs {
  name: string;
  url: string;
  size: number;
  noteCount: number;
  duration: number;
  bpm: number;
}

const formatTime = (seconds: number): string => {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const total = Math.floor(safe);
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${secs.toString().padStart(2, '0')}`;
};

const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const sanitizeFileName = (name: string): string => {
  const cleaned = name.replace(/[\\/:*?"<>|]/g, '_').trim();
  return cleaned || 'transcribed-song';
};

const isSupportedAudio = (file: File): boolean => {
  if (file.type.startsWith('audio/')) return true;
  return /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name);
};

const AudioToNbsConverter = () => {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<SelectedAudio | null>(null);
  const [mode, setMode] = useState<TranscribeMode>('poly');
  const [sensitivity, setSensitivity] = useState<TranscribeSensitivity>('normal');
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ConvertedNbs | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (result) URL.revokeObjectURL(result.url);
    };
  }, [result]);

  const handleFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      setError(null);
      const file = files[0];
      if (!isSupportedAudio(file)) {
        setError(t('tools.audio.invalidFile', { name: file.name }));
        return;
      }
      if (file.size > AUDIO_TRANSCRIBE_MAX_FILE_SIZE) {
        setError(
          t('tools.audio.fileTooLarge', {
            name: file.name,
            size: Math.round(AUDIO_TRANSCRIBE_MAX_FILE_SIZE / (1024 * 1024)),
          }),
        );
        return;
      }
      setSelected({ file, fileName: file.name, size: file.size });
      setResult(null);
    },
    [t],
  );

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    handleFiles(files);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    handleFiles(files);
  };

  const handleRemove = () => {
    setSelected(null);
    setResult(null);
    setError(null);
    setProgress(0);
  };

  const handleConvert = useCallback(async () => {
    if (!selected) return;
    setError(null);
    setIsConverting(true);
    setProgress(0);
    try {
      const baseName = selected.fileName.replace(/\.[^.]+$/, '');
      const output = await transcribeAudioToNbs(selected.file, {
        title: baseName,
        mode,
        sensitivity,
        onProgress: setProgress,
      });
      const name = `${sanitizeFileName(baseName)}.nbs`;
      const url = URL.createObjectURL(output.blob);
      setResult({
        name,
        url,
        size: output.blob.size,
        noteCount: output.noteCount,
        duration: output.duration,
        bpm: output.bpm,
      });
    } catch (conversionError) {
      if (conversionError instanceof TranscribeError) {
        if (conversionError.code === 'too-long') {
          setError(
            t('tools.audio.tooLong', {
              minutes: Math.round(AUDIO_TRANSCRIBE_MAX_SECONDS / 60),
            }),
          );
        } else if (conversionError.code === 'no-notes') {
          setError(t('tools.audio.noNotes'));
        } else if (conversionError.code === 'decode-failed') {
          setError(t('tools.audio.decodeFailed', { name: selected.fileName }));
        } else {
          setError(t('tools.audio.failed'));
        }
      } else {
        console.error('Audio transcription failed', conversionError);
        setError(t('tools.audio.failed'));
      }
    } finally {
      setIsConverting(false);
    }
  }, [mode, selected, sensitivity, t]);

  const percent = Math.round(progress * 100);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
      <section className="rounded-2xl border border-[var(--divider)]/30 bg-[var(--bg)]/80 backdrop-blur-md p-5 sm:p-6">
        <div className="mb-4">
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-1)]">
            {t('tools.audio.title')}
          </h2>
          <p className="text-sm text-[var(--text-2)] mt-1">{t('tools.audio.subtitle')}</p>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept=".mp3,.wav,.ogg,.m4a,.aac,.flac,audio/*"
          className="hidden"
          onChange={handleFileInput}
        />

        {!selected ? (
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`rounded-xl border border-dashed p-8 text-center transition-colors ${
              isDragging
                ? 'border-[var(--brand)] bg-[var(--bg-alt)]/70'
                : 'border-[var(--divider)]/60 bg-[var(--bg-alt)]/30'
            }`}
          >
            <FileAudio size={28} className="mx-auto text-[var(--brand)] mb-3" />
            <p className="text-sm font-medium text-[var(--text-1)]">
              {t('tools.audio.dropTitle')}
            </p>
            <p className="text-xs text-[var(--text-2)] mt-1">
              {t('tools.audio.dropHint', {
                size: Math.round(AUDIO_TRANSCRIBE_MAX_FILE_SIZE / (1024 * 1024)),
                minutes: Math.round(AUDIO_TRANSCRIBE_MAX_SECONDS / 60),
              })}
            </p>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--divider)]/50 text-sm font-medium text-[var(--text-1)] hover:bg-[var(--bg-alt)] transition-colors"
            >
              <Upload size={16} />
              {t('tools.audio.chooseFile')}
            </button>
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-[var(--divider)]/30 bg-[var(--bg-alt)]/40 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-base font-bold text-[var(--text-1)] truncate">
                    {selected.fileName}
                  </p>
                  <p className="text-xs text-[var(--text-2)] mt-1">
                    {formatBytes(selected.size)}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    className="p-2 rounded-lg text-[var(--text-2)] hover:text-[var(--brand)] hover:bg-[var(--bg-alt)] transition-colors"
                    title={t('tools.audio.changeFile')}
                    aria-label={t('tools.audio.changeFile')}
                  >
                    <Upload size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={handleRemove}
                    className="p-2 rounded-lg text-[var(--text-2)] hover:text-[var(--brand)] hover:bg-[var(--bg-alt)] transition-colors"
                    title={t('tools.audio.removeFile')}
                    aria-label={t('tools.audio.removeFile')}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="block text-sm font-bold text-[var(--text-1)] mb-2">
                  {t('tools.audio.modeLabel')}
                </span>
                <select
                  value={mode}
                  onChange={(event) => {
                    setMode(event.target.value as TranscribeMode);
                    setResult(null);
                  }}
                  className="w-full rounded-lg border border-[var(--divider)]/50 bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text-1)] focus:outline-none focus:border-[var(--brand)]"
                >
                  <option value="poly">{t('tools.audio.modePoly')}</option>
                  <option value="melody">{t('tools.audio.modeMelody')}</option>
                </select>
              </label>
              <label className="block">
                <span className="block text-sm font-bold text-[var(--text-1)] mb-2">
                  {t('tools.audio.sensitivityLabel')}
                </span>
                <select
                  value={sensitivity}
                  onChange={(event) => {
                    setSensitivity(event.target.value as TranscribeSensitivity);
                    setResult(null);
                  }}
                  className="w-full rounded-lg border border-[var(--divider)]/50 bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text-1)] focus:outline-none focus:border-[var(--brand)]"
                >
                  <option value="low">{t('tools.audio.sensitivityLow')}</option>
                  <option value="normal">{t('tools.audio.sensitivityNormal')}</option>
                  <option value="high">{t('tools.audio.sensitivityHigh')}</option>
                </select>
              </label>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleConvert()}
                disabled={isConverting}
                className="btn-primary inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isConverting ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <FileAudio size={18} />
                )}
                {isConverting ? t('tools.audio.converting') : t('tools.audio.convert')}
              </button>
              {isConverting && (
                <span className="text-xs text-[var(--text-2)]">
                  {t('tools.audio.analyzing')} {percent}%
                </span>
              )}
            </div>

            {isConverting && (
              <div className="mt-3 h-1.5 w-full rounded-full bg-[var(--bg-alt)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--brand)] transition-[width] duration-150"
                  style={{ width: `${percent}%` }}
                />
              </div>
            )}

            {result && (
              <div className="mt-5 rounded-xl border border-[var(--brand)]/30 bg-[var(--bg-alt)]/60 p-4">
                <p className="text-sm font-bold text-[var(--text-1)]">
                  {t('tools.audio.result')}
                </p>
                <p className="text-xs text-[var(--text-2)] mt-1 break-all">
                  {result.name} · {formatBytes(result.size)}
                </p>
                <dl className="grid grid-cols-3 gap-3 mt-3 text-xs">
                  <div>
                    <dt className="text-[var(--text-2)]">{t('tools.audio.noteCount')}</dt>
                    <dd className="font-medium text-[var(--text-1)] mt-0.5">
                      {result.noteCount}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-2)]">{t('tools.audio.duration')}</dt>
                    <dd className="font-medium text-[var(--text-1)] mt-0.5">
                      {formatTime(result.duration)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-2)]">{t('tools.audio.tempo')}</dt>
                    <dd className="font-medium text-[var(--text-1)] mt-0.5">
                      {result.bpm} BPM
                    </dd>
                  </div>
                </dl>
                <a
                  href={result.url}
                  download={result.name}
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--brand)] text-white dark:text-[var(--bg)] text-sm font-medium hover:opacity-90 transition-opacity"
                >
                  <Download size={16} />
                  {t('tools.audio.download')}
                </a>
              </div>
            )}
          </>
        )}

        {error && (
          <p className="mt-4 flex items-start gap-2 text-sm text-red-600 dark:text-red-400">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </p>
        )}
      </section>

      <aside className="rounded-2xl border border-[var(--divider)]/30 bg-[var(--bg)]/80 backdrop-blur-md p-4 sm:p-5">
        <h2 className="text-base font-bold text-[var(--text-1)] mb-3">
          {t('tools.audio.aboutTitle')}
        </h2>
        <ul className="space-y-2 text-sm text-[var(--text-2)] leading-relaxed list-disc pl-5">
          <li>{t('tools.audio.about1')}</li>
          <li>{t('tools.audio.about2')}</li>
          <li>{t('tools.audio.about3')}</li>
          <li>{t('tools.audio.about4')}</li>
        </ul>
      </aside>
    </div>
  );
};

export default AudioToNbsConverter;
