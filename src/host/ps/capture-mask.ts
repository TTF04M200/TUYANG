// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import photoshop from 'photoshop';
import type { RawImageBuffer, RectBounds } from '../../core/types';
import { arrayBufferToBase64, convertRawPixelsToUint8, encodePngFromRgb, normalizeRectBounds } from './pixels';

export async function captureSelectionMask(
  documentID: number, bounds: RectBounds, { width, height }: RawImageBuffer,
): Promise<string> {
  const { imageData, sourceBounds } = await photoshop.imaging.getSelection({
    documentID, sourceBounds: bounds, targetSize: { width, height },
  });
  try {
    const raw = imageData.getData ? await imageData.getData({ chunky: true }) : imageData.data;
    if (!raw) throw new Error('Photoshop 未返回选区蒙版像素。');
    const components = imageData.components ?? 1;
    const mask = convertRawPixelsToUint8(raw, imageData.width * imageData.height * components, false);
    const rgb = new Uint8Array(width * height * 3);
    const source = normalizeRectBounds(sourceBounds) ?? bounds;
    for (let y = 0; y < height; y++) {
      const row = Math.floor((bounds.top + (y + 0.5) * (bounds.bottom - bounds.top) / height - source.top)
        * imageData.height / (source.bottom - source.top));
      if (row < 0 || row >= imageData.height) continue;
      for (let x = 0; x < width; x++) {
        const col = Math.floor((bounds.left + (x + 0.5) * (bounds.right - bounds.left) / width - source.left)
          * imageData.width / (source.right - source.left));
        if (col < 0 || col >= imageData.width || (mask[(row * imageData.width + col) * components] ?? 0) < 128) continue;
        const offset = (y * width + x) * 3;
        rgb[offset] = rgb[offset + 1] = rgb[offset + 2] = 255;
      }
    }
    return arrayBufferToBase64(encodePngFromRgb(width, height, rgb, 3));
  } finally {
    imageData.dispose?.();
  }
}
