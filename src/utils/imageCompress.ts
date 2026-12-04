export interface CompressedImageResult {
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/webp';
  width: number;
  height: number;
  byteSize: number;
}

const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

export function isAllowedImageDataUrl(dataUrl: string, maxChars = 900_000): boolean {
  if (!dataUrl || typeof dataUrl !== 'string') return false;
  if (dataUrl.length > maxChars) return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(dataUrl);
}

/**
 * Compresses an uploaded/captured image cleanly on-device via canvas so
 * patient radiographs, dental photos, and consent selfies sync fast across devices.
 */
export async function compressImageFile(
  file: File,
  opts?: { maxDimension?: number; quality?: number }
): Promise<CompressedImageResult> {
  if (!file) throw new Error('فایلی انتخاب نشده است.');
  if (file.type && !ALLOWED_IMAGE_MIME.has(file.type.toLowerCase())) {
    throw new Error('فرمت تصویر باید JPG، PNG یا WebP باشد.');
  }

  const maxDim = opts?.maxDimension ?? 1200;
  const quality = opts?.quality ?? 0.8;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('خواندن تصویر با خطا مواجه شد.'));
      el.src = objectUrl;
    });

    let targetW = img.naturalWidth || img.width;
    let targetH = img.naturalHeight || img.height;
    if (targetW > maxDim || targetH > maxDim) {
      if (targetW >= targetH) {
        targetH = Math.round((targetH * maxDim) / targetW);
        targetW = maxDim;
      } else {
        targetW = Math.round((targetW * maxDim) / targetH);
        targetH = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, targetW);
    canvas.height = Math.max(1, targetH);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('پردازش گرافیکی تصویر در مرورگر در دسترس نیست.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const base64Part = dataUrl.split(',')[1] || '';
    const byteSize = Math.floor((base64Part.length * 3) / 4);

    return {
      dataUrl,
      mimeType: 'image/jpeg',
      width: canvas.width,
      height: canvas.height,
      byteSize,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
