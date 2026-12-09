import { stripBase64DataUrlPrefix } from '@core/base64';
import { createCanvas, decodeImage, getContext, pngBase64 } from './canvas-utils';

export async function ensureHostCompatibleImage(
  imageBase64: string,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp',
): Promise<{ imageBase64: string; mimeType: 'image/png' | 'image/jpeg' }> {
  if (mimeType !== 'image/webp') return { imageBase64, mimeType };

  const image = await decodeImage(stripBase64DataUrlPrefix(imageBase64), mimeType);
  const canvas = createCanvas(image.naturalWidth, image.naturalHeight);
  try {
    getContext(canvas).drawImage(image, 0, 0);
    const png = pngBase64(canvas);
    if (!png) throw new Error('无法编码 PNG 图像。');
    return { imageBase64: png, mimeType: 'image/png' };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
