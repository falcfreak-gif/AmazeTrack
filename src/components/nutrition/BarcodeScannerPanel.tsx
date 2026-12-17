import React, { useEffect, useRef, useState } from 'react';
import {
  BarcodeFormat,
  BrowserMultiFormatReader,
  DecodeHintType,
} from '@zxing/library';
import {
  Barcode,
  Camera,
  Search,
  Upload,
  Loader2,
  AlertTriangle,
  PenLine,
} from 'lucide-react';
import { openHighClarityCameraStream } from '@/src/utils/cameraCapture';
import { scaleNutrientProfile } from '@/src/data/nutritionReferenceDb';
import {
  lookupOpenFoodFactsBarcode,
  searchOpenFoodFactsProducts,
  type OpenFoodFactsProduct,
} from '@/src/services/nutritionService';
import type {
  DailyNutritionTargets,
  FoodScanAnalysis,
  NutrientProfile,
} from '@/src/types/nutrition';

const SCANNER_ICON_COLOR = '#B44D20';

interface BarcodeScannerPanelProps {
  targets: DailyNutritionTargets;
  onProductResolved: (analysis: FoodScanAnalysis) => void;
}

export const BarcodeScannerPanel: React.FC<BarcodeScannerPanelProps> = ({
  targets: _targets,
  onProductResolved,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [scanningCamera, setScanningCamera] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualBarcode, setManualBarcode] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<OpenFoodFactsProduct[]>([]);
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [showManualForm, setShowManualForm] = useState(false);

  const [manualName, setManualName] = useState('');
  const [manualCalories, setManualCalories] = useState('');
  const [manualProtein, setManualProtein] = useState('');
  const [manualCarbs, setManualCarbs] = useState('');
  const [manualFat, setManualFat] = useState('');
  const [manualFibre, setManualFibre] = useState('');
  const [manualServingG, setManualServingG] = useState('100');

  const stopCameraScanner = () => {
    if (scanTimerRef.current) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanningCamera(false);
  };

  useEffect(() => {
    return () => {
      stopCameraScanner();
    };
  }, []);

  const convertOffProductToAnalysis = (
    product: OpenFoodFactsProduct
  ): FoodScanAnalysis => {
    const isOfflineCached = product.sourceLabel.includes('Offline Cache');
    return {
      id: `barcode_${product.barcode}_${Date.now()}`,
      foodName: product.foodName,
      category: 'Packaged Product',
      scanMethod: 'barcode',
      sourceType: isOfflineCached ? 'offline_cache' : 'open_food_facts',
      sourceLabel: product.sourceLabel || 'Open Food Facts Database',
      confidence: 'measured',
      portionSizeLabel: product.portionSizeLabel,
      estimatedWeightGrams: product.estimatedWeightGrams,
      portionConfirmationNeeded: false,
      ingredients: [],
      per100g: product.per100g,
      perServing: product.perServing,
      imageDataUrl: product.productImage,
      barcode: product.barcode,
      brand: product.brand,
      ingredientsText: product.ingredientsText,
      allergens: product.allergens,
      nutriScore: product.nutriScore,
      novaGroup: product.novaGroup,
      aiInsights: null,
      createdAt: Date.now(),
    };
  };

  const handleResolveBarcode = async (code: string) => {
    const clean = code.replace(/[^0-9]/g, '');
    if (clean.length < 6) {
      setLookupError('Please enter a valid 8 to 14 digit product barcode.');
      return;
    }
    stopCameraScanner();
    setLoadingLookup(true);
    setLookupError(null);
    try {
      const product = await lookupOpenFoodFactsBarcode(clean);
      onProductResolved(convertOffProductToAnalysis(product));
    } catch (err: any) {
      setLookupError(
        err?.message ||
          `Barcode ${clean} was not found in Open Food Facts. Search by product name or enter nutrition manually below.`
      );
    } finally {
      setLoadingLookup(false);
    }
  };

  const startLiveBarcodeScanner = async () => {
    stopCameraScanner();
    setCameraError(null);
    setLookupError(null);
    try {
      const { stream } = await openHighClarityCameraStream('environment');
      streamRef.current = stream;
      setScanningCamera(true);

      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
        BarcodeFormat.CODE_128,
        BarcodeFormat.CODE_39,
      ]);
      const zxingReader = new BrowserMultiFormatReader(hints);

      const hasNativeDetector =
        typeof window !== 'undefined' && 'BarcodeDetector' in window;
      const nativeDetector = hasNativeDetector
        ? new (window as any).BarcodeDetector({
            formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'],
          })
        : null;

      const offscreenCanvas = document.createElement('canvas');

      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        const video = videoRef.current;

        if (video.readyState >= 2 && video.videoWidth > 0) {
          if (nativeDetector) {
            try {
              const detected = await nativeDetector.detect(video);
              if (Array.isArray(detected) && detected[0]?.rawValue) {
                await handleResolveBarcode(detected[0].rawValue);
                return;
              }
            } catch {
              // fallback to ZXing frame decode below
            }
          }

          try {
            offscreenCanvas.width = Math.min(video.videoWidth, 960);
            offscreenCanvas.height = Math.min(video.videoHeight, 720);
            const ctx = offscreenCanvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(video, 0, 0, offscreenCanvas.width, offscreenCanvas.height);
              const dataUrl = offscreenCanvas.toDataURL('image/jpeg', 0.85);
              const res = await zxingReader.decodeFromImageUrl(dataUrl);
              const text = res?.getText();
              if (text) {
                await handleResolveBarcode(text);
                return;
              }
            }
          } catch {
            // Continue scanning
          }
        }

        scanTimerRef.current = window.setTimeout(tick, 380);
      };

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
          scanTimerRef.current = window.setTimeout(tick, 450);
        }
      });
    } catch (err: any) {
      setCameraError(
        err?.name === 'NotAllowedError'
          ? 'Camera access denied. Type the barcode digits or upload a photo of the barcode.'
          : err?.message || 'Unable to start barcode camera.'
      );
      setScanningCamera(false);
    }
  };

  const handleBarcodeImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLookupError(null);
    setCameraError(null);
    try {
      const objectUrl = URL.createObjectURL(file);
      const reader = new BrowserMultiFormatReader();
      try {
        const result = await reader.decodeFromImageUrl(objectUrl);
        URL.revokeObjectURL(objectUrl);
        if (result?.getText()) {
          await handleResolveBarcode(result.getText());
          return;
        }
      } catch {
        URL.revokeObjectURL(objectUrl);
      }
      setLookupError('Could not read a clear barcode from that photo. Enter the barcode number below.');
    } catch {
      setLookupError('Could not inspect that barcode image.');
    }
  };

  const handleProductSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length < 2) return;
    setLoadingLookup(true);
    setLookupError(null);
    try {
      const items = await searchOpenFoodFactsProducts(searchQuery);
      setSearchResults(items);
      if (items.length === 0) {
        setLookupError('No matching packaged products found on Open Food Facts.');
      }
    } catch (err: any) {
      setLookupError(err?.message || 'Product search failed.');
    } finally {
      setLoadingLookup(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) return;
    const servG = Math.max(1, Number(manualServingG) || 100);
    const kcal = Math.max(0, Number(manualCalories) || 0);
    const perServing: NutrientProfile = {
      calories: kcal,
      energyKj: Math.round(kcal * 4.184),
      proteinG: Number(manualProtein) || 0,
      carbsG: Number(manualCarbs) || 0,
      fatG: Number(manualFat) || 0,
      fibreG: manualFibre !== '' ? Number(manualFibre) : null,
      sugarG: null,
      saturatedFatG: null,
      sodiumMg: null,
      potassiumMg: null,
      calciumMg: null,
      ironMg: null,
    };
    const per100g = scaleNutrientProfile(perServing, 100 / servG);

    onProductResolved({
      id: `manual_${Date.now()}`,
      foodName: manualName.trim(),
      category: 'Manual Food Entry',
      scanMethod: 'manual',
      sourceType: 'manual',
      sourceLabel: 'User Manual Entry',
      confidence: 'measured',
      portionSizeLabel: `${servG}g serving`,
      estimatedWeightGrams: servG,
      portionConfirmationNeeded: false,
      ingredients: [],
      per100g,
      perServing,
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
        onChange={handleBarcodeImageUpload}
      />

      {/* Spacious Barcode Scanner Frame */}
      <div className="rounded-2xl bg-[#141414] border border-[#262626] overflow-hidden">
        {scanningCamera ? (
          <div className="relative aspect-[3/4] sm:aspect-[4/3] min-h-[380px] sm:min-h-[450px] max-h-[68vh] w-full bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-64 h-40 rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] flex items-center justify-center">
                <div className="w-56 h-[2px] bg-[#B44D20] animate-pulse" />
              </div>
            </div>
            <div className="absolute bottom-4 inset-x-0 flex justify-center">
              <button
                type="button"
                onClick={stopCameraScanner}
                className="h-11 px-6 rounded-full bg-black/80 border border-white/25 text-white text-[12.5px] font-semibold cursor-pointer"
              >
                Stop Scanner
              </button>
            </div>
          </div>
        ) : (
          <div className="min-h-[320px] sm:min-h-[380px] p-6 flex flex-col items-center justify-center text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-[#1C1C1E] border border-[#262626] flex items-center justify-center">
              <Barcode size={28} strokeWidth={1.7} color={SCANNER_ICON_COLOR} />
            </div>
            <div className="space-y-1.5 max-w-xs">
              <h3 className="text-[16px] font-bold text-white">Scan Product Barcode</h3>
              <p className="text-[12.5px] text-[#A1A1AA] leading-relaxed">
                Supports EAN-13, EAN-8, UPC-A, and UPC-E via Open Food Facts verified product
                records.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 w-full max-w-xs">
              <button
                type="button"
                onClick={startLiveBarcodeScanner}
                className="h-12 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] text-[13px] font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Camera size={16} color={SCANNER_ICON_COLOR} />
                <span>Scan Live</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-12 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload size={16} color={SCANNER_ICON_COLOR} />
                <span>From Photo</span>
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

      {/* Manual Barcode Lookup + Product Name Search */}
      <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3.5 space-y-2.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleResolveBarcode(manualBarcode);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            inputMode="numeric"
            value={manualBarcode}
            onChange={(e) => setManualBarcode(e.target.value)}
            placeholder="Enter barcode digits (e.g. 8901058000085)"
            className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[12.5px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white tabular-nums"
          />
          <button
            type="submit"
            disabled={loadingLookup || manualBarcode.trim().length < 6}
            className="h-10 px-4 rounded-xl bg-white text-[#0A0A0A] text-[12px] font-bold cursor-pointer disabled:opacity-40"
          >
            Lookup
          </button>
        </form>

        <form onSubmit={handleProductSearch} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              size={14}
              color={SCANNER_ICON_COLOR}
              className="absolute left-3 top-1/2 -translate-y-1/2"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Or search packaged food by name / brand..."
              className="w-full h-10 pl-8 pr-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[12.5px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
            />
          </div>
          <button
            type="submit"
            disabled={loadingLookup || searchQuery.trim().length < 2}
            className="h-10 px-4 rounded-xl bg-[#1C1C1E] border border-[#262626] hover:border-white/40 text-white text-[12px] font-semibold cursor-pointer disabled:opacity-40"
          >
            Search
          </button>
        </form>

        {loadingLookup && (
          <div className="flex items-center justify-center gap-2 py-2.5 text-[12.5px] text-[#A1A1AA]">
            <Loader2 size={15} color={SCANNER_ICON_COLOR} className="animate-spin" />
            <span>Fetching product nutrition from Open Food Facts...</span>
          </div>
        )}

        {lookupError && (
          <div className="rounded-xl bg-[#1C1C1E] border border-[#3F3F46] p-3 text-[12px] text-[#D4D4D8] space-y-2">
            <p>{lookupError}</p>
            <button
              type="button"
              onClick={() => setShowManualForm(true)}
              className="text-white underline font-semibold text-[11.5px] cursor-pointer"
            >
              Enter nutrition facts manually instead
            </button>
          </div>
        )}

        {searchResults.length > 0 && (
          <div className="space-y-2 pt-1 max-h-72 overflow-y-auto">
            {searchResults.map((p) => (
              <button
                key={`${p.barcode}-${p.foodName}`}
                type="button"
                onClick={() => onProductResolved(convertOffProductToAnalysis(p))}
                className="w-full p-3 rounded-xl bg-[#1C1C1E] border border-[#262626] hover:border-white/40 text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-white truncate">{p.foodName}</div>
                  <div className="text-[11px] text-[#A1A1AA] truncate">
                    {p.brand || 'Open Food Facts'} · #{p.barcode}
                  </div>
                </div>
                <div className="text-right shrink-0 text-[11.5px] tabular-nums">
                  <span className="text-white font-bold block">
                    {p.per100g?.calories ?? '--'} kcal
                  </span>
                  <span className="text-[#71717A]">per 100g</span>
                </div>
              </button>
            ))}
          </div>
        )}

        <div className="pt-0.5 flex justify-end">
          <button
            type="button"
            onClick={() => setShowManualForm((v) => !v)}
            className="text-[12px] text-[#A1A1AA] hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <PenLine size={13} color={SCANNER_ICON_COLOR} />
            <span>{showManualForm ? 'Hide Manual Entry' : 'Manual Food Entry'}</span>
          </button>
        </div>
      </div>

      {showManualForm && (
        <form
          onSubmit={handleManualSubmit}
          className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3"
        >
          <h4 className="text-[13px] font-bold text-white">Manual Food & Macro Entry</h4>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="Food / Product name"
              className="col-span-2 h-10 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[12.5px] text-white focus:outline-none focus:border-white"
            />
            <input
              type="number"
              required
              min={0}
              value={manualCalories}
              onChange={(e) => setManualCalories(e.target.value)}
              placeholder="Calories (kcal)"
              className="h-10 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[12.5px] text-white"
            />
            <input
              type="number"
              min={1}
              value={manualServingG}
              onChange={(e) => setManualServingG(e.target.value)}
              placeholder="Serving weight (g)"
              className="h-10 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[12.5px] text-white"
            />
            <input
              type="number"
              min={0}
              step="0.1"
              value={manualProtein}
              onChange={(e) => setManualProtein(e.target.value)}
              placeholder="Protein (g)"
              className="h-10 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[12.5px] text-white"
            />
            <input
              type="number"
              min={0}
              step="0.1"
              value={manualCarbs}
              onChange={(e) => setManualCarbs(e.target.value)}
              placeholder="Carbs (g)"
              className="h-10 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[12.5px] text-white"
            />
            <input
              type="number"
              min={0}
              step="0.1"
              value={manualFat}
              onChange={(e) => setManualFat(e.target.value)}
              placeholder="Fat (g)"
              className="h-10 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[12.5px] text-white"
            />
            <input
              type="number"
              min={0}
              step="0.1"
              value={manualFibre}
              onChange={(e) => setManualFibre(e.target.value)}
              placeholder="Fibre (g, optional)"
              className="h-10 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[12.5px] text-white"
            />
          </div>
          <button
            type="submit"
            disabled={loadingLookup}
            className="w-full h-10 rounded-full bg-white text-[#0A0A0A] text-[12.5px] font-bold cursor-pointer"
          >
            Save & Analyse Nutrition
          </button>
        </form>
      )}
    </div>
  );
};
