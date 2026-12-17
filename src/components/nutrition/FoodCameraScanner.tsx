import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  RotateCcw,
  Loader2,
  SwitchCamera,
  AlertTriangle,
  Zap,
} from 'lucide-react';
import {
  captureHighClarityPhoto,
  openHighClarityCameraStream,
  processImageFileHighClarity,
  triggerTapToFocus,
} from '@/src/utils/cameraCapture';
import { analyzeFoodPhoto } from '@/src/services/nutritionService';
import type { DailyNutritionTargets, FoodScanAnalysis } from '@/src/types/nutrition';

const SCANNER_ICON_COLOR = '#B44D20';

interface FoodCameraScannerProps {
  targets: DailyNutritionTargets;
  onAnalysisComplete: (analysis: FoodScanAnalysis) => void;
}

export const FoodCameraScanner: React.FC<FoodCameraScannerProps> = ({
  targets,
  onAnalysisComplete,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [mealHint, setMealHint] = useState('');
  const [weightHint, setWeightHint] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const startCamera = async (nextFacing: 'environment' | 'user' = facingMode) => {
    stopCamera();
    setCameraError(null);
    setAnalysisError(null);
    try {
      const { stream } = await openHighClarityCameraStream(nextFacing);
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch (err: any) {
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError(
          'Camera permission was denied. Allow camera access or upload a food photo below.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setCameraError('No camera detected on this device. Upload an existing food photo.');
      } else {
        setCameraError(err?.message || 'Could not start camera preview. Upload a photo instead.');
      }
      setCameraActive(false);
    }
  };

  const handleCapturePhoto = async () => {
    if (!videoRef.current || !streamRef.current) return;
    try {
      const result = await captureHighClarityPhoto(videoRef.current, streamRef.current, {
        facingMode,
        maxDimension: 480,
        initialQuality: 0.72,
        maxDataUrlLength: 85_000,
      });
      setCapturedImage(result.dataUrl);
      stopCamera();
    } catch {
      setCameraError('Could not capture frame from camera. Please try again.');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAnalysisError(null);
    setCameraError(null);
    try {
      const dataUrl = await processImageFileHighClarity(file, {
        maxDimension: 480,
        initialQuality: 0.72,
        maxDataUrlLength: 85_000,
      });
      setCapturedImage(dataUrl);
      stopCamera();
    } catch {
      setAnalysisError('Could not read that image file. Please select a JPEG or PNG photo.');
    }
  };

  const handleAnalyse = async () => {
    if (!capturedImage) return;
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const weightNum = Number(weightHint);
      const analysis = await analyzeFoodPhoto({
        imageDataUrl: capturedImage,
        mealHint,
        overrideWeightGrams:
          Number.isFinite(weightNum) && weightNum > 0 ? Math.round(weightNum) : null,
        targets,
      });
      onAnalysisComplete(analysis);
    } catch (err: any) {
      setAnalysisError(
        err?.requiresApiKey
          ? 'GEMINI_API_KEY is not configured in environment secrets.'
          : err?.message || 'Could not analyse food photo. Please try again.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileUpload}
      />

      {/* Spacious Camera Viewfinder / Preview Frame */}
      <div className="rounded-2xl bg-[#141414] border border-[#262626] overflow-hidden">
        {capturedImage ? (
          <div className="relative aspect-[3/4] sm:aspect-[4/3] min-h-[360px] sm:min-h-[430px] max-h-[64vh] w-full bg-black">
            <img
              src={capturedImage}
              alt="Captured food preview"
              className="w-full h-full object-contain"
            />
            <button
              type="button"
              onClick={() => {
                setCapturedImage(null);
                setAnalysisError(null);
              }}
              className="absolute top-3.5 right-3.5 h-10 px-3.5 rounded-full bg-black/80 border border-white/20 text-white text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={14} color={SCANNER_ICON_COLOR} />
              <span>Retake</span>
            </button>
          </div>
        ) : cameraActive ? (
          <div
            className="relative aspect-[3/4] sm:aspect-[4/3] min-h-[400px] sm:min-h-[470px] max-h-[70vh] w-full bg-black cursor-crosshair"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              triggerTapToFocus(
                streamRef.current,
                (e.clientX - rect.left) / rect.width,
                (e.clientY - rect.top) / rect.height
              );
            }}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover ${
                facingMode === 'user' ? '-scale-x-100' : ''
              }`}
            />

            {/* Subtle Center Framing Guide */}
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-10">
              <div className="w-full max-w-[260px] aspect-square border border-white/25 rounded-3xl" />
            </div>

            <div className="absolute top-3.5 right-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const next = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(next);
                  startCamera(next);
                }}
                aria-label="Flip camera"
                className="w-11 h-11 rounded-full bg-black/75 border border-white/20 flex items-center justify-center cursor-pointer"
              >
                <SwitchCamera size={18} color={SCANNER_ICON_COLOR} />
              </button>
            </div>

            <div className="absolute bottom-4 inset-x-0 flex items-center justify-center gap-3 px-4">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  stopCamera();
                }}
                className="h-11 px-5 rounded-full bg-black/80 border border-white/20 text-white text-[12.5px] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCapturePhoto();
                }}
                className="h-12 px-7 rounded-full bg-white text-[#0A0A0A] text-[13.5px] font-bold flex items-center gap-2 shadow-lg cursor-pointer"
              >
                <Camera size={17} color={SCANNER_ICON_COLOR} />
                <span>Capture Meal</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="min-h-[340px] sm:min-h-[410px] p-6 flex flex-col items-center justify-center text-center space-y-5 relative">
            <div className="w-16 h-16 rounded-2xl bg-[#1C1C1E] border border-[#262626] flex items-center justify-center">
              <Camera size={28} strokeWidth={1.7} color={SCANNER_ICON_COLOR} />
            </div>
            <div className="space-y-1.5 max-w-xs">
              <h3 className="text-[16px] font-bold text-white">Scan Meal Photo</h3>
              <p className="text-[12.5px] text-[#A1A1AA] leading-relaxed">
                Fast Gemini Vision identifies Indian &amp; global dishes and calculates nutrition
                instantly.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 w-full max-w-xs">
              <button
                type="button"
                onClick={() => startCamera('environment')}
                className="h-12 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] text-[13px] font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Camera size={16} color={SCANNER_ICON_COLOR} />
                <span>Open Camera</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-12 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload size={16} color={SCANNER_ICON_COLOR} />
                <span>Upload Photo</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {cameraError && (
        <div className="rounded-xl bg-[#141414] border border-[#3F3F46] p-3 text-[12px] text-[#D4D4D8] flex items-start gap-2">
          <AlertTriangle size={15} color={SCANNER_ICON_COLOR} className="shrink-0 mt-0.5" />
          <span>{cameraError}</span>
        </div>
      )}

      {capturedImage && (
        <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={mealHint}
              onChange={(e) => setMealHint(e.target.value)}
              placeholder="Optional hint (e.g. 2 masala dosas)"
              className="sm:col-span-2 h-10 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[12.5px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
            />
            <input
              type="number"
              min={10}
              max={4000}
              value={weightHint}
              onChange={(e) => setWeightHint(e.target.value)}
              placeholder="Weight (g, optional)"
              className="h-10 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[12.5px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white tabular-nums"
            />
          </div>

          {analysisError && (
            <div className="rounded-xl bg-[#1C1C1E] border border-[#3F3F46] p-3 text-[12px] text-[#D4D4D8]">
              {analysisError}
            </div>
          )}

          <button
            type="button"
            disabled={analyzing}
            onClick={handleAnalyse}
            className="w-full h-12 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-bold text-[13.5px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {analyzing ? (
              <>
                <Loader2 size={16} color={SCANNER_ICON_COLOR} className="animate-spin" />
                <span>Analysing with Gemini Vision...</span>
              </>
            ) : (
              <>
                <Zap size={16} color={SCANNER_ICON_COLOR} />
                <span>Analyse Nutrition</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};
