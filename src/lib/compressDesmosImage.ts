export interface TargetImageDimensions {
  width: number;
  height: number;
}

export interface CompressedDesmosImage {
  blob: Blob;
  mimeType: 'image/webp' | 'image/png' | 'image/gif';
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  suggestedFilename: string;
}

const DEFAULT_MAX_WIDTH = 1200;
const MIN_COMPRESSED_WIDTH = 800;
const TARGET_MAX_BYTES = 150 * 1024; // 150 KB upper bound of 50-150 KB range

/**
 * Scales images wider than maxWidth (default 1200px) down proportionally,
 * preserving natural aspect ratio without upscaling smaller images.
 */
export function computeDesmosTargetSize(
  srcWidth: number,
  srcHeight: number,
  maxWidth = DEFAULT_MAX_WIDTH
): TargetImageDimensions {
  const safeW = Math.max(1, Math.round(srcWidth));
  const safeH = Math.max(1, Math.round(srcHeight));
  const capW = Math.max(1, Math.round(maxWidth));
  if (safeW <= capW) {
    return { width: safeW, height: safeH };
  }
  const scale = capW / safeW;
  return {
    width: capW,
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/webp' | 'image/png',
  quality?: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode the selected image.'));
    };
    img.src = objectUrl;
  });
}

function stripExt(name: string): string {
  return name.replace(/\.[^/.]+$/, '') || 'desmos-guide';
}

/**
 * Compresses Desmos solution screenshots client-side before upload:
 * - Resizes wide screenshots to 800–1200 px wide
 * - Exports as WebP targeting ~50–150 KB (falls back to optimized PNG if WebP unsupported)
 * - Keeps animated GIFs intact
 */
export async function compressDesmosImage(file: File): Promise<CompressedDesmosImage> {
  if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type)) {
    throw new Error('Select a PNG, JPEG, WebP, or GIF image.');
  }

  const baseName = stripExt(file.name);

  if (file.type === 'image/gif') {
    const img = await loadImageFromFile(file);
    return {
      blob: file,
      mimeType: 'image/gif',
      width: img.naturalWidth,
      height: img.naturalHeight,
      originalBytes: file.size,
      compressedBytes: file.size,
      suggestedFilename: `${baseName}.gif`,
    };
  }

  const img = await loadImageFromFile(file);
  const widthSteps = img.naturalWidth > 1200 ? [1200, 1000, MIN_COMPRESSED_WIDTH] : [img.naturalWidth];
  const qualitySteps = [0.84, 0.76, 0.68, 0.58];

  let bestBlob: Blob | null = null;
  let bestMime: 'image/webp' | 'image/png' = 'image/webp';
  let bestDims: TargetImageDimensions = computeDesmosTargetSize(img.naturalWidth, img.naturalHeight);

  for (const targetMaxW of widthSteps) {
    const dims = computeDesmosTargetSize(img.naturalWidth, img.naturalHeight, targetMaxW);
    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for image compression.');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, dims.width, dims.height);

    for (const q of qualitySteps) {
      const candidate = await canvasToBlob(canvas, 'image/webp', q);
      if (!candidate || candidate.type !== 'image/webp') {
        break;
      }
      if (!bestBlob || candidate.size < bestBlob.size) {
        bestBlob = candidate;
        bestMime = 'image/webp';
        bestDims = dims;
      }
      if (candidate.size <= TARGET_MAX_BYTES) {
        return {
          blob: candidate,
          mimeType: 'image/webp',
          width: dims.width,
          height: dims.height,
          originalBytes: file.size,
          compressedBytes: candidate.size,
          suggestedFilename: `${baseName}.webp`,
        };
      }
    }
  }

  // Fallback to PNG if browser does not support WebP encoding
  if (!bestBlob) {
    const dims = computeDesmosTargetSize(img.naturalWidth, img.naturalHeight, DEFAULT_MAX_WIDTH);
    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for image compression.');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, dims.width, dims.height);
    const pngBlob = await canvasToBlob(canvas, 'image/png');
    if (!pngBlob) {
      throw new Error('Could not compress image.');
    }
    bestBlob = pngBlob;
    bestMime = 'image/png';
    bestDims = dims;
  }

  return {
    blob: bestBlob,
    mimeType: bestMime,
    width: bestDims.width,
    height: bestDims.height,
    originalBytes: file.size,
    compressedBytes: bestBlob.size,
    suggestedFilename: `${baseName}.${bestMime === 'image/webp' ? 'webp' : 'png'}`,
  };
}
