export interface StudentGradeItem {
  id: number;
  studentName: string;
  scoreText: string;
  rwScore: number | null;
  mathScore: number | null;
  examSession: string;
  caption: string;
  mimeType: string;
  watermarkStampText: string;
  sortOrder: number;
  isPublished: boolean;
  imageUrl: string;
  createdAt: string;
  updatedAt: string;
  /** Admin confirmed this result belongs to a SatlyPrep student who prepared on the platform. */
  isVerifiedPlatformStudent?: boolean;
}

export interface WatermarkOptions {
  primaryText?: string;
  secondaryText?: string;
  studentLabel?: string;
  examSession?: string;
  maxDimension?: number;
  /** Solid black boxes (fractions of width/height) burned in to hide personal data. */
  redactions?: Array<{ x: number; y: number; w: number; h: number }>;
}

export interface WatermarkedImageResult {
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  width: number;
  height: number;
  estimatedBytes: number;
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  return Math.floor((base64.length * 3) / 4);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode selected image file.'));
    img.src = src;
  });
}

function drawDualContrastText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: {
    fillStyle: string;
    strokeStyle: string;
    lineWidth?: number;
  }
) {
  ctx.lineWidth = options.lineWidth ?? 2.5;
  ctx.strokeStyle = options.strokeStyle;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = options.fillStyle;
  ctx.fillText(text, x, y);
}

/**
 * Renders the source image onto an HTML5 canvas and permanently embeds multiple
 * layered watermarks into the bitmap pixels before upload.
 */
export async function applyMultipleWatermarksToFile(
  file: File,
  opts: WatermarkOptions = {}
): Promise<WatermarkedImageResult> {
  const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
  if (!allowedTypes.has(file.type)) {
    throw new Error('Please choose a PNG, JPEG, or WebP image file.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Source image is too large (max 12 MB before optimization).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const maxDim = opts.maxDimension ?? 1600;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(320, Math.round(img.naturalWidth * scale));
    const height = Math.max(240, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas rendering context is unavailable.');
    }

    // 1. Base screenshot
    ctx.drawImage(img, 0, 0, width, height);

    // 1b. Privacy redactions (full name, registration number, DOB…) — drawn into the pixels
    // before watermarking, so the hidden content is never uploaded.
    ctx.fillStyle = '#000';
    for (const r of opts.redactions ?? []) {
      ctx.fillRect(
        Math.floor(r.x * width) - 2,
        Math.floor(r.y * height) - 2,
        Math.ceil(r.w * width) + 4,
        Math.ceil(r.h * height) + 4
      );
    }

    const baseUnit = Math.max(14, Math.round(Math.min(width, height) * 0.026));
    const primaryStamp = (opts.primaryText || 'SatlyPrep · Student Result').trim();
    const secondaryStamp = (
      opts.secondaryText || 'SATLYPREP STUDENT RESULTS · PROTECTED'
    ).trim();

    // 2. Watermark Layer A: Dense diagonal primary wordmark grid (-30 deg)
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate((-30 * Math.PI) / 180);
    const diagSpan = Math.ceil(Math.hypot(width, height) * 1.15);
    ctx.font = `700 ${Math.round(baseUnit * 1.05)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const colStep = Math.max(240, Math.round(ctx.measureText(primaryStamp).width + baseUnit * 4.5));
    const rowStep = Math.max(115, Math.round(baseUnit * 5.2));

    let rowIdx = 0;
    for (let y = -diagSpan; y <= diagSpan; y += rowStep) {
      const offsetX = rowIdx % 2 === 0 ? 0 : colStep / 2;
      for (let x = -diagSpan; x <= diagSpan; x += colStep) {
        drawDualContrastText(ctx, primaryStamp, x + offsetX, y, {
          fillStyle: 'rgba(255, 255, 255, 0.28)',
          strokeStyle: 'rgba(15, 23, 42, 0.28)',
          lineWidth: 2.2,
        });
      }
      rowIdx += 1;
    }
    ctx.restore();

    // 3. Watermark Layer B: Interleaved secondary micro-watermark pattern (+16 deg)
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate((16 * Math.PI) / 180);
    ctx.font = `600 ${Math.max(11, Math.round(baseUnit * 0.72))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const secColStep = Math.max(260, Math.round(ctx.measureText(secondaryStamp).width + baseUnit * 5));
    const secRowStep = Math.max(150, Math.round(baseUnit * 7.2));

    let secRowIdx = 0;
    for (let y = -diagSpan; y <= diagSpan; y += secRowStep) {
      const offsetX = secRowIdx % 2 === 0 ? secColStep / 3 : -secColStep / 3;
      for (let x = -diagSpan; x <= diagSpan; x += secColStep) {
        drawDualContrastText(ctx, secondaryStamp, x + offsetX, y, {
          fillStyle: 'rgba(37, 99, 235, 0.22)',
          strokeStyle: 'rgba(255, 255, 255, 0.24)',
          lineWidth: 1.6,
        });
      }
      secRowIdx += 1;
    }
    ctx.restore();

    // 4. Watermark Layer C: Central circular SatlyPrep verification crest
    ctx.save();
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.max(64, Math.min(width, height) * 0.16);
    ctx.translate(cx, cy);
    ctx.rotate((-12 * Math.PI) / 180);

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
    ctx.fill();
    ctx.lineWidth = Math.max(2, radius * 0.045);
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.36)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.84, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.max(13, Math.round(radius * 0.27))}px "Plus Jakarta Sans", system-ui, sans-serif`;
    drawDualContrastText(ctx, 'SATLYPREP', 0, -radius * 0.14, {
      fillStyle: 'rgba(255, 255, 255, 0.56)',
      strokeStyle: 'rgba(15, 23, 42, 0.48)',
      lineWidth: 2.6,
    });

    ctx.font = `700 ${Math.max(9, Math.round(radius * 0.15))}px "JetBrains Mono", monospace`;
    drawDualContrastText(ctx, 'VERIFIED SCORE', 0, radius * 0.18, {
      fillStyle: 'rgba(255, 255, 255, 0.52)',
      strokeStyle: 'rgba(15, 23, 42, 0.45)',
      lineWidth: 2,
    });
    ctx.restore();

    // 5. Watermark Layer D: Top-Left and Bottom-Right corner stamps
    const pad = Math.max(14, Math.round(baseUnit * 0.9));
    ctx.save();
    ctx.font = `700 ${Math.max(11, Math.round(baseUnit * 0.78))}px "Plus Jakarta Sans", system-ui, sans-serif`;

    // Top-left stamp
    const tlText = opts.studentLabel?.trim()
      ? `SatlyPrep Verified · ${opts.studentLabel.trim()}`
      : 'SatlyPrep · Verified Grade';
    const tlWidth = ctx.measureText(tlText).width + 20;
    const stampH = Math.max(24, Math.round(baseUnit * 1.6));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
    ctx.fillRect(pad, pad, Math.min(tlWidth, width - pad * 2), stampH);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pad, pad, Math.min(tlWidth, width - pad * 2), stampH);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(tlText, pad + 10, pad + stampH / 2, width - pad * 2 - 20);

    // Bottom-right stamp
    const brText = opts.examSession?.trim()
      ? `SatlyPrep Archive · ${opts.examSession.trim()}`
      : 'SatlyPrep Student Results';
    const brWidth = Math.min(ctx.measureText(brText).width + 20, width - pad * 2);
    const brX = width - pad - brWidth;
    const brY = height - pad - stampH - Math.max(22, Math.round(baseUnit * 1.4));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
    ctx.fillRect(brX, brY, brWidth, stampH);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.strokeRect(brX, brY, brWidth, stampH);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.textAlign = 'right';
    ctx.fillText(brText, width - pad - 10, brY + stampH / 2, brWidth - 20);
    ctx.restore();

    // 6. Watermark Layer E: Bottom protection ribbon across entire image base
    ctx.save();
    const barH = Math.max(22, Math.round(baseUnit * 1.35));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(0, height - barH, width, barH);
    ctx.font = `600 ${Math.max(10, Math.round(baseUnit * 0.65))}px "JetBrains Mono", monospace`;
    ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `SATLYPREP VERIFIED STUDENT GRADES · ${primaryStamp.toUpperCase()}`,
      width / 2,
      height - barH / 2,
      width - 24
    );
    ctx.restore();

    // Encode to a compact validated MIME format within upload limits
    let outMime: 'image/webp' | 'image/jpeg' | 'image/png' =
      file.type === 'image/png'
        ? 'image/png'
        : file.type === 'image/webp'
        ? 'image/webp'
        : 'image/jpeg';

    let dataUrl =
      outMime === 'image/png'
        ? canvas.toDataURL('image/png')
        : canvas.toDataURL(outMime, 0.9);
    let estimatedBytes = estimateDataUrlBytes(dataUrl);

    // If PNG exceeds 2.2 MB, fall back to high-quality WebP or JPEG
    if (estimatedBytes > 2.2 * 1024 * 1024) {
      outMime = 'image/jpeg';
      dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      estimatedBytes = estimateDataUrlBytes(dataUrl);
    }

    if (estimatedBytes > 2.8 * 1024 * 1024) {
      outMime = 'image/jpeg';
      dataUrl = canvas.toDataURL('image/jpeg', 0.76);
      estimatedBytes = estimateDataUrlBytes(dataUrl);
    }

    return {
      dataUrl,
      mimeType: outMime,
      width,
      height,
      estimatedBytes,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
