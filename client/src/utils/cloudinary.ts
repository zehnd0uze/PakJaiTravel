import { compressImage } from './imageCompression';
import { MAX_RAW_BYTES, UnsafeImageError, isPlausibleRemoteImageUrl, isTrustedImageUrl, sniffImageKind } from './imageSafety';

/** Largest file sent to Cloudinary after re-encoding */
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

/** Formats Cloudinary may report back for an upload we accept */
const ALLOWED_FORMATS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'heic', 'heif'];

interface CloudinaryResult {
  secure_url?: string;
  resource_type?: string;
  format?: string;
  bytes?: number;
  error?: { message?: string };
}

const config = () => {
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;
  if (!cloudName || !uploadPreset) {
    throw new Error('Cloudinary environment variables are not set.');
  }
  return { cloudName, uploadPreset };
};

/** Sends a file (or a remote link) to Cloudinary and checks what came back */
const send = async (file: Blob | string): Promise<string> => {
  const { cloudName, uploadPreset } = config();
  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', uploadPreset);

  // always the image endpoint: Cloudinary refuses anything it cannot read as an image
  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
    method: 'POST',
    body: formData,
  });

  const data: CloudinaryResult = await response.json().catch(() => ({}));
  if (response.status === 400) {
    // Cloudinary could not read it as an image (or the link did not lead to one)
    throw new UnsafeImageError('rejected');
  }
  if (!response.ok) {
    throw new Error(data.error?.message || 'Failed to upload image');
  }

  const url = data.secure_url || '';
  if (
    data.resource_type !== 'image' ||
    !ALLOWED_FORMATS.includes(String(data.format).toLowerCase()) ||
    !isTrustedImageUrl(url) ||
    !new URL(url).pathname.startsWith(`/${cloudName}/image/upload/`)
  ) {
    throw new UnsafeImageError('rejected');
  }

  // deliver a sized, auto-format copy (f_auto,q_auto:good,w_2048,c_limit)
  return url.includes('/image/upload/f_auto')
    ? url
    : url.replace('/image/upload/', '/image/upload/f_auto,q_auto:good,w_2048,c_limit/');
};

/**
 * Uploads a photo the user picked. The file is checked by its bytes and
 * re-encoded first (see imageSafety.ts), so only clean pixels leave the browser.
 */
export const uploadToCloudinary = async (file: File): Promise<string> => {
  if (file.size > MAX_RAW_BYTES) {
    throw new UnsafeImageError('tooLarge');
  }

  const clean = await compressImage(file, {
    maxDimension: 2048,
    targetMaxBytes: 650 * 1024,
    initialQuality: 0.88,
  });

  const kind = await sniffImageKind(clean);
  if (kind !== 'webp' && kind !== 'jpeg') {
    throw new UnsafeImageError('processFailed');
  }
  if (clean.size > MAX_UPLOAD_BYTES) {
    throw new UnsafeImageError('tooLarge');
  }

  return send(clean);
};

/**
 * For "paste an image link": instead of storing someone else's URL, Cloudinary
 * fetches the image and keeps its own copy, refusing anything that is not an
 * image. The site then only ever shows photos from its own image host.
 */
export const uploadImageFromUrl = async (link: string): Promise<string> => {
  const value = link.trim();
  if (isTrustedImageUrl(value)) return value;
  if (!isPlausibleRemoteImageUrl(value)) {
    throw new UnsafeImageError('badLink');
  }
  return send(value);
};
