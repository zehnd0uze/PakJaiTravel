/**
 * Checks for every photo a guest, host or admin uploads.
 *
 * A file is trusted only for what its bytes are, never its name or the type
 * the browser guesses from the name. Every accepted photo is then decoded and
 * drawn again onto a blank canvas, so what gets uploaded is plain pixels:
 * anything hidden in the original (scripts in a disguised file, data appended
 * after the image, EXIF metadata such as the GPS location of the phone that
 * took it) is left behind.
 */

export type ImageKind = 'jpeg' | 'png' | 'webp' | 'gif' | 'avif' | 'heic';

/** For <input type="file" accept=...> */
export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif';

/** Bigger than any real phone photo; stops "decompression bomb" files */
export const MAX_RAW_BYTES = 25 * 1024 * 1024;
const MAX_SIDE = 12000;
const MAX_PIXELS = 60_000_000;

export type ImageErrorCode =
  | 'empty'
  | 'tooLarge'
  | 'notImage'
  | 'unreadable'
  | 'heic'
  | 'tooManyPixels'
  | 'processFailed'
  | 'badLink'
  | 'rejected';

const MESSAGES: Record<ImageErrorCode, string> = {
  empty: 'This file is empty.',
  tooLarge: 'This photo is too large (max 25 MB). Please choose a smaller photo.',
  notImage: 'Only photos can be uploaded: JPG, PNG, WEBP, GIF, AVIF or HEIC.',
  unreadable: 'This photo could not be opened. Please choose a JPG, PNG or WEBP photo.',
  heic: 'This browser cannot read HEIC photos. Please export the photo as JPG and try again.',
  tooManyPixels: 'This photo has too many pixels. Please choose a smaller photo.',
  processFailed: 'This photo could not be processed. Please try another photo.',
  badLink: 'Please paste a full https:// link to a photo.',
  rejected: 'That file is not a supported photo.',
};

export class UnsafeImageError extends Error {
  readonly code: ImageErrorCode;
  constructor(code: ImageErrorCode) {
    super(MESSAGES[code]);
    this.name = 'UnsafeImageError';
    this.code = code;
  }
}

/** The message to show for a failed upload, in the user's language when it's ours */
export const imageErrorMessage = (
  err: unknown,
  t: (key: string, options?: Record<string, unknown>) => string,
  fallback: string
): string => (err instanceof UnsafeImageError ? t(`imageSafety.${err.code}`, { defaultValue: err.message }) : fallback);

const startsWith = (b: Uint8Array, sig: number[], offset = 0) =>
  sig.every((v, i) => b[offset + i] === v);

const ascii = (b: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...b.slice(from, to));

/** Reads the first bytes of a file and says which image format it really is */
export const sniffImageKind = async (file: Blob): Promise<ImageKind | null> => {
  const b = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  if (b.length < 12) return null;
  if (startsWith(b, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'webp';
  if (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a') return 'gif';
  if (ascii(b, 4, 8) === 'ftyp') {
    const brand = ascii(b, 8, 12);
    if (brand === 'avif' || brand === 'avis') return 'avif';
    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) return 'heic';
  }
  return null;
};

const decode = (file: Blob): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new UnsafeImageError('unreadable'));
    };
    img.src = url;
  });

/**
 * Throws unless the file is a real photo of a sensible size, and returns the
 * decoded image so it can be redrawn.
 */
export const inspectImage = async (file: File): Promise<HTMLImageElement> => {
  if (file.size === 0) throw new UnsafeImageError('empty');
  if (file.size > MAX_RAW_BYTES) {
    throw new UnsafeImageError('tooLarge');
  }
  const kind = await sniffImageKind(file);
  if (!kind) {
    throw new UnsafeImageError('notImage');
  }
  const img = await decode(file).catch(err => {
    if (kind === 'heic') {
      throw new UnsafeImageError('heic');
    }
    throw err;
  });
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) throw new UnsafeImageError('unreadable');
  if (w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) {
    throw new UnsafeImageError('tooManyPixels');
  }
  return img;
};

const ALLOWED_URL_HOSTS = [
  'res.cloudinary.com',
  'images.unsplash.com',
  'ui-avatars.com',
  'lh3.googleusercontent.com',
];

/**
 * True for links the site is willing to show as an image: HTTPS on a known
 * image host, or a file that ships with the site. Matches the database rule
 * in supabase/image_url_hardening.sql.
 */
export const isTrustedImageUrl = (raw: string | null | undefined): boolean => {
  if (!raw) return false;
  const value = raw.trim();
  if (value.length > 2048) return false;
  if (/^\/(?!\/)[\w\-./%]+$/.test(value)) return true; // bundled file, e.g. /doiluangbg.jpg
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    if (!ALLOWED_URL_HOSTS.includes(url.hostname)) return false;
    if (url.hostname === 'res.cloudinary.com') {
      // only stored uploads on our own account (not /raw/, /video/ or the /fetch/ proxy)
      const cloud = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
      const m = url.pathname.match(/^\/([\w-]+)\/image\/upload\//);
      return Boolean(m) && (!cloud || m![1] === cloud);
    }
    return true;
  } catch {
    return false;
  }
};

/** A pasted link must at least be a plain public https address */
export const isPlausibleRemoteImageUrl = (raw: string): boolean => {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    const host = url.hostname;
    // no local or private network addresses
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(':')) return false;
    return raw.length <= 2048;
  } catch {
    return false;
  }
};
