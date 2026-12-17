import React, { useState, useRef, useEffect } from 'react';
import { auth, db } from '@/src/firebase/config';
import { doc, updateDoc, setDoc, getDoc } from 'firebase/firestore';
import { updateProfile } from 'firebase/auth';
import { handleFirestoreError, OperationType } from '@/src/firebase/firestoreErrors';
import { 
  X, 
  Camera, 
  Upload, 
  Trash2, 
  Check, 
  RefreshCw, 
  AlertCircle, 
  Palette, 
  Globe, 
  Loader2, 
  Zap,
  Scale,
  Ruler,
  Calendar,
  Trophy,
  Target,
  User,
  ChevronRight,
  Timer
} from 'lucide-react';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import { CountryFlag } from '@/src/components/ui/CountryFlag';
import { getCountryName } from '@/src/utils/countryUtils';
import { 
  NON_HUMAN_ATHLETE_AVATARS, 
  AthleteAvatarPreset, 
  generateAthleteMonogramUri 
} from '@/src/utils/athleteAvatars';
import {
  Gender,
  MeasurementUnit,
  WorkoutGoalCategory,
  FitnessExperience,
  WORKOUT_GOAL_CATEGORIES,
} from '@/src/types/user';
import {
  openHighClarityCameraStream,
  captureHighClarityPhoto,
  processImageFileHighClarity,
} from '@/src/utils/cameraCapture';
import { cn } from '@/src/lib/utils';

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentName: string;
  currentPhotoUrl: string;
  currentCountry: string;
  currentBio?: string;
  currentAge?: number;
  currentHeight?: number;
  currentWeight?: number;
  currentGender?: Gender;
  currentWeeklyGoalKm?: number;
  currentWorkoutCategories?: WorkoutGoalCategory[];
  currentWeeklyWorkoutsTarget?: number;
  currentFitnessExperience?: FitnessExperience;
  onOpenCountryPicker?: () => void;
  onProfileUpdated: (updated: { 
    name: string; 
    photoUrl: string; 
    country: string;
    bio?: string;
    age?: number;
    height?: number;
    weight?: number;
    gender?: Gender;
    weeklyGoalKm?: number;
    workoutCategories?: WorkoutGoalCategory[];
    primaryGoal?: WorkoutGoalCategory;
    weeklyWorkoutsTarget?: number;
    fitnessExperience?: FitnessExperience;
  }) => void;
}

export function EditProfileModal({
  isOpen,
  onClose,
  currentName,
  currentPhotoUrl,
  currentCountry,
  currentBio = '',
  currentAge = 25,
  currentHeight = 175,
  currentWeight = 70,
  currentGender = 'prefer_not_to_say',
  currentWeeklyGoalKm = 25,
  currentWorkoutCategories = ['general_fitness'],
  currentWeeklyWorkoutsTarget = 4,
  currentFitnessExperience = 'beginner',
  onOpenCountryPicker,
  onProfileUpdated
}: EditProfileModalProps) {
  const [activeTab, setActiveTab] = useState<'identity' | 'metrics'>('identity');
  
  // Identity state
  const [name, setName] = useState(currentName);
  const [bio, setBio] = useState(currentBio);
  const [draftPhoto, setDraftPhoto] = useState(currentPhotoUrl);
  const [photoSourceMode, setPhotoSourceMode] = useState<'presets' | 'monogram' | 'upload' | 'camera' | 'url'>('presets');
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'mascot' | 'emblem' | 'cyber' | 'shield'>('all');
  const [monogramTheme, setMonogramTheme] = useState<'solar' | 'volt' | 'neon' | 'cyber'>('solar');
  const [customUrlInput, setCustomUrlInput] = useState('');

  // Physical & Running Level metrics
  const [units, setUnits] = useState<MeasurementUnit>('metric');
  const [age, setAge] = useState<number>(currentAge);
  const [heightCm, setHeightCm] = useState<number>(currentHeight);
  const [weightKg, setWeightKg] = useState<number>(currentWeight);
  const [gender, setGender] = useState<Gender>(currentGender);
  const [weeklyGoalKm, setWeeklyGoalKm] = useState<number>(currentWeeklyGoalKm);
  const [workoutCategories, setWorkoutCategories] = useState<WorkoutGoalCategory[]>(
    currentWorkoutCategories && currentWorkoutCategories.length > 0 ? currentWorkoutCategories : ['general_fitness']
  );
  const [weeklyWorkoutsTarget, setWeeklyWorkoutsTarget] = useState<number>(currentWeeklyWorkoutsTarget || 4);
  const [fitnessExperience, setFitnessExperience] = useState<FitnessExperience>(currentFitnessExperience || 'beginner');
  
  // Camera state
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraError, setCameraError] = useState<string | null>(null);
  
  // Form submission state
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Avatar Camera Timer State
  const [cameraTimer, setCameraTimer] = useState<0 | 3 | 5>(0);
  const [cameraCountdown, setCameraCountdown] = useState<number | null>(null);
  const countdownRef = useRef<NodeJS.Timeout | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cancelCameraCountdown = () => {
    if (countdownRef.current) {
      clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
    setCameraCountdown(null);
  };

  const stopCamera = () => {
    cancelCameraCountdown();
    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      } catch (e) {
        console.error('Error stopping tracks:', e);
      }
      mediaStreamRef.current = null;
    }
    setIsCameraActive(false);
  };

  // Sync state when modal opens
  useEffect(() => {
    if (isOpen) {
      setName(currentName || auth.currentUser?.displayName || '');
      setBio(currentBio || '');
      setDraftPhoto(currentPhotoUrl || auth.currentUser?.photoURL || '');
      setAge(currentAge || 25);
      setHeightCm(currentHeight || 175);
      setWeightKg(currentWeight || 70);
      setGender(currentGender || 'prefer_not_to_say');
      setWeeklyGoalKm(currentWeeklyGoalKm || 25);
      setWorkoutCategories(
        currentWorkoutCategories && currentWorkoutCategories.length > 0
          ? currentWorkoutCategories
          : ['general_fitness']
      );
      setWeeklyWorkoutsTarget(currentWeeklyWorkoutsTarget || 4);
      setFitnessExperience(currentFitnessExperience || 'beginner');
      setErrorMsg(null);
      setCameraError(null);
      setCustomUrlInput('');
      setPhotoSourceMode('presets');
      setSelectedCategory('all');
    } else {
      stopCamera();
    }
  }, [
    isOpen,
    currentName,
    currentBio,
    currentPhotoUrl,
    currentAge,
    currentHeight,
    currentWeight,
    currentGender,
    currentWeeklyGoalKm,
    currentWorkoutCategories,
    currentWeeklyWorkoutsTarget,
    currentFitnessExperience,
  ]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  // Camera handlers
  const startCamera = async (facing: 'user' | 'environment') => {
    stopCamera();
    setCameraError(null);
    try {
      const { stream } = await openHighClarityCameraStream(facing);
      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setIsCameraActive(true);
      setFacingMode(facing);
    } catch (err: any) {
      console.error('Camera init error:', err);
      setCameraError('Camera access denied or unavailable. Please use file upload instead.');
      setIsCameraActive(false);
    }
  };

  const toggleCameraFacing = () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    startCamera(nextFacing);
  };

  const snapPhotoFromCamera = async () => {
    if (!videoRef.current || !mediaStreamRef.current) return;
    try {
      const { dataUrl } = await captureHighClarityPhoto(videoRef.current, mediaStreamRef.current, {
        facingMode,
        targetAspect: 1,
        maxDimension: 512,
        initialQuality: 0.92,
        maxDataUrlLength: 180_000,
      });

      stopCamera();
      setDraftPhoto(dataUrl);
    } catch (err) {
      console.error('Failed to capture profile photo:', err);
      setCameraError('Could not capture photo. Please try again or upload a file.');
    }
  };

  const triggerSnap = () => {
    if (cameraCountdown !== null) {
      cancelCameraCountdown();
      return;
    }

    if (cameraTimer <= 0) {
      void snapPhotoFromCamera();
      return;
    }

    let remaining = cameraTimer;
    setCameraCountdown(remaining);

    countdownRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        cancelCameraCountdown();
        void snapPhotoFromCamera();
      } else {
        setCameraCountdown(remaining);
      }
    }, 1000);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file (JPEG, PNG, WEBP).');
      return;
    }

    try {
      const crispAvatarUrl = await processImageFileHighClarity(file, {
        targetAspect: 1,
        maxDimension: 512,
        initialQuality: 0.92,
        maxDataUrlLength: 180_000,
      });
      setDraftPhoto(crispAvatarUrl);
      setErrorMsg(null);
    } catch (err) {
      console.error('Error processing profile photo:', err);
      setErrorMsg('Could not process that image file. Please try another photo.');
    }
  };

  const handleApplyCustomUrl = () => {
    const trimmed = customUrlInput.trim();
    if (!trimmed) return;
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      setErrorMsg('Please enter a valid image URL starting with https://');
      return;
    }
    setDraftPhoto(trimmed);
    setCustomUrlInput('');
    setErrorMsg(null);
  };

  const toggleWorkoutCategory = (catId: WorkoutGoalCategory) => {
    setWorkoutCategories((prev) => {
      if (prev.includes(catId)) {
        return prev.length > 1 ? prev.filter((item) => item !== catId) : prev;
      }
      return [...prev, catId];
    });
  };

  const handleSave = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('Athlete name cannot be empty.');
      return;
    }
    if (trimmedName.length > 50) {
      setErrorMsg('Athlete name must be 50 characters or fewer.');
      return;
    }

    if (!auth.currentUser) {
      setErrorMsg('You must be signed in to update your profile.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);

    try {
      const uid = auth.currentUser.uid;
      const finalPhotoUrl = draftPhoto.trim();
      const trimmedBio = bio.trim().slice(0, 160);
      const selectedCats: WorkoutGoalCategory[] =
        workoutCategories.length > 0 ? workoutCategories : ['general_fitness'];
      const primaryGoal: WorkoutGoalCategory = selectedCats[0] || 'general_fitness';

      const updatePayload: Record<string, any> = {
        name: trimmedName,
        bio: trimmedBio,
        photoUrl: finalPhotoUrl,
        country: currentCountry || 'US',
        age: Number(age),
        height: Number(heightCm),
        weight: Number(weightKg),
        gender: gender || 'prefer_not_to_say',
        weeklyGoalKm: Number(weeklyGoalKm) || 25,
        weeklyWorkoutsTarget: Number(weeklyWorkoutsTarget) || 4,
        workoutCategories: selectedCats,
        primaryGoal,
        fitnessExperience: fitnessExperience || 'beginner',
        runningLevel: fitnessExperience || 'beginner',
        units,
        onboardingCompleted: true,
        updatedAt: Date.now(),
      };

      const userDocRef = doc(db, 'users', uid);
      try {
        await updateDoc(userDocRef, updatePayload);
      } catch (err: any) {
        const snap = await getDoc(userDocRef);
        if (!snap.exists()) {
          await setDoc(userDocRef, {
            ...updatePayload,
            createdAt: Date.now(),
          }, { merge: true });
        } else {
          handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
        }
      }

      try {
        const authUpdates: { displayName: string; photoURL?: string } = {
          displayName: trimmedName,
        };
        if (finalPhotoUrl && finalPhotoUrl.length < 2000) {
          authUpdates.photoURL = finalPhotoUrl;
        } else if (!finalPhotoUrl) {
          authUpdates.photoURL = '';
        }
        await updateProfile(auth.currentUser, authUpdates);
      } catch (authErr) {
        console.warn('Auth update non-critical notice:', authErr);
      }

      // Cache in local storage
      localStorage.setItem('rt_user_display_name', trimmedName);
      localStorage.setItem('rt_user_bio', trimmedBio);
      localStorage.setItem('rt_user_photo_url', finalPhotoUrl);
      if (currentCountry) {
        localStorage.setItem('rt_user_country', currentCountry);
      }
      localStorage.setItem('rt_user_age', String(age));
      localStorage.setItem('rt_user_height', String(heightCm));
      localStorage.setItem('rt_user_weight', String(weightKg));
      localStorage.setItem('rt_user_weekly_goal', String(weeklyGoalKm));
      localStorage.setItem('rt_user_weekly_workouts', String(weeklyWorkoutsTarget));
      localStorage.setItem('rt_user_workout_categories', JSON.stringify(selectedCats));
      localStorage.setItem('rt_user_fitness_experience', fitnessExperience);
      localStorage.setItem('rt_user_level', fitnessExperience);
      localStorage.setItem('rt_onboarding_completed', 'true');

      window.dispatchEvent(new CustomEvent('run8_profile_updated', {
        detail: {
          name: trimmedName,
          bio: trimmedBio,
          photoUrl: finalPhotoUrl,
          country: currentCountry,
          age,
          height: heightCm,
          weight: weightKg,
          gender,
          weeklyGoalKm,
          workoutCategories: selectedCats,
          primaryGoal,
          weeklyWorkoutsTarget,
          fitnessExperience,
        }
      }));

      onProfileUpdated({
        name: trimmedName,
        bio: trimmedBio,
        photoUrl: finalPhotoUrl,
        country: currentCountry,
        age,
        height: heightCm,
        weight: weightKg,
        gender,
        weeklyGoalKm,
        workoutCategories: selectedCats,
        primaryGoal,
        weeklyWorkoutsTarget,
        fitnessExperience,
      });

      stopCamera();
      onClose();
    } catch (error: any) {
      console.error('Error updating profile:', error);
      setErrorMsg(error?.message || 'Failed to update profile.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const heightFeet = Math.floor(heightCm / 30.48);
  const heightInches = Math.round((heightCm % 30.48) / 2.54);
  const weightLbs = Math.round(weightKg * 2.20462);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 animate-in fade-in duration-200">
      <div 
        className="w-full max-w-md bg-[#141414] border border-[#262626] rounded-[24px] overflow-hidden flex flex-col max-h-[90dvh] relative text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="relative z-10 px-5 py-4 border-b border-[#262626] flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-full bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-white">
              <Zap size={16} strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="text-[17px] font-bold tracking-tight text-white">Edit Athlete Profile</h2>
              <p className="text-[11px] text-[#A1A1AA]">Customize identity, body metrics, and running level</p>
            </div>
          </div>
          <button
            type="button"
            data-haptic="light"
            onClick={() => { stopCamera(); onClose(); }}
            className="w-8 h-8 rounded-full bg-[#1C1C1E] border border-[#262626] text-[#A1A1AA] hover:text-white active:scale-95 transition-all flex items-center justify-center cursor-pointer"
            title="Close"
          >
            <X size={15} strokeWidth={1.75} />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="relative z-10 flex border-b border-[#262626] px-5 pt-3 bg-[#0A0A0A] shrink-0">
          <button
            type="button"
            data-haptic="selection"
            onClick={() => setActiveTab('identity')}
            className={cn(
              "flex-1 pb-2.5 text-[13px] font-bold border-b-2 flex items-center justify-center space-x-1.5 transition-colors cursor-pointer",
              activeTab === 'identity'
                ? "border-white text-white"
                : "border-transparent text-[#71717A] hover:text-white"
            )}
          >
            <User size={15} strokeWidth={1.75} />
            <span>Identity & Avatar</span>
          </button>

          <button
            type="button"
            data-haptic="selection"
            onClick={() => setActiveTab('metrics')}
            className={cn(
              "flex-1 pb-2.5 text-[13px] font-bold border-b-2 flex items-center justify-center space-x-1.5 transition-colors cursor-pointer",
              activeTab === 'metrics'
                ? "border-white text-white"
                : "border-transparent text-[#71717A] hover:text-white"
            )}
          >
            <Scale size={15} strokeWidth={1.75} />
            <span>Metrics & Level</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="relative z-10 p-5 overflow-y-auto space-y-6 flex-1 text-white no-scrollbar">
          {errorMsg && (
            <div className="p-3 bg-[#1C1C1E] border border-[#52525B] rounded-xl text-white text-[12px] flex items-start space-x-2 animate-in fade-in">
              <AlertCircle size={16} strokeWidth={1.75} className="shrink-0 mt-0.5 text-white" />
              <span>{errorMsg}</span>
            </div>
          )}

          {activeTab === 'identity' ? (
            <>
              {/* Profile Avatar / Badge */}
              <div className="flex flex-col items-center">
                <div className="relative group mb-3">
                  <RtAvatar 
                    src={draftPhoto} 
                    alt={name || 'Runner'}
                    size={96} 
                    className="ring-2 ring-[#3F3F46]" 
                  />

                  <button
                    type="button"
                    data-haptic="light"
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute -bottom-1 -right-1 bg-white text-[#0A0A0A] hover:bg-[#E5E5E5] active:scale-95 p-2 rounded-full border-2 border-[#141414] transition-transform cursor-pointer"
                    title="Upload custom image file"
                  >
                    <Upload size={14} strokeWidth={2} />
                  </button>

                  {draftPhoto && (
                    <button
                      type="button"
                      data-haptic="warning"
                      onClick={() => setDraftPhoto('')}
                      className="absolute -top-1 -left-1 bg-[#1C1C1E] hover:bg-[#27272A] active:scale-95 text-white p-1.5 rounded-full border-2 border-[#141414] transition-transform cursor-pointer"
                      title="Reset to default monogram"
                    >
                      <Trash2 size={12} strokeWidth={1.75} />
                    </button>
                  )}
                </div>

                <span className="text-[12px] font-semibold text-[#A1A1AA]">
                  {draftPhoto ? 'Athlete Badge Selected' : 'Default Monogram Active'}
                </span>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
                  className="hidden"
                  onChange={handleFileChange}
                />

                {/* Photo Source Selector Tabs */}
                <div className="flex items-center space-x-1 mt-4 bg-[#1C1C1E] border border-[#262626] rounded-full p-1 w-full justify-between">
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => { stopCamera(); setPhotoSourceMode('presets'); }}
                    className={cn(
                      "flex-1 py-1.5 px-2 rounded-full text-[11px] font-bold transition-colors flex items-center justify-center space-x-1 cursor-pointer",
                      photoSourceMode === 'presets'
                        ? "bg-white text-[#0A0A0A]"
                        : "text-[#A1A1AA] hover:text-white"
                    )}
                  >
                    <Zap size={12} strokeWidth={1.75} />
                    <span>Badges</span>
                  </button>

                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => { stopCamera(); setPhotoSourceMode('monogram'); }}
                    className={cn(
                      "flex-1 py-1.5 px-2 rounded-full text-[11px] font-bold transition-colors flex items-center justify-center space-x-1 cursor-pointer",
                      photoSourceMode === 'monogram'
                        ? "bg-white text-[#0A0A0A]"
                        : "text-[#A1A1AA] hover:text-white"
                    )}
                  >
                    <Palette size={12} strokeWidth={1.75} />
                    <span>Monogram</span>
                  </button>

                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => { stopCamera(); setPhotoSourceMode('camera'); startCamera('user'); }}
                    className={cn(
                      "flex-1 py-1.5 px-2 rounded-full text-[11px] font-bold transition-colors flex items-center justify-center space-x-1 cursor-pointer",
                      photoSourceMode === 'camera'
                        ? "bg-white text-[#0A0A0A]"
                        : "text-[#A1A1AA] hover:text-white"
                    )}
                  >
                    <Camera size={12} strokeWidth={1.75} />
                    <span>Camera</span>
                  </button>
                </div>

                {/* Sub-Panel: Preset Badges */}
                {photoSourceMode === 'presets' && (
                  <div className="mt-3 w-full bg-[#1C1C1E] border border-[#262626] rounded-2xl p-3 space-y-3 animate-in fade-in">
                    <div className="grid grid-cols-4 gap-2.5 max-h-44 overflow-y-auto pr-1 no-scrollbar">
                      {NON_HUMAN_ATHLETE_AVATARS.map((preset) => {
                        const isSelected = draftPhoto === preset.svgDataUri;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            data-haptic="selection"
                            onClick={() => setDraftPhoto(preset.svgDataUri)}
                            className={cn(
                              "relative flex flex-col items-center p-2 rounded-xl border transition-all cursor-pointer",
                              isSelected 
                                ? "bg-[#262626] border-white scale-105" 
                                : "bg-[#141414] border-[#262626] opacity-85 hover:opacity-100"
                            )}
                          >
                            <img src={preset.svgDataUri} alt={preset.name} className="w-10 h-10 object-contain" />
                            <span className="text-[10px] font-bold text-white mt-1 truncate w-full text-center">
                              {preset.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Sub-Panel: Monogram Builder */}
                {photoSourceMode === 'monogram' && (
                  <div className="mt-3 w-full bg-[#1C1C1E] border border-[#262626] rounded-2xl p-3 space-y-3 animate-in fade-in">
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { id: 'solar', label: 'Style 1' },
                        { id: 'volt', label: 'Style 2' },
                        { id: 'neon', label: 'Style 3' },
                        { id: 'cyber', label: 'Style 4' },
                      ].map((thm) => (
                        <button
                          key={thm.id}
                          type="button"
                          data-haptic="selection"
                          onClick={() => {
                            setMonogramTheme(thm.id as any);
                            setDraftPhoto(generateAthleteMonogramUri(name || 'Runner', thm.id as any));
                          }}
                          className={cn(
                            "py-2 px-3 rounded-full text-[11px] font-bold transition-colors cursor-pointer flex items-center justify-center space-x-1.5 border",
                            monogramTheme === thm.id 
                              ? "bg-white text-[#0A0A0A] border-white" 
                              : "bg-[#141414] text-white border-[#262626] hover:border-[#3F3F46]"
                          )}
                        >
                          <span>{thm.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Sub-Panel: Camera Viewfinder */}
                {photoSourceMode === 'camera' && (
                  <div 
                    className="mt-3 w-full bg-[#0A0A0A] border border-[#262626] rounded-2xl p-3 flex flex-col items-center animate-in fade-in text-white"
                  >
                    {cameraError ? (
                      <div className="p-3 text-[#A1A1AA] text-[12px] text-center">
                        <p>{cameraError}</p>
                        <button
                          type="button"
                          onClick={() => startCamera(facingMode)}
                          className="mt-2 text-[11px] underline text-white font-bold cursor-pointer"
                        >
                          Retry Camera
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="relative w-44 h-44 rounded-full overflow-hidden border-2 border-white bg-[#141414] flex items-center justify-center">
                          <video
                            ref={videoRef}
                            playsInline
                            muted
                            className="w-full h-full object-cover"
                          />
                          {!isCameraActive && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center text-[#A1A1AA] text-[12px]">
                              <Loader2 size={24} strokeWidth={1.75} className="animate-spin mb-1 text-white" />
                              <span>Starting camera...</span>
                            </div>
                          )}

                          {/* Countdown Overlay */}
                          {cameraCountdown !== null && (
                            <div 
                              onClick={cancelCameraCountdown}
                              className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/75 cursor-pointer select-none"
                            >
                              <span className="text-5xl font-black font-dotted text-white animate-pulse">
                                {cameraCountdown}
                              </span>
                              <span className="text-[9px] uppercase font-bold text-[#A1A1AA] mt-1">Tap to cancel</span>
                            </div>
                          )}
                        </div>

                        {/* Timer Presets */}
                        <div className="flex items-center justify-center mt-3">
                          <div className="flex items-center space-x-1 p-0.5 rounded-full bg-[#1C1C1E] border border-[#262626]">
                            <div className="px-2 text-[9px] uppercase font-bold flex items-center text-[#A1A1AA]">
                              <Timer size={10} strokeWidth={1.75} className="mr-1 text-white" />
                              <span>Timer</span>
                            </div>
                            {([0, 3, 5] as const).map((sec) => {
                              const isSelected = cameraTimer === sec;
                              return (
                                <button
                                  key={sec}
                                  type="button"
                                  data-haptic="selection"
                                  onClick={() => {
                                    setCameraTimer(sec);
                                    if (cameraCountdown !== null) cancelCameraCountdown();
                                  }}
                                  className={cn(
                                    "px-2.5 py-0.5 rounded-full text-[10px] font-bold transition-colors cursor-pointer",
                                    isSelected
                                      ? "bg-white text-[#0A0A0A]"
                                      : "text-[#A1A1AA] hover:text-white"
                                  )}
                                >
                                  {sec === 0 ? 'Off' : `${sec}s`}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="flex items-center space-x-3 mt-3">
                          <button
                            type="button"
                            data-haptic="light"
                            onClick={toggleCameraFacing}
                            className="p-2 rounded-full bg-[#1C1C1E] border border-[#262626] text-white active:scale-95 transition-all cursor-pointer"
                            title="Flip Front/Back Camera"
                          >
                            <RefreshCw size={15} strokeWidth={1.75} />
                          </button>

                          <button
                            type="button"
                            data-haptic="medium"
                            onClick={triggerSnap}
                            disabled={!isCameraActive}
                            className={cn(
                              "px-4 py-2 rounded-full font-bold text-[13px] flex items-center space-x-1.5 disabled:opacity-50 cursor-pointer active:scale-95 transition-all",
                              cameraCountdown !== null
                                ? "bg-[#262626] text-white border border-white animate-pulse"
                                : "bg-white text-[#0A0A0A] hover:bg-[#E5E5E5]"
                            )}
                          >
                            {cameraCountdown !== null ? (
                              <>
                                <X size={16} strokeWidth={1.75} />
                                <span>Cancel ({cameraCountdown}s)</span>
                              </>
                            ) : (
                              <>
                                <Camera size={16} strokeWidth={1.75} />
                                <span>Snap {cameraTimer > 0 ? `(${cameraTimer}s)` : 'Photo'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Name Input */}
              <div className="space-y-1.5 pt-2 border-t border-[#262626]">
                <div className="flex items-center justify-between">
                  <label className="text-[13px] font-bold text-white">Athlete Display Name</label>
                  <span className="text-[11px] text-[#71717A] font-mono">{name.length}/50</span>
                </div>
                <input
                  type="text"
                  maxLength={50}
                  placeholder="e.g. Alex Rivera"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-[#1C1C1E] border border-[#262626] rounded-xl px-4 py-3 text-[14px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white font-medium"
                />
              </div>

              {/* Bio Input */}
              <div className="space-y-1.5 pt-2 border-t border-[#262626]">
                <div className="flex items-center justify-between">
                  <label className="text-[13px] font-bold text-white">Bio</label>
                  <span className="text-[11px] text-[#71717A] font-mono">{bio.length}/160</span>
                </div>
                <textarea
                  rows={2}
                  maxLength={160}
                  placeholder="e.g. 20 YO! Chasing 5K PBs every morning"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full bg-[#1C1C1E] border border-[#262626] rounded-xl px-4 py-2.5 text-[13.5px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white font-medium resize-none"
                />
              </div>

              {/* Country Selection */}
              <div className="space-y-1.5 pt-2 border-t border-[#262626]">
                <label className="text-[13px] font-bold text-white">Country / Nationality Flag</label>
                <button
                  type="button"
                  data-haptic="light"
                  onClick={() => onOpenCountryPicker?.()}
                  className="w-full flex items-center justify-between bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] rounded-xl px-4 py-3 transition-colors text-left cursor-pointer group"
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <CountryFlag countryCode={currentCountry} size="md" />
                    <div className="truncate">
                      <span className="text-[13px] font-semibold text-white block truncate">
                        {getCountryName(currentCountry)}
                      </span>
                      <span className="text-[11px] text-[#71717A]">ISO: {currentCountry}</span>
                    </div>
                  </div>
                  <div className="flex items-center space-x-1 text-white text-[12px] font-semibold shrink-0">
                    <Globe size={13} strokeWidth={1.75} className="text-[#A1A1AA]" />
                    <span>Change Flag</span>
                    <ChevronRight size={14} strokeWidth={1.75} className="text-[#71717A] group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>
              </div>
            </>
          ) : (
            /* TAB 2: PHYSICAL METRICS & RUNNING LEVEL */
            <div className="space-y-5">
              {/* Unit Toggle */}
              <div className="flex justify-between items-center bg-[#1C1C1E] border border-[#262626] p-2.5 rounded-2xl">
                <span className="text-[12px] font-bold text-[#A1A1AA] pl-1">Units</span>
                <div className="flex space-x-1 bg-[#141414] border border-[#262626] rounded-full p-0.5">
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => setUnits('metric')}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                      units === 'metric'
                        ? 'bg-white text-[#0A0A0A]'
                        : 'text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    Metric (cm, kg)
                  </button>
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => setUnits('imperial')}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                      units === 'imperial'
                        ? 'bg-white text-[#0A0A0A]'
                        : 'text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    Imperial (ft/in, lbs)
                  </button>
                </div>
              </div>

              {/* Age */}
              <div className="bg-[#1C1C1E] border border-[#262626] rounded-2xl p-3.5 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-[12px] font-bold text-[#A1A1AA] flex items-center space-x-1.5">
                    <Calendar size={14} strokeWidth={1.75} className="text-white" />
                    <span>Age</span>
                  </span>
                  <span className="text-[15px] font-dotted font-bold text-white">{age} years</span>
                </div>
                <div className="flex items-center space-x-3">
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => setAge((prev) => Math.max(10, prev - 1))}
                    className="w-9 h-9 rounded-full bg-[#141414] border border-[#262626] text-white active:scale-95 font-bold flex items-center justify-center cursor-pointer"
                  >
                    -
                  </button>
                  <input
                    type="range"
                    min="12"
                    max="90"
                    value={age}
                    onChange={(e) => setAge(Number(e.target.value))}
                    className="flex-1 accent-white cursor-pointer h-2 bg-[#262626] rounded-lg"
                  />
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => setAge((prev) => Math.min(100, prev + 1))}
                    className="w-9 h-9 rounded-full bg-[#141414] border border-[#262626] text-white active:scale-95 font-bold flex items-center justify-center cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Height */}
              <div className="bg-[#1C1C1E] border border-[#262626] rounded-2xl p-3.5 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-[12px] font-bold text-[#A1A1AA] flex items-center space-x-1.5">
                    <Ruler size={14} strokeWidth={1.75} className="text-white" />
                    <span>Height</span>
                  </span>
                  <span className="text-[15px] font-dotted font-bold text-white">
                    {units === 'metric' ? `${heightCm} cm` : `${heightFeet}' ${heightInches}" (${heightCm} cm)`}
                  </span>
                </div>
                <div className="flex items-center space-x-3">
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => setHeightCm((prev) => Math.max(100, prev - 1))}
                    className="w-9 h-9 rounded-full bg-[#141414] border border-[#262626] text-white active:scale-95 font-bold flex items-center justify-center cursor-pointer"
                  >
                    -
                  </button>
                  <input
                    type="range"
                    min="120"
                    max="220"
                    value={heightCm}
                    onChange={(e) => setHeightCm(Number(e.target.value))}
                    className="flex-1 accent-white cursor-pointer h-2 bg-[#262626] rounded-lg"
                  />
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => setHeightCm((prev) => Math.min(230, prev + 1))}
                    className="w-9 h-9 rounded-full bg-[#141414] border border-[#262626] text-white active:scale-95 font-bold flex items-center justify-center cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Weight */}
              <div className="bg-[#1C1C1E] border border-[#262626] rounded-2xl p-3.5 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-[12px] font-bold text-[#A1A1AA] flex items-center space-x-1.5">
                    <Scale size={14} strokeWidth={1.75} className="text-white" />
                    <span>Weight</span>
                  </span>
                  <span className="text-[15px] font-dotted font-bold text-white">
                    {units === 'metric' ? `${weightKg} kg` : `${weightLbs} lbs (${weightKg} kg)`}
                  </span>
                </div>
                <div className="flex items-center space-x-3">
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => setWeightKg((prev) => Math.max(30, prev - 1))}
                    className="w-9 h-9 rounded-full bg-[#141414] border border-[#262626] text-white active:scale-95 font-bold flex items-center justify-center cursor-pointer"
                  >
                    -
                  </button>
                  <input
                    type="range"
                    min="35"
                    max="160"
                    value={weightKg}
                    onChange={(e) => setWeightKg(Number(e.target.value))}
                    className="flex-1 accent-white cursor-pointer h-2 bg-[#262626] rounded-lg"
                  />
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => setWeightKg((prev) => Math.min(200, prev + 1))}
                    className="w-9 h-9 rounded-full bg-[#141414] border border-[#262626] text-white active:scale-95 font-bold flex items-center justify-center cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Performance Level Progression Info */}
              <div className="bg-[#1C1C1E] border border-[#262626] rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center space-x-2">
                  <div className="w-7 h-7 rounded-full bg-[#141414] border border-[#262626] text-white flex items-center justify-center">
                    <Trophy size={13} strokeWidth={1.75} />
                  </div>
                  <span className="text-[12px] font-bold text-white">
                    Performance-Based Leveling
                  </span>
                </div>
                <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
                  Levels are calculated automatically based on your actual logged distance. Every 10 kilometers covered unlocks your next level:
                </p>
                <div className="grid grid-cols-3 gap-1.5 pt-0.5 text-center">
                  <div className="bg-[#141414] border border-[#262626] rounded-xl p-2">
                    <span className="text-[10px] font-bold text-white block">Level 1</span>
                    <span className="text-[10px] font-dotted text-[#A1A1AA] block">0 – 10 km</span>
                  </div>
                  <div className="bg-[#141414] border border-[#262626] rounded-xl p-2">
                    <span className="text-[10px] font-bold text-white block">Level 2</span>
                    <span className="text-[10px] font-dotted text-[#A1A1AA] block">10 – 20 km</span>
                  </div>
                  <div className="bg-[#141414] border border-[#262626] rounded-xl p-2">
                    <span className="text-[10px] font-bold text-white block">Level 3</span>
                    <span className="text-[10px] font-dotted text-[#A1A1AA] block">20 – 30 km</span>
                  </div>
                </div>
              </div>

              {/* Weekly Goal */}
              <div className="bg-[#1C1C1E] border border-[#262626] rounded-2xl p-3.5 space-y-3">
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-[12px] font-bold text-[#A1A1AA] flex items-center space-x-1.5">
                      <Target size={14} strokeWidth={1.75} className="text-white" />
                      <span>Weekly Distance Goal</span>
                    </span>
                    <span className="text-[14px] font-dotted font-bold text-white">{weeklyGoalKm} km/wk</span>
                  </div>
                  <div className="flex space-x-2">
                    {[10, 20, 35, 50, 75].map((km) => (
                      <button
                        key={km}
                        type="button"
                        data-haptic="selection"
                        onClick={() => setWeeklyGoalKm(km)}
                        className={`flex-1 py-1.5 rounded-full text-[11px] font-dotted font-bold transition-colors cursor-pointer border ${
                          weeklyGoalKm === km
                            ? 'bg-white text-[#0A0A0A] border-white'
                            : 'bg-[#141414] text-white border-[#262626] hover:border-[#3F3F46]'
                        }`}
                      >
                        {km}k
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[#262626] space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-[12px] font-bold text-[#A1A1AA]">Weekly Workout Days</span>
                    <span className="text-[14px] font-dotted font-bold text-white">{weeklyWorkoutsTarget} days/wk</span>
                  </div>
                  <div className="grid grid-cols-6 gap-1.5">
                    {[2, 3, 4, 5, 6, 7].map((days) => (
                      <button
                        key={days}
                        type="button"
                        data-haptic="selection"
                        onClick={() => setWeeklyWorkoutsTarget(days)}
                        className={`py-1.5 rounded-full text-[11px] font-dotted font-bold transition-colors cursor-pointer border ${
                          weeklyWorkoutsTarget === days
                            ? 'bg-white text-[#0A0A0A] border-white'
                            : 'bg-[#141414] text-white border-[#262626] hover:border-[#3F3F46]'
                        }`}
                      >
                        {days}d
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Workout Focus Categories */}
              <div className="bg-[#1C1C1E] border border-[#262626] rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-bold text-[#A1A1AA]">Workout Categories</span>
                  <span className="text-[11px] font-semibold text-white">{workoutCategories.length} selected</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {WORKOUT_GOAL_CATEGORIES.map((cat) => {
                    const isSelected = workoutCategories.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        data-haptic="selection"
                        onClick={() => toggleWorkoutCategory(cat.id)}
                        className={cn(
                          'px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer',
                          isSelected
                            ? 'bg-white text-[#0A0A0A] border-white'
                            : 'bg-[#141414] text-white border-[#262626] hover:border-[#3F3F46]'
                        )}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[12px] font-bold truncate">{cat.title}</span>
                          {isSelected && <Check size={12} strokeWidth={2.5} className="shrink-0" />}
                        </div>
                        <span
                          className={cn(
                            'text-[10px] block truncate mt-0.5',
                            isSelected ? 'text-[#52525B]' : 'text-[#71717A]'
                          )}
                        >
                          {cat.subtitle}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Gender & Fitness Level */}
              <div className="bg-[#1C1C1E] border border-[#262626] rounded-2xl p-3.5 space-y-3">
                <div className="space-y-1.5">
                  <span className="text-[12px] font-bold text-[#A1A1AA] block">Fitness Level</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['beginner', 'intermediate', 'advanced'] as FitnessExperience[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        data-haptic="selection"
                        onClick={() => setFitnessExperience(lvl)}
                        className={cn(
                          'py-1.5 rounded-full text-[11px] font-bold capitalize border transition-colors cursor-pointer',
                          fitnessExperience === lvl
                            ? 'bg-white text-[#0A0A0A] border-white'
                            : 'bg-[#141414] text-white border-[#262626] hover:border-[#3F3F46]'
                        )}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[#262626] space-y-1.5">
                  <span className="text-[12px] font-bold text-[#A1A1AA] block">Gender</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'male', label: 'Male' },
                      { id: 'female', label: 'Female' },
                      { id: 'prefer_not_to_say', label: 'Private' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-haptic="selection"
                        onClick={() => setGender(opt.id as Gender)}
                        className={cn(
                          'py-1.5 rounded-full text-[11px] font-bold border transition-colors cursor-pointer',
                          gender === opt.id
                            ? 'bg-white text-[#0A0A0A] border-white'
                            : 'bg-[#141414] text-white border-[#262626] hover:border-[#3F3F46]'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Actions Footer */}
        <div className="relative z-10 px-5 py-4 border-t border-[#262626] bg-[#0A0A0A] flex items-center justify-end space-x-3 shrink-0">
          <button
            type="button"
            data-haptic="light"
            disabled={isSaving}
            onClick={() => { stopCamera(); onClose(); }}
            className="px-4 py-2.5 rounded-full bg-[#1C1C1E] border border-[#262626] text-[13px] font-bold text-white hover:border-[#3F3F46] transition-colors disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            data-haptic="success"
            disabled={isSaving || !name.trim()}
            onClick={handleSave}
            className="px-6 py-2.5 rounded-full bg-white hover:bg-[#E5E5E5] active:scale-95 text-[#0A0A0A] text-[13px] font-bold transition-all flex items-center space-x-2 disabled:opacity-50 cursor-pointer"
          >
            {isSaving ? (
              <>
                <Loader2 size={16} strokeWidth={1.75} className="animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Check size={16} strokeWidth={2} />
                <span>Save Profile</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
