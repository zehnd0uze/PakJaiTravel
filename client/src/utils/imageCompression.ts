import { inspectImage, UnsafeImageError } from './imageSafety';

/**
 * Facebook-style HD Photo Compression
 * - Preserves up to 2048px (2K HD) on the longest edge
 * - Uses multi-step high-quality downsampling to keep fine details sharp
 * - Targets ~350KB–650KB per photo using WebP (with JPEG fallback)
 * - Always re-encodes, so only pixels are uploaded (see imageSafety.ts)
 */

export interface CompressOptions {
  /** Longest edge in pixels (Facebook HD standard is 2048px) */
  maxDimension?: number;
  /** Target maximum file size in bytes (default: 650 KB) */
  targetMaxBytes?: number;
  /** Initial encoder quality (0–1, default: 0.88) */
  initialQuality?: number;
}

type MarkedFile = File & { __pakjaiHdCompressed?: boolean };

const DEFAULT_MAX_DIMENSION = 2048;
const DEFAULT_TARGET_MAX_BYTES = 650 * 1024; // 650 KB target (like Facebook HD)
const MIN_QUALITY = 0.68;

const canvasToBlob = (
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> =>
  new Promise(resolve => {
    try {
      canvas.toBlob(blob => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });

/**
 * Progressive 2x halving downscale before final target draw.
 * Prevents aliasing/stair-stepping when shrinking 12MP–48MP phone photos to 2048px.
 */
const drawHighQualityScaled = (
  img: HTMLImageElement,
  targetWidth: number,
  targetHeight: number
): HTMLCanvasElement => {
  let curWidth = img.naturalWidth || img.width;
  let curHeight = img.naturalHeight || img.height;

  let stepCanvas = document.createElement('canvas');
  let stepCtx = stepCanvas.getContext('2d');

  if (curWidth > targetWidth * 2 || curHeight > targetHeight * 2) {
    let halfW = Math.max(targetWidth, Math.round(curWidth * 0.5));
    let halfH = Math.max(targetHeight, Math.round(curHeight * 0.5));
    stepCanvas.width = halfW;
    stepCanvas.height = halfH;
    if (stepCtx) {
      stepCtx.imageSmoothingEnabled = true;
      stepCtx.imageSmoothingQuality = 'high';
      stepCtx.drawImage(img, 0, 0, halfW, halfH);
    }
    curWidth = halfW;
    curHeight = halfH;

    while (curWidth > targetWidth * 2 || curHeight > targetHeight * 2) {
      halfW = Math.max(targetWidth, Math.round(curWidth * 0.5));
      halfH = Math.max(targetHeight, Math.round(curHeight * 0.5));
      const nextCanvas = document.createElement('canvas');
      nextCanvas.width = halfW;
      nextCanvas.height = halfH;
      const nextCtx = nextCanvas.getContext('2d');
      if (nextCtx) {
        nextCtx.imageSmoothingEnabled = true;
        nextCtx.imageSmoothingQuality = 'high';
        nextCtx.drawImage(stepCanvas, 0, 0, curWidth, curHeight, 0, 0, halfW, halfH);
      }
      stepCanvas = nextCanvas;
      stepCtx = nextCtx;
      curWidth = halfW;
      curHeight = halfH;
    }

    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = targetWidth;
    finalCanvas.height = targetHeight;
    const finalCtx = finalCanvas.getContext('2d');
    if (finalCtx) {
      finalCtx.imageSmoothingEnabled = true;
      finalCtx.imageSmoothingQuality = 'high';
      finalCtx.drawImage(stepCanvas, 0, 0, curWidth, curHeight, 0, 0, targetWidth, targetHeight);
    }
    return finalCanvas;
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  }
  return canvas;
};

/**
 * Checks that the file is a real photo, then always redraws it onto a fresh
 * canvas and re-encodes it, so nothing from the original file except its
 * pixels is uploaded (no hidden payloads, no EXIF/GPS metadata). Throws an
 * UnsafeImageError for anything that is not a photo.
 */
export const compressImage = async (
  file: File,
  options: CompressOptions = {}
): Promise<File> => {
  // Never redo a file this function already produced
  if ((file as MarkedFile).__pakjaiHdCompressed) {
    return file;
  }

  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const targetMaxBytes = options.targetMaxBytes ?? DEFAULT_TARGET_MAX_BYTES;
  const startQuality = options.initialQuality ?? 0.88;

  const img = await inspectImage(file);
  const origW = img.naturalWidth;
  const origH = img.naturalHeight;

  let width = origW;
  let height = origH;
  if (width > height) {
    if (width > maxDimension) {
      height = Math.round((height * maxDimension) / width);
      width = maxDimension;
    }
  } else if (height > maxDimension) {
    width = Math.round((width * maxDimension) / height);
    height = maxDimension;
  }

  const canvas = drawHighQualityScaled(img, width, height);

  // Prefer WebP for sharper detail at smaller sizes; fall back to JPEG
  let mimeType = 'image/webp';
  let ext = '.webp';
  let quality = startQuality;
  let blob = await canvasToBlob(canvas, mimeType, quality);

  if (!blob || blob.type !== 'image/webp') {
    mimeType = 'image/jpeg';
    ext = '.jpg';
    blob = await canvasToBlob(canvas, mimeType, quality);
  }

  // Step quality down gently until under the target size
  while (blob && blob.size > targetMaxBytes && quality > MIN_QUALITY) {
    quality = Number((quality - 0.06).toFixed(2));
    const nextBlob = await canvasToBlob(canvas, mimeType, quality);
    if (!nextBlob) break;
    blob = nextBlob;
  }

  if (!blob) {
    throw new UnsafeImageError('processFailed');
  }

  // keep only a plain base name; the extension always matches the new format
  const baseName = (file.name.replace(/\.[^/.]+$/, '').replace(/[^\w\-]+/g, '-').slice(0, 60)) || 'photo';
  const cleanFile = new File([blob], `${baseName}${ext}`, {
    type: mimeType,
    lastModified: Date.now(),
  }) as MarkedFile;
  cleanFile.__pakjaiHdCompressed = true;
  return cleanFile;
};
