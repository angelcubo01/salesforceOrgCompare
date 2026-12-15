export const MAX_LOGI_IMAGES = 8;
export const MAX_LOGI_IMAGE_URL_CHARS = 512_000;
export const LOGI_PROXY_IMAGE_COUNT_HEADER = 'x-sfoc-logi-image-count';

export function countLogiImages(messages) {
  return (Array.isArray(messages) ? messages : []).reduce((count, message) =>
    count + (message?.role === 'user' && Array.isArray(message.images) ? message.images.length : 0), 0);
}

export function countCompatibleLogiImages(messages) {
  return (Array.isArray(messages) ? messages : []).reduce((total, message) =>
    total + (message?.role === 'user' && Array.isArray(message.content)
      ? message.content.filter((part) => part?.type === 'image_url').length
      : 0), 0);
}

/** Only inline raster images are accepted. Attachment data never names a remote URL. */
export function isLogiImageUrl(value) {
  if (typeof value !== 'string' || value.length > MAX_LOGI_IMAGE_URL_CHARS) return false;
  const comma = value.indexOf(',');
  const header = value.slice(0, comma);
  const data = value.slice(comma + 1);
  const raster = (header === 'data:image/png;base64' && data.startsWith('iVBORw0KGgo')) ||
    (header === 'data:image/jpeg;base64' && data.startsWith('/9j/'));
  return raster && data.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(data);
}

export function normalizeLogiImages(value) {
  return Array.isArray(value) ? value.slice(0, MAX_LOGI_IMAGES).filter(isLogiImageUrl) : [];
}

export function splitLogiImageUrl(url) {
  const comma = url.indexOf(',');
  return { mimeType: url.slice(5, comma - ';base64'.length), data: url.slice(comma + 1) };
}

export function logiCompatibleImageContent(text, images) {
  return [
    ...(text ? [{ type: 'text', text }] : []),
    ...images.map((url) => ({ type: 'image_url', image_url: { url } }))
  ];
}
