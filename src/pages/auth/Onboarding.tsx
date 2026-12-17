import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { auth, db } from '@/src/firebase/config';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { updateProfile } from 'firebase/auth';
import {
  User,
  Flame,
  ChevronRight,
  ChevronLeft,
  Check,
  Scale,
  Ruler,
  Calendar,
  Zap,
  ShieldCheck,
  Target,
  Dumbbell,
} from 'lucide-react';
import { Run8AppIcon } from '@/src/components/ui/Run8AppIcon';
import { CountryFlag } from '@/src/components/ui/CountryFlag';
import { CountryPickerModal } from '@/src/components/ui/CountryPickerModal';
import { detectUserCountry, CountryInfo } from '@/src/utils/countryUtils';
import {
  WORKOUT_GOAL_CATEGORIES,
  WORKOUT_GOAL_LABELS,
  type WorkoutGoalCategory,
  type FitnessExperience,
  type RunningLevel,
  type Gender,
  type MeasurementUnit,
} from '@/src/types/user';

interface OnboardingProps {
  onComplete: () => void;
}

export function Onboarding({ onComplete }: OnboardingProps) {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Step 0: Identity
  const [name, setName] = useState(auth.currentUser?.displayName || '');
  const [country, setCountry] = useState<string>(() => {
    try {
      return localStorage.getItem('rt_user_country') || detectUserCountry();
    } catch {
      return 'US';
    }
  });
  const [isCountryPickerOpen, setIsCountryPickerOpen] = useState(false);
  const [gender, setGender] = useState<Gender>('prefer_not_to_say');

  // Step 1: Physical metrics
  const [units, setUnits] = useState<MeasurementUnit>('metric');
  const [age, setAge] = useState<number>(25);
  const [heightCm, setHeightCm] = useState<number>(175);
  const [weightKg, setWeightKg] = useState<number>(70);

  // Step 2: Workout categories & weekly plan
  const [workoutCategories, setWorkoutCategories] = useState<WorkoutGoalCategory[]>([
    'stamina_building',
  ]);
  const [fitnessExperience, setFitnessExperience] = useState<FitnessExperience>('intermediate');
  const [weeklyWorkoutsTarget, setWeeklyWorkoutsTarget] = useState<number>(4);
  const [weeklyGoalKm, setWeeklyGoalKm] = useState<number>(25);

  // Load existing profile if any was partially saved
  useEffect(() => {
    if (!auth.currentUser) return;
    const fetchExisting = async () => {
      try {
        const snap = await getDoc(doc(db, 'users', auth.currentUser!.uid));
        if (snap.exists()) {
          const data = snap.data();
          if (data.name) setName(data.name);
          if (data.country) setCountry(data.country);
          if (data.gender) setGender(data.gender);
          if (data.age) setAge(Number(data.age));
          if (data.height) setHeightCm(Number(data.height));
          if (data.weight) setWeightKg(Number(data.weight));
          if (data.units) setUnits(data.units);
          if (Array.isArray(data.workoutCategories) && data.workoutCategories.length > 0) {
            setWorkoutCategories(data.workoutCategories as WorkoutGoalCategory[]);
          } else if (data.primaryGoal) {
            setWorkoutCategories([data.primaryGoal as WorkoutGoalCategory]);
          }
          if (
            data.fitnessExperience === 'beginner' ||
            data.fitnessExperience === 'intermediate' ||
            data.fitnessExperience === 'advanced'
          ) {
            setFitnessExperience(data.fitnessExperience);
          }
          if (typeof data.weeklyWorkoutsTarget === 'number' && data.weeklyWorkoutsTarget >= 1) {
            setWeeklyWorkoutsTarget(data.weeklyWorkoutsTarget);
          }
          if (data.weeklyGoalKm) setWeeklyGoalKm(Number(data.weeklyGoalKm));
        }
      } catch (e) {
        console.warn('Notice loading existing user data:', e);
      }
    };
    fetchExisting();
  }, []);

  const toggleWorkoutCategory = (categoryId: WorkoutGoalCategory) => {
    setErrorMsg(null);
    setWorkoutCategories((prev) => {
      const exists = prev.includes(categoryId);
      if (exists) {
        if (prev.length <= 1) return prev;
        return prev.filter((c) => c !== categoryId);
      }
      const next = [...prev, categoryId];
      // Suggest weekly targets from the newly selected primary focus when first switching
      const meta = WORKOUT_GOAL_CATEGORIES.find((c) => c.id === categoryId);
      if (meta && prev.length === 0) {
        setWeeklyWorkoutsTarget(meta.recommendedWeeklyWorkouts);
        setWeeklyGoalKm(meta.recommendedWeeklyKm);
      }
      return next;
    });
  };

  // Convert for display when using imperial units
  const heightFeet = Math.floor(heightCm / 30.48);
  const heightInches = Math.round((heightCm % 30.48) / 2.54);
  const weightLbs = Math.round(weightKg * 2.20462);

  // BMI Calculation for fitness insight
  const heightM = heightCm / 100;
  const bmi = heightM > 0 ? (weightKg / (heightM * heightM)).toFixed(1) : '22.0';

  const totalSteps = 4;

  const handleNext = () => {
    setErrorMsg(null);
    if (step === 0) {
      if (!name.trim()) {
        setErrorMsg('Please enter your athlete name');
        return;
      }
    } else if (step === 1) {
      if (!age || age < 10 || age > 100) {
        setErrorMsg('Please enter a valid age between 10 and 100');
        return;
      }
      if (!heightCm || heightCm < 80 || heightCm > 250) {
        setErrorMsg('Please enter a valid height between 80 and 250 cm');
        return;
      }
      if (!weightKg || weightKg < 25 || weightKg > 300) {
        setErrorMsg('Please enter a valid weight between 25 and 300 kg');
        return;
      }
    } else if (step === 2) {
      if (workoutCategories.length === 0) {
        setErrorMsg('Select at least one workout category to personalize your training');
        return;
      }
    }

    if (step < totalSteps - 1) {
      setDirection(1);
      setStep((s) => s + 1);
    } else {
      void finishOnboarding();
    }
  };

  const handleBack = () => {
    setErrorMsg(null);
    if (step > 0) {
      setDirection(-1);
      setStep((s) => s - 1);
    }
  };

  const handleSkip = async () => {
    const resolvedCategories: WorkoutGoalCategory[] =
      workoutCategories.length > 0 ? workoutCategories : ['stamina_building'];
    const primaryGoal = resolvedCategories[0];
    const runningLevel: RunningLevel = fitnessExperience;
    try {
      localStorage.setItem('rt_onboarding_completed', 'true');
      localStorage.setItem('rt_user_weekly_goal', String(weeklyGoalKm));
      localStorage.setItem('rt_user_weekly_workouts', String(weeklyWorkoutsTarget));
      localStorage.setItem('rt_user_workout_categories', JSON.stringify(resolvedCategories));
      if (auth.currentUser && auth.currentUser.email) {
        const uid = auth.currentUser.uid;
        await setDoc(
          doc(db, 'users', uid),
          {
            name: auth.currentUser.displayName || name.trim() || 'Athlete',
            email: auth.currentUser.email,
            authProvider: 'google.com',
            emailVerified: true,
            isGuest: false,
            isAnonymous: false,
            isSample: false,
            age: Number(age) || 25,
            height: Number(heightCm) || 175,
            weight: Number(weightKg) || 70,
            gender: gender || 'prefer_not_to_say',
            runningLevel,
            fitnessExperience,
            workoutCategories: resolvedCategories,
            primaryGoal,
            weeklyWorkoutsTarget: Number(weeklyWorkoutsTarget) || 4,
            weeklyGoalKm: Number(weeklyGoalKm) || 25,
            country: country || 'US',
            units: units || 'metric',
            photoUrl: auth.currentUser.photoURL || '',
            onboardingCompleted: true,
            updatedAt: Date.now(),
            createdAt: Date.now(),
          },
          { merge: true }
        );
      }
    } catch (e) {
      console.warn('Notice while saving skip state:', e);
    }
    onComplete();
    navigate('/home');
  };

  const finishOnboarding = async () => {
    if (!auth.currentUser || !auth.currentUser.email) return;
    setLoading(true);
    setErrorMsg(null);

    const uid = auth.currentUser.uid;
    const trimmedName = name.trim() || 'Athlete';
    const resolvedCategories: WorkoutGoalCategory[] =
      workoutCategories.length > 0 ? workoutCategories : ['stamina_building'];
    const primaryGoal = resolvedCategories[0];
    const runningLevel: RunningLevel = fitnessExperience;

    try {
      const userPayload = {
        name: trimmedName,
        email: auth.currentUser.email,
        authProvider: 'google.com',
        emailVerified: true,
        isGuest: false,
        isAnonymous: false,
        isSample: false,
        age: Number(age),
        gender: gender || 'prefer_not_to_say',
        height: Number(heightCm),
        weight: Number(weightKg),
        runningLevel,
        fitnessExperience,
        workoutCategories: resolvedCategories,
        primaryGoal,
        weeklyWorkoutsTarget: Number(weeklyWorkoutsTarget) || 4,
        weeklyGoalKm: Number(weeklyGoalKm) || 25,
        units: units || 'metric',
        country: country || 'US',
        photoUrl: auth.currentUser.photoURL || '',
        onboardingCompleted: true,
        updatedAt: Date.now(),
        createdAt: Date.now(),
      };

      await setDoc(doc(db, 'users', uid), userPayload, { merge: true });

      // Cache locally for instant UI availability
      try {
        localStorage.setItem('rt_onboarding_completed', 'true');
        localStorage.setItem('rt_user_display_name', trimmedName);
        localStorage.setItem('rt_user_country', country);
        localStorage.setItem('rt_user_age', String(age));
        localStorage.setItem('rt_user_height', String(heightCm));
        localStorage.setItem('rt_user_weight', String(weightKg));
        localStorage.setItem('rt_user_level', runningLevel);
        localStorage.setItem('rt_user_weekly_goal', String(weeklyGoalKm));
        localStorage.setItem('rt_user_weekly_workouts', String(weeklyWorkoutsTarget));
        localStorage.setItem('rt_user_workout_categories', JSON.stringify(resolvedCategories));
      } catch {
        // ignore storage restrictions
      }

      // Update auth profile display name
      try {
        if (auth.currentUser.displayName !== trimmedName) {
          await updateProfile(auth.currentUser, { displayName: trimmedName });
        }
      } catch {
        // ignore
      }

      window.dispatchEvent(
        new CustomEvent('run8_profile_updated', {
          detail: {
            name: trimmedName,
            country,
            photoUrl: auth.currentUser.photoURL || '',
            age,
            height: heightCm,
            weight: weightKg,
            gender,
            runningLevel,
            fitnessExperience,
            workoutCategories: resolvedCategories,
            primaryGoal,
            weeklyWorkoutsTarget,
            weeklyGoalKm,
          },
        })
      );

      onComplete();
      navigate('/home');
    } catch (e: any) {
      console.error('Error completing onboarding:', e);
      setErrorMsg(e.message || 'Failed to save athlete profile. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const stepVariants = {
    enter: (dir: number) => ({
      x: dir > 0 ? 250 : -250,
      opacity: 0,
    }),
    center: {
      x: 0,
      opacity: 1,
    },
    exit: (dir: number) => ({
      x: dir < 0 ? 250 : -250,
      opacity: 0,
    }),
  };

  const selectedGoalTitles = workoutCategories.map((id) => WORKOUT_GOAL_LABELS[id]);

  return (
    <div className="relative flex flex-col w-full min-h-app-viewport bg-[#0A0A0A] text-white overflow-x-clip select-none pb-safe">
      {/* Top Header & Step Progress Bar */}
      <div className="relative z-10 px-4 sm:px-5 pt-[calc(1rem+var(--safe-top))] pb-3 shrink-0 flex items-center justify-between bg-[#0A0A0A] border-b border-[#262626]">
        <div className="flex items-center space-x-2.5">
          <Run8AppIcon size={32} rounded={true} className="border border-[#262626]" />
          <div>
            <span className="text-[15px] font-bold tracking-tight text-white block leading-none">
              Athlete Setup
            </span>
            <span className="text-[10px] text-[#A1A1AA] font-semibold uppercase tracking-wider block mt-0.5">
              Step {step + 1} of {totalSteps}
            </span>
          </div>
        </div>

        {/* Step Indicator & Skip Button */}
        <div className="flex items-center space-x-2.5">
          <div className="flex items-center space-x-1.5">
            {Array.from({ length: totalSteps }).map((_, i) => (
              <div
                key={i}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  i === step ? 'w-7 bg-white' : i < step ? 'w-2 bg-[#A1A1AA]' : 'w-2 bg-[#262626]'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            data-haptic="light"
            onClick={handleSkip}
            className="text-[12px] font-semibold bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white px-3 py-1 rounded-full transition-colors cursor-pointer"
          >
            Skip
          </button>
        </div>
      </div>

      {/* Main Slide Carousel Area */}
      <div className="flex-1 relative z-10 flex items-center justify-center overflow-y-auto px-4 py-6">
        <div className="w-full max-w-md my-auto">
          <AnimatePresence initial={false} custom={direction} mode="wait">
            <motion.div
              key={step}
              custom={direction}
              variants={stepVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="w-full"
            >
              {/* STEP 0: ATHLETE IDENTITY & NAME */}
              {step === 0 && (
                <div className="space-y-6">
                  <div className="text-center space-y-2">
                    <div className="inline-flex w-14 h-14 rounded-full bg-[#1C1C1E] border border-[#262626] items-center justify-center text-white mb-1">
                      <User size={24} strokeWidth={1.5} />
                    </div>
                    <h2 className="text-[22px] font-bold tracking-tight text-white">
                      Welcome to AmazeTrack
                    </h2>
                    <p className="text-[13px] text-[#A1A1AA] max-w-xs mx-auto leading-relaxed">
                      Tell us about yourself and your training goals so we can tailor your profile, workouts, and weekly targets.
                    </p>
                  </div>

                  {/* Profile Photo & Name Card */}
                  <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-4">
                    <div className="flex items-center space-x-4">
                      <div className="w-16 h-16 rounded-full bg-[#1C1C1E] border-2 border-[#3F3F46] flex items-center justify-center overflow-hidden shrink-0">
                        {auth.currentUser?.photoURL ? (
                          <img
                            src={auth.currentUser.photoURL}
                            alt="User"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User size={26} strokeWidth={1.5} className="text-[#A1A1AA]" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <label className="text-[11px] font-bold text-[#A1A1AA] uppercase tracking-wider block mb-1">
                          Athlete Display Name
                        </label>
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="e.g. Alex Runner"
                          maxLength={40}
                          className="w-full bg-[#1C1C1E] border border-[#262626] rounded-xl px-3.5 py-2.5 text-white placeholder:text-[#71717A] text-[15px] font-semibold focus:outline-none focus:border-white transition-colors"
                        />
                      </div>
                    </div>

                    {/* Country Selector Button */}
                    <div className="pt-2.5 border-t border-[#262626] flex items-center justify-between">
                      <span className="text-[12px] font-medium text-[#A1A1AA]">Country / Region</span>
                      <button
                        type="button"
                        data-haptic="light"
                        onClick={() => setIsCountryPickerOpen(true)}
                        className="px-3 py-1.5 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white flex items-center space-x-2 text-[12px] font-semibold cursor-pointer active:scale-95 transition-all"
                      >
                        <CountryFlag countryCode={country} size="sm" showCode />
                        <ChevronRight size={14} strokeWidth={1.75} className="text-[#71717A]" />
                      </button>
                    </div>
                  </div>

                  {/* Gender Option */}
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-[#A1A1AA] uppercase tracking-wider block px-1">
                      Gender (for metabolic calorie formulas)
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {[
                        { id: 'male', label: 'Male' },
                        { id: 'female', label: 'Female' },
                        { id: 'non_binary', label: 'Non-Binary' },
                        { id: 'prefer_not_to_say', label: 'Prefer Not to Say' },
                      ].map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          data-haptic="selection"
                          onClick={() => setGender(item.id as Gender)}
                          className={`py-2.5 px-3 rounded-xl text-[12px] font-bold transition-colors cursor-pointer text-center border ${
                            gender === item.id
                              ? 'bg-white text-[#0A0A0A] border-white'
                              : 'bg-[#141414] text-white border-[#262626] hover:border-[#3F3F46]'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 1: PHYSICAL METRICS (AGE, HEIGHT, WEIGHT) */}
              {step === 1 && (
                <div className="space-y-4">
                  <div className="text-center space-y-1">
                    <div className="inline-flex w-14 h-14 rounded-full bg-[#1C1C1E] border border-[#262626] items-center justify-center text-white mb-1">
                      <Scale size={24} strokeWidth={1.5} />
                    </div>
                    <h2 className="text-[22px] font-bold tracking-tight text-white">
                      Your Body Details
                    </h2>
                    <p className="text-[12px] text-[#A1A1AA] max-w-xs mx-auto">
                      Enter your age, height, and weight for accurate calorie burn and training metrics.
                    </p>
                  </div>

                  {/* Unit Preference Toggle */}
                  <div className="flex justify-center">
                    <div className="bg-[#141414] border border-[#262626] rounded-xl p-1 flex space-x-1">
                      <button
                        type="button"
                        data-haptic="selection"
                        onClick={() => setUnits('metric')}
                        className={`px-3.5 py-1.5 rounded-lg text-[12px] font-bold transition-colors cursor-pointer ${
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
                        className={`px-3.5 py-1.5 rounded-lg text-[12px] font-bold transition-colors cursor-pointer ${
                          units === 'imperial'
                            ? 'bg-white text-[#0A0A0A]'
                            : 'text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        Imperial (ft/in, lbs)
                      </button>
                    </div>
                  </div>

                  {/* AGE INPUT */}
                  <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-bold text-[#A1A1AA] flex items-center space-x-1.5">
                        <Calendar size={15} strokeWidth={1.75} className="text-white" />
                        <span>Age</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={10}
                          max={100}
                          value={age}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v)) setAge(Math.max(10, Math.min(100, v)));
                          }}
                          aria-label="Age in years"
                          className="w-16 bg-[#1C1C1E] border border-[#262626] focus:border-white rounded-lg px-2 py-1 text-right text-[15px] font-dotted font-bold text-white outline-none"
                        />
                        <span className="text-[12px] text-[#A1A1AA]">yrs</span>
                      </div>
                    </div>
                    <div className="flex items-center space-x-3">
                      <button
                        type="button"
                        data-haptic="selection"
                        onClick={() => setAge((prev) => Math.max(10, prev - 1))}
                        className="w-10 h-10 rounded-full bg-[#1C1C1E] border border-[#262626] text-white active:scale-95 font-bold text-lg flex items-center justify-center shrink-0 cursor-pointer"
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
                        className="w-10 h-10 rounded-full bg-[#1C1C1E] border border-[#262626] text-white active:scale-95 font-bold text-lg flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* HEIGHT INPUT */}
                  <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-bold text-[#A1A1AA] flex items-center space-x-1.5">
                        <Ruler size={15} strokeWidth={1.75} className="text-white" />
                        <span>Height</span>
                      </span>
                      {units === 'metric' ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={80}
                            max={250}
                            value={heightCm}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (Number.isFinite(v)) setHeightCm(Math.max(80, Math.min(250, v)));
                            }}
                            aria-label="Height in centimeters"
                            className="w-16 bg-[#1C1C1E] border border-[#262626] focus:border-white rounded-lg px-2 py-1 text-right text-[15px] font-dotted font-bold text-white outline-none"
                          />
                          <span className="text-[12px] text-[#A1A1AA]">cm</span>
                        </div>
                      ) : (
                        <span className="text-[15px] font-dotted font-bold text-white">
                          {heightFeet}&apos; {heightInches}&quot;{' '}
                          <span className="text-[12px] font-sans font-normal text-[#A1A1AA]">
                            ({heightCm} cm)
                          </span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center space-x-3">
                      <button
                        type="button"
                        data-haptic="selection"
                        onClick={() => setHeightCm((prev) => Math.max(100, prev - 1))}
                        className="w-10 h-10 rounded-full bg-[#1C1C1E] border border-[#262626] text-white active:scale-95 font-bold text-lg flex items-center justify-center shrink-0 cursor-pointer"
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
                        className="w-10 h-10 rounded-full bg-[#1C1C1E] border border-[#262626] text-white active:scale-95 font-bold text-lg flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* WEIGHT INPUT */}
                  <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-bold text-[#A1A1AA] flex items-center space-x-1.5">
                        <Scale size={15} strokeWidth={1.75} className="text-white" />
                        <span>Weight</span>
                      </span>
                      {units === 'metric' ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={25}
                            max={300}
                            value={weightKg}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (Number.isFinite(v)) setWeightKg(Math.max(25, Math.min(300, v)));
                            }}
                            aria-label="Weight in kilograms"
                            className="w-16 bg-[#1C1C1E] border border-[#262626] focus:border-white rounded-lg px-2 py-1 text-right text-[15px] font-dotted font-bold text-white outline-none"
                          />
                          <span className="text-[12px] text-[#A1A1AA]">kg</span>
                        </div>
                      ) : (
                        <span className="text-[15px] font-dotted font-bold text-white">
                          {weightLbs}{' '}
                          <span className="text-[12px] font-sans font-normal text-[#A1A1AA]">
                            lbs ({weightKg} kg)
                          </span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center space-x-3">
                      <button
                        type="button"
                        data-haptic="selection"
                        onClick={() => setWeightKg((prev) => Math.max(30, prev - 1))}
                        className="w-10 h-10 rounded-full bg-[#1C1C1E] border border-[#262626] text-white active:scale-95 font-bold text-lg flex items-center justify-center shrink-0 cursor-pointer"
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
                        className="w-10 h-10 rounded-full bg-[#1C1C1E] border border-[#262626] text-white active:scale-95 font-bold text-lg flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Quick Insight */}
                  <div className="p-3 rounded-xl bg-[#141414] border border-[#262626] flex items-center justify-between text-[11px] text-[#A1A1AA]">
                    <span>
                      Estimated BMI: <strong className="font-dotted text-white">{bmi}</strong>
                    </span>
                    <span className="text-white font-semibold">Calibrated for AmazeTrack</span>
                  </div>
                </div>
              )}

              {/* STEP 2: WORKOUT CATEGORIES & WEEKLY TARGETS */}
              {step === 2 && (
                <div className="space-y-4">
                  <div className="text-center space-y-1">
                    <div className="inline-flex w-14 h-14 rounded-full bg-[#1C1C1E] border border-[#262626] items-center justify-center text-white mb-1">
                      <Dumbbell size={24} strokeWidth={1.5} />
                    </div>
                    <h2 className="text-[22px] font-bold tracking-tight text-white">
                      Workout Goals &amp; Weekly Plan
                    </h2>
                    <p className="text-[12px] text-[#A1A1AA] max-w-xs mx-auto">
                      Choose one or more training categories and set your weekly workout schedule.
                    </p>
                  </div>

                  {/* Workout Categories Multi-Select */}
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-[#A1A1AA] uppercase tracking-wider block px-1">
                      Workout Categories (select all that fit)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {WORKOUT_GOAL_CATEGORIES.map((cat) => {
                        const isSelected = workoutCategories.includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            data-haptic="selection"
                            onClick={() => toggleWorkoutCategory(cat.id)}
                            className={`p-3 rounded-2xl text-left border transition-all cursor-pointer flex flex-col justify-between min-h-[76px] ${
                              isSelected
                                ? 'bg-white text-[#0A0A0A] border-white'
                                : 'bg-[#141414] text-white border-[#262626] hover:border-[#3F3F46]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[13px] font-bold leading-tight">{cat.title}</span>
                              {isSelected && <Check size={14} strokeWidth={2.5} className="shrink-0" />}
                            </div>
                            <span
                              className={`text-[11px] leading-snug mt-1 ${
                                isSelected ? 'text-[#52525B]' : 'text-[#71717A]'
                              }`}
                            >
                              {cat.subtitle}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Fitness Experience Level */}
                  <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-2.5">
                    <span className="text-[12px] font-bold text-[#A1A1AA] flex items-center space-x-1.5">
                      <Flame size={14} strokeWidth={1.75} className="text-white" />
                      <span>Current Fitness Level</span>
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'beginner', label: 'Beginner' },
                          { id: 'intermediate', label: 'Intermediate' },
                          { id: 'advanced', label: 'Advanced' },
                        ] as const
                      ).map((lvl) => (
                        <button
                          key={lvl.id}
                          type="button"
                          data-haptic="selection"
                          onClick={() => setFitnessExperience(lvl.id)}
                          className={`py-2 px-2 rounded-xl text-[12px] font-bold transition-colors cursor-pointer border ${
                            fitnessExperience === lvl.id
                              ? 'bg-white text-[#0A0A0A] border-white'
                              : 'bg-[#1C1C1E] text-white border-[#262626] hover:border-[#3F3F46]'
                          }`}
                        >
                          {lvl.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Weekly Workout Frequency */}
                  <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-bold text-[#A1A1AA] flex items-center space-x-1.5">
                        <Calendar size={14} strokeWidth={1.75} className="text-white" />
                        <span>Weekly Workout Days</span>
                      </span>
                      <span className="text-[14px] font-dotted font-bold text-white">
                        {weeklyWorkoutsTarget} {weeklyWorkoutsTarget === 1 ? 'day' : 'days'} / wk
                      </span>
                    </div>
                    <div className="grid grid-cols-6 gap-1.5">
                      {[2, 3, 4, 5, 6, 7].map((days) => (
                        <button
                          key={days}
                          type="button"
                          data-haptic="selection"
                          onClick={() => setWeeklyWorkoutsTarget(days)}
                          className={`py-2 rounded-xl text-[12px] font-dotted font-bold transition-colors cursor-pointer border ${
                            weeklyWorkoutsTarget === days
                              ? 'bg-white text-[#0A0A0A] border-white'
                              : 'bg-[#1C1C1E] text-white border-[#262626] hover:border-[#3F3F46]'
                          }`}
                        >
                          {days}d
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Weekly Distance Goal */}
                  <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-bold text-[#A1A1AA] flex items-center space-x-1.5">
                        <Target size={14} strokeWidth={1.75} className="text-white" />
                        <span>Weekly Distance Target</span>
                      </span>
                      <span className="text-[14px] font-dotted font-bold text-white">
                        {weeklyGoalKm} km / week
                      </span>
                    </div>
                    <div className="flex space-x-2">
                      {[10, 20, 35, 50, 75].map((km) => (
                        <button
                          key={km}
                          type="button"
                          data-haptic="selection"
                          onClick={() => setWeeklyGoalKm(km)}
                          className={`flex-1 py-2 rounded-xl text-[11.5px] font-dotted font-bold transition-colors cursor-pointer border ${
                            weeklyGoalKm === km
                              ? 'bg-white text-[#0A0A0A] border-white'
                              : 'bg-[#1C1C1E] text-white border-[#262626] hover:border-[#3F3F46]'
                          }`}
                        >
                          {km}k
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3: SUMMARY & CONFIRMATION */}
              {step === 3 && (
                <div className="space-y-5">
                  <div className="text-center space-y-1">
                    <div className="inline-flex w-14 h-14 rounded-full bg-white items-center justify-center text-[#0A0A0A] mb-1">
                      <Check size={24} strokeWidth={2.25} />
                    </div>
                    <h2 className="text-[22px] font-bold tracking-tight text-white">
                      Profile Configured
                    </h2>
                    <p className="text-[12px] text-[#A1A1AA] max-w-xs mx-auto">
                      Review your athlete details and weekly training goals before entering AmazeTrack.
                    </p>
                  </div>

                  {/* Athlete Card Preview */}
                  <div className="bg-[#141414] border border-[#262626] rounded-2xl p-5 space-y-4">
                    <div className="relative z-10 flex items-center space-x-3.5">
                      <div className="w-14 h-14 rounded-full bg-[#1C1C1E] border-2 border-[#3F3F46] flex items-center justify-center overflow-hidden shrink-0">
                        {auth.currentUser?.photoURL ? (
                          <img
                            src={auth.currentUser.photoURL}
                            alt="User"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User size={22} strokeWidth={1.5} className="text-[#A1A1AA]" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center space-x-2">
                          <span className="text-[16px] font-bold text-white truncate">{name}</span>
                          <CountryFlag countryCode={country} size="sm" />
                        </div>
                        <span className="inline-block mt-0.5 text-[11px] font-medium text-[#A1A1AA] capitalize">
                          {fitnessExperience} · {weeklyWorkoutsTarget} workouts/wk
                        </span>
                      </div>
                    </div>

                    {/* Stats Matrix Grid */}
                    <div className="relative z-10 grid grid-cols-3 gap-2 pt-3 border-t border-[#262626] text-center">
                      <div className="bg-[#1C1C1E] border border-[#262626] rounded-xl p-2">
                        <span className="text-[10px] text-[#71717A] block uppercase font-semibold">Age</span>
                        <span className="text-[13px] font-dotted font-bold text-white">{age} yrs</span>
                      </div>
                      <div className="bg-[#1C1C1E] border border-[#262626] rounded-xl p-2">
                        <span className="text-[10px] text-[#71717A] block uppercase font-semibold">Height</span>
                        <span className="text-[13px] font-dotted font-bold text-white">{heightCm} cm</span>
                      </div>
                      <div className="bg-[#1C1C1E] border border-[#262626] rounded-xl p-2">
                        <span className="text-[10px] text-[#71717A] block uppercase font-semibold">Weight</span>
                        <span className="text-[13px] font-dotted font-bold text-white">{weightKg} kg</span>
                      </div>
                    </div>

                    <div className="relative z-10 bg-[#1C1C1E] border border-[#262626] rounded-xl p-3 space-y-2 text-[12px]">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#A1A1AA] flex items-center gap-1.5">
                          <Dumbbell size={14} strokeWidth={1.75} className="text-white" />
                          <span>Workout Focus</span>
                        </span>
                        <span className="text-white font-semibold text-right truncate max-w-[200px]">
                          {selectedGoalTitles.join(' · ')}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-[#262626]">
                        <span className="font-semibold text-[#A1A1AA] flex items-center gap-1.5">
                          <Zap size={14} strokeWidth={1.75} className="text-white" />
                          <span>Weekly Targets</span>
                        </span>
                        <span className="font-dotted font-bold text-white">
                          {weeklyWorkoutsTarget}d · {weeklyGoalKm} km/wk
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 text-[11px] text-[#A1A1AA] bg-[#141414] border border-[#262626] p-3 rounded-xl">
                    <ShieldCheck size={16} strokeWidth={1.75} className="text-white shrink-0" />
                    <span>
                      Your details are stored securely and can be updated anytime in your Profile.
                    </span>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* Error Message */}
      {errorMsg && (
        <div className="relative z-10 px-5 py-2 bg-[#1C1C1E] border-t border-[#3F3F46] text-white text-[12px] font-bold text-center">
          {errorMsg}
        </div>
      )}

      {/* Bottom Navigation CTA Bar */}
      <div className="relative z-10 p-5 pb-safe shrink-0 bg-[#0A0A0A] border-t border-[#262626] flex items-center space-x-3">
        {step > 0 && (
          <button
            type="button"
            data-haptic="light"
            onClick={handleBack}
            disabled={loading}
            className="h-12 px-4 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white active:scale-95 font-bold text-[13px] flex items-center justify-center space-x-1 transition-all cursor-pointer shrink-0"
          >
            <ChevronLeft size={16} strokeWidth={1.75} />
            <span>Back</span>
          </button>
        )}

        <button
          type="button"
          data-haptic="medium"
          onClick={handleNext}
          disabled={loading}
          className="flex-1 h-12 rounded-full bg-white hover:bg-[#E5E5E5] active:scale-95 text-[#0A0A0A] font-bold text-[14px] flex items-center justify-center space-x-2 transition-all cursor-pointer"
        >
          {loading ? (
            <div className="w-5 h-5 border-2 border-[#0A0A0A]/30 border-t-[#0A0A0A] rounded-full animate-spin" />
          ) : (
            <>
              <span>{step === totalSteps - 1 ? 'Complete Setup & Enter AmazeTrack' : 'Continue'}</span>
              <ChevronRight size={16} strokeWidth={2} />
            </>
          )}
        </button>
      </div>

      {/* Country Picker Modal */}
      {isCountryPickerOpen && (
        <CountryPickerModal
          isOpen={isCountryPickerOpen}
          currentCountry={country}
          onClose={() => setIsCountryPickerOpen(false)}
          onSelect={(selected: CountryInfo) => {
            setCountry(selected.code);
            setIsCountryPickerOpen(false);
          }}
        />
      )}
    </div>
  );
}
