// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useState } from 'react';

const MAX_THUMBNAILS = 40;
const INLINE_LIMIT = 160_000;
const THUMBNAIL_EDGE = 160;
const thumbnailCache = new Map<string, string>();

export function formatElapsed(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

export function ElapsedTimer({ startAt }: { startAt: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [startAt]);
  return formatElapsed(now - startAt);
}

function resizeThumbnail(source: string, maxEdge: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onerror = () => reject(new Error('Thumbnail image could not be decoded'));
    image.onload = () => {
      const canvas = document.createElement('canvas');
      try {
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas 2D unavailable');
        const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        context.fillStyle = '#161616';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const thumbnail = canvas.toDataURL('image/jpeg', maxEdge >= 640 ? 0.92 : 0.78);
        if (!thumbnail.startsWith('data:image/jpeg;')) throw new Error('JPEG encoding unavailable');
        resolve(thumbnail);
      } catch (error) {
        reject(error);
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
    image.decoding = 'async';
    image.src = source;
  });
}

export function useThumbnailSrc(
  base64: string | undefined, mimeType: string, maxEdge = THUMBNAIL_EDGE,
): string | undefined {
  const source = base64 && (base64.startsWith('data:') ? base64 : `data:${mimeType};base64,${base64}`);
  const key = base64 && (maxEdge !== THUMBNAIL_EDGE || base64.length > INLINE_LIMIT)
    ? `${maxEdge}:${mimeType}:${base64.slice(0, 48)}:${base64.length}:${base64.slice(-32)}`
    : undefined;
  const [resolved, setResolved] = useState<{ source: string; maxEdge: number; src: string }>();

  useEffect(() => {
    if (!key || !source) {
      setResolved(undefined);
      return;
    }
    const cached = thumbnailCache.get(key);
    if (cached !== undefined) {
      thumbnailCache.delete(key);
      thumbnailCache.set(key, cached);
      setResolved({ source, maxEdge, src: cached });
      return;
    }

    let active = true;
    void resizeThumbnail(source, maxEdge).then((src) => {
      if (!active) return;
      thumbnailCache.delete(key);
      thumbnailCache.set(key, src);
      if (thumbnailCache.size > MAX_THUMBNAILS) {
        const oldest = thumbnailCache.keys().next();
        if (!oldest.done) thumbnailCache.delete(oldest.value);
      }
      setResolved({ source, maxEdge, src });
    }, () => {
      if (active) setResolved({ source, maxEdge, src: source });
    });
    return () => { active = false; };
  }, [key, source, maxEdge]);

  if (!source) return undefined;
  return key ? (resolved?.source === source && resolved.maxEdge === maxEdge ? resolved.src : undefined) : source;
}
