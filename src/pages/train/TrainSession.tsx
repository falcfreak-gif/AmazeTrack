import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  FilesetResolver,
  HandLandmarker,
  PoseLandmarker,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import { auth } from '@/src/firebase/config';
import {
  createCustomTimerExercise,
  getTrainingExerciseById,
  TRAINING_CATEGORY_LABELS,
} from '@/src/data/trainingExercises';
import {
  formatHoldSeconds,
  formatTrainingDuration,
  saveTrainingSession,
} from '@/src/services/trainingService';
import {
  formatTimerMMSS,
  POSE_MAIN_JOINTS,
  POSE_SKELETON_EDGES,
  PoseRepCounter,
  type PoseFrameEvaluation,
} from '@/src/utils/taskVerification';
import {
  EXERCISE_EQUIPMENT_REQUIREMENT,
  HandLoadVerifier,
  type EquipmentCheckResult,
} from '@/src/utils/visionAntiCheat';
import type { TrainingSessionRecord, TrainingSetLog } from '@/src/types/training';
import { CreatePostModal } from '@/src/components/feed/CreatePostModal';
import { AppToast } from '@/src/components/ui/AppToast';
import { triggerHaptic } from '@/src/utils/haptics';
import { getOptimalPixelRatio } from '@/src/utils/displayPerformance';
import { detectUserCountry } from '@/src/utils/countryUtils';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  Clock,
  Dumbbell,
  Layers,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  PlusSquare,
  RefreshCw,
  RotateCcw,
  Save,
  SkipForward,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { cn } from '@/src/lib/utils';

const POSE_MODEL_FULL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
const POSE_MODEL_LITE_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const CDN_WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';

const TIMER_PRESETS = [30, 45, 60, 90, 120, 180];

function playTone(freq: number, durationMs = 110, volume = 0.08) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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
    // ignore audio restrictions
  }
}

export function TrainSession() {
  const navigate = useNavigate();
  const { exerciseId } = useParams<{ exerciseId: string }>();
  const [searchParams] = useSearchParams();

  const exercise = useMemo(() => {
    const customName = searchParams.get('name');
    if (exerciseId === 'custom' && customName) {
      return createCustomTimerExercise(customName);
    }
    const found = exerciseId ? getTrainingExerciseById(exerciseId) : undefined;
    if (found) return found;
    if (customName) return createCustomTimerExercise(customName);
    return getTrainingExerciseById('pushups')!;
  }, [exerciseId, searchParams]);

  const supportsCV = Boolean(exercise.trackingMode === 'cv' && exercise.cvKey);
  const requiresEquipment = Boolean(
    exercise.cvKey && EXERCISE_EQUIPMENT_REQUIREMENT[exercise.cvKey] !== 'none'
  );
  const isHoldMetric = exercise.metricType === 'hold';

  // Active counting mode: AI Camera CV (when supported) or Start Timer
  const [activeMode, setActiveMode] = useState<'ai_camera' | 'timer'>(
    supportsCV ? 'ai_camera' : 'timer'
  );

  // Audio & Camera Controls
  const [sessionStarted, setSessionStarted] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [engineStatus, setEngineStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [loadingStage, setLoadingStage] = useState('Starting camera...');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [repFlash, setRepFlash] = useState(false);

  // Target & Weight Controls
  const [targetPerSet, setTargetPerSet] = useState<number>(exercise.defaultTarget);
  const [weightKgInput, setWeightKgInput] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Overall Workout Session Clock
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);
  const setStartedAtRef = useRef<number>(Date.now());

  // Completed Sets Ledger
  const [completedSets, setCompletedSets] = useState<TrainingSetLog[]>([]);

  // Rest Timer Between Sets
  const [restRemainingSec, setRestRemainingSec] = useState(0);

  // Start Timer Mode State (Countdown or Stopwatch)
  const [timerSubMode, setTimerSubMode] = useState<'countdown' | 'stopwatch'>(
    isHoldMetric ? 'countdown' : 'stopwatch'
  );
  const [timerTargetSec, setTimerTargetSec] = useState<number>(exercise.defaultSetDurationSec || 45);
  const [timerElapsedSec, setTimerElapsedSec] = useState<number>(0);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [timerFocusPaused, setTimerFocusPaused] = useState<boolean>(false);
  const [manualReps, setManualReps] = useState<number>(exercise.defaultTarget);

  // Saving & Completion State
  const [isSaving, setIsSaving] = useState(false);
  const [savedSession, setSavedSession] = useState<TrainingSessionRecord | null>(null);
  const [isPostModalOpen, setIsPostModalOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // CV Pose Evaluation State
  const [evalState, setEvalState] = useState<PoseFrameEvaluation>(() => ({
    reps: 0,
    holdSeconds: 0,
    target: exercise.defaultTarget,
    progress: 0,
    phase: 'setup',
    tone: 'neutral',
    feedback: exercise.cameraTip,
    primaryAngle: null,
    justRepped: false,
    isComplete: false,
    activeJoints: [],
  }));

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const handVerifierRef = useRef<HandLoadVerifier>(new HandLoadVerifier());
  const latestEquipmentRef = useRef<EquipmentCheckResult | null>(null);
  const rafRef = useRef<number | null>(null);
  const counterRef = useRef<PoseRepCounter | null>(
    exercise.cvKey ? new PoseRepCounter(exercise.cvKey, exercise.defaultTarget) : null
  );
  const soundEnabledRef = useRef(soundEnabled);
  const facingModeRef = useRef(facingMode);
  const lastSpokenHoldSecRef = useRef(0);
  const lastTimerTickMsRef = useRef(0);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    facingModeRef.current = facingMode;
  }, [facingMode]);

  // Reset when exercise changes
  useEffect(() => {
    setSessionStarted(false);
    setEngineStatus('idle');
    setActiveMode(supportsCV ? 'ai_camera' : 'timer');
    setTargetPerSet(exercise.defaultTarget);
    setManualReps(exercise.defaultTarget);
    setTimerTargetSec(exercise.defaultSetDurationSec || 45);
    setTimerSubMode(isHoldMetric ? 'countdown' : 'stopwatch');
    setCompletedSets([]);
    setSavedSession(null);
    setSessionElapsedSec(0);
    setTimerElapsedSec(0);
    setTimerRunning(false);
    setRestRemainingSec(0);
    setStartedAtRef.current = Date.now();
    handVerifierRef.current.reset();
    latestEquipmentRef.current = null;
    if (exercise.cvKey) {
      counterRef.current = new PoseRepCounter(exercise.cvKey, exercise.defaultTarget);
    } else {
      counterRef.current = null;
    }
  }, [exercise, supportsCV, isHoldMetric]);

  // Sync updated target into live PoseRepCounter
  useEffect(() => {
    counterRef.current?.setTarget(targetPerSet);
  }, [targetPerSet]);

  // Global Session Elapsed Clock (only runs after the user presses Start)
  useEffect(() => {
    if (!sessionStarted || savedSession) return;
    const id = window.setInterval(() => {
      setSessionElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [sessionStarted, savedSession]);

  // Rest Countdown Timer
  useEffect(() => {
    if (restRemainingSec <= 0) return;
    const id = window.setInterval(() => {
      setRestRemainingSec((prev) => {
        if (prev <= 1) {
          if (soundEnabledRef.current) playTone(784, 150, 0.09);
          triggerHaptic('success');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [restRemainingSec > 0]);

  // Start Timer Mode: Focus-aware monotonic ticker (same anti-drift principle as GuidedTimerModal)
  useEffect(() => {
    if (activeMode !== 'timer' || !timerRunning || savedSession) return;

    const handleVisibility = () => {
      if (document.hidden || document.visibilityState !== 'visible') {
        setTimerRunning(false);
        setTimerFocusPaused(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    lastTimerTickMsRef.current = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      const delta = Math.min(0.35, Math.max(0, (now - lastTimerTickMsRef.current) / 1000));
      lastTimerTickMsRef.current = now;

      setTimerElapsedSec((prev) => {
        const next = prev + delta;
        if (timerSubMode === 'countdown' && next >= timerTargetSec) {
          setTimerRunning(false);
          if (soundEnabledRef.current) {
            playTone(659, 120, 0.09);
            setTimeout(() => playTone(880, 180, 0.1), 130);
          }
          triggerHaptic('success');
          return timerTargetSec;
        }
        return next;
      });
    }, 120);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [activeMode, timerRunning, timerSubMode, timerTargetSec, savedSession]);

  const speak = useCallback((text: string) => {
    if (!soundEnabledRef.current) return;
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = 1.08;
        utter.volume = 0.88;
        window.speechSynthesis.speak(utter);
      }
    } catch {
      // ignore
    }
  }, []);

  // Draw live pose skeleton overlay + wrist equipment verification rings
  const drawOverlay = useCallback(
    (
      landmarks: NormalizedLandmark[] | null,
      evaluation: PoseFrameEvaluation,
      equipmentCheck?: EquipmentCheckResult | null
    ) => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video) return;

      const rect = video.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const dpr = getOptimalPixelRatio();
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (!landmarks || landmarks.length < 29) return;

      const vw = video.videoWidth || rect.width;
      const vh = video.videoHeight || rect.height;
      const scale = Math.max(rect.width / vw, rect.height / vh);
      const renderedW = vw * scale;
      const renderedH = vh * scale;
      const offsetX = (rect.width - renderedW) / 2;
      const offsetY = (rect.height - renderedH) / 2;
      const isMirrored = facingModeRef.current === 'user';

      const toScreenXY = (nx: number, ny: number) => {
        const rawX = isMirrored ? 1 - nx : nx;
        return {
          x: (rawX * renderedW + offsetX) * dpr,
          y: (ny * renderedH + offsetY) * dpr,
        };
      };

      const toScreen = (lm: NormalizedLandmark) => toScreenXY(lm.x, lm.y);

      const strokeColor =
        evaluation.tone === 'emerald'
          ? '#34D399'
          : evaluation.tone === 'amber'
            ? '#FBBF24'
            : evaluation.tone === 'rose'
              ? '#FB7185'
              : '#60A5FA';

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      POSE_SKELETON_EDGES.forEach(([aIdx, bIdx]) => {
        const a = landmarks[aIdx];
        const b = landmarks[bIdx];
        if (!a || !b) return;
        if ((a.visibility ?? 1) < 0.35 || (b.visibility ?? 1) < 0.35) return;
        const p1 = toScreen(a);
        const p2 = toScreen(b);
        const isActiveEdge =
          evaluation.activeJoints.includes(aIdx) && evaluation.activeJoints.includes(bIdx);

        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = isActiveEdge ? strokeColor : 'rgba(255,255,255,0.42)';
        ctx.lineWidth = (isActiveEdge ? 3.5 : 2) * dpr;
        ctx.stroke();
      });

      POSE_MAIN_JOINTS.forEach((idx) => {
        const lm = landmarks[idx];
        if (!lm || (lm.visibility ?? 1) < 0.38) return;
        const pt = toScreen(lm);
        const isActive = evaluation.activeJoints.includes(idx);

        ctx.beginPath();
        ctx.arc(pt.x, pt.y, (isActive ? 5.5 : 3.5) * dpr, 0, Math.PI * 2);
        ctx.fillStyle = isActive ? strokeColor : '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 1.5 * dpr;
        ctx.strokeStyle = '#0A0A0A';
        ctx.stroke();
      });

      // Draw wrist equipment verification rings for weighted exercises
      if (equipmentCheck && equipmentCheck.required !== 'none') {
        const hands = [equipmentCheck.left, equipmentCheck.right];
        for (const h of hands) {
          if (!h.visible || h.roiRadius <= 0) continue;
          const center = toScreenXY(h.roiCenterX, h.roiCenterY);
          const screenR = Math.max(
            18 * dpr,
            Math.min(50 * dpr, h.roiRadius * Math.max(renderedW, renderedH) * dpr * 0.72)
          );

          ctx.save();
          ctx.beginPath();
          if (!h.hasWeight) {
            ctx.setLineDash([5 * dpr, 4 * dpr]);
          }
          ctx.arc(center.x, center.y, screenR, 0, Math.PI * 2);
          ctx.strokeStyle = h.hasWeight
            ? '#34D399'
            : h.openHandDetected
              ? '#FB7185'
              : '#FBBF24';
          ctx.lineWidth = 2.2 * dpr;
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.restore();
    },
    []
  );

  // Stop camera & pose loop cleanly
  const cleanupCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Initialize Camera + MediaPipe PoseLandmarker only after the user presses Start
  useEffect(() => {
    if (!sessionStarted || activeMode !== 'ai_camera' || !supportsCV || !exercise.cvKey || savedSession) {
      cleanupCamera();
      if (!sessionStarted) setEngineStatus('idle');
      return;
    }

    let cancelled = false;
    setEngineStatus('loading');
    setCameraError(null);
    setLoadingStage('Requesting camera access...');

    const boot = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30 },
          },
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        let visionFileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> | null = null;
        const getVision = async () => {
          if (!visionFileset) {
            visionFileset = await FilesetResolver.forVisionTasks(CDN_WASM_PATH);
          }
          return visionFileset;
        };

        if (!landmarkerRef.current) {
          setLoadingStage('Loading 3D full pose model...');
          const vision = await getVision();
          if (cancelled) return;

          const tryCreatePose = async (modelUrl: string, delegate: 'GPU' | 'CPU') =>
            PoseLandmarker.createFromOptions(vision, {
              baseOptions: { modelAssetPath: modelUrl, delegate },
              runningMode: 'VIDEO',
              numPoses: 1,
              minPoseDetectionConfidence: 0.52,
              minPosePresenceConfidence: 0.52,
              minTrackingConfidence: 0.52,
            });

          try {
            landmarkerRef.current = await tryCreatePose(POSE_MODEL_FULL_URL, 'GPU');
          } catch {
            try {
              landmarkerRef.current = await tryCreatePose(POSE_MODEL_FULL_URL, 'CPU');
            } catch {
              try {
                landmarkerRef.current = await tryCreatePose(POSE_MODEL_LITE_URL, 'GPU');
              } catch {
                landmarkerRef.current = await tryCreatePose(POSE_MODEL_LITE_URL, 'CPU');
              }
            }
          }
        }

        // Load 21-point HandLandmarker for weighted exercises so empty/open hands cannot fake reps
        if (requiresEquipment && !handLandmarkerRef.current) {
          setLoadingStage('Loading hand & equipment verifier...');
          try {
            const vision = await getVision();
            if (cancelled) return;
            try {
              handLandmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
                baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'GPU' },
                runningMode: 'VIDEO',
                numHands: 2,
                minHandDetectionConfidence: 0.45,
                minHandPresenceConfidence: 0.45,
                minTrackingConfidence: 0.45,
              });
            } catch {
              handLandmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
                baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'CPU' },
                runningMode: 'VIDEO',
                numHands: 2,
                minHandDetectionConfidence: 0.45,
                minHandPresenceConfidence: 0.45,
                minTrackingConfidence: 0.45,
              });
            }
          } catch {
            // Continue with wrist ROI pixel verifier if HandLandmarker model is unreachable
            handLandmarkerRef.current = null;
          }
        }

        if (cancelled) return;
        setEngineStatus('ready');

        let lastVideoTime = -1;
        let lastEquipCheckMs = 0;
        const activeCvKey = exercise.cvKey!;

        const loop = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const landmarker = landmarkerRef.current;
          const counter = counterRef.current;

          if (video && landmarker && counter && video.readyState >= 2) {
            const nowMs = performance.now();
            if (video.currentTime !== lastVideoTime) {
              lastVideoTime = video.currentTime;
              try {
                const res = landmarker.detectForVideo(video, nowMs);
                const lm = res?.landmarks?.[0] || null;
                const worldLm = res?.worldLandmarks?.[0] || null;

                let eqCheck: EquipmentCheckResult | null = null;
                if (requiresEquipment) {
                  if (nowMs - lastEquipCheckMs >= 105 || !latestEquipmentRef.current) {
                    lastEquipCheckMs = nowMs;
                    let handLandmarks: NormalizedLandmark[][] | null = null;
                    if (handLandmarkerRef.current) {
                      try {
                        const handRes = handLandmarkerRef.current.detectForVideo(video, nowMs);
                        handLandmarks = handRes?.landmarks ?? null;
                      } catch {
                        handLandmarks = null;
                      }
                    }
                    latestEquipmentRef.current = handVerifierRef.current.evaluate(
                      activeCvKey,
                      video,
                      lm,
                      handLandmarks
                    );
                  }
                  eqCheck = latestEquipmentRef.current;
                }

                const evaluation = counter.evaluate(lm, nowMs, worldLm, eqCheck);
                setEvalState(evaluation);
                drawOverlay(lm, evaluation, eqCheck);

                if (evaluation.justRepped) {
                  setRepFlash(true);
                  setTimeout(() => setRepFlash(false), 260);
                  triggerHaptic('light');
                  if (soundEnabledRef.current) {
                    playTone(680, 95, 0.08);
                    speak(String(evaluation.reps));
                  }
                } else if (isHoldMetric && evaluation.phase === 'holding') {
                  const wholeSec = Math.floor(evaluation.holdSeconds);
                  if (wholeSec > 0 && wholeSec % 10 === 0 && wholeSec !== lastSpokenHoldSecRef.current) {
                    lastSpokenHoldSecRef.current = wholeSec;
                    if (soundEnabledRef.current) {
                      playTone(580, 80, 0.06);
                      speak(`${wholeSec} seconds`);
                    }
                  }
                }
              } catch {
                // skip transient frame error
              }
            }
          }

          rafRef.current = requestAnimationFrame(loop);
        };

        rafRef.current = requestAnimationFrame(loop);
      } catch (err: any) {
        if (cancelled) return;
        setEngineStatus('error');
        setCameraError(
          err?.name === 'NotAllowedError'
            ? 'Camera permission was blocked. Switch to Start Timer below to keep tracking sets and time.'
            : 'Camera is unavailable on this device. Switch to Start Timer below to count your sets.'
        );
      }
    };

    void boot();

    return () => {
      cancelled = true;
      cleanupCamera();
      try {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    };
  }, [
    sessionStarted,
    activeMode,
    supportsCV,
    requiresEquipment,
    exercise.cvKey,
    facingMode,
    savedSession,
    cleanupCamera,
    drawOverlay,
    isHoldMetric,
    speak,
  ]);

  // Clean up MediaPipe instances on unmount
  useEffect(() => {
    return () => {
      cleanupCamera();
      if (landmarkerRef.current) {
        try {
          landmarkerRef.current.close();
        } catch {
          // ignore
        }
        landmarkerRef.current = null;
      }
      if (handLandmarkerRef.current) {
        try {
          handLandmarkerRef.current.close();
        } catch {
          // ignore
        }
        handLandmarkerRef.current = null;
      }
    };
  }, [cleanupCamera]);

  const parsedWeightKg = useMemo(() => {
    const val = parseFloat(weightKgInput);
    return Number.isFinite(val) && val > 0 ? Math.min(2000, Math.round(val * 10) / 10) : undefined;
  }, [weightKgInput]);

  // Log the current active set into completedSets[]
  const handleCompleteSet = () => {
    const now = Date.now();
    const setDuration = Math.max(
      1,
      activeMode === 'timer' && timerElapsedSec >= 1
        ? Math.round(timerElapsedSec)
        : Math.round((now - setStartedAtRef.current) / 1000)
    );

    let setReps = 0;
    let setHoldSec = 0;

    if (activeMode === 'ai_camera') {
      const counts = counterRef.current?.getCurrentCount() || {
        reps: evalState.reps,
        holdSeconds: evalState.holdSeconds,
      };
      setReps = isHoldMetric ? 0 : Math.round(counts.reps);
      setHoldSec = isHoldMetric ? Math.round(counts.holdSeconds) : 0;

      if (!isHoldMetric && setReps <= 0) {
        showToast('Complete at least 1 rep (or tap +1) before logging this set.');
        return;
      }
      if (isHoldMetric && setHoldSec <= 0) {
        showToast('Hold position for at least 1 second before logging this set.');
        return;
      }
    } else {
      setReps = isHoldMetric ? 0 : Math.max(0, Math.round(manualReps));
      setHoldSec = isHoldMetric
        ? Math.max(1, Math.round(timerElapsedSec || timerTargetSec))
        : 0;
      if (!isHoldMetric && setReps <= 0) {
        showToast('Set reps to at least 1 before logging this set.');
        return;
      }
    }

    const nextSet: TrainingSetLog = {
      setNumber: completedSets.length + 1,
      reps: setReps,
      holdSec: setHoldSec,
      ...(parsedWeightKg ? { weightKg: parsedWeightKg } : {}),
      durationSec: setDuration,
      trackingMode: activeMode,
      completedAt: now,
    };

    setCompletedSets((prev) => [...prev, nextSet]);
    triggerHaptic('success');
    if (soundEnabled) playTone(740, 120, 0.08);

    // Reset live counter / timer for next set & start 45s rest
    counterRef.current?.reset();
    handVerifierRef.current.reset();
    latestEquipmentRef.current = null;
    lastSpokenHoldSecRef.current = 0;
    setEvalState((prev) => ({
      ...prev,
      reps: 0,
      holdSeconds: 0,
      progress: 0,
      isComplete: false,
      phase: 'ready',
    }));
    setTimerRunning(false);
    setTimerElapsedSec(0);
    setTimerFocusPaused(false);
    setStartedAtRef.current = Date.now();
    setRestRemainingSec(45);
    showToast(
      `Set ${nextSet.setNumber} logged (${isHoldMetric ? formatHoldSeconds(setHoldSec) : `${setReps} reps`})`
    );
  };

  const handleRemoveLoggedSet = (idx: number) => {
    setCompletedSets((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((item, i) => ({ ...item, setNumber: i + 1 }))
    );
  };

  const handleManualAdjustCV = (delta: number) => {
    if (!counterRef.current) return;
    counterRef.current.adjustReps(delta);
    const { reps, holdSeconds } = counterRef.current.getCurrentCount();
    setEvalState((prev) => ({
      ...prev,
      reps,
      holdSeconds,
      progress: Math.min(1, reps / Math.max(1, targetPerSet)),
      isComplete: reps >= targetPerSet,
    }));
    triggerHaptic('light');
  };

  const handleFinishAndSave = async () => {
    if (isSaving) return;

    // Auto-include in-progress set if the athlete has counted reps/hold and hasn't tapped Log Set yet
    const setsToSave = [...completedSets];
    if (activeMode === 'ai_camera') {
      const counts = counterRef.current?.getCurrentCount() || {
        reps: evalState.reps,
        holdSeconds: evalState.holdSeconds,
      };
      const hasActiveProgress = isHoldMetric ? counts.holdSeconds >= 2 : counts.reps > 0;
      if (hasActiveProgress) {
        setsToSave.push({
          setNumber: setsToSave.length + 1,
          reps: isHoldMetric ? 0 : Math.round(counts.reps),
          holdSec: isHoldMetric ? Math.round(counts.holdSeconds) : 0,
          ...(parsedWeightKg ? { weightKg: parsedWeightKg } : {}),
          durationSec: Math.max(1, Math.round((Date.now() - setStartedAtRef.current) / 1000)),
          trackingMode: 'ai_camera',
          completedAt: Date.now(),
        });
      }
    } else if (setsToSave.length === 0 && (timerElapsedSec >= 2 || (!isHoldMetric && manualReps > 0))) {
      setsToSave.push({
        setNumber: 1,
        reps: isHoldMetric ? 0 : Math.max(1, Math.round(manualReps)),
        holdSec: isHoldMetric ? Math.max(1, Math.round(timerElapsedSec || timerTargetSec)) : 0,
        ...(parsedWeightKg ? { weightKg: parsedWeightKg } : {}),
        durationSec: Math.max(1, Math.round(timerElapsedSec || sessionElapsedSec || 1)),
        trackingMode: 'timer',
        completedAt: Date.now(),
      });
    }

    if (setsToSave.length === 0) {
      showToast('Log at least one set or rep before saving your workout.');
      return;
    }

    setIsSaving(true);
    try {
      const record = await saveTrainingSession({
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        category: exercise.category,
        muscleGroup: exercise.muscleGroup,
        metricType: exercise.metricType,
        sets: setsToSave,
        durationSec: Math.max(1, sessionElapsedSec),
        caloriesPerUnit: exercise.caloriesPerUnit,
        notes,
      });
      cleanupCamera();
      setTimerRunning(false);
      setSavedSession(record);
      triggerHaptic('success');
      if (soundEnabled) {
        playTone(523.25, 110, 0.08);
        setTimeout(() => playTone(659.25, 110, 0.08), 110);
        setTimeout(() => playTone(783.99, 170, 0.09), 220);
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not save workout. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  // Running Totals
  const totals = useMemo(() => {
    const reps = completedSets.reduce((s, item) => s + item.reps, 0);
    const holdSec = completedSets.reduce((s, item) => s + item.holdSec, 0);
    const volumeKg = completedSets.reduce(
      (s, item) => s + (item.weightKg ? item.weightKg * Math.max(1, item.reps) : 0),
      0
    );
    return {
      sets: completedSets.length,
      reps,
      holdSec,
      volumeKg: Math.round(volumeKg),
    };
  }, [completedSets]);

  const timerRemainingSec = Math.max(0, timerTargetSec - timerElapsedSec);
  const timerProgress =
    timerSubMode === 'countdown'
      ? Math.min(1, timerElapsedSec / Math.max(1, timerTargetSec))
      : Math.min(1, (timerElapsedSec % 60) / 60);

  const displayName =
    localStorage.getItem('rt_user_display_name') || auth.currentUser?.displayName || 'Athlete';
  const photoUrl =
    localStorage.getItem('rt_user_photo_url') || auth.currentUser?.photoURL || '';
  const country = localStorage.getItem('rt_user_country') || detectUserCountry();

  // Completion Summary View after Saving
  if (savedSession) {
    return (
      <div className="min-h-full bg-[#0A0A0A] text-white flex flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between px-4 h-14 bg-[#0A0A0A]/95 border-b border-[#222224]">
          <button
            type="button"
            onClick={() => navigate('/train')}
            className="w-10 h-10 rounded-xl bg-[#141414] border border-[#262626] flex items-center justify-center text-white cursor-pointer"
            aria-label="Back to Train"
          >
            <ArrowLeft size={18} />
          </button>
          <span className="text-[15px] font-semibold">Workout Saved</span>
          <div className="w-10" />
        </header>

        <div className="flex-1 px-4 sm:px-6 py-8 max-w-xl mx-auto w-full flex flex-col justify-center space-y-6">
          <div className="rounded-2xl bg-[#141414] border border-[#262626] p-6 space-y-5 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#0F766E] text-white flex items-center justify-center mx-auto">
              <CheckCircle2 size={28} strokeWidth={2} />
            </div>

            <div>
              <p className="text-[12px] text-[#A1A1AA] font-medium">
                {TRAINING_CATEGORY_LABELS[savedSession.category]} · Saved to Recent Activity
              </p>
              <h1 className="font-display text-[24px] font-bold text-white mt-1">
                {savedSession.exerciseName}
              </h1>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-2">
              <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3">
                <span className="text-[11px] text-[#71717A] block">Sets</span>
                <span className="font-dotted text-[24px] font-bold text-white tabular-nums">
                  {savedSession.totalSets}
                </span>
              </div>
              <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3">
                <span className="text-[11px] text-[#71717A] block">
                  {savedSession.metricType === 'hold' ? 'Total Hold' : 'Total Reps'}
                </span>
                <span className="font-dotted text-[24px] font-bold text-white tabular-nums">
                  {savedSession.metricType === 'hold'
                    ? formatHoldSeconds(savedSession.totalHoldSec)
                    : savedSession.totalReps}
                </span>
              </div>
              <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3">
                <span className="text-[11px] text-[#71717A] block">Time</span>
                <span className="font-dotted text-[24px] font-bold text-white tabular-nums">
                  {formatTrainingDuration(savedSession.durationSec)}
                </span>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsPostModalOpen(true)}
                className="w-full h-12 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] font-semibold text-[14px] flex items-center justify-center gap-2 active:scale-[0.99] transition-all cursor-pointer"
              >
                <PlusSquare size={17} strokeWidth={1.8} />
                <span>Post Workout Card to Feed</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSavedSession(null);
                    setSessionStarted(false);
                    setEngineStatus('idle');
                    setCompletedSets([]);
                    setSessionElapsedSec(0);
                    setTimerElapsedSec(0);
                    setTimerRunning(false);
                    counterRef.current?.reset();
                    handVerifierRef.current.reset();
                    latestEquipmentRef.current = null;
                  }}
                  className="h-11 rounded-xl bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white text-[13px] font-semibold cursor-pointer"
                >
                  Train Again
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/home')}
                  className="h-11 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] text-[13px] font-semibold cursor-pointer"
                >
                  View Recent Activity
                </button>
              </div>
            </div>
          </div>
        </div>

        {auth.currentUser && (
          <CreatePostModal
            isOpen={isPostModalOpen}
            onClose={() => setIsPostModalOpen(false)}
            initialTraining={savedSession}
            authorProfile={{
              uid: auth.currentUser.uid,
              name: displayName,
              photoUrl,
              country,
            }}
            onPosted={() => showToast('Workout card shared to Run Moments!')}
          />
        )}
        <AppToast message={toastMsg} position="bottom" />
      </div>
    );
  }

  return (
    <div className="min-h-full bg-[#0A0A0A] text-white flex flex-col">
      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-2 px-4 h-14 bg-[#0A0A0A]/95 backdrop-blur-md border-b border-[#222224]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/train')}
            aria-label="Back to Train"
            className="w-10 h-10 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#3F3F46] flex items-center justify-center text-white shrink-0 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="min-w-0">
            <h1 className="text-[15px] font-semibold text-white truncate leading-tight">
              {exercise.name}
            </h1>
            <p className="text-[11px] text-[#A1A1AA] truncate tabular-nums">
              {sessionStarted
                ? `Set ${completedSets.length + 1} · ${formatTrainingDuration(sessionElapsedSec)} elapsed`
                : `Set ${completedSets.length + 1} · Ready to start`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            aria-label={soundEnabled ? 'Mute voice and chimes' : 'Enable voice and chimes'}
            className="w-10 h-10 rounded-xl bg-[#141414] border border-[#262626] text-[#D4D4D8] hover:text-white flex items-center justify-center cursor-pointer"
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>

          {supportsCV && (
            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                setActiveMode((m) => (m === 'ai_camera' ? 'timer' : 'ai_camera'));
              }}
              className="h-10 px-3 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-[12px] font-semibold text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {activeMode === 'ai_camera' ? (
                <>
                  <Timer size={14} className="text-[#0F766E]" />
                  <span>Timer</span>
                </>
              ) : (
                <>
                  <Camera size={14} className="text-[#0F766E]" />
                  <span>AI Camera</span>
                </>
              )}
            </button>
          )}
        </div>
      </header>

      {/* Main Responsive 2-Column Workspace */}
      <div className="flex-1 px-4 sm:px-6 py-4 max-w-6xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-5 items-start pb-28">
        {/* LEFT COLUMN: Active Instrument (AI Camera Counter OR Start Timer) */}
        <div className="lg:col-span-7 space-y-4">
          {activeMode === 'ai_camera' && supportsCV ? (
            <div className="rounded-2xl bg-[#141414] border border-[#262626] overflow-hidden">
              {/* Live Camera Viewport */}
              <div
                className={cn(
                  'relative w-full aspect-[4/5] sm:aspect-[16/11] bg-black overflow-hidden transition-all',
                  repFlash && 'ring-4 ring-inset ring-emerald-400'
                )}
              >
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={cn(
                    'w-full h-full object-cover',
                    facingMode === 'user' && '-scale-x-100'
                  )}
                />
                <canvas
                  ref={canvasRef}
                  className="absolute inset-0 w-full h-full pointer-events-none"
                />

                {/* Top Camera Overlay: Big Live Rep / Hold Readout */}
                <div className="absolute top-3 inset-x-3 flex items-start justify-between gap-2 pointer-events-none">
                  <div className="rounded-2xl bg-[#0A0A0A]/85 backdrop-blur-md border border-white/15 px-4 py-2.5">
                    <span className="text-[10.5px] font-medium text-[#A1A1AA] block">
                      Set {completedSets.length + 1} · {isHoldMetric ? 'Hold' : 'AI Rep Count'}
                    </span>
                    <div className="flex items-baseline gap-1.5 mt-0.5">
                      <span className="font-dotted text-[40px] font-extrabold text-white leading-none tabular-nums">
                        {isHoldMetric ? `${Math.floor(evalState.holdSeconds)}s` : evalState.reps}
                      </span>
                      <span className="text-[13px] font-semibold text-[#A1A1AA] tabular-nums">
                        / {targetPerSet}
                        {isHoldMetric ? 's' : ''}
                      </span>
                    </div>
                  </div>

                  {/* Flip & Reset Camera Buttons */}
                  <div className="flex items-center gap-1.5 pointer-events-auto">
                    <button
                      type="button"
                      onClick={() =>
                        setFacingMode((f) => (f === 'user' ? 'environment' : 'user'))
                      }
                      aria-label="Flip camera"
                      className="w-10 h-10 rounded-xl bg-[#0A0A0A]/80 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer active:scale-95"
                    >
                      <RefreshCw size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        counterRef.current?.reset();
                        handVerifierRef.current.reset();
                        latestEquipmentRef.current = null;
                        setEvalState((p) => ({ ...p, reps: 0, holdSeconds: 0, progress: 0 }));
                      }}
                      aria-label="Reset current set count"
                      className="w-10 h-10 rounded-xl bg-[#0A0A0A]/80 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer active:scale-95"
                    >
                      <RotateCcw size={16} />
                    </button>
                  </div>
                </div>

                {/* Bottom Form Cue & Progress Scrim */}
                <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-4 space-y-2">
                  {requiresEquipment &&
                    evalState.equipmentStatus &&
                    evalState.equipmentStatus !== 'not_required' && (
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                        <span
                          className={cn(
                            'w-2 h-2 rounded-full shrink-0',
                            evalState.equipmentStatus === 'verified'
                              ? 'bg-emerald-400'
                              : evalState.equipmentStatus === 'open_hands'
                                ? 'bg-rose-400'
                                : 'bg-amber-400'
                          )}
                        />
                        <span
                          className={cn(
                            evalState.equipmentStatus === 'verified'
                              ? 'text-emerald-300'
                              : evalState.equipmentStatus === 'open_hands'
                                ? 'text-rose-300'
                                : 'text-amber-300'
                          )}
                        >
                          {evalState.equipmentStatus === 'verified'
                            ? 'Weights verified'
                            : evalState.equipmentStatus === 'open_hands'
                              ? 'Open hands detected · Grip dumbbells'
                              : 'Hold weights in frame to unlock reps'}
                        </span>
                      </div>
                    )}

                  <div className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span
                      className={cn(
                        'font-semibold leading-snug',
                        evalState.tone === 'emerald'
                          ? 'text-emerald-300'
                          : evalState.tone === 'amber'
                            ? 'text-amber-300'
                            : evalState.tone === 'rose'
                              ? 'text-rose-300'
                              : 'text-white'
                      )}
                    >
                      {evalState.feedback}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {evalState.cheatFlag && (
                        <span className="text-[10.5px] font-semibold text-rose-300 uppercase tracking-wide">
                          {evalState.cheatFlag}
                        </span>
                      )}
                      {evalState.primaryAngle !== null && (
                        <span className="font-dotted text-[12px] text-[#D4D4D8] tabular-nums">
                          {evalState.primaryAngle}°
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full bg-white rounded-full transition-all duration-150"
                      style={{ width: `${Math.round(evalState.progress * 100)}%` }}
                    />
                  </div>
                </div>

                {/* Pre-Start Standby Overlay: Nothing runs until user presses Start */}
                {!sessionStarted && (
                  <div className="absolute inset-0 bg-[#0A0A0A] flex flex-col items-center justify-center text-center px-6 space-y-5 z-10">
                    <button
                      type="button"
                      onClick={() => {
                        setSessionStarted(true);
                        setStartedAtRef.current = Date.now();
                        triggerHaptic('medium');
                      }}
                      aria-label={`Start ${exercise.name}`}
                      className="w-20 h-20 rounded-full bg-[#0F766E] text-white flex items-center justify-center shadow-[0_0_0_8px_rgba(15,118,110,0.16)] hover:scale-105 active:scale-95 transition-transform cursor-pointer"
                    >
                      <Play size={32} className="fill-current ml-1" />
                    </button>

                    <div className="space-y-1.5 max-w-xs">
                      <p className="text-[16px] font-semibold text-white">{exercise.name}</p>
                      <p className="text-[12.5px] text-[#A1A1AA] leading-relaxed">
                        {exercise.cameraTip}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSessionStarted(true);
                        setStartedAtRef.current = Date.now();
                        triggerHaptic('medium');
                      }}
                      className="h-11 px-6 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] text-[13.5px] font-semibold flex items-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
                    >
                      <Play size={15} className="fill-current text-[#0F766E]" />
                      <span>Start Exercise</span>
                    </button>
                  </div>
                )}

                {/* Loading State Overlay */}
                {sessionStarted && engineStatus === 'loading' && (
                  <div className="absolute inset-0 bg-[#0A0A0A]/90 flex flex-col items-center justify-center text-center px-6 space-y-3">
                    <Loader2 size={28} className="animate-spin text-[#0F766E]" />
                    <p className="text-[14px] font-semibold text-white">{loadingStage}</p>
                    <p className="text-[12px] text-[#A1A1AA] max-w-xs">{exercise.cameraTip}</p>
                  </div>
                )}

                {/* Camera Error Recovery Overlay */}
                {engineStatus === 'error' && (
                  <div className="absolute inset-0 bg-[#0A0A0A]/95 flex flex-col items-center justify-center text-center px-6 space-y-4">
                    <span className="w-12 h-12 rounded-2xl bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-[#0F766E]">
                      <CameraOff size={22} />
                    </span>
                    <div className="space-y-1 max-w-xs">
                      <p className="text-[15px] font-semibold text-white">Camera Unavailable</p>
                      <p className="text-[12.5px] text-[#A1A1AA] leading-relaxed">{cameraError}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveMode('timer')}
                      className="h-11 px-5 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] text-[13px] font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <Timer size={16} />
                      <span>Use Start Timer Instead</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Camera Fine-Tune & Target Controls */}
              <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#262626]">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] text-[#A1A1AA]">Target:</span>
                  <button
                    type="button"
                    onClick={() => setTargetPerSet((t) => Math.max(1, t - (isHoldMetric ? 5 : 1)))}
                    aria-label="Decrease target"
                    className="w-9 h-9 rounded-lg bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center cursor-pointer"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="font-dotted text-[15px] font-bold text-white min-w-[44px] text-center tabular-nums">
                    {targetPerSet}
                    {isHoldMetric ? 's' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTargetPerSet((t) => Math.min(300, t + (isHoldMetric ? 5 : 1)))}
                    aria-label="Increase target"
                    className="w-9 h-9 rounded-lg bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center cursor-pointer"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                {!isHoldMetric && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[12px] text-[#71717A] mr-1">Adjust:</span>
                    <button
                      type="button"
                      onClick={() => handleManualAdjustCV(-1)}
                      className="h-9 px-3 rounded-lg bg-[#1C1C1E] border border-[#262626] text-[12px] font-semibold text-white cursor-pointer"
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      onClick={() => handleManualAdjustCV(1)}
                      className="h-9 px-3 rounded-lg bg-[#1C1C1E] border border-[#262626] text-[12px] font-semibold text-white cursor-pointer"
                    >
                      +1 rep
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* START TIMER MODE (for non-CV equipment exercises, custom exercises, or user fallback) */
            <div className="rounded-2xl bg-[#141414] border border-[#262626] p-5 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-xl bg-[#0F766E] text-white flex items-center justify-center">
                    <Timer size={18} strokeWidth={1.85} />
                  </span>
                  <div>
                    <h2 className="text-[14px] font-semibold text-white">Start Timer</h2>
                    <p className="text-[11.5px] text-[#A1A1AA]">
                      {supportsCV
                        ? 'Timer mode active'
                        : 'Guided set timer'}
                    </p>
                  </div>
                </div>

                {/* Countdown / Stopwatch Switch */}
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0A0A0A] border border-[#262626]">
                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerElapsedSec(0);
                      setTimerSubMode('countdown');
                    }}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer transition-colors',
                      timerSubMode === 'countdown'
                        ? 'bg-white text-[#0A0A0A]'
                        : 'text-[#A1A1AA] hover:text-white'
                    )}
                  >
                    Countdown
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerElapsedSec(0);
                      setTimerSubMode('stopwatch');
                    }}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer transition-colors',
                      timerSubMode === 'stopwatch'
                        ? 'bg-white text-[#0A0A0A]'
                        : 'text-[#A1A1AA] hover:text-white'
                    )}
                  >
                    Stopwatch
                  </button>
                </div>
              </div>

              {timerFocusPaused && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 flex items-center gap-2 text-[12px] text-amber-200">
                  <AlertTriangle size={15} className="text-amber-400 shrink-0" />
                  <span>Timer paused while app was in background. Tap Resume when ready.</span>
                </div>
              )}

              {/* Circular Precision Timer Dial */}
              <div className="flex flex-col items-center py-2">
                <div className="relative w-52 h-52 flex items-center justify-center">
                  <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90">
                    <circle
                      cx="90"
                      cy="90"
                      r="78"
                      fill="none"
                      stroke="#222224"
                      strokeWidth="8"
                    />
                    <circle
                      cx="90"
                      cy="90"
                      r="78"
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 78}
                      strokeDashoffset={2 * Math.PI * 78 * (1 - timerProgress)}
                      style={{ transition: 'stroke-dashoffset 150ms linear' }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-[11px] font-medium text-[#A1A1AA]">
                      Set {completedSets.length + 1}
                    </span>
                    <span className="font-dotted text-[42px] font-extrabold text-white leading-none mt-1 tabular-nums">
                      {formatTimerMMSS(
                        timerSubMode === 'countdown' ? timerRemainingSec : timerElapsedSec
                      )}
                    </span>
                    <span className="text-[11px] text-[#71717A] mt-1.5">
                      {timerRunning ? 'Running' : timerElapsedSec > 0 ? 'Paused' : 'Ready'}
                    </span>
                  </div>
                </div>

                {/* Start / Pause / Reset Controls */}
                <div className="flex items-center gap-2.5 mt-4 w-full max-w-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setTimerFocusPaused(false);
                      if (!timerRunning) {
                        if (!sessionStarted) {
                          setSessionStarted(true);
                          setStartedAtRef.current = Date.now();
                        }
                        if (timerSubMode === 'countdown' && timerRemainingSec <= 0) {
                          setTimerElapsedSec(0);
                        }
                      }
                      setTimerRunning((r) => !r);
                    }}
                    className="flex-1 h-12 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] font-semibold text-[14px] flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    {timerRunning ? (
                      <>
                        <Pause size={17} />
                        <span>Pause Timer</span>
                      </>
                    ) : (
                      <>
                        <Play size={17} className="fill-current text-[#0F766E]" />
                        <span>{timerElapsedSec > 0 ? 'Resume Timer' : 'Start Timer'}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerElapsedSec(0);
                      setTimerFocusPaused(false);
                    }}
                    aria-label="Reset timer"
                    className="w-12 h-12 rounded-xl bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white flex items-center justify-center cursor-pointer"
                  >
                    <RotateCcw size={16} />
                  </button>
                </div>
              </div>

              {/* Countdown Duration Presets */}
              {timerSubMode === 'countdown' && (
                <div className="space-y-2 pt-2 border-t border-[#222224]">
                  <span className="text-[11.5px] text-[#A1A1AA] block">Set duration preset</span>
                  <div className="flex flex-wrap gap-1.5">
                    {TIMER_PRESETS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          setTimerRunning(false);
                          setTimerElapsedSec(0);
                          setTimerTargetSec(sec);
                        }}
                        className={cn(
                          'h-9 px-3 rounded-lg text-[12px] font-semibold tabular-nums cursor-pointer transition-colors',
                          timerTargetSec === sec
                            ? 'bg-white text-[#0A0A0A]'
                            : 'bg-[#0A0A0A] border border-[#262626] text-[#A1A1AA] hover:text-white'
                        )}
                      >
                        {formatHoldSeconds(sec)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Rep Counter for Rep-Based Timer Exercises */}
              {!isHoldMetric && (
                <div className="pt-3 border-t border-[#222224] flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-semibold text-white">Reps in Set {completedSets.length + 1}</p>
                    <p className="text-[11.5px] text-[#71717A]">Adjust count before logging set</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setManualReps((r) => Math.max(0, r - 1))}
                      aria-label="Decrease reps"
                      className="w-11 h-11 rounded-xl bg-[#0A0A0A] border border-[#262626] text-white flex items-center justify-center cursor-pointer active:scale-95"
                    >
                      <Minus size={16} />
                    </button>
                    <span className="font-dotted text-[24px] font-bold text-white min-w-[46px] text-center tabular-nums">
                      {manualReps}
                    </span>
                    <button
                      type="button"
                      onClick={() => setManualReps((r) => Math.min(500, r + 1))}
                      aria-label="Increase reps"
                      className="w-11 h-11 rounded-xl bg-[#0A0A0A] border border-[#262626] text-white flex items-center justify-center cursor-pointer active:scale-95"
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                </div>
              )}

              <p className="text-[12px] text-[#A1A1AA] pt-1">{exercise.formCue}</p>
            </div>
          )}

          {/* Optional Rest Timer Banner */}
          {restRemainingSec > 0 && (
            <div className="rounded-2xl bg-[#141414] border border-[#262626] p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shrink-0">
                  <Clock size={18} />
                </span>
                <div>
                  <p className="text-[12px] text-[#A1A1AA] font-medium">Rest Between Sets</p>
                  <p className="font-dotted text-[22px] font-bold text-white leading-none mt-0.5 tabular-nums">
                    {formatTimerMMSS(restRemainingSec)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRestRemainingSec((s) => s + 15)}
                  className="h-9 px-3 rounded-lg bg-[#1C1C1E] border border-[#262626] text-[12px] font-semibold text-white cursor-pointer"
                >
                  +15s
                </button>
                <button
                  type="button"
                  onClick={() => setRestRemainingSec(0)}
                  className="h-9 px-3 rounded-lg bg-white hover:bg-zinc-200 text-[#0A0A0A] text-[12px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <SkipForward size={13} />
                  <span>Skip</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Set Calculator, Weight Input, Live Ledger & Save */}
        <div className="lg:col-span-5 space-y-4">
          {/* Primary Log Set Action Card */}
          <div className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-semibold text-white flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-[#0F766E] text-white flex items-center justify-center shrink-0">
                  <Dumbbell size={14} strokeWidth={1.85} />
                </span>
                <span>Set Calculator</span>
              </span>
              <span className="text-[12px] text-[#A1A1AA] tabular-nums">
                Goal: {exercise.defaultSets} sets
              </span>
            </div>

            {exercise.supportsWeight && (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#0A0A0A] border border-[#262626] px-3.5 py-2.5">
                <label htmlFor="train-weight-input" className="text-[12.5px] text-[#A1A1AA]">
                  Weight (optional, kg)
                </label>
                <input
                  id="train-weight-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="2000"
                  step="0.5"
                  value={weightKgInput}
                  onChange={(e) => setWeightKgInput(e.target.value)}
                  placeholder="0"
                  className="w-24 h-9 px-2.5 rounded-lg bg-[#141414] border border-[#262626] focus:border-white/50 text-right font-dotted font-bold text-[15px] text-white outline-none tabular-nums"
                />
              </div>
            )}

            <button
              type="button"
              onClick={handleCompleteSet}
              className="w-full h-12 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] font-semibold text-[14px] flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Check size={18} strokeWidth={2.2} />
              <span>
                Log Set {completedSets.length + 1} (
                {activeMode === 'ai_camera'
                  ? isHoldMetric
                    ? `${Math.floor(evalState.holdSeconds)}s`
                    : `${evalState.reps} reps`
                  : isHoldMetric
                    ? formatHoldSeconds(Math.round(timerElapsedSec || timerTargetSec))
                    : `${manualReps} reps`}
                )
              </span>
            </button>

            {/* Live Cumulative Totals */}
            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-2.5 text-center">
                <span className="text-[10.5px] text-[#71717A] block">Sets</span>
                <span className="font-dotted text-[18px] font-bold text-white tabular-nums">
                  {totals.sets}
                </span>
              </div>
              <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-2.5 text-center">
                <span className="text-[10.5px] text-[#71717A] block">
                  {isHoldMetric ? 'Total Hold' : 'Total Reps'}
                </span>
                <span className="font-dotted text-[18px] font-bold text-white tabular-nums">
                  {isHoldMetric ? formatHoldSeconds(totals.holdSec) : totals.reps}
                </span>
              </div>
              <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-2.5 text-center">
                <span className="text-[10.5px] text-[#71717A] block">
                  {totals.volumeKg > 0 ? 'Volume' : 'Time'}
                </span>
                <span className="font-dotted text-[18px] font-bold text-white tabular-nums">
                  {totals.volumeKg > 0
                    ? `${totals.volumeKg}kg`
                    : formatTrainingDuration(sessionElapsedSec)}
                </span>
              </div>
            </div>
          </div>

          {/* Logged Sets Table */}
          <div className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[13.5px] font-semibold text-white flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-[#0F766E] text-white flex items-center justify-center shrink-0">
                  <Layers size={13} strokeWidth={1.85} />
                </span>
                <span>Completed Sets</span>
              </h3>
              <span className="text-[11.5px] text-[#71717A] tabular-nums">
                {completedSets.length} logged
              </span>
            </div>

            {completedSets.length > 0 ? (
              <div className="divide-y divide-[#222224] rounded-xl bg-[#0A0A0A] border border-[#262626] overflow-hidden">
                {completedSets.map((s, idx) => (
                  <div
                    key={`logged_set_${idx}`}
                    className="flex items-center justify-between px-3 py-2.5 text-[13px]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-dotted font-bold text-[#A1A1AA] tabular-nums w-11 shrink-0">
                        Set {s.setNumber}
                      </span>
                      <span className="font-semibold text-white tabular-nums truncate">
                        {isHoldMetric ? `${formatHoldSeconds(s.holdSec)} hold` : `${s.reps} reps`}
                      </span>
                      {s.weightKg ? (
                        <span className="text-[11.5px] text-[#A1A1AA] tabular-nums">
                          · {s.weightKg}kg
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] text-[#71717A] tabular-nums">
                        {formatTrainingDuration(s.durationSec)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveLoggedSet(idx)}
                        aria-label={`Remove set ${s.setNumber}`}
                        className="w-7 h-7 rounded-lg text-[#71717A] hover:text-rose-400 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[12px] text-[#71717A] py-3 text-center">
                Complete your first set and tap Log Set above to build your daily record.
              </p>
            )}

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={280}
              placeholder="Optional note (e.g. felt strong, drop set on last)"
              className="w-full h-10 px-3 rounded-xl bg-[#0A0A0A] border border-[#262626] focus:border-white/50 text-[12.5px] text-white placeholder:text-[#71717A] outline-none"
            />
          </div>
        </div>
      </div>

      {/* Fixed Bottom Primary Save Bar (Thumb Zone) */}
      <div className="fixed bottom-0 inset-x-0 z-30 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/95 to-transparent px-4 pt-4 pb-[max(1rem,var(--safe-bottom))]">
        <div className="max-w-6xl mx-auto flex items-center gap-2.5">
          <button
            type="button"
            disabled={isSaving}
            onClick={handleFinishAndSave}
            className="w-full h-12 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] font-semibold text-[14px] flex items-center justify-center gap-2 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-50"
          >
            {isSaving ? (
              <>
                <Loader2 size={17} className="animate-spin" />
                <span>Saving Workout Record...</span>
              </>
            ) : (
              <>
                <Save size={17} strokeWidth={2} />
                <span>
                  Finish &amp; Save Workout ({completedSets.length}{' '}
                  {completedSets.length === 1 ? 'set' : 'sets'})
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      <AppToast message={toastMsg} position="top" />
    </div>
  );
}
