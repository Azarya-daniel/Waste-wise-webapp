export type SupportedImageFormat = 'jpeg' | 'png' | 'webp' | 'gif';

export interface ProcessedImageResult {
  base64: string;
  mimeType: 'image/jpeg' | 'image/gif';
  previewUrl: string;
  detectedFormat: SupportedImageFormat;
  convertedToJpeg: boolean;
  notice?: string;
}

export const MAX_RAW_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB raw file limit
export const MAX_DIMENSION_PX = 16_000;
export const MAX_UPLOAD_BASE64_CHARS = 1_600_000;

const SUPPORTED_EXTENSIONS = /\.(jfif|jpe?g|png|webp|gif)$/i;

export function detectImageFormatFromBytes(
  bytes: Uint8Array
): SupportedImageFormat | null {
  if (bytes.length < 12) {
    return null;
  }

  // JPEG / JPG / JFIF: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }

  // GIF: GIF87a or GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'gif';
  }

  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }

  return null;
}

export function isAnimatedGifBytes(bytes: Uint8Array): {
  animated: boolean;
  frameCount: number;
} {
  if (detectImageFormatFromBytes(bytes) !== 'gif' || bytes.length < 14) {
    return { animated: false, frameCount: 0 };
  }

  let pos = 6; // Skip GIF87a / GIF89a
  const packed = bytes[10];
  pos += 7; // Skip Logical Screen Descriptor

  if ((packed & 0x80) !== 0) {
    const gctSize = 3 * (1 << ((packed & 0x07) + 1));
    pos += gctSize;
  }

  let frameCount = 0;

  while (pos < bytes.length) {
    const marker = bytes[pos++];
    if (marker === 0x3b) {
      // GIF Trailer
      break;
    }

    if (marker === 0x21) {
      // Extension block: label byte + sub-blocks
      if (pos >= bytes.length) break;
      pos++; // skip label
      while (pos < bytes.length) {
        const subLen = bytes[pos++];
        if (subLen === 0) break;
        pos += subLen;
      }
      continue;
    }

    if (marker === 0x2c) {
      // Image Descriptor (9 bytes: left, top, width, height, packed)
      frameCount++;
      if (frameCount > 1) {
        return { animated: true, frameCount };
      }
      if (pos + 9 > bytes.length) break;
      const imgPacked = bytes[pos + 8];
      pos += 9;
      if ((imgPacked & 0x80) !== 0) {
        const lctSize = 3 * (1 << ((imgPacked & 0x07) + 1));
        pos += lctSize;
      }
      if (pos >= bytes.length) break;
      pos++; // LZW minimum code size
      while (pos < bytes.length) {
        const subLen = bytes[pos++];
        if (subLen === 0) break;
        pos += subLen;
      }
      continue;
    }

    // Unknown or corrupted block marker
    break;
  }

  return { animated: frameCount > 1, frameCount };
}

function formatToContainerMime(format: SupportedImageFormat): string {
  switch (format) {
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
  }
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function isSupportedFileMetadata(file: {
  name?: string;
  type?: string;
}): boolean {
  const type = (file.type || '').split(';')[0].trim().toLowerCase();
  const name = file.name || '';
  if (
    type === 'image/jpeg' ||
    type === 'image/jpg' ||
    type === 'image/pjpeg' ||
    type === 'image/jfif' ||
    type === 'image/png' ||
    type === 'image/webp' ||
    type === 'image/gif'
  ) {
    return true;
  }
  // Allow missing or generic browser MIME (e.g. "", "application/octet-stream") for supported extensions like .jfif
  if (!type || type === 'application/octet-stream') {
    return SUPPORTED_EXTENSIONS.test(name);
  }
  // Reject non-image types unless extension clearly matches a supported format
  if (type.startsWith('image/')) {
    return true;
  }
  return SUPPORTED_EXTENSIONS.test(name);
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob || blob.size === 0) {
          reject(new Error('Browser Canvas failed to produce a JPEG image Blob.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

export async function encodeCanvasToJpegBlobUnderLimit(
  canvas: HTMLCanvasElement
): Promise<{ blob: Blob; base64: string; dataUrl: string }> {
  const qualities = [0.88, 0.76, 0.62];
  let lastBlob: Blob | null = null;
  let lastBase64 = '';

  for (const quality of qualities) {
    const blob = await canvasToJpegBlob(canvas, quality);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (detectImageFormatFromBytes(bytes) !== 'jpeg') {
      throw new Error('Converted Canvas output was not a valid JPEG image.');
    }
    const base64 = uint8ArrayToBase64(bytes);
    lastBlob = blob;
    lastBase64 = base64;
    if (base64.length <= MAX_UPLOAD_BASE64_CHARS) {
      return {
        blob,
        base64,
        dataUrl: `data:image/jpeg;base64,${base64}`,
      };
    }
  }

  if (!lastBlob || !lastBase64) {
    throw new Error('Failed to encode image as JPEG.');
  }

  return {
    blob: lastBlob,
    base64: lastBase64,
    dataUrl: `data:image/jpeg;base64,${lastBase64}`,
  };
}

async function decodeBlobToImageSource(blob: Blob): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, {
        imageOrientation: 'from-image',
      });
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      try {
        const bitmap = await createImageBitmap(blob);
        return {
          width: bitmap.width,
          height: bitmap.height,
          draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
          cleanup: () => bitmap.close(),
        };
      } catch {
        // Fall back to HTMLImageElement decoding below
      }
    }
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(blob);
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(
        new Error(
          'Your browser could not decode this image. Please upload a valid JPG, JPEG, JFIF, PNG, WEBP, or GIF photograph.'
        )
      );
    };
    img.src = objectUrl;
  });
}

export async function processImageForAnalysis(
  input: Blob,
  fileName = '',
  maxDim = 1280
): Promise<ProcessedImageResult> {
  if (input.size === 0) {
    throw new Error('The selected image file is empty.');
  }
  if (input.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error(
      'The selected image exceeds the 25 MB maximum file size limit.'
    );
  }

  const rawBytes = new Uint8Array(await input.arrayBuffer());
  const detectedFormat = detectImageFormatFromBytes(rawBytes);
  if (!detectedFormat) {
    throw new Error(
      'Unsupported or corrupted image file. Please upload a valid JPG, JPEG, JFIF, PNG, WEBP, or GIF image.'
    );
  }

  const isExplicitJfif = /\.jfif$/i.test(fileName) || input.type.toLowerCase().includes('jfif');
  const containerMime = formatToContainerMime(detectedFormat);
  const decodeBlob =
    input.type === containerMime
      ? input
      : new Blob([rawBytes], { type: containerMime });

  // Decode first to verify browser support and enforce dimension limits
  const source = await decodeBlobToImageSource(decodeBlob);
  try {
    let { width, height } = source;
    if (!width || !height || width < 1 || height < 1) {
      throw new Error('Selected image has invalid dimensions.');
    }
    if (width > MAX_DIMENSION_PX || height > MAX_DIMENSION_PX) {
      throw new Error(
        `Image dimensions (${width}x${height}) exceed the maximum supported size (${MAX_DIMENSION_PX}px).`
      );
    }

    // Preserve static GIF directly when within payload bounds
    if (detectedFormat === 'gif') {
      const gifCheck = isAnimatedGifBytes(rawBytes);
      const rawGifBase64 = uint8ArrayToBase64(rawBytes);

      if (!gifCheck.animated && rawGifBase64.length <= MAX_UPLOAD_BASE64_CHARS) {
        return {
          base64: rawGifBase64,
          mimeType: 'image/gif',
          previewUrl: `data:image/gif;base64,${rawGifBase64}`,
          detectedFormat,
          convertedToJpeg: false,
        };
      }

      const target = fitWithinMaxDim(width, height, maxDim);
      const canvas = drawToCanvas(source, target.width, target.height);
      const encoded = await encodeCanvasToJpegBlobUnderLimit(canvas);
      return {
        base64: encoded.base64,
        mimeType: 'image/jpeg',
        previewUrl: encoded.dataUrl,
        detectedFormat,
        convertedToJpeg: true,
        notice: gifCheck.animated
          ? 'Animated GIF detected: only the first frame was extracted and converted to JPEG for material analysis.'
          : 'Large GIF was resized and converted to JPEG for upload.',
      };
    }

    // For JFIF, JPG, JPEG, PNG, and WEBP: draw to Canvas (preserving orientation) and export a valid JPEG Blob
    let target = fitWithinMaxDim(width, height, maxDim);
    let canvas = drawToCanvas(source, target.width, target.height);
    let encoded = await encodeCanvasToJpegBlobUnderLimit(canvas);

    if (
      encoded.base64.length > MAX_UPLOAD_BASE64_CHARS &&
      (target.width > 960 || target.height > 960)
    ) {
      target = fitWithinMaxDim(target.width, target.height, 960);
      canvas = drawToCanvas(source, target.width, target.height);
      encoded = await encodeCanvasToJpegBlobUnderLimit(canvas);
    }

    if (encoded.base64.length > MAX_UPLOAD_BASE64_CHARS) {
      throw new Error(
        'Processed JPEG image still exceeds upload limits. Please select a smaller image.'
      );
    }

    return {
      base64: encoded.base64,
      mimeType: 'image/jpeg',
      previewUrl: encoded.dataUrl,
      detectedFormat,
      convertedToJpeg: true,
      notice: isExplicitJfif
        ? 'JFIF image verified and converted to standard JPEG (image/jpeg) for analysis.'
        : undefined,
    };
  } finally {
    source.cleanup();
  }
}

function fitWithinMaxDim(
  width: number,
  height: number,
  maxDim: number
): { width: number; height: number } {
  if (width <= maxDim && height <= maxDim) {
    return { width, height };
  }
  const ratio = Math.min(maxDim / width, maxDim / height);
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

function drawToCanvas(
  source: {
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  },
  width: number,
  height: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize browser Canvas context.');
  }
  // Fill white background before drawing so transparent PNG/WEBP/GIF convert cleanly to JPEG
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  source.draw(ctx, width, height);
  return canvas;
}
