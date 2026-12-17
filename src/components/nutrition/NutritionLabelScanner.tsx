import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Camera,
  Upload,
  RotateCcw,
  Loader2,
  Check,
  AlertTriangle,
} from 'lucide-react';
import {
  captureHighClarityPhoto,
  openHighClarityCameraStream,
  processImageFileHighClarity,
} from '@/src/utils/cameraCapture';
import { scaleNutrientProfile } from '@/src/data/nutritionReferenceDb';
import { extractNutritionLabelOcr } from '@/src/services/nutritionService';
import type {
  DailyNutritionTargets,
  FoodScanAnalysis,
  LabelOcrExtraction,
  NutrientProfile,
} from '@/src/types/nutrition';

const SCANNER_ICON_COLOR = '#B44D20';

interface NutritionLabelScannerProps {
  targets: DailyNutritionTargets;
  onLabelConfirmed: (analysis: FoodScanAnalysis) => void;
}

function toInputStr(v: number | null | undefined): string {
  return v !== null && v !== undefined && Number.isFinite(v) ? String(v) : '';
}

function parseNullableNum(s: string): number | null {
  const trimmed = s.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export const NutritionLabelScanner: React.FC<NutritionLabelScannerProps> = ({
  targets,
  onLabelConfirmed,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [labelImage, setLabelImage] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);

  const [extraction, setExtraction] = useState<LabelOcrExtraction | null>(null);
  const [productName, setProductName] = useState('');
  const [servingGramsStr, setServingGramsStr] = useState('');
  const [editBasis, setEditBasis] = useState<'per_100g' | 'per_serving'>('per_100g');
  const [calStr, setCalStr] = useState('');
  const [protStr, setProtStr] = useState('');
  const [carbStr, setCarbStr] = useState('');
  const [fatStr, setFatStr] = useState('');
  const [fibreStr, setFibreStr] = useState('');
  const [sugarStr, setSugarStr] = useState('');
  const [addedSugarStr, setAddedSugarStr] = useState('');
  const [satFatStr, setSatFatStr] = useState('');
  const [transFatStr, setTransFatStr] = useState('');
  const [sodiumStr, setSodiumStr] = useState('');
  const [confirming, setConfirming] = useState(false);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const populateFieldsFromProfile = (p: NutrientProfile | null) => {
    setCalStr(toInputStr(p?.calories));
    setProtStr(toInputStr(p?.proteinG));
    setCarbStr(toInputStr(p?.carbsG));
    setFatStr(toInputStr(p?.fatG));
    setFibreStr(toInputStr(p?.fibreG));
    setSugarStr(toInputStr(p?.sugarG));
    setAddedSugarStr(toInputStr(p?.addedSugarG));
    setSatFatStr(toInputStr(p?.saturatedFatG));
    setTransFatStr(toInputStr(p?.transFatG));
    setSodiumStr(toInputStr(p?.sodiumMg));
  };

  const runOcr = async (imageDataUrl: string) => {
    setExtracting(true);
    setOcrError(null);
    setExtraction(null);
    try {
      const { extraction: ext } = await extractNutritionLabelOcr({
        imageDataUrl,
        targets,
      });
      setExtraction(ext);
      setProductName(ext.productName);
      setServingGramsStr(toInputStr(ext.servingSizeGrams));
      const initialBasis = ext.per100g ? 'per_100g' : 'per_serving';
      setEditBasis(initialBasis);
      populateFieldsFromProfile(initialBasis === 'per_100g' ? ext.per100g : ext.perServing);
    } catch (err: any) {
      setOcrError(
        err?.requiresApiKey
          ? 'GEMINI_API_KEY is not configured in environment secrets.'
          : err?.message || 'Could not extract nutrition facts from this photo.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const startCamera = async () => {
    stopCamera();
    setCameraError(null);
    setOcrError(null);
    try {
      const { stream } = await openHighClarityCameraStream('environment');
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch (err: any) {
      setCameraError(
        err?.name === 'NotAllowedError'
          ? 'Camera access denied. Upload a clear photo of the nutrition label below.'
          : err?.message || 'Unable to access camera.'
      );
      setCameraActive(false);
    }
  };

  const handleCapture = async () => {
    if (!videoRef.current || !streamRef.current) return;
    const { dataUrl } = await captureHighClarityPhoto(videoRef.current, streamRef.current, {
      facingMode: 'environment',
      maxDimension: 1024,
      initialQuality: 0.85,
      maxDataUrlLength: 380_000,
    });
    setLabelImage(dataUrl);
    stopCamera();
    await runOcr(dataUrl);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const dataUrl = await processImageFileHighClarity(file, {
      maxDimension: 1024,
      initialQuality: 0.85,
      maxDataUrlLength: 380_000,
    });
    setLabelImage(dataUrl);
    stopCamera();
    await runOcr(dataUrl);
  };

  const handleConfirmOcr = (e: React.FormEvent) => {
    e.preventDefault();
    if (!extraction) return;
    setConfirming(true);
    setOcrError(null);

    const calories = parseNullableNum(calStr);
    const baseProfile: NutrientProfile = {
      calories: calories !== null ? Math.round(calories) : null,
      energyKj: calories !== null ? Math.round(calories * 4.184) : null,
      proteinG: parseNullableNum(protStr),
      carbsG: parseNullableNum(carbStr),
      fatG: parseNullableNum(fatStr),
      fibreG: parseNullableNum(fibreStr),
      sugarG: parseNullableNum(sugarStr),
      addedSugarG: parseNullableNum(addedSugarStr),
      saturatedFatG: parseNullableNum(satFatStr),
      transFatG: parseNullableNum(transFatStr),
      sodiumMg: parseNullableNum(sodiumStr),
      potassiumMg:
        (editBasis === 'per_100g'
          ? extraction.per100g?.potassiumMg
          : extraction.perServing?.potassiumMg) ?? null,
      calciumMg:
        (editBasis === 'per_100g'
          ? extraction.per100g?.calciumMg
          : extraction.perServing?.calciumMg) ?? null,
      ironMg:
        (editBasis === 'per_100g'
          ? extraction.per100g?.ironMg
          : extraction.perServing?.ironMg) ?? null,
    };

    const servGrams = parseNullableNum(servingGramsStr);
    let per100g: NutrientProfile | null = editBasis === 'per_100g' ? baseProfile : extraction.per100g;
    let perServing: NutrientProfile | null =
      editBasis === 'per_serving' ? baseProfile : extraction.perServing;

    if (editBasis === 'per_100g' && servGrams && servGrams > 0) {
      perServing = scaleNutrientProfile(baseProfile, servGrams / 100);
    } else if (editBasis === 'per_serving' && servGrams && servGrams > 0) {
      per100g = scaleNutrientProfile(baseProfile, 100 / servGrams);
    }

    setConfirming(false);

    onLabelConfirmed({
      id: `label_${Date.now()}`,
      foodName: productName.trim() || extraction.productName,
      category: 'Packaged Food (Label OCR)',
      scanMethod: 'label',
      sourceType: 'label_ocr',
      sourceLabel: 'Gemini Nutrition Label OCR',
      confidence: extraction.confidence,
      portionSizeLabel:
        extraction.servingSizeText || (servGrams ? `${servGrams}g serving` : 'Per 100g'),
      estimatedWeightGrams: servGrams,
      portionConfirmationNeeded: !servGrams,
      ingredients: [],
      per100g,
      perServing,
      imageDataUrl: labelImage,
      ingredientsText: extraction.ingredientsText,
      allergens: extraction.allergens,
      aiInsights: null,
      createdAt: Date.now(),
    });
  };

  return (
    <div className="space-y-3.5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleUpload}
      />

      <div className="rounded-2xl bg-[#141414] border border-[#262626] overflow-hidden">
        {labelImage ? (
          <div className="relative aspect-[3/4] sm:aspect-[4/3] min-h-[360px] sm:min-h-[430px] max-h-[64vh] w-full bg-black">
            <img
              src={labelImage}
              alt="Nutrition facts label"
              className="w-full h-full object-contain"
            />
            <button
              type="button"
              onClick={() => {
                setLabelImage(null);
                setExtraction(null);
                setOcrError(null);
              }}
              className="absolute top-3.5 right-3.5 h-10 px-3.5 rounded-full bg-black/80 border border-white/20 text-white text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={14} color={SCANNER_ICON_COLOR} />
              <span>Rescan Label</span>
            </button>
          </div>
        ) : cameraActive ? (
          <div className="relative aspect-[3/4] sm:aspect-[4/3] min-h-[380px] sm:min-h-[450px] max-h-[68vh] w-full bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="w-full h-full object-cover"
            />
            <div className="absolute bottom-4 inset-x-0 flex items-center justify-center gap-3 px-4">
              <button
                type="button"
                onClick={stopCamera}
                className="h-11 px-5 rounded-full bg-black/80 border border-white/20 text-white text-[12.5px] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCapture}
                className="h-12 px-7 rounded-full bg-white text-[#0A0A0A] text-[13.5px] font-bold flex items-center gap-2 cursor-pointer"
              >
                <Camera size={17} color={SCANNER_ICON_COLOR} />
                <span>Capture Label</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="min-h-[320px] sm:min-h-[380px] p-6 flex flex-col items-center justify-center text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-[#1C1C1E] border border-[#262626] flex items-center justify-center">
              <FileText size={28} strokeWidth={1.7} color={SCANNER_ICON_COLOR} />
            </div>
            <div className="space-y-1.5 max-w-xs">
              <h3 className="text-[16px] font-bold text-white">Scan Printed Nutrition Label</h3>
              <p className="text-[12.5px] text-[#A1A1AA] leading-relaxed">
                Gemini Vision extracts calories, protein, carbs, sugars, fats, sodium &amp; serving
                weight directly from packaging.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 w-full max-w-xs">
              <button
                type="button"
                onClick={startCamera}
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
                <span>Upload Label</span>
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

      {extracting && (
        <div className="rounded-2xl bg-[#141414] border border-[#262626] p-4 flex items-center justify-center gap-2.5 text-[13px] text-white">
          <Loader2 size={16} color={SCANNER_ICON_COLOR} className="animate-spin" />
          <span>Reading Nutrition Facts with Gemini Vision...</span>
        </div>
      )}

      {ocrError && (
        <div className="rounded-xl bg-[#141414] border border-[#3F3F46] p-3 text-[12px] text-[#D4D4D8]">
          {ocrError}
        </div>
      )}

      {extraction && (
        <form
          onSubmit={handleConfirmOcr}
          className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h4 className="text-[13px] font-bold text-white">Verify Extracted Label Values</h4>
              <p className="text-[11px] text-[#71717A]">
                Blank fields stay Unavailable. Edit any number before saving.
              </p>
            </div>
            <div className="inline-flex p-0.5 rounded-xl bg-[#0A0A0A] border border-[#262626]">
              <button
                type="button"
                onClick={() => {
                  setEditBasis('per_100g');
                  populateFieldsFromProfile(extraction.per100g);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  editBasis === 'per_100g' ? 'bg-white text-[#0A0A0A]' : 'text-[#A1A1AA]'
                }`}
              >
                Per 100g
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditBasis('per_serving');
                  populateFieldsFromProfile(extraction.perServing);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  editBasis === 'per_serving' ? 'bg-white text-[#0A0A0A]' : 'text-[#A1A1AA]'
                }`}
              >
                Per Serving
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-[12px]">
            <div className="col-span-2">
              <label className="text-[10.5px] text-[#71717A] uppercase block mb-1">
                Product Name
              </label>
              <input
                type="text"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white"
              />
            </div>

            <div>
              <label className="text-[10.5px] text-[#71717A] uppercase block mb-1">
                Serving Weight (g)
              </label>
              <input
                type="number"
                min={1}
                value={servingGramsStr}
                onChange={(e) => setServingGramsStr(e.target.value)}
                placeholder="Explicit label g"
                className="w-full h-9 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white"
              />
            </div>

            <div>
              <label className="text-[10.5px] text-[#71717A] uppercase block mb-1">
                Calories (kcal)
              </label>
              <input
                type="number"
                step="0.1"
                value={calStr}
                onChange={(e) => setCalStr(e.target.value)}
                placeholder="Unavailable"
                className="w-full h-9 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white"
              />
            </div>

            <div>
              <label className="text-[10.5px] text-[#71717A] uppercase block mb-1">
                Protein (g)
              </label>
              <input
                type="number"
                step="0.1"
                value={protStr}
                onChange={(e) => setProtStr(e.target.value)}
                placeholder="Unavailable"
                className="w-full h-9 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white"
              />
            </div>

            <div>
              <label className="text-[10.5px] text-[#71717A] uppercase block mb-1">
                Carbs (g)
              </label>
              <input
                type="number"
                step="0.1"
                value={carbStr}
                onChange={(e) => setCarbStr(e.target.value)}
                placeholder="Unavailable"
                className="w-full h-9 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white"
              />
            </div>

            <div>
              <label className="text-[10.5px] text-[#71717A] uppercase block mb-1">
                Total Fat (g)
              </label>
              <input
                type="number"
                step="0.1"
                value={fatStr}
                onChange={(e) => setFatStr(e.target.value)}
                placeholder="Unavailable"
                className="w-full h-9 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white"
              />
            </div>

            <div>
              <label className="text-[10.5px] text-[#71717A] uppercase block mb-1">
                Dietary Fibre (g)
              </label>
              <input
                type="number"
                step="0.1"
                value={fibreStr}
                onChange={(e) => setFibreStr(e.target.value)}
                placeholder="Unavailable"
                className="w-full h-9 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white"
              />
            </div>

            <div>
              <label className="text-[10.5px] text-[#71717A] uppercase block mb-1">
                Total Sugar (g)
              </label>
              <input
                type="number"
                step="0.1"
                value={sugarStr}
                onChange={(e) => setSugarStr(e.target.value)}
                placeholder="Unavailable"
                className="w-full h-9 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white"
              />
            </div>

            <div>
              <label className="text-[10.5px] text-[#71717A] uppercase block mb-1">
                Added Sugar (g)
              </label>
              <input
                type="number"
                step="0.1"
                value={addedSugarStr}
                onChange={(e) => setAddedSugarStr(e.target.value)}
                placeholder="Unavailable"
                className="w-full h-9 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white"
              />
            </div>

            <div>
              <label className="text-[10.5px] text-[#71717A] uppercase block mb-1">
                Sat Fat (g)
              </label>
              <input
                type="number"
                step="0.1"
                value={satFatStr}
                onChange={(e) => setSatFatStr(e.target.value)}
                placeholder="Unavailable"
                className="w-full h-9 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white"
              />
            </div>

            <div>
              <label className="text-[10.5px] text-[#71717A] uppercase block mb-1">
                Sodium (mg)
              </label>
              <input
                type="number"
                step="1"
                value={sodiumStr}
                onChange={(e) => setSodiumStr(e.target.value)}
                placeholder="Unavailable"
                className="w-full h-9 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={confirming}
            className="w-full h-11 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-bold text-[13px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {confirming ? (
              <>
                <Loader2 size={15} color={SCANNER_ICON_COLOR} className="animate-spin" />
                <span>Generating Report & AI Insights...</span>
              </>
            ) : (
              <>
                <Check size={15} color={SCANNER_ICON_COLOR} />
                <span>Confirm Label & View AI Insights</span>
              </>
            )}
          </button>
        </form>
      )}
    </div>
  );
};
