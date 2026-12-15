import { MAX_LOGI_IMAGE_URL_CHARS } from '../../../shared/logi/logiImages.js';

export function clipboardLogiImages(clipboard) {
  const isImage = (file) => file?.type?.startsWith('image/');
  const files = Array.from(clipboard?.files || []).filter(isImage);
  return files.length ? files : Array.from(clipboard?.items || [])
    .filter((item) => item.kind === 'file' && isImage(item))
    .map((item) => item.getAsFile())
    .filter(Boolean);
}

/** Re-encode clipboard images to bounded raster data and strip file metadata. */
export async function encodeLogiImage(file) {
  if (file.type === 'image/svg+xml') throw new Error('Unsupported clipboard image');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    let scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    for (let attempt = 0; attempt < 6; attempt += 1) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      if (attempt === 0) {
        const png = canvas.toDataURL('image/png');
        if (png.length <= MAX_LOGI_IMAGE_URL_CHARS) return png;
      }
      const jpeg = canvas.toDataURL('image/jpeg', 0.88);
      if (jpeg.length <= MAX_LOGI_IMAGE_URL_CHARS) return jpeg;
      scale *= 0.75;
    }
    throw new Error('Clipboard image exceeds attachment size');
  } finally {
    bitmap.close();
  }
}
