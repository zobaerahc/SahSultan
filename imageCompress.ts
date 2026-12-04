export interface CompressedImageResult {
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/webp';
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

const MAX_BYTES = 98 * 1024; // Strictly under 100 KB (102,400 bytes)
const ALLOWED_INPUT_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
]);

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('ছবিটি পড়া সম্ভব হয়নি। একটি সঠিক JPG/PNG/WebP ছবি নির্বাচন করুন।'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/jpeg' | 'image/webp',
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('ছবি কম্প্রেস করতে সমস্যা হয়েছে।'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('ছবি রূপান্তর ব্যর্থ হয়েছে।'));
      }
    };
    reader.onerror = () => reject(new Error('ছবি রূপান্তর ব্যর্থ হয়েছে।'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Automatically resizes and compresses any uploaded image to strictly <= 100 KB.
 * Uses quality binary-search first, then progressive dimension scaling to preserve sharpness.
 */
export async function compressImageUnder100KB(
  file: File,
  options?: { maxWidth?: number; maxHeight?: number; targetBytes?: number }
): Promise<CompressedImageResult> {
  if (!file.type || !ALLOWED_INPUT_TYPES.has(file.type.toLowerCase())) {
    throw new Error('শুধুমাত্র JPG, PNG অথবা WebP ফরম্যাটের ছবি আপলোড করা যাবে।');
  }

  const targetBytes = Math.min(options?.targetBytes ?? MAX_BYTES, 100 * 1024);
  const maxWidth = options?.maxWidth ?? 900;
  const maxHeight = options?.maxHeight ?? 900;

  const img = await loadImageElement(file);
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  // Initial proportional clamp
  const initScale = Math.min(1, maxWidth / width, maxHeight / height);
  width = Math.max(1, Math.round(width * initScale));
  height = Math.max(1, Math.round(height * initScale));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('ব্রাউজারে ক্যানভাস সাপোর্ট পাওয়া যায়নি।');
  }

  const mimeType: 'image/jpeg' | 'image/webp' = 'image/jpeg';

  let bestBlob: Blob | null = null;
  let finalW = width;
  let finalH = height;

  for (let pass = 0; pass < 8; pass++) {
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    // Quick check at high quality
    const highBlob = await canvasToBlob(canvas, mimeType, 0.88);
    if (highBlob.size <= targetBytes) {
      bestBlob = highBlob;
      finalW = width;
      finalH = height;
      break;
    }

    // Check if minimum acceptable quality at current resolution fits
    const lowBlob = await canvasToBlob(canvas, mimeType, 0.34);
    if (lowBlob.size <= targetBytes) {
      // Binary search for highest visual quality <= targetBytes
      let lo = 0.34;
      let hi = 0.88;
      let candidate = lowBlob;
      for (let step = 0; step < 6; step++) {
        const mid = (lo + hi) / 2;
        const midBlob = await canvasToBlob(canvas, mimeType, mid);
        if (midBlob.size <= targetBytes) {
          candidate = midBlob;
          lo = mid;
        } else {
          hi = mid;
        }
      }
      bestBlob = candidate;
      finalW = width;
      finalH = height;
      break;
    }

    // Otherwise store smallest so far and scale down dimensions
    bestBlob = lowBlob;
    finalW = width;
    finalH = height;
    width = Math.max(180, Math.round(width * 0.76));
    height = Math.max(120, Math.round(height * 0.76));
  }

  // Absolute guarantee <= 102,400 bytes even for ultra-dense noisy images
  if (!bestBlob || bestBlob.size > 100 * 1024) {
    let q = 0.28;
    while ((!bestBlob || bestBlob.size > targetBytes) && q >= 0.08) {
      bestBlob = await canvasToBlob(canvas, mimeType, q);
      q -= 0.05;
    }
    if (bestBlob && bestBlob.size > targetBytes) {
      canvas.width = Math.max(120, Math.round(canvas.width * 0.6));
      canvas.height = Math.max(90, Math.round(canvas.height * 0.6));
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      bestBlob = await canvasToBlob(canvas, mimeType, 0.5);
      finalW = canvas.width;
      finalH = canvas.height;
    }
  }

  if (!bestBlob || bestBlob.size > 102400) {
    throw new Error('ছবিটি 100KB এর নিচে আনা সম্ভব হয়নি। অনুগ্রহ করে অন্য একটি ছবি চেষ্টা করুন।');
  }

  const dataUrl = await blobToDataUrl(bestBlob);
  return {
    dataUrl,
    mimeType,
    originalBytes: file.size,
    compressedBytes: bestBlob.size,
    width: finalW,
    height: finalH,
  };
}

export function formatFileSizeKB(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
