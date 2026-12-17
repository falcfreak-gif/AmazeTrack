export interface CameraStreamResult {
  stream: MediaStream;
  width: number;
  height: number;
}

export interface CapturePhotoOptions {
  facingMode: 'user' | 'environment';
  /** Target width / height ratio matching the viewfinder (e.g. 3/4 or 1). If omitted, preserves source aspect ratio. */
  targetAspect?: number;
  /** Maximum width or height in pixels for the output image. */
  maxDimension: number;
  /** Starting JPEG quality (0..1). */
  initialQuality?: number;
  /** Maximum data URL character length to stay safely within Firestore limits. */
  maxDataUrlLength?: number;
}

export interface CapturePhotoResult {
  dataUrl: string;
  width: number;
  height: number;
  usedHardwareStill: boolean;
}

interface ExtendedMediaTrackCapabilities extends MediaTrackCapabilities {
  focusMode?: string[];
  exposureMode?: string[];
  whiteBalanceMode?: string[];
  pointsOfInterest?: unknown;
}

interface ExtendedMediaTrackConstraintSet extends MediaTrackConstraintSet {
  focusMode?: string;
  exposureMode?: string;
  whiteBalanceMode?: string;
  pointsOfInterest?: Array<{ x: number; y: number }>;
  resizeMode?: string;
}

/**
 * Encodes a canvas into a high-clarity JPEG data URL while staying safely
 * inside a target byte/character budget (e.g., Firestore's 1 MiB doc limit).
 */
export function encodeCanvasWithinBudget(
  canvas: HTMLCanvasElement,
  initialQuality = 0.94,
  maxDataUrlLength = 760_000
): string {
  const qualities = [initialQuality, 0.9, 0.86, 0.82, 0.76, 0.7, 0.62].filter(
    (q, idx, arr) => q <= initialQuality && arr.indexOf(q) === idx
  );

  let dataUrl = canvas.toDataURL('image/jpeg', qualities[0]);
  if (dataUrl.length <= maxDataUrlLength) {
    return dataUrl;
  }

  for (let i = 1; i < qualities.length; i += 1) {
    dataUrl = canvas.toDataURL('image/jpeg', qualities[i]);
    if (dataUrl.length <= maxDataUrlLength) {
      return dataUrl;
    }
  }

  // Progressive scale-down passes so extraordinarily detailed gallery photos
  // always fit safely inside Firestore's per-slide byte budget.
  const scaleSteps = [
    { scale: 0.82, quality: 0.78 },
    { scale: 0.68, quality: 0.72 },
    { scale: 0.54, quality: 0.66 },
    { scale: 0.42, quality: 0.6 },
    { scale: 0.3, quality: 0.54 },
  ];

  for (const step of scaleSteps) {
    const shrinkCanvas = document.createElement('canvas');
    shrinkCanvas.width = Math.max(1, Math.round(canvas.width * step.scale));
    shrinkCanvas.height = Math.max(1, Math.round(canvas.height * step.scale));
    const ctx = shrinkCanvas.getContext('2d');
    if (!ctx) continue;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, shrinkCanvas.width, shrinkCanvas.height);
    dataUrl = shrinkCanvas.toDataURL('image/jpeg', step.quality);
    if (dataUrl.length <= maxDataUrlLength) {
      return dataUrl;
    }
  }

  return dataUrl;
}

/**
 * Applies continuous autofocus, auto-exposure, auto-white-balance, and optimal
 * sensor resolution constraints whenever the mobile camera hardware supports them.
 */
async function enhanceVideoTrackClarity(track: MediaStreamTrack): Promise<void> {
  if (typeof track.getCapabilities !== 'function' || typeof track.applyConstraints !== 'function') {
    return;
  }

  try {
    const caps = track.getCapabilities() as ExtendedMediaTrackCapabilities;
    const settings = track.getSettings?.() || {};

    // 1. Enable continuous focus / exposure / white balance for sharp handheld mobile shots
    const advanced: ExtendedMediaTrackConstraintSet = {};
    if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
      advanced.focusMode = 'continuous';
    }
    if (Array.isArray(caps.exposureMode) && caps.exposureMode.includes('continuous')) {
      advanced.exposureMode = 'continuous';
    }
    if (Array.isArray(caps.whiteBalanceMode) && caps.whiteBalanceMode.includes('continuous')) {
      advanced.whiteBalanceMode = 'continuous';
    }

    if (Object.keys(advanced).length > 0) {
      try {
        await track.applyConstraints({
          advanced: [advanced as MediaTrackConstraintSet],
        });
      } catch {
        // Some browsers reject combined advanced constraints; apply focusMode individually
        if (advanced.focusMode) {
          await track
            .applyConstraints({
              advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
            })
            .catch(() => {});
        }
      }
    }

    // 2. If the stream started below HD despite higher hardware capability, push it up
    const currentLongSide = Math.max(settings.width || 0, settings.height || 0);
    const maxCapWidth = typeof caps.width?.max === 'number' ? caps.width.max : 0;
    const maxCapHeight = typeof caps.height?.max === 'number' ? caps.height.max : 0;

    if (currentLongSide > 0 && currentLongSide < 1440 && Math.max(maxCapWidth, maxCapHeight) >= 1600) {
      const targetWidth = Math.min(maxCapWidth || 2560, 3840);
      const targetHeight = Math.min(maxCapHeight || 1920, 2880);
      await track
        .applyConstraints({
          width: { ideal: targetWidth },
          height: { ideal: targetHeight },
        })
        .catch(() => {});
    }
  } catch {
    // Graceful no-op on browsers with limited capabilities API
  }
}

/**
 * On multi-camera Android phones, occasionally the default rear camera selected by
 * facingMode:'environment' is a low-res auxiliary/macro sensor. If we detect a very
 * low max capability (<= 1280px) on the rear camera, probe other labeled rear lenses
 * to find the main high-resolution camera.
 */
async function tryUpgradeToPrimaryRearLens(
  initialStream: MediaStream,
  facing: 'user' | 'environment'
): Promise<MediaStream> {
  if (facing !== 'environment' || !navigator.mediaDevices?.enumerateDevices) {
    return initialStream;
  }

  const initialTrack = initialStream.getVideoTracks()[0];
  if (!initialTrack) return initialStream;

  const caps = (initialTrack.getCapabilities?.() || {}) as MediaTrackCapabilities;
  const maxLong = Math.max(caps.width?.max || 0, caps.height?.max || 0);
  if (maxLong >= 1600) {
    return initialStream;
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const currentDeviceId = initialTrack.getSettings?.().deviceId;
    const backCandidates = devices.filter((d) => {
      if (d.kind !== 'videoinput' || d.deviceId === currentDeviceId) return false;
      const label = (d.label || '').toLowerCase();
      const isBack = label.includes('back') || label.includes('rear') || label.includes('environment');
      const isAuxiliary =
        label.includes('macro') || label.includes('depth') || label.includes('bokeh') || label.includes('ultra');
      return isBack && !isAuxiliary;
    });

    if (backCandidates.length === 0) return initialStream;

    // Prefer camera2 0 / main / first non-auxiliary rear camera
    const preferred =
      backCandidates.find((d) => /camera2\s*0|main|wide/i.test(d.label || '')) || backCandidates[0];

    const altStream = await navigator.mediaDevices.getUserMedia({
      video: {
        deviceId: { exact: preferred.deviceId },
        width: { ideal: 3840 },
        height: { ideal: 2880 },
        frameRate: { ideal: 60, max: 120 },
      },
      audio: false,
    });

    const altTrack = altStream.getVideoTracks()[0];
    const altCaps = (altTrack?.getCapabilities?.() || {}) as MediaTrackCapabilities;
    const altMaxLong = Math.max(altCaps.width?.max || 0, altCaps.height?.max || 0);

    if (altMaxLong > maxLong) {
      initialStream.getTracks().forEach((t) => t.stop());
      return altStream;
    }

    altStream.getTracks().forEach((t) => t.stop());
  } catch {
    // Keep original working stream
  }

  return initialStream;
}

/**
 * Opens the sharpest available mobile/desktop camera stream using a progressive
 * resolution cascade (4K/Full 4:3 sensor -> Full HD -> default) plus hardware
 * continuous autofocus, high frame-rate viewfinder, and exposure optimization.
 */
export async function openHighClarityCameraStream(
  facing: 'user' | 'environment'
): Promise<CameraStreamResult> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Camera API is not supported on this device or browser context.');
  }

  // Requesting 4:3 Ultra-HD (3840x2880) utilizes the phone's full uncropped 4:3 photo sensor
  // with smooth high-refresh-rate viewfinder preview when hardware supports 60–120fps.
  const constraintAttempts: MediaStreamConstraints[] = [
    {
      video: {
        facingMode: { ideal: facing },
        width: { ideal: 3840 },
        height: { ideal: 2880 },
        frameRate: { ideal: 60, max: 120 },
      },
      audio: false,
    },
    {
      video: {
        facingMode: { ideal: facing },
        width: { ideal: 1920 },
        height: { ideal: 1440 },
        frameRate: { ideal: 60, max: 120 },
      },
      audio: false,
    },
    {
      video: {
        facingMode: facing,
      },
      audio: false,
    },
    {
      video: true,
      audio: false,
    },
  ];

  let stream: MediaStream | null = null;
  let lastError: unknown = null;

  for (const constraints of constraintAttempts) {
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      break;
    } catch (err: any) {
      lastError = err;
      // Do not retry if the user explicitly denied permission or no camera exists
      if (
        err?.name === 'NotAllowedError' ||
        err?.name === 'PermissionDeniedError' ||
        err?.name === 'NotFoundError' ||
        err?.name === 'DevicesNotFoundError'
      ) {
        throw err;
      }
    }
  }

  if (!stream) {
    throw lastError || new Error('Unable to initialize camera stream.');
  }

  stream = await tryUpgradeToPrimaryRearLens(stream, facing);

  const track = stream.getVideoTracks()[0];
  if (track) {
    await enhanceVideoTrackClarity(track);
  }

  const settings = track?.getSettings?.() || {};
  return {
    stream,
    width: settings.width || 0,
    height: settings.height || 0,
  };
}

/**
 * Triggers tap-to-focus on mobile devices that support pointsOfInterest / focusMode.
 */
export async function triggerTapToFocus(
  stream: MediaStream | null,
  normalizedX: number,
  normalizedY: number
): Promise<boolean> {
  const track = stream?.getVideoTracks?.()[0];
  if (!track || typeof track.getCapabilities !== 'function' || typeof track.applyConstraints !== 'function') {
    return false;
  }

  try {
    const caps = track.getCapabilities() as ExtendedMediaTrackCapabilities;
    const x = Math.min(1, Math.max(0, normalizedX));
    const y = Math.min(1, Math.max(0, normalizedY));

    const advanced: ExtendedMediaTrackConstraintSet = {};
    if (caps.pointsOfInterest) {
      advanced.pointsOfInterest = [{ x, y }];
    }

    if (Array.isArray(caps.focusMode)) {
      if (caps.focusMode.includes('single-shot')) {
        advanced.focusMode = 'single-shot';
      } else if (caps.focusMode.includes('continuous')) {
        advanced.focusMode = 'continuous';
      }
    }

    if (Object.keys(advanced).length === 0) return false;

    await track.applyConstraints({
      advanced: [advanced as MediaTrackConstraintSet],
    });

    // Return to continuous focus shortly after locking on tap target
    if (advanced.focusMode === 'single-shot' && Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
      setTimeout(() => {
        if (track.readyState === 'live') {
          track
            .applyConstraints({
              advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
            })
            .catch(() => {});
        }
      }, 1400);
    }

    return true;
  } catch {
    return false;
  }
}

function drawSourceToCanvas(
  source: HTMLImageElement | HTMLVideoElement | ImageBitmap,
  srcWidth: number,
  srcHeight: number,
  options: CapturePhotoOptions
): { canvas: HTMLCanvasElement; width: number; height: number } {
  const { facingMode, targetAspect, maxDimension } = options;

  let sx = 0;
  let sy = 0;
  let sw = srcWidth;
  let sh = srcHeight;

  // Match the viewfinder's CSS object-cover crop so all resolution goes to the framed subject
  if (targetAspect && targetAspect > 0) {
    const srcAspect = srcWidth / srcHeight;
    if (srcAspect > targetAspect) {
      sw = Math.round(srcHeight * targetAspect);
      sx = Math.round((srcWidth - sw) / 2);
    } else if (srcAspect < targetAspect) {
      sh = Math.round(srcWidth / targetAspect);
      sy = Math.round((srcHeight - sh) / 2);
    }
  }

  let outWidth = sw;
  let outHeight = sh;

  if (outWidth > maxDimension || outHeight > maxDimension) {
    if (outWidth >= outHeight) {
      outHeight = Math.round((outHeight * maxDimension) / outWidth);
      outWidth = maxDimension;
    } else {
      outWidth = Math.round((outWidth * maxDimension) / outHeight);
      outHeight = maxDimension;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, outWidth);
  canvas.height = Math.max(1, outHeight);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create canvas context');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (facingMode === 'user') {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }

  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return { canvas, width: canvas.width, height: canvas.height };
}

function loadImageViaObjectUrl(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      if ((img.naturalWidth || img.width) > 0 && (img.naturalHeight || img.height) > 0) {
        resolve(img);
      } else {
        reject(new Error('Decoded image has zero dimensions'));
      }
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

function loadImageViaDataUrl(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string' || !reader.result) {
        reject(new Error('Empty data URL from FileReader'));
        return;
      }
      const img = new Image();
      img.onload = () => {
        if ((img.naturalWidth || img.width) > 0 && (img.naturalHeight || img.height) > 0) {
          resolve(img);
        } else {
          reject(new Error('Decoded image has zero dimensions'));
        }
      };
      img.onerror = (err) => reject(err);
      img.src = reader.result;
    };
    reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
}

async function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  try {
    return await loadImageViaObjectUrl(blob);
  } catch {
    return await loadImageViaDataUrl(blob);
  }
}

async function loadDrawableFromBlob(
  blob: Blob
): Promise<{ source: HTMLImageElement | ImageBitmap; width: number; height: number; cleanup?: () => void }> {
  try {
    const img = await loadImageFromBlob(blob);
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
    };
  } catch (imgErr) {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close?.(),
        };
      }
      bitmap.close?.();
    }
    throw imgErr;
  }
}

/**
 * Captures a high-clarity photo from the active camera stream.
 * Uses the native hardware ImageCapture.takePhoto() ISP pipeline (HDR, autofocus lock,
 * denoising, full sensor resolution) when available, with a seamless high-res video
 * frame fallback on browsers like iOS Safari.
 */
export async function captureHighClarityPhoto(
  video: HTMLVideoElement,
  stream: MediaStream,
  options: CapturePhotoOptions
): Promise<CapturePhotoResult> {
  const initialQuality = options.initialQuality ?? 0.94;
  const maxDataUrlLength = options.maxDataUrlLength ?? 760_000;
  const videoTrack = stream.getVideoTracks()[0];

  // 1. Prefer native hardware still photo capture via ImageCapture API (Chrome Android / modern WebView)
  if (
    typeof window !== 'undefined' &&
    'ImageCapture' in window &&
    videoTrack &&
    videoTrack.readyState === 'live'
  ) {
    try {
      const ImageCaptureCtor = (window as any).ImageCapture;
      const imageCapture = new ImageCaptureCtor(videoTrack);

      const photoSettings: Record<string, unknown> = {};
      if (typeof imageCapture.getPhotoCapabilities === 'function') {
        try {
          const photoCaps = await imageCapture.getPhotoCapabilities();
          // Request a sharp ~2048-2560px still (avoids 48MP mobile RAM spikes while retaining crisp full-sensor detail)
          if (photoCaps?.imageWidth?.max) {
            const desiredW = Math.min(photoCaps.imageWidth.max, 2560);
            if (desiredW >= (photoCaps.imageWidth.min || 0)) {
              photoSettings.imageWidth = desiredW;
            }
          }
          if (photoCaps?.imageHeight?.max) {
            const desiredH = Math.min(photoCaps.imageHeight.max, 2560);
            if (desiredH >= (photoCaps.imageHeight.min || 0)) {
              photoSettings.imageHeight = desiredH;
            }
          }
        } catch {
          // Proceed with default takePhoto() settings
        }
      }

      const blob: Blob = await Promise.race([
        imageCapture.takePhoto(Object.keys(photoSettings).length > 0 ? photoSettings : undefined),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Hardware still capture timed out')), 2500)
        ),
      ]);

      const img = await loadImageFromBlob(blob);
      const { canvas, width, height } = drawSourceToCanvas(
        img,
        img.naturalWidth || img.width,
        img.naturalHeight || img.height,
        options
      );
      const dataUrl = encodeCanvasWithinBudget(canvas, initialQuality, maxDataUrlLength);

      return { dataUrl, width, height, usedHardwareStill: true };
    } catch {
      // Fall through cleanly to high-resolution video frame capture
    }
  }

  // 2. Fallback: High-resolution video stream frame extraction
  const srcWidth = video.videoWidth || 1280;
  const srcHeight = video.videoHeight || 960;
  const { canvas, width, height } = drawSourceToCanvas(video, srcWidth, srcHeight, options);
  const dataUrl = encodeCanvasWithinBudget(canvas, initialQuality, maxDataUrlLength);

  return { dataUrl, width, height, usedHardwareStill: false };
}

/**
 * Processes an uploaded or native-camera-captured File into a sharp, properly scaled
 * JPEG data URL that stays within Firestore storage budgets.
 */
export async function processImageFileHighClarity(
  file: File,
  options: {
    targetAspect?: number;
    maxDimension: number;
    initialQuality?: number;
    maxDataUrlLength?: number;
  }
): Promise<string> {
  if (!file || file.size === 0) {
    throw new Error('Selected file is empty.');
  }

  const decoded = await loadDrawableFromBlob(file);
  try {
    const { canvas } = drawSourceToCanvas(decoded.source, decoded.width, decoded.height, {
      facingMode: 'environment', // Native camera / gallery photos are already properly oriented
      targetAspect: options.targetAspect,
      maxDimension: options.maxDimension,
    });

    return encodeCanvasWithinBudget(
      canvas,
      options.initialQuality ?? 0.93,
      options.maxDataUrlLength ?? 760_000
    );
  } finally {
    decoded.cleanup?.();
  }
}
