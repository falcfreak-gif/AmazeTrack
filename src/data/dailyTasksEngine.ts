import { getDailyCoachQuote, getDayOfYear } from './dailyQuotes.ts';

export type TaskVibeId = 'balanced' | 'speed' | 'endurance' | 'recovery';

export interface GeneratedTaskItem {
  id: string;
  title: string;
  description: string;
  category: 'run' | 'warmup' | 'strength' | 'recovery';
  targetDistanceKm: number;
  targetMinutes: number;
  xp: number;
  intensity: 'Easy' | 'Moderate' | 'Tempo' | 'Interval' | 'Active Recovery';
  tips: string;
}

export interface GeneratedDailyPlan {
  theme: string;
  subtitle: string;
  quote: string;
  focusTag: string;
  dayCycleLabel: string;
  dateKey: string;
  variantIndex: number;
  tasks: GeneratedTaskItem[];
}

interface DayMicrocycle {
  weekdayName: string;
  cycleLabel: string;
  recommendedVibe: TaskVibeId;
  promptHint: string;
}

const WEEKDAY_CYCLES: Record<number, DayMicrocycle> = {
  0: {
    weekdayName: 'Sunday',
    cycleLabel: 'Sunday Reset & Restore',
    recommendedVibe: 'recovery',
    promptHint: 'low-stress aerobic flush, deep mobility, and gentle restorative breathing for weekly recovery'
  },
  1: {
    weekdayName: 'Monday',
    cycleLabel: 'Monday Momentum Kickoff',
    recommendedVibe: 'balanced',
    promptHint: 'fresh week ignition with smooth cadence calibration, posture drills, and rhythmic base running'
  },
  2: {
    weekdayName: 'Tuesday',
    cycleLabel: 'Tuesday Speed & Strides',
    recommendedVibe: 'speed',
    promptHint: 'sharp neuromuscular speed surges, hill bursts, or short fast intervals with crisp form'
  },
  3: {
    weekdayName: 'Wednesday',
    cycleLabel: 'Wednesday Midweek Engine',
    recommendedVibe: 'endurance',
    promptHint: 'steady midweek aerobic volume builder focusing on breathing control and even pacing'
  },
  4: {
    weekdayName: 'Thursday',
    cycleLabel: 'Thursday Tempo & Threshold',
    recommendedVibe: 'speed',
    promptHint: 'controlled threshold tempo blocks, negative splits, or progressive pace finishes'
  },
  5: {
    weekdayName: 'Friday',
    cycleLabel: 'Friday Flow & Mobility',
    recommendedVibe: 'balanced',
    promptHint: 'relaxed shakeout miles paired with hip mobility and stride freshness ahead of the weekend'
  },
  6: {
    weekdayName: 'Saturday',
    cycleLabel: 'Saturday Long Explorer',
    recommendedVibe: 'endurance',
    promptHint: 'weekend distance exploration, scenic sustained mileage, and post-run glycogen fueling'
  }
};

interface RunTemplate {
  title: string;
  description: string;
  baseKm: number;
  baseMin: number;
  xp: number;
  intensity: GeneratedTaskItem['intensity'];
  tips: string;
  theme: string;
  subtitle: string;
}

interface SupportTaskTemplate {
  title: string;
  description: string;
  targetMinutes: number;
  xp: number;
  intensity: GeneratedTaskItem['intensity'];
  tips: string;
}

const RUN_POOLS: Record<TaskVibeId, RunTemplate[]> = {
  balanced: [
    {
      title: 'Cadence Lock Base Run',
      description: 'Run continuously at a conversational effort while holding a crisp 168–176 steps/min cadence throughout.',
      baseKm: 4.0,
      baseMin: 25,
      xp: 135,
      intensity: 'Moderate',
      tips: 'Keep foot strikes light and directly beneath your hips to reduce braking forces.',
      theme: 'Cadence Calibration & Base Flow',
      subtitle: 'Smooth rhythmic turnover to sharpen everyday running economy'
    },
    {
      title: 'Negative Split Progression',
      description: 'Start the first half deliberately relaxed, then gently quicken your pace every kilometer until the final 500m feels strong.',
      baseKm: 4.5,
      baseMin: 27,
      xp: 145,
      intensity: 'Tempo',
      tips: 'Patience in the opening 1.5 km unlocks a stronger, cleaner finish.',
      theme: 'Negative Split Mastery',
      subtitle: 'Finish faster than you start to build race-day pacing discipline'
    },
    {
      title: 'Easy Aerobic + 4 Stride Finishers',
      description: 'Complete steady Zone 2 mileage, then finish with 4 x 20-second smooth accelerations with 45s walk recovery.',
      baseKm: 4.0,
      baseMin: 26,
      xp: 140,
      intensity: 'Moderate',
      tips: 'Strides should feel fast and springy—about 85% effort, never an all-out strained sprint.',
      theme: 'Base Miles & Neuromuscular Pop',
      subtitle: 'Pair calm aerobic volume with crisp form-sharpening strides'
    },
    {
      title: 'Out-and-Back Pace Check',
      description: 'Run half the target distance outward at steady effort, turn around, and aim to cover the return leg 15–30 seconds quicker.',
      baseKm: 5.0,
      baseMin: 30,
      xp: 150,
      intensity: 'Moderate',
      tips: 'Drop your shoulders and relax your jaw as you turn for home.',
      theme: 'Out-and-Back Rhythm Control',
      subtitle: 'Dial in internal effort sensing without constantly staring at your watch'
    },
    {
      title: 'Nasal-Breathing Aerobic Cruise',
      description: 'Run at an easy, controlled rhythm where you can take full, relaxed breaths every 3–4 steps without gasping.',
      baseKm: 3.5,
      baseMin: 23,
      xp: 125,
      intensity: 'Easy',
      tips: 'Controlled breathing trains oxygen efficiency and keeps cortisol low.',
      theme: 'Breath-Led Aerobic Efficiency',
      subtitle: 'Build a quieter heart rate and deeper oxygen utilization'
    },
    {
      title: 'Rolling Terrain Rhythm Run',
      description: 'Pick a route with gentle inclines; shorten your stride up rises and let gravity carry smooth momentum down the far side.',
      baseKm: 4.5,
      baseMin: 28,
      xp: 150,
      intensity: 'Moderate',
      tips: 'Drive your elbows backward on climbs instead of leaning forward from the waist.',
      theme: 'Rolling Stride Adaptability',
      subtitle: 'Stay fluid and composed across subtle elevation changes'
    },
    {
      title: '3-Gear Cruise Run',
      description: 'Split your run into 3 equal blocks: Gear 1 easy warm-up, Gear 2 steady aerobic rhythm, and Gear 3 brisk controlled tempo.',
      baseKm: 5.0,
      baseMin: 30,
      xp: 155,
      intensity: 'Tempo',
      tips: 'Make each gear shift smooth rather than spiking your effort all at once.',
      theme: 'Three-Gear Pace Shifting',
      subtitle: 'Practice changing gears smoothly on command'
    },
    {
      title: 'Posture & Midfoot Form Run',
      description: 'Focus on tall spine alignment, high hips, and quiet footsteps across steady aerobic kilometers.',
      baseKm: 4.0,
      baseMin: 25,
      xp: 135,
      intensity: 'Moderate',
      tips: 'Imagine a string gently lifting the crown of your head upward.',
      theme: 'Tall Posture & Quiet Form',
      subtitle: 'Refine running biomechanics while banking clean base mileage'
    }
  ],
  speed: [
    {
      title: '1-Min On / 1-Min Off Surge Intervals',
      description: 'Warm up 1 km easy, run 6 x [1 min brisk surge / 1 min easy jog recovery], then cool down 1 km relaxed.',
      baseKm: 4.5,
      baseMin: 26,
      xp: 165,
      intensity: 'Interval',
      tips: 'Keep the final two surges just as snappy as the first two—avoid blowing up early.',
      theme: 'Speed Surges & Cadence Ignition',
      subtitle: 'Crisp turnover intervals to boost VO2 max and leg speed'
    },
    {
      title: 'Pyramid Fartlek Ladder',
      description: 'After 1 km warm-up, run fast surges of 1 min, 2 min, 3 min, 2 min, 1 min with equal easy jog recoveries between each.',
      baseKm: 5.0,
      baseMin: 29,
      xp: 175,
      intensity: 'Interval',
      tips: 'Treat the 3-minute peak as controlled threshold effort, then unleash speed on the way back down.',
      theme: 'Pyramid Fartlek Play',
      subtitle: 'Unstructured speed play that builds mental grit and gear changes'
    },
    {
      title: 'Short Hill Power Repeats',
      description: 'Jog 1.5 km to a moderate incline, perform 6 x 30-second strong uphill drives with walk-down recovery, then cool down 1 km.',
      baseKm: 4.0,
      baseMin: 26,
      xp: 170,
      intensity: 'Interval',
      tips: 'High knees, quick ground contact, and eyes fixed 10 meters ahead—not at your shoes.',
      theme: 'Hill Torque & Power Stride',
      subtitle: 'Build explosive glute and calf strength with low-impact incline surges'
    },
    {
      title: 'Cruise Tempo Blocks (2 x 8 Min)',
      description: 'Warm up 1 km easy, run 2 x 8 minutes at comfortably hard threshold pace with 2 minutes easy jog between, then cool down.',
      baseKm: 5.5,
      baseMin: 31,
      xp: 175,
      intensity: 'Tempo',
      tips: 'Threshold pace feels like you could speak 3–4 words at a time, not full sentences.',
      theme: 'Lactate Threshold Builder',
      subtitle: 'Raise your sustainable race pace with controlled tempo intervals'
    },
    {
      title: '400m Rhythm Repeats',
      description: 'Warm up 1 km, run 6 x 400m brisk efforts with 200m easy recovery jogs, then close with 1 km easy cool-down.',
      baseKm: 5.0,
      baseMin: 28,
      xp: 170,
      intensity: 'Interval',
      tips: 'Focus on smooth arm swing and fast, springy midfoot turnover.',
      theme: 'Track Rhythm & Fast Feet',
      subtitle: 'Sharpen anaerobic capacity and economical top-end speed'
    },
    {
      title: 'Fast-Finish Cutdown Run',
      description: 'Run the opening 3 km smoothly at easy pace, then drop your pace decisively for the final 1.5 km strong push.',
      baseKm: 4.5,
      baseMin: 26,
      xp: 160,
      intensity: 'Tempo',
      tips: 'Teach your legs to accelerate cleanly even when light fatigue sets in.',
      theme: 'Fast-Finish Kick Training',
      subtitle: 'Simulate closing strong in the final kilometers of a race'
    },
    {
      title: '30/30 Micro-Burst Turnover',
      description: 'Warm up 1 km, perform 10 x [30s fast cadence burst / 30s float jog], then finish with 1 km easy cool-down.',
      baseKm: 4.0,
      baseMin: 24,
      xp: 165,
      intensity: 'Interval',
      tips: 'Stay loose in the face and hands—tension slows down leg turnover.',
      theme: 'Neuromuscular Micro-Bursts',
      subtitle: 'Rapid-fire cadence work for snappier ground contact'
    },
    {
      title: 'Alternating Tempo / Float Kilometers',
      description: 'After 1 km warm-up, alternate 1 km brisk tempo with 500m steady float recovery twice, then cool down easy.',
      baseKm: 5.0,
      baseMin: 29,
      xp: 170,
      intensity: 'Tempo',
      tips: 'Keep your float segments active rather than dropping to a dead stop.',
      theme: 'Tempo-Float Stamina',
      subtitle: 'Train your body to clear lactate while staying in motion'
    }
  ],
  endurance: [
    {
      title: 'Zone 2 Aerobic Engine Builder',
      description: 'Settle into a continuous, unhurried Zone 2 pace where you can comfortably hold a full conversation from start to finish.',
      baseKm: 6.5,
      baseMin: 40,
      xp: 180,
      intensity: 'Moderate',
      tips: 'Keep the opening 2 km noticeably restrained so your heart rate stays steady late.',
      theme: 'Aerobic Engine & Stamina',
      subtitle: 'Build mitochondrial density and deep cardiovascular endurance'
    },
    {
      title: 'Scenic Route Explorer Run',
      description: 'Pick a fresh neighborhood loop or scenic park trail and cover steady aerobic kilometers at an enjoyable rhythm.',
      baseKm: 7.0,
      baseMin: 44,
      xp: 185,
      intensity: 'Moderate',
      tips: 'New scenery reduces perceived effort and makes longer miles fly by.',
      theme: 'Long Loop Exploration',
      subtitle: 'Expand your distance horizon on fresh streets or trails'
    },
    {
      title: 'Steady State Time-on-Feet',
      description: 'Forget pace targets today—focus purely on smooth, unbroken motion for the full target duration at relaxed effort.',
      baseKm: 6.0,
      baseMin: 38,
      xp: 175,
      intensity: 'Moderate',
      tips: 'Consistent time on feet strengthens tendons and muscular durability.',
      theme: 'Time-on-Feet Durability',
      subtitle: 'Strengthen musculoskeletal resilience with steady rhythmic mileage'
    },
    {
      title: 'Endurance Run + Strong Final Kilometer',
      description: 'Cruise comfortably through the first 80% of your distance, then lock into brisk tempo effort for the closing kilometer.',
      baseKm: 6.5,
      baseMin: 40,
      xp: 185,
      intensity: 'Tempo',
      tips: 'Recruit fresh fast-twitch fibers at the end without breaking posture.',
      theme: 'Late-Run Stamina Surge',
      subtitle: 'Practice holding crisp form and pace on tired legs'
    },
    {
      title: 'Kenyan-Style Slow-to-Steady Build',
      description: 'Begin very gently for the first 10 minutes, gradually letting your stride open naturally into a strong aerobic rhythm.',
      baseKm: 7.0,
      baseMin: 43,
      xp: 185,
      intensity: 'Moderate',
      tips: 'Let warmth and rhythm bring the pace down naturally instead of forcing speed early.',
      theme: 'Natural Progression Endurance',
      subtitle: 'Start ultra-relaxed and finish gliding in flow state'
    },
    {
      title: 'Metronome Even-Split Distance',
      description: 'Aim to keep every single kilometer split within 10 seconds of the previous one from kilometer 1 to the finish.',
      baseKm: 6.0,
      baseMin: 37,
      xp: 175,
      intensity: 'Moderate',
      tips: 'Even pacing is the secret weapon behind almost every marathon personal best.',
      theme: 'Metronome Even Pacing',
      subtitle: 'Lock in laser-steady pacing across extended mileage'
    },
    {
      title: 'Run-Fuel-Run Long Effort',
      description: 'Carry water or electrolytes and practice taking small sips every 15 minutes while maintaining steady aerobic cadence.',
      baseKm: 7.5,
      baseMin: 47,
      xp: 190,
      intensity: 'Moderate',
      tips: 'Training your gut to hydrate on the move pays massive dividends on race day.',
      theme: 'Fueling & Distance Mastery',
      subtitle: 'Combine steady endurance mileage with smart mid-run hydration'
    }
  ],
  recovery: [
    {
      title: 'Gentle Blood-Flow Flush Jog',
      description: 'Ultra-relaxed Zone 1–2 jog or brisk power walk designed strictly to loosen stiff legs and circulate fresh oxygen.',
      baseKm: 3.0,
      baseMin: 22,
      xp: 110,
      intensity: 'Active Recovery',
      tips: 'If your breathing feels labored at all, drop to a walk immediately—zero ego today.',
      theme: 'Active Flush & Joint Restoration',
      subtitle: 'Low heart-rate movement to clear soreness and recharge legs'
    },
    {
      title: 'Run-Walk Recovery Reset (3 min / 1 min)',
      description: 'Alternate 3 minutes of super-easy jogging with 1 minute of relaxed walking for 20–24 minutes total.',
      baseKm: 2.8,
      baseMin: 22,
      xp: 105,
      intensity: 'Easy',
      tips: 'Walk breaks keep impact loading gentle while still nourishing tendons and joints.',
      theme: 'Low-Impact Run-Walk Reset',
      subtitle: 'Protect joints while maintaining daily movement momentum'
    },
    {
      title: 'Mindful Unplugged Shakeout',
      description: 'Leave pace pressure behind and enjoy a slow, relaxed neighborhood or park loop focusing on calm breathing and posture.',
      baseKm: 2.5,
      baseMin: 19,
      xp: 100,
      intensity: 'Active Recovery',
      tips: 'Smile softly and unclench your hands—mental recovery is half the battle.',
      theme: 'Mindful Recovery Shakeout',
      subtitle: 'Quiet the nervous system and let recent training adapt'
    },
    {
      title: 'Soft-Surface Grass / Trail Recovery',
      description: 'Seek out grass, dirt path, or park trail for gentle low-impact strides that awaken foot stabilizer muscles.',
      baseKm: 3.0,
      baseMin: 23,
      xp: 115,
      intensity: 'Easy',
      tips: 'Softer surfaces absorb impact while subtly strengthening ankles and arches.',
      theme: 'Soft-Surface Joint Relief',
      subtitle: 'Give knees and shins a break on forgiving natural terrain'
    },
    {
      title: 'Brisk Aerobic Recovery Walk + Strides',
      description: 'Take a lively 25-minute brisk walk with upright posture, closing with 2 gentle 15-second relaxed jog pickups if legs feel fresh.',
      baseKm: 2.5,
      baseMin: 25,
      xp: 100,
      intensity: 'Active Recovery',
      tips: 'Active walking stimulates lymphatic clearing without adding muscular micro-tears.',
      theme: 'Parasympathetic Recharge',
      subtitle: 'Gentle aerobic circulation for peak bounce-back tomorrow'
    },
    {
      title: 'Twilight / Sunrise Easy Float',
      description: 'Enjoy a slow, scenic shakeout at your calmest time of day, focusing on relaxed 160+ light steps and zero tension.',
      baseKm: 3.0,
      baseMin: 21,
      xp: 110,
      intensity: 'Easy',
      tips: 'Finish feeling fresher and more energized than when you stepped out the door.',
      theme: 'Easy Float & Fresh Legs',
      subtitle: 'Bank an easy recovery habit to keep your streak thriving'
    }
  ]
};

const WARMUP_POOL: SupportTaskTemplate[] = [
  {
    title: 'High Knees Stride Activation (20 Reps)',
    description: 'Complete 20 crisp alternating high knees on the balls of your feet to awaken hip flexors and running cadence.',
    targetMinutes: 4,
    xp: 60,
    intensity: 'Moderate',
    tips: 'Drive knees swiftly toward hip height with tall posture and quick elbows.'
  },
  {
    title: 'Jumping Jacks Cardio Pulse (20 Reps)',
    description: 'Perform 20 full-range jumping jacks with hands meeting overhead to elevate heart rate and warm ankle tendons.',
    targetMinutes: 4,
    xp: 55,
    intensity: 'Moderate',
    tips: 'Land softly on the midfoot and bring arms cleanly overhead on every rep.'
  },
  {
    title: 'Alternating Walking Lunges (10 Reps)',
    description: 'Complete 10 smooth alternating lunges to open hip flexors and activate single-leg running stability.',
    targetMinutes: 5,
    xp: 60,
    intensity: 'Moderate',
    tips: 'Drop your back knee smoothly with torso upright and drive forcefully off the front heel.'
  },
  {
    title: 'Bodyweight Squat Ignition (12 Reps)',
    description: 'Perform 12 controlled bodyweight squats with full hip depth to fire up your quads and glutes before running.',
    targetMinutes: 4,
    xp: 60,
    intensity: 'Moderate',
    tips: 'Keep knees tracking over toes, chest tall, and drop hips past 95° on every rep.'
  },
  {
    title: 'Cadence High Knees Burst (24 Reps)',
    description: 'Drive 24 rapid alternating high knees to prime neuromuscular turnover before hitting the pavement.',
    targetMinutes: 4,
    xp: 60,
    intensity: 'Moderate',
    tips: 'Keep foot contacts light and springy—pretend the ground is hot.'
  },
  {
    title: 'Rhythm Jumping Jacks Prep (24 Reps)',
    description: 'Knock out 24 rhythmic jumping jacks to build shoulder looseness and elastic ankle spring before running.',
    targetMinutes: 4,
    xp: 55,
    intensity: 'Moderate',
    tips: 'Keep breathing steady and land lightly on the balls of your feet.'
  }
];

const STRENGTH_POOL: SupportTaskTemplate[] = [
  {
    title: 'Strict Push-Up Strength Set (10 Reps)',
    description: 'Knock out 10 strict push-ups to build upper-body endurance, posture control, and strong arm drive.',
    targetMinutes: 4,
    xp: 65,
    intensity: 'Moderate',
    tips: 'Maintain a straight plank line from shoulders to heels and press through full elbow extension.'
  },
  {
    title: 'Forearm Plank Core Pillar (30s Hold)',
    description: 'Hold a rock-solid 30-second forearm plank to lock in pelvic stability and prevent late-run form collapse.',
    targetMinutes: 4,
    xp: 65,
    intensity: 'Moderate',
    tips: 'Squeeze glutes and brace your core so shoulders, hips, and ankles stay in one straight line.'
  },
  {
    title: 'Pull-Up Upper Strength Check (6 Reps)',
    description: 'Perform 6 controlled pull-ups to strengthen upper-back posture and shoulder resilience for longer miles.',
    targetMinutes: 5,
    xp: 70,
    intensity: 'Moderate',
    tips: 'Start from a clean overhead hang, pull chin past wrist level, and lower smoothly without swinging.'
  },
  {
    title: 'Power Bodyweight Squats (15 Reps)',
    description: 'Complete 15 controlled bodyweight squats to fortify knee stability, glute power, and uphill push-off.',
    targetMinutes: 5,
    xp: 65,
    intensity: 'Moderate',
    tips: 'Breathe in on the descent and exhale strongly as you drive back to standing tall.'
  },
  {
    title: 'Core Plank Endurance Hold (40s Hold)',
    description: 'Hold a strict 40-second plank with calm nasal breathing to fortify your trunk against late-race fatigue.',
    targetMinutes: 4,
    xp: 70,
    intensity: 'Moderate',
    tips: 'Keep your gaze just ahead of your hands so your neck stays neutral and hips stay level.'
  },
  {
    title: 'Push-Up Posture & Core Builder (12 Reps)',
    description: 'Complete 12 crisp push-ups focusing on slow lowering and explosive press-ups for upper-body balance.',
    targetMinutes: 4,
    xp: 70,
    intensity: 'Moderate',
    tips: 'Keep elbows tucked at roughly 45 degrees and keep your core braced throughout.'
  }
];

const RECOVERY_POOL: SupportTaskTemplate[] = [
  {
    title: 'Electrolyte & Protein Refuel Window',
    description: 'Drink 500–700ml water with electrolytes plus a balanced carb + protein snack within 45 minutes of finishing.',
    targetMinutes: 10,
    xp: 60,
    intensity: 'Easy',
    tips: 'Pairing carbohydrates with 15–25g protein accelerates muscle glycogen replenishment.'
  },
  {
    title: 'Legs-Up-the-Wall Venous Reset',
    description: 'Lie flat with your legs resting vertically against a wall for 8–10 minutes while taking slow, deep belly breaths.',
    targetMinutes: 10,
    xp: 65,
    intensity: 'Active Recovery',
    tips: 'Gravity helps drain lower-leg fluid buildup and shifts your nervous system into recovery mode.'
  },
  {
    title: 'Calf, Achilles & Hamstring Decompression',
    description: 'Hold wall bent-knee and straight-knee calf stretches plus standing hamstring stretches for 45 seconds per leg.',
    targetMinutes: 8,
    xp: 60,
    intensity: 'Active Recovery',
    tips: 'Stretch only to mild tension—never bounce or force painful pulls.'
  },
  {
    title: 'Hip Flexor & Pigeon Pose Release',
    description: 'Spend 60 seconds per side in kneeling hip flexor stretch and reclined figure-4 / pigeon stretch.',
    targetMinutes: 8,
    xp: 65,
    intensity: 'Active Recovery',
    tips: 'Tight hips restrict stride extension; opening them keeps your back happy.'
  },
  {
    title: 'Foam Roll Quad, Glute & IT-Band Flush',
    description: 'Spend 90 seconds per leg slowly rolling quads, outer glutes, and calves, pausing on tender knots for 3 slow breaths.',
    targetMinutes: 10,
    xp: 65,
    intensity: 'Active Recovery',
    tips: 'Roll slowly at about 1 inch per second so muscle fascia actually releases.'
  },
  {
    title: '4-4-4-4 Box Breathing Downshift',
    description: 'Complete 5 minutes of calm nasal box breathing (4s inhale, 4s hold, 4s exhale, 4s hold) post-run to drop heart rate.',
    targetMinutes: 5,
    xp: 55,
    intensity: 'Easy',
    tips: 'Faster post-run heart-rate recovery is a strong marker of rising aerobic fitness.'
  },
  {
    title: 'Plantar Fascia & Arch Ball Roll',
    description: 'Roll a tennis or lacrosse ball slowly under each arch and heel for 2–3 minutes per foot while seated or standing.',
    targetMinutes: 6,
    xp: 55,
    intensity: 'Active Recovery',
    tips: 'Keeping the bottom of your feet supple helps prevent plantar soreness.'
  },
  {
    title: 'Cool-Water Lower Leg Contrast Rinse',
    description: 'Finish your post-run shower with 2 minutes of cool water directed over your calves, ankles, and knees.',
    targetMinutes: 5,
    xp: 55,
    intensity: 'Easy',
    tips: 'A cool rinse calms post-run inflammation and leaves legs feeling noticeably lighter.'
  },
  {
    title: 'Evening Sleep & Hydration Lock-In',
    description: 'Sip 400ml water with dinner, stretch tight quads before bed, and aim for a full 7.5–8 hours of deep recovery sleep.',
    targetMinutes: 10,
    xp: 60,
    intensity: 'Easy',
    tips: 'Growth hormone release during deep sleep is where real speed and endurance gains happen.'
  },
  {
    title: 'Thoracic Openers & Shoulder Unwind',
    description: 'Perform 10 doorway chest stretches, neck rolls, and seated spinal twists to erase upper-body running tension.',
    targetMinutes: 7,
    xp: 55,
    intensity: 'Active Recovery',
    tips: 'Relaxed shoulders and neck save surprising energy over long distances.'
  }
];

/**
 * Normalizes YYYY-M-D or YYYY-MM-DD into canonical YYYY-MM-DD.
 */
export function normalizeDateKey(dateStr?: string): string {
  if (typeof dateStr === 'string') {
    const match = dateStr.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (match) {
      const y = match[1];
      const m = match[2].padStart(2, '0');
      const d = match[3].padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * Parses YYYY-MM-DD into a local Date safely without UTC date-shift issues.
 */
export function parseLocalDateKey(dateStr?: string): Date {
  const normalized = normalizeDateKey(dateStr);
  const [y, m, d] = normalized.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

/**
 * Returns the Monday YYYY-MM-DD date key for the local calendar week (Mon–Sun)
 * containing `dateStr`. Refreshes cleanly every Monday at 00:00 local time.
 */
export function getWeekKey(dateStr?: string): string {
  const local = parseLocalDateKey(dateStr);
  const day = local.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(local.getFullYear(), local.getMonth(), local.getDate() + diffToMonday, 12, 0, 0, 0);
  return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
}

/**
 * Formats the Mon–Sun range for the current week (e.g. "Dec 7 – Dec 13").
 */
export function getWeekRangeLabel(dateStr?: string): string {
  const weekStart = parseLocalDateKey(getWeekKey(dateStr));
  const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6, 12, 0, 0, 0);
  const fmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  return `${fmt.format(weekStart)} – ${fmt.format(weekEnd)}`;
}

/**
 * Returns true if a run timestamp falls within the Monday 00:00 – Sunday 23:59:59.999
 * window of `weekKey`.
 */
export function isTimestampInWeek(value: unknown, weekKey: string): boolean {
  let ms = 0;
  if (typeof value === 'number' && Number.isFinite(value)) {
    ms = value;
  } else if (typeof value === 'string') {
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(value.trim())) {
      return getWeekKey(value) === weekKey;
    }
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) ms = parsed;
  } else if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis: () => number }).toMillis === 'function'
  ) {
    ms = (value as { toMillis: () => number }).toMillis();
  }
  if (!ms) return false;
  const d = new Date(ms);
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return getWeekKey(key) === weekKey;
}

/**
 * Returns today's weekday microcycle metadata for prompts and UI display.
 */
export function getDayMicrocycle(dateStr?: string): DayMicrocycle {
  const localDate = parseLocalDateKey(dateStr);
  return WEEKDAY_CYCLES[localDate.getDay()] || WEEKDAY_CYCLES[1];
}

/**
 * Resolves a free-form vibe string into one of the 4 canonical vibe IDs.
 */
export function resolveVibeId(vibe?: string): TaskVibeId {
  const v = (vibe || '').toLowerCase();
  if (v.includes('speed') || v.includes('interval') || v.includes('tempo')) return 'speed';
  if (v.includes('distance') || v.includes('endurance') || v.includes('long')) return 'endurance';
  if (v.includes('recovery') || v.includes('mobility') || v.includes('easy')) return 'recovery';
  return 'balanced';
}

function getLevelScale(runnerLevel?: string, recentDistanceKm?: number): number {
  const lvl = (runnerLevel || 'intermediate').toLowerCase();
  let scale = 1.0;
  if (lvl.includes('begin') || lvl.includes('new') || lvl.includes('starter')) {
    scale = 0.8;
  } else if (lvl.includes('adv') || lvl.includes('pro') || lvl.includes('elite') || lvl.includes('comp')) {
    scale = 1.4;
  }

  // Gently adapt upward if recent 7-day mileage is high
  if (typeof recentDistanceKm === 'number' && Number.isFinite(recentDistanceKm)) {
    if (recentDistanceKm >= 35) scale *= 1.15;
    else if (recentDistanceKm >= 20) scale *= 1.08;
  }
  return scale;
}

function roundWholeOrHalfKm(km: number): number {
  return Math.max(4, Math.round(km * 2) / 2);
}

interface WeeklyRunChallengeTemplate {
  label: string;
  baseKm: number;
  description: (km: number) => string;
  intensity: GeneratedTaskItem['intensity'];
  xp: number;
  tips: string;
}

const WEEKLY_RUN_POOL: WeeklyRunChallengeTemplate[] = [
  {
    label: 'Weekly Distance Goal',
    baseKm: 5,
    description: (km) =>
      `Cover ${km} km total across your GPS-tracked runs this week. Knock it out in one run or split across multiple sessions before Sunday night.`,
    intensity: 'Moderate',
    xp: 220,
    tips: 'Splitting your weekly mileage across 2–3 comfortable runs builds consistency without heavy fatigue.'
  },
  {
    label: 'Weekly Aerobic Mileage',
    baseKm: 4,
    description: (km) =>
      `Log ${km} km of steady GPS-tracked running this week at a relaxed, conversational pace.`,
    intensity: 'Moderate',
    xp: 200,
    tips: 'Keep your cadence light and shoulders relaxed—every GPS-tracked kilometer counts toward this week’s goal.'
  },
  {
    label: 'Weekly Road Endurance',
    baseKm: 6,
    description: (km) =>
      `Accumulate ${km} km on the road or trail this week using GPS tracking to unlock your weekly runner bonus.`,
    intensity: 'Tempo',
    xp: 240,
    tips: 'Pair an easy midweek run with a stronger weekend finish to clear the target smoothly.'
  },
  {
    label: 'Weekly Stride Challenge',
    baseKm: 5,
    description: (km) =>
      `Cover ${km} km over the course of the week with smooth pacing and tall running posture.`,
    intensity: 'Moderate',
    xp: 220,
    tips: 'Start each run easy for the first 5 minutes so your legs open up naturally.'
  },
  {
    label: 'Weekly Pace & Distance',
    baseKm: 4.5,
    description: (km) =>
      `Complete ${km} km of GPS-tracked running this week, aiming to finish your final kilometer slightly faster than you started.`,
    intensity: 'Moderate',
    xp: 210,
    tips: 'Cumulative distance updates automatically after every saved GPS run.'
  }
];

/**
 * Generates 1 deterministic Weekly Running Task keyed by the Monday–Sunday `weekKey`.
 * Stays locked for the whole week and refreshes automatically every Monday.
 */
export function generateWeeklyRunningTask(params: {
  runnerLevel?: string;
  weeklyGoalKm?: number;
  recentDistance?: number;
  date?: string;
}): GeneratedTaskItem {
  const weekKey = getWeekKey(params.date);
  const weekStart = parseLocalDateKey(weekKey);
  const weekNumberSeed = Math.floor(weekStart.getTime() / (7 * 24 * 60 * 60 * 1000));
  const template = WEEKLY_RUN_POOL[((weekNumberSeed % WEEKLY_RUN_POOL.length) + WEEKLY_RUN_POOL.length) % WEEKLY_RUN_POOL.length];

  const scale = getLevelScale(params.runnerLevel, params.recentDistance);
  let targetKm = roundWholeOrHalfKm(template.baseKm * scale);

  // Keep realistic weekly challenge range (4 km – 12 km), respecting smaller goals
  if (typeof params.weeklyGoalKm === 'number' && params.weeklyGoalKm >= 4 && params.weeklyGoalKm <= 12) {
    targetKm = roundWholeOrHalfKm(Math.min(12, Math.max(4, (targetKm + params.weeklyGoalKm) / 2)));
  } else {
    targetKm = Math.min(12, Math.max(4, targetKm));
  }

  const kmLabel = Number.isInteger(targetKm) ? `${targetKm}` : `${targetKm.toFixed(1)}`;
  const estMinutes = Math.max(24, Math.round(targetKm * 6.5));

  return {
    id: `weekly-run-${weekKey}`,
    title: `Cover ${kmLabel} km This Week`,
    description: template.description(targetKm),
    category: 'run',
    targetDistanceKm: targetKm,
    targetMinutes: estMinutes,
    xp: template.xp,
    intensity: template.intensity,
    tips: template.tips
  };
}

/**
 * Selects an item deterministically from a pool using a prime-stride calendar seed,
 * automatically skipping any title present in `excludeSet` so consecutive days
 * always serve genuinely distinct tasks!
 */
function pickNonRepeating<T extends { title: string }>(
  pool: T[],
  seed: number,
  stride: number,
  excludeSet: Set<string>
): T {
  const len = pool.length;
  const startIdx = ((seed * stride) % len + len) % len;

  for (let offset = 0; offset < len; offset++) {
    const candidate = pool[(startIdx + offset) % len];
    if (!excludeSet.has(candidate.title.toLowerCase())) {
      return candidate;
    }
  }

  return pool[startIdx];
}

/**
 * Generates 3 daily workout & recovery tasks (warmup, strength, recovery) keyed by `dateKey`.
 * Running is assigned separately as the 1 Weekly Running Task.
 */
export function generateDailyRunnerTasks(params: {
  vibe?: string;
  vibeId?: string;
  runnerLevel?: string;
  recentDistance?: number;
  date?: string;
  refreshSeed?: number;
  excludeTitles?: string[];
}): GeneratedDailyPlan {
  const dateKey = normalizeDateKey(params.date);
  const localDate = parseLocalDateKey(dateKey);
  const dayOfYear = getDayOfYear(dateKey);
  const year = localDate.getFullYear();
  const microcycle = getDayMicrocycle(dateKey);
  const vibeId = params.vibeId || params.vibe ? resolveVibeId(params.vibeId || params.vibe) : microcycle.recommendedVibe;
  const refreshSeed = Math.max(0, Math.floor(params.refreshSeed || 0));

  const excludeSet = new Set(
    (params.excludeTitles || [])
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .map((t) => t.trim().toLowerCase())
  );

  // Absolute calendar day index ensures consecutive days and year rollovers always advance cleanly
  const absoluteDaySeed = year * 367 + dayOfYear;
  const vibeSalt = vibeId === 'balanced' ? 0 : vibeId === 'speed' ? 13 : vibeId === 'endurance' ? 29 : 43;
  const combinedSeed = absoluteDaySeed + vibeSalt + refreshSeed * 3;

  const runPool = RUN_POOLS[vibeId];
  const themeTemplate = pickNonRepeating(runPool, combinedSeed, 3, excludeSet);
  const warmupTemplate = pickNonRepeating(WARMUP_POOL, combinedSeed + 5, 5, excludeSet);
  const strengthExclude = new Set([...excludeSet, warmupTemplate.title.toLowerCase()]);
  const strengthTemplate = pickNonRepeating(STRENGTH_POOL, combinedSeed + 9, 5, strengthExclude);
  const recoveryTemplate = pickNonRepeating(RECOVERY_POOL, combinedSeed + 11, 5, excludeSet);

  const focusTagMap: Record<TaskVibeId, string> = {
    balanced: 'Daily Conditioning',
    speed: 'Power & Mobility',
    endurance: 'Strength & Recovery',
    recovery: 'Active Recovery'
  };

  const idPrefix = `task-${dateKey}`;
  const coachQuote = getDailyCoachQuote(dateKey, `${vibeId} ${refreshSeed}`);

  return {
    theme: themeTemplate.theme,
    subtitle: `${microcycle.cycleLabel} • 1 weekly run goal + 3 daily workout & recovery tasks`,
    quote: coachQuote,
    focusTag: focusTagMap[vibeId],
    dayCycleLabel: microcycle.cycleLabel,
    dateKey,
    variantIndex: refreshSeed,
    tasks: [
      {
        id: `${idPrefix}-warmup`,
        title: warmupTemplate.title,
        description: warmupTemplate.description,
        category: 'warmup',
        targetDistanceKm: 0,
        targetMinutes: warmupTemplate.targetMinutes,
        xp: warmupTemplate.xp,
        intensity: warmupTemplate.intensity,
        tips: warmupTemplate.tips
      },
      {
        id: `${idPrefix}-strength`,
        title: strengthTemplate.title,
        description: strengthTemplate.description,
        category: 'strength',
        targetDistanceKm: 0,
        targetMinutes: strengthTemplate.targetMinutes,
        xp: strengthTemplate.xp,
        intensity: strengthTemplate.intensity,
        tips: strengthTemplate.tips
      },
      {
        id: `${idPrefix}-recovery`,
        title: recoveryTemplate.title,
        description: recoveryTemplate.description,
        category: 'recovery',
        targetDistanceKm: 0,
        targetMinutes: recoveryTemplate.targetMinutes,
        xp: recoveryTemplate.xp,
        intensity: recoveryTemplate.intensity,
        tips: recoveryTemplate.tips
      }
    ]
  };
}
