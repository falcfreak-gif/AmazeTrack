import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  CV_EXERCISES,
  CV_EXERCISE_LIST,
  POSE_MAIN_JOINTS,
  POSE_SKELETON_EDGES,
  PoseRepCounter,
  type CVExerciseType,
  type PoseFrameEvaluation
} from '@/src/utils/taskVerification';
import {
  X,
  Volume2,
  VolumeX,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  CheckCircle2,
  CameraOff,
  Timer,
  Loader2,
  Info
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { triggerHaptic } from '@/src/utils/haptics';
import { getOptimalPixelRatio } from '@/src/utils/displayPerformance';

export interface LivePoseVerificationResult {
  exercise: CVExerciseType;
  repsCompleted: number;
  holdSeconds: number;
  durationSec: number;
  summary: string;
}

interface LivePoseTrackerModalProps {
  isOpen: boolean;
  taskTitle: string;
  xpAmount: number;
  initialExercise: CVExerciseType;
  targetReps?: number;
  targetHoldSec?: number;
  allowExerciseSwitch?: boolean;
  onClose: () => void;
  onVerified: (result: LivePoseVerificationResult) => void;
  onSwitchToTimer?: () => void;
}

const POSE_MODEL_FULL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
const POSE_MODEL_LITE_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const CDN_WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';

function playTone(freq: number, durationMs = 110, volume = 0.08) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
    setTimeout(() => ctx.close().catch(() => {}), durationMs + 60);
  } catch {
    // Ignore audio context restrictions
  }
}

export function LivePoseTrackerModal({
  isOpen,
  taskTitle,
  xpAmount,
  initialExercise,
  targetReps,
  targetHoldSec,
  allowExerciseSwitch = true,
  onClose,
  onVerified,
  onSwitchToTimer
}: LivePoseTrackerModalProps) {
  const [exercise, setExercise] = useState<CVExerciseType>(initialExercise);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [showTip, setShowTip] = useState<boolean>(true);
  const [engineStatus, setEngineStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadingStage, setLoadingStage] = useState<string>('Starting camera...');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [repFlash, setRepFlash] = useState<boolean>(false);
  const [verifiedDone, setVerifiedDone] = useState<boolean>(false);

  const spec = CV_EXERCISES[exercise];
  const resolvedTarget =
    exercise === initialExercise
      ? spec.mode === 'hold'
        ? targetHoldSec || spec.defaultTarget
        : targetReps || spec.defaultTarget
      : spec.defaultTarget;

  const [evalState, setEvalState] = useState<PoseFrameEvaluation>(() => ({
    reps: 0,
    holdSeconds: 0,
    target: resolvedTarget,
    progress: 0,
    phase: 'setup',
    tone: 'neutral',
    feedback: spec.cameraTip,
    primaryAngle: null,
    justRepped: false,
    isComplete: false,
    activeJoints: []
  }));

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const rafRef = useRef<number | null>(null);
  const counterRef = useRef<PoseRepCounter>(new PoseRepCounter(initialExercise, resolvedTarget));
  const startedAtRef = useRef<number>(Date.now());
  const hasTriggeredCompleteRef = useRef<boolean>(false);
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  const facingModeRef = useRef<'user' | 'environment'>(facingMode);
  const lastSpokenSecondRef = useRef<number>(0);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    facingModeRef.current = facingMode;
  }, [facingMode]);

  const speak = useCallback((text: string) => {
    if (!soundEnabledRef.current) return;
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = 1.08;
        utter.pitch = 1.0;
        utter.volume = 0.9;
        window.speechSynthesis.speak(utter);
      }
    } catch {
      // ignore speech synthesis errors
    }
  }, []);

  // Reset exercise state when modal opens or exercise switches
  useEffect(() => {
    if (!isOpen) return;
    setExercise(initialExercise);
    setVerifiedDone(false);
    hasTriggeredCompleteRef.current = false;
    startedAtRef.current = Date.now();
    lastSpokenSecondRef.current = 0;
  }, [isOpen, initialExercise]);

  useEffect(() => {
    if (!isOpen) return;
    const exSpec = CV_EXERCISES[exercise];
    const targetVal =
      exercise === initialExercise
        ? exSpec.mode === 'hold'
          ? targetHoldSec || exSpec.defaultTarget
          : targetReps || exSpec.defaultTarget
        : exSpec.defaultTarget;

    counterRef.current = new PoseRepCounter(exercise, targetVal);
    hasTriggeredCompleteRef.current = false;
    setVerifiedDone(false);
    lastSpokenSecondRef.current = 0;
    setEvalState({
      reps: 0,
      holdSeconds: 0,
      target: targetVal,
      progress: 0,
      phase: 'setup',
      tone: 'neutral',
      feedback: exSpec.cameraTip,
      primaryAngle: null,
      justRepped: false,
      isComplete: false,
      activeJoints: []
    });
  }, [exercise, isOpen, initialExercise, targetReps, targetHoldSec]);

  // Draw pixel-aligned skeleton matching object-cover projection
  const drawSkeleton = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      width: number,
      height: number,
      videoW: number,
      videoH: number,
      landmarks: NormalizedLandmark[] | null,
      evaluation: PoseFrameEvaluation
    ) => {
      ctx.clearRect(0, 0, width, height);
      if (!landmarks || landmarks.length < 29 || !videoW || !videoH) return;

      const scale = Math.max(width / videoW, height / videoH);
      const drawnW = videoW * scale;
      const drawnH = videoH * scale;
      const offsetX = (width - drawnW) / 2;
      const offsetY = (height - drawnH) / 2;
      const mirror = facingModeRef.current === 'user';

      const project = (lm: NormalizedLandmark) => {
        const rawX = offsetX + lm.x * drawnW;
        const x = mirror ? width - rawX : rawX;
        const y = offsetY + lm.y * drawnH;
        return { x, y, vis: typeof lm.visibility === 'number' ? lm.visibility : 1 };
      };

      const activeSet = new Set(evaluation.activeJoints);
      const accentStroke =
        evaluation.tone === 'emerald'
          ? '#34D399'
          : evaluation.tone === 'amber'
            ? '#FBBF24'
            : evaluation.tone === 'rose'
              ? '#FB7185'
              : '#60A5FA';

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Draw bones
      for (const [aIdx, bIdx] of POSE_SKELETON_EDGES) {
        const a = project(landmarks[aIdx]);
        const b = project(landmarks[bIdx]);
        if (a.vis < 0.35 || b.vis < 0.35) continue;

        const isHighlighted = activeSet.has(aIdx) && activeSet.has(bIdx);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = isHighlighted ? accentStroke : 'rgba(255,255,255,0.58)';
        ctx.lineWidth = isHighlighted ? 4.5 : 2.6;
        ctx.shadowColor = isHighlighted ? accentStroke : 'rgba(0,0,0,0.4)';
        ctx.shadowBlur = isHighlighted ? 12 : 4;
        ctx.stroke();
      }

      // Draw joints
      for (const jIdx of POSE_MAIN_JOINTS) {
        const p = project(landmarks[jIdx]);
        if (p.vis < 0.35) continue;
        const isActive = activeSet.has(jIdx);

        ctx.beginPath();
        ctx.arc(p.x, p.y, isActive ? 6.5 : 4.2, 0, Math.PI * 2);
        ctx.fillStyle = isActive ? accentStroke : '#FFFFFF';
        ctx.shadowColor = isActive ? accentStroke : 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = isActive ? 14 : 4;
        ctx.fill();

        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(0,0,0,0.65)';
        ctx.stroke();
      }

      ctx.shadowBlur = 0;
    },
    []
  );

  // Start camera + MediaPipe PoseLandmarker + real-time detection loop
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    let lastVideoTime = -1;
    let lastUiSyncMs = 0;

    const cleanup = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (landmarkerRef.current) {
        try {
          landmarkerRef.current.close();
        } catch {
          // ignore
        }
        landmarkerRef.current = null;
      }
      try {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    };

    const startVisionPipeline = async () => {
      setEngineStatus('loading');
      setErrorMessage(null);
      setLoadingStage('Accessing live camera...');

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!cancelled) {
          setEngineStatus('error');
          setErrorMessage('Camera access is not supported on this browser. You can verify using the Guided Timer instead.');
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 60, max: 120 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const msg =
            err instanceof DOMException && err.name === 'NotAllowedError'
              ? 'Camera permission was denied. Allow camera access in browser settings or verify via Guided Timer.'
              : 'Could not open your camera right now. Ensure no other app is using it or switch to Guided Timer.';
          setEngineStatus('error');
          setErrorMessage(msg);
        }
        return;
      }

      if (cancelled) return;
      setLoadingStage('Loading on-device pose model...');

      try {
        // Try local exact-version WASM first, fallback to matching CDN WASM
        let vision;
        try {
          vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
        } catch {
          vision = await FilesetResolver.forVisionTasks(CDN_WASM_PATH);
        }

        if (cancelled) return;

        const createPose = async (modelUrl: string, delegate: 'GPU' | 'CPU') =>
          PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: modelUrl,
              delegate
            },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.52,
            minPosePresenceConfidence: 0.52,
            minTrackingConfidence: 0.52
          });

        let landmarker: PoseLandmarker;
        try {
          landmarker = await createPose(POSE_MODEL_FULL_URL, 'GPU');
        } catch {
          try {
            landmarker = await createPose(POSE_MODEL_FULL_URL, 'CPU');
          } catch {
            try {
              landmarker = await createPose(POSE_MODEL_LITE_URL, 'GPU');
            } catch {
              landmarker = await createPose(POSE_MODEL_LITE_URL, 'CPU');
            }
          }
        }

        if (cancelled) {
          landmarker.close();
          return;
        }

        landmarkerRef.current = landmarker;
        setEngineStatus('ready');
        startedAtRef.current = Date.now();

        const loop = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          const detector = landmarkerRef.current;

          if (video && canvas && detector && video.readyState >= 2 && video.videoWidth > 0) {
            // Keep canvas resolution synced to full native Retina/HiDPI density (up to 3.5x)
            const rect = canvas.getBoundingClientRect();
            const dpr = getOptimalPixelRatio(3.5);
            const targetW = Math.max(1, Math.round(rect.width * dpr));
            const targetH = Math.max(1, Math.round(rect.height * dpr));
            if (canvas.width !== targetW || canvas.height !== targetH) {
              canvas.width = targetW;
              canvas.height = targetH;
            }

            const nowMs = performance.now();
            if (video.currentTime !== lastVideoTime) {
              lastVideoTime = video.currentTime;
              try {
                const result = detector.detectForVideo(video, nowMs);
                const landmarks = result.landmarks?.[0] ?? null;
                const worldLandmarks = result.worldLandmarks?.[0] ?? null;
                const evaluation = counterRef.current.evaluate(landmarks, nowMs, worldLandmarks);

                const ctx = canvas.getContext('2d');
                if (ctx) {
                  ctx.save();
                  ctx.imageSmoothingEnabled = true;
                  ctx.imageSmoothingQuality = 'high';
                  ctx.scale(dpr, dpr);
                  drawSkeleton(ctx, rect.width, rect.height, video.videoWidth, video.videoHeight, landmarks, evaluation);
                  ctx.restore();
                }

                // Trigger haptic + audio + visual feedback on rep completion
                if (evaluation.justRepped) {
                  setRepFlash(true);
                  setTimeout(() => setRepFlash(false), 380);
                  triggerHaptic('success');
                  if (soundEnabledRef.current) {
                    playTone(660, 110, 0.09);
                    speak(String(evaluation.reps));
                  }
                } else if (
                  CV_EXERCISES[counterRef.current.exercise].mode === 'hold' &&
                  evaluation.phase === 'holding'
                ) {
                  const wholeSec = Math.floor(evaluation.holdSeconds);
                  if (wholeSec > 0 && wholeSec % 5 === 0 && wholeSec !== lastSpokenSecondRef.current) {
                    lastSpokenSecondRef.current = wholeSec;
                    triggerHaptic('selection');
                    if (soundEnabledRef.current) {
                      playTone(587, 90, 0.06);
                      speak(`${wholeSec} seconds`);
                    }
                  }
                }

                // Sync React UI at ~15fps (or immediately on rep/complete) to stay butter-smooth
                if (evaluation.justRepped || evaluation.isComplete || nowMs - lastUiSyncMs >= 70) {
                  lastUiSyncMs = nowMs;
                  setEvalState(evaluation);
                }

                // Complete and auto-verify!
                if (evaluation.isComplete && !hasTriggeredCompleteRef.current) {
                  hasTriggeredCompleteRef.current = true;
                  setVerifiedDone(true);
                  if (soundEnabledRef.current) {
                    playTone(523.25, 110, 0.1);
                    setTimeout(() => playTone(659.25, 110, 0.1), 115);
                    setTimeout(() => playTone(783.99, 220, 0.11), 230);
                    speak('Exercise verified! Awesome work!');
                  }

                  const exNow = counterRef.current.exercise;
                  const exSpecNow = CV_EXERCISES[exNow];
                  const elapsed = Math.max(5, Math.round((Date.now() - startedAtRef.current) / 1000));
                  const summary =
                    exSpecNow.mode === 'hold'
                      ? `${Math.round(evaluation.holdSeconds)}s ${exSpecNow.shortLabel} verified`
                      : `${evaluation.reps} ${exSpecNow.shortLabel} verified`;

                  setTimeout(() => {
                    if (!cancelled) {
                      onVerified({
                        exercise: exNow,
                        repsCompleted: evaluation.reps,
                        holdSeconds: Math.round(evaluation.holdSeconds),
                        durationSec: elapsed,
                        summary
                      });
                    }
                  }, 1500);
                }
              } catch {
                // Skip transient frame errors cleanly
              }
            }
          }

          rafRef.current = requestAnimationFrame(loop);
        };

        rafRef.current = requestAnimationFrame(loop);
      } catch {
        if (!cancelled) {
          setEngineStatus('error');
          setErrorMessage('Could not load the on-device pose model. Check your internet connection or use the Guided Timer.');
        }
      }
    };

    startVisionPipeline();
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [isOpen, facingMode, drawSkeleton, speak, onVerified]);

  if (!isOpen) return null;

  const isHoldMode = spec.mode === 'hold';
  const currentValueDisplay = isHoldMode
    ? `${evalState.holdSeconds.toFixed(1)}s`
    : `${evalState.reps}`;
  const targetValueDisplay = isHoldMode ? `${evalState.target}s` : `${evalState.target}`;

  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - Math.min(1, evalState.progress));

  const toneBadgeStyles =
    evalState.tone === 'emerald'
      ? 'bg-white border-white text-[#0A0A0A]'
      : evalState.tone === 'amber'
        ? 'bg-[#1C1C1E] border-[#3F3F46] text-white'
        : evalState.tone === 'rose'
          ? 'bg-[#141414] border-[#52525B] text-[#D4D4D8]'
          : 'bg-[#141414] border-[#262626] text-white';

  return createPortal(
    <div className="fixed inset-0 z-[130] h-app-viewport w-full bg-black text-white flex flex-col overflow-hidden select-none">
      {/* Live Camera Video */}
      <video
        ref={videoRef}
        playsInline
        muted
        className={`absolute inset-0 w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
      />

      {/* Pose Skeleton Overlay Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      {/* Subtle top & bottom readability vignettes */}
      <div className="absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-black/80 via-black/40 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/90 via-black/55 to-transparent pointer-events-none" />

      {/* Crisp white border flash on each verified rep */}
      <AnimatePresence>
        {repFlash && (
          <motion.div
            initial={{ opacity: 0.85 }}
            animate={{ opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="absolute inset-0 border-4 border-white pointer-events-none"
          />
        )}
      </AnimatePresence>

      {/* Top Controls Bar */}
      <div className="relative z-20 pt-[calc(0.75rem+var(--safe-top))] px-4 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={onClose}
            data-haptic="light"
            className="w-10 h-10 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-white flex items-center justify-center active:scale-95 transition-colors cursor-pointer shrink-0"
            title="Close live tracker"
          >
            <X size={19} strokeWidth={1.75} />
          </button>

          {/* Privacy Guarantee Badge */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#141414] border border-[#262626] text-[11px] font-semibold text-white min-w-0">
            <ShieldCheck size={13} strokeWidth={1.75} className="shrink-0 text-[#D4D4D8]" />
            <span className="truncate">On-Device AI • Never Recorded</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setSoundEnabled((s) => !s)}
              data-haptic="selection"
              className="w-10 h-10 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-white flex items-center justify-center active:scale-95 transition-colors cursor-pointer"
              title={soundEnabled ? 'Mute voice cues' : 'Enable voice cues'}
            >
              {soundEnabled ? <Volume2 size={17} strokeWidth={1.75} /> : <VolumeX size={17} strokeWidth={1.75} className="text-[#71717A]" />}
            </button>
            <button
              onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
              data-haptic="selection"
              className="w-10 h-10 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-white flex items-center justify-center active:scale-95 transition-colors cursor-pointer"
              title="Switch camera"
            >
              <RefreshCw size={16} strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Exercise Selector Strip */}
        {allowExerciseSwitch && !verifiedDone && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {CV_EXERCISE_LIST.map((item) => {
              const active = item.id === exercise;
              return (
                <button
                  key={item.id}
                  onClick={() => setExercise(item.id)}
                  data-haptic="selection"
                  className={`px-3 py-1.5 rounded-full text-[11.5px] font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-[#0A0A0A] border-white'
                      : 'bg-[#141414] border-[#262626] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {item.shortLabel}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Center Status Overlays (Loading / Error / Verified Celebration) */}
      <div className="relative z-20 flex-1 flex flex-col items-center justify-center px-5 pointer-events-none">
        {engineStatus === 'loading' && (
          <div className="pointer-events-auto bg-[#141414] border border-[#262626] rounded-2xl px-6 py-5 flex flex-col items-center text-center max-w-xs">
            <Loader2 size={28} strokeWidth={1.75} className="animate-spin text-white mb-3" />
            <p className="text-[14px] font-bold text-white mb-1">{loadingStage}</p>
            <p className="text-[11.5px] text-[#A1A1AA] leading-relaxed">
              Pose skeleton runs privately in your browser memory — zero video leaves your device.
            </p>
          </div>
        )}

        {engineStatus === 'error' && (
          <div className="pointer-events-auto bg-[#141414] border border-[#262626] rounded-2xl p-6 flex flex-col items-center text-center max-w-sm">
            <div className="w-12 h-12 rounded-xl bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-white mb-3">
              <CameraOff size={24} strokeWidth={1.75} />
            </div>
            <h3 className="text-[16px] font-bold text-white mb-1.5">Camera Unavailable</h3>
            <p className="text-[12.5px] text-[#A1A1AA] leading-relaxed mb-5">
              {errorMessage}
            </p>
            <div className="flex flex-col w-full gap-2">
              {onSwitchToTimer && (
                <button
                  onClick={() => {
                    onClose();
                    onSwitchToTimer();
                  }}
                  data-haptic="medium"
                  className="w-full py-3 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-bold text-[13px] flex items-center justify-center gap-2 active:scale-[0.98] transition-colors cursor-pointer"
                >
                  <Timer size={16} strokeWidth={1.75} />
                  <span>Verify with Guided Timer Instead</span>
                </button>
              )}
              <button
                onClick={onClose}
                data-haptic="light"
                className="w-full py-2.5 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white font-semibold text-[12.5px] transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {verifiedDone && (
          <motion.div
            initial={{ opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            className="pointer-events-auto bg-[#141414] border border-white rounded-2xl px-7 py-6 flex flex-col items-center text-center max-w-xs"
          >
            <div className="w-16 h-16 rounded-full bg-white text-[#0A0A0A] flex items-center justify-center mb-3">
              <CheckCircle2 size={36} strokeWidth={1.75} />
            </div>
            <h3 className="text-[20px] font-bold text-white mb-1">Mission Verified</h3>
            <p className="text-[13px] text-[#D4D4D8] font-medium mb-2">
              {isHoldMode ? `${Math.round(evalState.holdSeconds)}s` : `${evalState.reps} reps`} of {spec.label} completed
            </p>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1C1C1E] border border-[#3F3F46] text-white text-[12px] font-bold">
              <CheckCircle2 size={13} strokeWidth={1.75} />
              <span>+{xpAmount} Verified XP Unlocked</span>
            </div>
          </motion.div>
        )}
      </div>

      {/* Bottom Live Telemetry & Coaching HUD */}
      {engineStatus === 'ready' && !verifiedDone && (
        <div className="relative z-20 px-4 pb-[calc(1rem+var(--safe-bottom))] flex flex-col gap-2.5">
          {/* Live Posture Feedback Pill */}
          <div className="flex justify-center">
            <div
              className={`px-4 py-2 rounded-full border text-[12.5px] font-semibold text-center transition-colors ${toneBadgeStyles}`}
            >
              <span>{evalState.feedback}</span>
            </div>
          </div>

          {/* Main Counter Card */}
          <div className="rounded-2xl bg-[#141414] border border-[#262626] p-4 flex items-center justify-between gap-3">
            {/* Circular Progress & Rep Count */}
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="relative w-[84px] h-[84px] shrink-0 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 88 88">
                  <circle
                    cx="44"
                    cy="44"
                    r={ringRadius}
                    fill="none"
                    stroke="#262626"
                    strokeWidth="6"
                  />
                  <circle
                    cx="44"
                    cy="44"
                    r={ringRadius}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringDashOffset}
                    className="transition-all duration-150"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                  <span className="font-dotted text-[22px] font-bold tabular-nums text-white">
                    {currentValueDisplay}
                  </span>
                  <span className="text-[10.5px] font-bold text-[#71717A] tabular-nums mt-0.5">
                    / {targetValueDisplay}
                  </span>
                </div>
              </div>

              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA] block">
                  {spec.label}
                </span>
                <h4 className="text-[14px] font-bold text-white truncate mb-1">
                  {taskTitle}
                </h4>
                <div className="flex items-center gap-2 text-[11px] text-[#A1A1AA] font-medium">
                  <span>+{xpAmount} XP on finish</span>
                  {evalState.primaryAngle !== null && (
                    <span className="px-1.5 py-0.5 rounded bg-[#1C1C1E] border border-[#262626] font-mono text-[10.5px] tabular-nums text-white">
                      {evalState.primaryAngle}°
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Utility buttons (Reset + Info Tip) */}
            <div className="flex flex-col gap-1.5 shrink-0">
              <button
                onClick={() => {
                  counterRef.current.reset();
                  lastSpokenSecondRef.current = 0;
                  setEvalState((prev) => ({
                    ...prev,
                    reps: 0,
                    holdSeconds: 0,
                    progress: 0,
                    phase: 'setup',
                    tone: 'neutral',
                    feedback: spec.cameraTip
                  }));
                }}
                data-haptic="light"
                className="w-9 h-9 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] flex items-center justify-center text-white active:scale-95 transition-colors cursor-pointer"
                title="Reset counter"
              >
                <RotateCcw size={15} strokeWidth={1.75} />
              </button>
              <button
                onClick={() => setShowTip((v) => !v)}
                data-haptic="selection"
                className={`w-9 h-9 rounded-full border flex items-center justify-center active:scale-95 transition-colors cursor-pointer ${
                  showTip ? 'bg-white text-[#0A0A0A] border-white' : 'bg-[#1C1C1E] border-[#262626] text-[#A1A1AA] hover:text-white'
                }`}
                title="Form & framing guide"
              >
                <Info size={15} strokeWidth={1.75} />
              </button>
            </div>
          </div>

          {/* Framing & Form Hint */}
          {showTip && (
            <div className="rounded-xl bg-[#141414] border border-[#262626] px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11.5px] text-[#A1A1AA] leading-snug">
              <span>
                <strong className="text-white">Setup:</strong> {spec.formGuide}
              </span>
              {onSwitchToTimer && (
                <button
                  onClick={() => {
                    onClose();
                    onSwitchToTimer();
                  }}
                  data-haptic="light"
                  className="shrink-0 px-2.5 py-1 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[10.5px] font-semibold text-white flex items-center gap-1 cursor-pointer"
                >
                  <Timer size={11} strokeWidth={1.75} />
                  <span>Timer</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>,
    document.body
  );
}
