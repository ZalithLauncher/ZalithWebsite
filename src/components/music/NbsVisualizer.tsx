import { useCallback, useEffect, useRef } from 'react';
import type { ParsedSong } from '../../lib/nbs/types';

const NOTE_COLORS = [
  '#E07856',
  '#F2A65A',
  '#E9C46A',
  '#8AB17D',
  '#2A9D8F',
  '#4EA8DE',
  '#5E60CE',
  '#9D4EDD',
  '#C77DFF',
  '#E76F51',
  '#F4A261',
  '#90BE6D',
  '#43AA8B',
  '#577590',
  '#F8961E',
  '#B5179E',
  '#FF6B6B',
  '#4ECDC4',
  '#FFE66D',
  '#A78BFA',
];

const WINDOW_SECONDS = 5;
const BEHIND_SECONDS = 1;
const PAD_Y = 14;

interface NbsVisualizerProps {
  song: ParsedSong | null;
  isPlaying: boolean;
  getPosition: () => number;
  position: number;
  placeholder: string;
}

const NbsVisualizer = ({ song, isPlaying, getPosition, position, placeholder }: NbsVisualizerProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(rect.width);
    const height = Math.round(rect.height);
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    const context = canvas.getContext('2d');
    if (!context) return;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    if (!song) return;

    const styles = getComputedStyle(container);
    const brand = styles.getPropertyValue('--brand').trim() || '#A63A17';
    const divider = styles.getPropertyValue('--divider').trim() || '#DFC0B7';

    const now = getPosition();
    const t0 = now - BEHIND_SECONDS;
    const t1 = t0 + WINDOW_SECONDS;

    const midKey = (song.minKey + song.maxKey) / 2;
    const halfRange = Math.max(6, (song.maxKey - song.minKey) / 2 + 1);
    const lowKey = midKey - halfRange;
    const highKey = midKey + halfRange;
    const yOf = (key: number) =>
      PAD_Y + (1 - (key - lowKey) / (highKey - lowKey)) * (height - PAD_Y * 2);

    // Octave lines (C notes)
    context.globalAlpha = 0.18;
    context.strokeStyle = divider;
    context.lineWidth = 1;
    for (let key = Math.ceil(lowKey); key <= highKey; key += 1) {
      if ((key - 39) % 12 !== 0) continue;
      const y = yOf(key);
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
    }
    // Second lines
    for (let second = Math.ceil(t0); second <= t1; second += 1) {
      const x = ((second - t0) / WINDOW_SECONDS) * width;
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();
    }
    context.globalAlpha = 1;

    const notes = song.notes;
    let low = 0;
    let high = notes.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (notes[mid].time < t0 - 0.2) low = mid + 1;
      else high = mid;
    }

    const noteHeight = Math.min(
      9,
      Math.max(3, ((height - PAD_Y * 2) / Math.max(1, highKey - lowKey)) * 0.9),
    );
    const noteWidth = Math.min(14, Math.max(4, (0.16 / WINDOW_SECONDS) * width));

    for (let index = low; index < notes.length; index += 1) {
      const note = notes[index];
      if (note.time > t1) break;
      const x = ((note.time - t0) / WINDOW_SECONDS) * width;
      if (x < -noteWidth || x > width) continue;
      const y = yOf(note.key);
      const active = Math.abs(note.time - now) < 0.12;
      const played = note.time < now;
      context.globalAlpha = active ? 1 : played ? 0.32 : 0.85;
      context.fillStyle = NOTE_COLORS[Math.abs(note.instrument) % NOTE_COLORS.length];
      context.beginPath();
      context.roundRect(x, y - noteHeight / 2, noteWidth, noteHeight, Math.min(3, noteWidth / 2));
      context.fill();
    }
    context.globalAlpha = 1;

    // Playhead
    const playheadX = (BEHIND_SECONDS / WINDOW_SECONDS) * width;
    context.strokeStyle = brand;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(playheadX, 0);
    context.lineTo(playheadX, height);
    context.stroke();
    context.fillStyle = brand;
    context.beginPath();
    context.arc(playheadX, 6, 4, 0, Math.PI * 2);
    context.fill();
  }, [song, getPosition]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => draw());
    observer.observe(container);
    return () => observer.disconnect();
  }, [draw]);

  useEffect(() => {
    draw();
    if (!isPlaying) return;
    let frame = 0;
    const loop = () => {
      draw();
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [draw, isPlaying]);

  useEffect(() => {
    if (!isPlaying) draw();
  }, [draw, isPlaying, position]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-48 sm:h-56 md:h-64 rounded-xl border border-[var(--divider)]/25 bg-[var(--bg-alt)]/60 overflow-hidden"
    >
      <canvas ref={canvasRef} className="block w-full h-full" aria-hidden="true" />
      {!song && (
        <div className="absolute inset-0 flex items-center justify-center px-4 text-center text-sm text-[var(--text-2)]">
          {placeholder}
        </div>
      )}
    </div>
  );
};

export default NbsVisualizer;
