// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { CapturePayload, Phase1MockConfig, RectBounds } from '@core/types';
import { clamp, createCanvas, decodeImage, getContext, pngBase64 } from './canvas-utils';

function selectionInPixels(capture: CapturePayload): RectBounds | null {
  const selection = capture.selectionBounds;
  const padded = capture.paddedBounds;
  const width = padded.right - padded.left;
  const height = padded.bottom - padded.top;
  if (!selection || width <= 0 || height <= 0) return null;
  return {
    left: (selection.left - padded.left) * capture.capturedWidth / width,
    top: (selection.top - padded.top) * capture.capturedHeight / height,
    right: (selection.right - padded.left) * capture.capturedWidth / width,
    bottom: (selection.bottom - padded.top) * capture.capturedHeight / height,
  };
}

export async function generateMockResultBase64(
  capture: CapturePayload,
  config: Phase1MockConfig,
): Promise<string> {
  const width = capture.capturedWidth;
  const height = capture.capturedHeight;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error('采图尺寸无效。');
  }
  const image = await decodeImage(capture.imageBase64, capture.mimeType);
  const canvas = createCanvas(width, height);
  const context = getContext(canvas);
  context.drawImage(image, 0, 0, width, height);
  const source = context.getImageData(0, 0, width, height);
  const output = context.createImageData(width, height);
  const inner = selectionInPixels(capture);
  const offsetX = Math.round(Number.isFinite(config.pixelOffsetX) ? config.pixelOffsetX : 0);
  const offsetY = Math.round(Number.isFinite(config.pixelOffsetY) ? config.pixelOffsetY : 0);
  const contrast = Number.isFinite(config.contrastScale) ? config.contrastScale : 1;
  const brightness = Number.isFinite(config.brightnessShift) ? config.brightnessShift : 0;
  const yellow = Number.isFinite(config.yellowShift) ? config.yellowShift : 0;
  const tint = Number.isFinite(config.innerTintStrength) ? config.innerTintStrength : 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceX = clamp(x - offsetX, 0, width - 1);
      const sourceY = clamp(y - offsetY, 0, height - 1);
      const sourceIndex = (sourceY * width + sourceX) * 4;
      const targetIndex = (y * width + x) * 4;
      let influence = 0;
      if (inner) {
        const edgeDistance = Math.min(
          x + 0.5 - inner.left,
          inner.right - (x + 0.5),
          y + 0.5 - inner.top,
          inner.bottom - (y + 0.5),
        );
        influence = clamp(edgeDistance / 3, 0, 1) * tint;
      }
      const shifts = [yellow + 12 * influence, yellow * 0.65 + 5 * influence, -yellow - 5 * influence];
      for (let channel = 0; channel < 3; channel += 1) {
        output.data[targetIndex + channel] = clamp(
          ((source.data[sourceIndex + channel] ?? 0) - 128) * contrast +
            128 + brightness + (shifts[channel] ?? 0),
          0,
          255,
        );
      }
      output.data[targetIndex + 3] = source.data[sourceIndex + 3] ?? 255;
    }
  }
  context.putImageData(output, 0, 0);
  return pngBase64(canvas);
}
