export interface ImageQualityReport {
  status: "good" | "warning";
  brightness: number;
  sharpness: number;
  warnings: string[];
}

const DARK_THRESHOLD = 45;
const OVEREXPOSED_THRESHOLD = 238;
const BLUR_THRESHOLD = 25;
const MAX_UPLOAD_DIMENSION = 2048;
const COMPRESS_TRIGGER_BYTES = 2 * 1024 * 1024;

/**
 * Downscales very high-megapixel smartphone photos (>2048px or >2 MB) to a clean JPEG
 * before upload so 12-48MP phone shots stay well inside server limits while keeping sharp detail.
 * Non-decodable files (e.g. spoofed text files) are returned untouched so server validation rejects them.
 */
export async function compressImageForUpload(
  blob: Blob,
  filename: string
): Promise<{ blob: Blob; filename: string }> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { blob, filename };
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Image could not be decoded"));
      element.src = objectUrl;
    });

    const width = img.naturalWidth;
    const height = img.naturalHeight;
    const maxEdge = Math.max(width, height);
    if (maxEdge <= MAX_UPLOAD_DIMENSION && blob.size <= COMPRESS_TRIGGER_BYTES) {
      return { blob, filename };
    }

    const scale = maxEdge > MAX_UPLOAD_DIMENSION ? MAX_UPLOAD_DIMENSION / maxEdge : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { blob, filename };

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const compressed = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.9)
    );
    if (!compressed || compressed.size >= blob.size) {
      return { blob, filename };
    }

    const cleanName = filename.replace(/\.[^.]+$/, "") + ".jpg";
    return { blob: compressed, filename: cleanName };
  } catch {
    return { blob, filename };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Lightweight zero-dependency client-side image quality check.
 * Samples the image on a small offscreen canvas (~240px wide) to estimate average
 * brightness (Rec. 709 luma) and focus sharpness (discrete Laplacian variance).
 * Always advisory: warns the patient gently without blocking upload.
 */
export async function analyzeImageQuality(blob: Blob): Promise<ImageQualityReport | null> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return null;
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Image could not be decoded for quality check"));
      element.src = objectUrl;
    });

    const sampleWidth = Math.min(240, Math.max(32, img.naturalWidth || 240));
    const aspect = (img.naturalHeight || 180) / Math.max(1, img.naturalWidth || 240);
    const sampleHeight = Math.max(32, Math.round(sampleWidth * aspect));

    const canvas = document.createElement("canvas");
    canvas.width = sampleWidth;
    canvas.height = sampleHeight;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, sampleWidth, sampleHeight);
    const { data } = ctx.getImageData(0, 0, sampleWidth, sampleHeight);

    const pixelCount = sampleWidth * sampleHeight;
    const gray = new Float32Array(pixelCount);
    let lumaSum = 0;

    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      gray[p] = luma;
      lumaSum += luma;
    }

    const brightness = Math.round(lumaSum / Math.max(1, pixelCount));

    // Discrete 4-neighbor Laplacian variance for focus/sharpness estimation.
    let lapSum = 0;
    let lapSqSum = 0;
    let interiorCount = 0;

    for (let y = 1; y < sampleHeight - 1; y += 1) {
      const rowOffset = y * sampleWidth;
      for (let x = 1; x < sampleWidth - 1; x += 1) {
        const idx = rowOffset + x;
        const lap =
          4 * gray[idx] -
          gray[idx - 1] -
          gray[idx + 1] -
          gray[idx - sampleWidth] -
          gray[idx + sampleWidth];
        lapSum += lap;
        lapSqSum += lap * lap;
        interiorCount += 1;
      }
    }

    const meanLap = lapSum / Math.max(1, interiorCount);
    const variance = Math.max(0, lapSqSum / Math.max(1, interiorCount) - meanLap * meanLap);
    const sharpness = Math.round(variance);

    const warnings: string[] = [];
    if (brightness < DARK_THRESHOLD) {
      warnings.push("Photo looks too dark — move closer to a bright front light.");
    } else if (brightness > OVEREXPOSED_THRESHOLD) {
      warnings.push("Photo looks overexposed — avoid harsh glare directly on the teeth.");
    }
    if (sharpness < BLUR_THRESHOLD) {
      warnings.push("Photo may be blurry — hold steady and retake if teeth are not crisp.");
    }

    return {
      status: warnings.length > 0 ? "warning" : "good",
      brightness,
      sharpness,
      warnings,
    };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
