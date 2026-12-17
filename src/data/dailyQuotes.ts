export type QuoteSceneId =
  | 'dawn-coastal'
  | 'alpine-ridge'
  | 'stadium-sprint'
  | 'forest-tandem'
  | 'city-bridge'
  | 'desert-canyon';

export interface QuoteSceneMeta {
  id: QuoteSceneId;
  label: string;
  accent: string;
  gradientFrom: string;
  gradientTo: string;
}

export interface MotivationalSlide {
  id: string;
  quote: string;
  author: string;
  tag: string;
  image: string;
  sceneId: QuoteSceneId;
  sceneLabel: string;
  accent: string;
}

// Locally bundled editorial running photography scenes (zero external fragile URLs)
export const QUOTE_SCENES: QuoteSceneMeta[] = [
  {
    id: 'dawn-coastal',
    label: 'Coastal Dawn',
    accent: '#DF724A',
    gradientFrom: '#1D1410',
    gradientTo: '#09090B',
  },
  {
    id: 'alpine-ridge',
    label: 'Alpine Ridge',
    accent: '#6A8BE0',
    gradientFrom: '#0F172A',
    gradientTo: '#09090B',
  },
  {
    id: 'stadium-sprint',
    label: 'Night Track',
    accent: '#DF724A',
    gradientFrom: '#1C1113',
    gradientTo: '#09090B',
  },
  {
    id: 'forest-tandem',
    label: 'Forest Mist',
    accent: '#B7CE4E',
    gradientFrom: '#101A13',
    gradientTo: '#09090B',
  },
  {
    id: 'city-bridge',
    label: 'Bridge Dusk',
    accent: '#6A8BE0',
    gradientFrom: '#0E1525',
    gradientTo: '#09090B',
  },
  {
    id: 'desert-canyon',
    label: 'Canyon Twilight',
    accent: '#DF724A',
    gradientFrom: '#1D1210',
    gradientTo: '#09090B',
  },
];

export const RUNNING_IMAGES: QuoteSceneId[] = QUOTE_SCENES.map((scene) => scene.id);

interface QuoteSeed {
  quote: string;
  author: string;
  tag: string;
  accent: string;
}

// Expansive master library of timeless running & endurance wisdom
export const MASTER_RUNNER_QUOTES: QuoteSeed[] = [
  // 1-10
  {
    quote: "Only the disciplined ones in life are free. If you are undisciplined, you are a slave to your moods and passions.",
    author: "Eliud Kipchoge",
    tag: "Discipline",
    accent: "#FF6D29"
  },
  {
    quote: "To give anything less than your best is to sacrifice the gift.",
    author: "Steve Prefontaine",
    tag: "Pure Grit",
    accent: "#FF8A4C"
  },
  {
    quote: "Pain is inevitable. Suffering is optional. As long as you keep moving, one foot after another, you cannot be stopped.",
    author: "Haruki Murakami",
    tag: "Endurance",
    accent: "#FF6D29"
  },
  {
    quote: "The miracle isn't that I finished. The miracle is that I had the courage to start.",
    author: "John Bingham",
    tag: "Daily Ignition",
    accent: "#FF9B66"
  },
  {
    quote: "Running is a thing you could do by yourself, under your own power. You could go in any direction, as fast or as slow as you wanted.",
    author: "Bill Rodgers",
    tag: "Freedom",
    accent: "#FF6D29"
  },
  {
    quote: "Clear your mind of can't. Your legs will carry you wherever your heart leads.",
    author: "Marathon Lore",
    tag: "Mindset",
    accent: "#FF8A4C"
  },
  {
    quote: "Run when you can, walk if you have to, crawl if you must; just never give up.",
    author: "Dean Karnazes",
    tag: "Resilience",
    accent: "#FF6D29"
  },
  {
    quote: "It's supposed to be hard. If it weren't hard, everyone would do it. The hard is what makes it great.",
    author: "Tom Hanks",
    tag: "Mental Toughness",
    accent: "#FF9B66"
  },
  {
    quote: "The real purpose of running isn't to win a race. It's to test the limits of the human heart.",
    author: "Bill Bowerman",
    tag: "Heart & Soul",
    accent: "#FF6D29"
  },
  {
    quote: "Never underestimate the power that one good run has to completely turn your day around.",
    author: "AmazeTrack Mantra",
    tag: "Daily Reset",
    accent: "#FF8A4C"
  },

  // 11-20
  {
    quote: "Most people run to see who is fastest. I run to see who has the most guts, who can punish themselves into exhausting pace.",
    author: "Steve Prefontaine",
    tag: "Front Runner",
    accent: "#FF6D29"
  },
  {
    quote: "No human is limited. When you believe in your training and yourself, limits dissolve into milestones.",
    author: "Eliud Kipchoge",
    tag: "Limitless",
    accent: "#FF8A4C"
  },
  {
    quote: "Life is complicated. Running is simple. Everything you do during a run connects directly with who you are.",
    author: "Christopher McDougall",
    tag: "Simplicity",
    accent: "#FF9B66"
  },
  {
    quote: "Some sessions are about building speed; others are about building character. Today, you build both.",
    author: "Deena Kastor",
    tag: "Character",
    accent: "#FF6D29"
  },
  {
    quote: "If you want to win something, run 100 meters. If you want to experience something, run a marathon.",
    author: "Emil Zátopek",
    tag: "Marathon Spirit",
    accent: "#FF8A4C"
  },
  {
    quote: "There will come a day when you can no longer do this. Today is not that day. Lace up.",
    author: "Endurance Creed",
    tag: "Daily Spark",
    accent: "#FF6D29"
  },
  {
    quote: "Keep your eyes on the horizon, keep your cadence high, and trust every single meter you've banked.",
    author: "Shalane Flanagan",
    tag: "Cadence Flow",
    accent: "#FF9B66"
  },
  {
    quote: "The voice in your head saying you're tired is a suggestion, not a mandate. You have plenty left in the tank.",
    author: "Courtney Dauwalter",
    tag: "Trail Wisdom",
    accent: "#FF6D29"
  },
  {
    quote: "It never gets easier, you just get faster and stronger. Chase your tomorrow.",
    author: "Elite Runner's Creed",
    tag: "Speed & Power",
    accent: "#FF8A4C"
  },
  {
    quote: "Running allows me to be present in my own skin, listening to breath and ground in perfect harmony.",
    author: "Scott Jurek",
    tag: "Flow State",
    accent: "#FF6D29"
  },

  // 21-30
  {
    quote: "Consistency is not about perfection. It's about showing up on the days you'd rather stay in bed.",
    author: "Meb Keflezighi",
    tag: "Consistency",
    accent: "#FF9B66"
  },
  {
    quote: "A race is not won in the final kilometer; it is won in the early morning miles nobody sees.",
    author: "Haile Gebrselassie",
    tag: "Quiet Work",
    accent: "#FF6D29"
  },
  {
    quote: "Keep showing up. Keep putting in the work. The pavement rewards honest effort every single time.",
    author: "Des Linden",
    tag: "Keep Showing Up",
    accent: "#FF8A4C"
  },
  {
    quote: "Run in the morning before your brain figures out what you're doing. Momentum takes care of the rest.",
    author: "Dawn Runners Club",
    tag: "Morning Fire",
    accent: "#FF6D29"
  },
  {
    quote: "The obsession with running is really an obsession with potential for more and more life.",
    author: "Dr. George Sheehan",
    tag: "Vitality",
    accent: "#FF9B66"
  },
  {
    quote: "Your body can stand almost anything; it's your mind that you have to convince.",
    author: "Marathon Lore",
    tag: "Mental Edge",
    accent: "#FF6D29"
  },
  {
    quote: "Every run is a blank canvas. Today you decide whether it's a calm recovery or a fiery breakthrough.",
    author: "AmazeTrack Coach",
    tag: "Intention",
    accent: "#FF8A4C"
  },
  {
    quote: "Don't fear moving slowly. Forward is forward. Every step beats sitting still.",
    author: "Katherine Switzer",
    tag: "Progress",
    accent: "#FF6D29"
  },
  {
    quote: "Running taught me that the pain of discipline weighs ounces, while the pain of regret weighs tons.",
    author: "Jim Rohn",
    tag: "Commitment",
    accent: "#FF9B66"
  },
  {
    quote: "In running, you don't run against others; you run against what you did yesterday.",
    author: "Kenyan Distance Motto",
    tag: "Self Mastery",
    accent: "#FF6D29"
  },

  // 31-40
  {
    quote: "Find your tempo, settle your breathing, and let your legs do what they were born to do.",
    author: "Paula Radcliffe",
    tag: "Tempo Rhythm",
    accent: "#FF8A4C"
  },
  {
    quote: "A 30-minute run is just two percent of your day. No excuses. Make time for your craft.",
    author: "Street Pacer",
    tag: "Time & Focus",
    accent: "#FF6D29"
  },
  {
    quote: "The body benefits from movement, and the mind benefits from stillness. Running gives you both.",
    author: "Sakyong Mipham",
    tag: "Moving Zen",
    accent: "#FF9B66"
  },
  {
    quote: "Don't measure yourself by what you have accomplished, but by what you should have accomplished with your ability.",
    author: "John Wooden",
    tag: "Excellence",
    accent: "#FF6D29"
  },
  {
    quote: "You don't need a stadium, a ticket, or a team. Just two shoes and an open road.",
    author: "Bill Bowerman",
    tag: "Raw Sport",
    accent: "#FF8A4C"
  },
  {
    quote: "Trust the slow miles as much as the fast ones. The foundation supports the peak.",
    author: "Arthur Lydiard",
    tag: "Aerobic Base",
    accent: "#FF6D29"
  },
  {
    quote: "Pain will whisper to you to slow down. Listen to your heart instead—it knows you can finish.",
    author: "Joan Benoit Samuelson",
    tag: "Heart Drive",
    accent: "#FF9B66"
  },
  {
    quote: "Every hill in front of you is a launchpad. Attack the crest with short, quick steps.",
    author: "Trail Master",
    tag: "Hill Surge",
    accent: "#FF6D29"
  },
  {
    quote: "We don't stop running because we grow old; we grow old because we stop running.",
    author: "Christopher McDougall",
    tag: "Ageless",
    accent: "#FF8A4C"
  },
  {
    quote: "You are one run away from a good mood, a clear head, and renewed energy.",
    author: "Runner's World",
    tag: "Clarity",
    accent: "#FF6D29"
  },

  // 41-50
  {
    quote: "When your legs get tired, run with your heart. When your heart gets heavy, run for your crew.",
    author: "Marathon Legend",
    tag: "Brotherhood",
    accent: "#FF9B66"
  },
  {
    quote: "The marathon doesn't care about your excuses. It only honors your preparation.",
    author: "Renato Canova",
    tag: "Preparation",
    accent: "#FF6D29"
  },
  {
    quote: "Don't count the kilometers; make the kilometers count. Every single stride has purpose.",
    author: "Muhammad Ali Inspired",
    tag: "Purpose",
    accent: "#FF8A4C"
  },
  {
    quote: "Even when the weather is brutal, you'll never regret finishing the run once you're back home.",
    author: "All-Weather Runner",
    tag: "Grit",
    accent: "#FF6D29"
  },
  {
    quote: "The first mile is always a liar. Give your lungs and legs five minutes to find their groove.",
    author: "Pacing Rule #1",
    tag: "Warm Up",
    accent: "#FF9B66"
  },
  {
    quote: "Confidence isn't thinking you'll run without fatigue. It's knowing you can keep moving when fatigue arrives.",
    author: "Deena Kastor",
    tag: "Confidence",
    accent: "#FF6D29"
  },
  {
    quote: "When you run with someone else, you share the burden and double the joy of the pace.",
    author: "AmazeTrack Duo Creed",
    tag: "Duo Energy",
    accent: "#FF8A4C"
  },
  {
    quote: "Leave your self-doubt at the starting line. Once your watch starts, you are an unstoppable machine.",
    author: "Tempo Talk",
    tag: "Power On",
    accent: "#FF6D29"
  },
  {
    quote: "Listen to the rhythm of your breathing and let all the noise of the day dissolve behind you.",
    author: "Mindful Stride",
    tag: "Presence",
    accent: "#FF9B66"
  },
  {
    quote: "Celebrate every personal victory. Today you conquered the hardest obstacle: stepping out the front door.",
    author: "John Bingham",
    tag: "Victory",
    accent: "#FF6D29"
  },

  // 51-60
  {
    quote: "One foot on the asphalt, one beat in your chest. That's all you need to conquer the world.",
    author: "Urban Stride",
    tag: "Momentum",
    accent: "#FF8A4C"
  },
  {
    quote: "The wind in your face isn't resistance; it's the feeling of speed welcoming you into the run.",
    author: "Coastal Pacer",
    tag: "Speed",
    accent: "#FF6D29"
  },
  {
    quote: "Sweat is just your body's way of paying respect to the distance you're about to own.",
    author: "Track Creed",
    tag: "Respect The Mile",
    accent: "#FF9B66"
  },
  {
    quote: "You don't have to be great to start, but you have to start to become legendary.",
    author: "Zig Ziglar",
    tag: "Ignition",
    accent: "#FF6D29"
  },
  {
    quote: "Rest days are not lost days. Recovery is where the muscle and lung tissue adapt and rebuild.",
    author: "Sports Medicine",
    tag: "Smart Recovery",
    accent: "#FF8A4C"
  },
  {
    quote: "When your lungs burn, remember why you started. Finish today's kilometer with pride.",
    author: "Cadence Club",
    tag: "Finish Strong",
    accent: "#FF6D29"
  },
  {
    quote: "Every marathon starts with a single step, followed by thousands of mindful repetitions.",
    author: "Ancient Stride Lore",
    tag: "Step by Step",
    accent: "#FF9B66"
  },
  {
    quote: "Run because you love your body, not because you are punishing it.",
    author: "Holistic Athlete",
    tag: "Self Respect",
    accent: "#FF6D29"
  },
  {
    quote: "There is no glory in skipping the grind. Today's sweat is tomorrow's podium smile.",
    author: "Track & Field Creed",
    tag: "The Grind",
    accent: "#FF8A4C"
  },
  {
    quote: "Smile while you run. It tricks your brain into lowering perceived exertion and releases your stride.",
    author: "Eliud Kipchoge",
    tag: "Smile & Glide",
    accent: "#FF6D29"
  }
];

/**
 * Calculates a reliable day-of-year integer (1 to 366) from a date or date string (YYYY-MM-DD).
 */
export function getDayOfYear(dateOrString?: Date | string): number {
  let d: Date;
  if (!dateOrString) {
    d = new Date();
  } else if (typeof dateOrString === 'string') {
    const parts = dateOrString.split('-');
    if (parts.length === 3) {
      d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    } else {
      d = new Date(dateOrString);
    }
  } else {
    d = dateOrString;
  }

  const start = new Date(d.getFullYear(), 0, 0);
  const diff = d.getTime() - start.getTime() + ((start.getTimezoneOffset() - d.getTimezoneOffset()) * 60 * 1000);
  const oneDay = 1000 * 60 * 60 * 24;
  return Math.floor(diff / oneDay);
}

/**
 * Returns today's ISO date string in YYYY-MM-DD local format.
 */
export function getTodayKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats a date for elegant display (e.g., "Sunday • Sept 13")
 */
export function formatDailyQuoteDate(dateOrString?: Date | string): string {
  let d: Date;
  if (!dateOrString) {
    d = new Date();
  } else if (typeof dateOrString === 'string') {
    const parts = dateOrString.split('-');
    if (parts.length === 3) {
      d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    } else {
      d = new Date(dateOrString);
    }
  } else {
    d = dateOrString;
  }

  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(d);
  const month = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(d);
  const day = d.getDate();

  return `${weekday} • ${month} ${day}`;
}

/**
 * Deterministic seeded PRNG (Mulberry32) so each calendar day produces a fresh,
 * non-repeating order of scenes and quotes that stays consistent throughout the day.
 */
function createDailyRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getCalendarDayIndex(dateStr?: string): { year: number; dayOfYear: number; serialDay: number } {
  const target = dateStr || getTodayKey();
  const parts = target.split('-');
  const year = parts.length === 3 ? parseInt(parts[0], 10) || new Date().getFullYear() : new Date().getFullYear();
  const dayOfYear = getDayOfYear(target);
  const serialDay = year * 366 + dayOfYear;
  return { year, dayOfYear, serialDay };
}

/**
 * Picks `count` strictly DISTINCT photography scenes for a given calendar date + packOffset.
 * Guarantees:
 * 1. Consecutive calendar days ALWAYS start with a brand-new lead image.
 * 2. Zero repeated images appear within the same daily carousel pack.
 */
export function pickDistinctDailyScenes(
  dateStr?: string,
  packOffset: number = 0,
  count: number = 5
): QuoteSceneMeta[] {
  const { serialDay } = getCalendarDayIndex(dateStr);
  const total = QUOTE_SCENES.length;
  const targetCount = Math.max(1, Math.min(count, total));

  // Rotate lead scene every single day (and on each manual shuffle)
  const leadIdx = ((serialDay + packOffset) % total + total) % total;
  const leadScene = QUOTE_SCENES[leadIdx];

  // Shuffle remaining scenes deterministically for today
  const remaining = QUOTE_SCENES.filter((_, idx) => idx !== leadIdx);
  const rng = createDailyRng(serialDay * 131 + packOffset * 997 + 17);
  for (let i = remaining.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
  }

  return [leadScene, ...remaining].slice(0, targetCount);
}

/**
 * Generates a completely deterministic, non-repeating set of 5 quotes and 5 distinct scenes for ANY given date.
 * Every new day rotates to a fresh lead photograph and fresh quote sequence with zero repeats.
 *
 * @param dateStr Date in YYYY-MM-DD format (defaults to today)
 * @param packOffset Optional offset to rotate packs within the same day if user clicks "Shuffle"
 */
export function getCuratedDailyQuotes(
  dateStr?: string,
  packOffset: number = 0,
  count: number = 8
): MotivationalSlide[] {
  const { serialDay } = getCalendarDayIndex(dateStr);
  const totalQuotes = MASTER_RUNNER_QUOTES.length;
  const safeCount = Math.max(1, Math.min(count, totalQuotes));
  const scenes = pickDistinctDailyScenes(dateStr, packOffset, Math.min(safeCount, QUOTE_SCENES.length));

  // Pick strictly distinct quote indices seeded by calendar date + packOffset
  const indices = Array.from({ length: totalQuotes }, (_, idx) => idx);
  const rng = createDailyRng(serialDay * 7919 + packOffset * 104729 + 31);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  return Array.from({ length: safeCount }, (_, i) => {
    const item = MASTER_RUNNER_QUOTES[indices[i]];
    const scene = scenes[i % scenes.length];
    return {
      id: `quote-${serialDay}-${packOffset}-${i}`,
      quote: item.quote,
      author: item.author,
      tag: item.tag,
      image: scene.id,
      sceneId: scene.id,
      sceneLabel: scene.label,
      accent: scene.accent,
    };
  });
}

/**
 * Returns a single curated coach quote for daily tasks based on date and vibe.
 */
export function getDailyCoachQuote(dateStr?: string, vibe?: string): string {
  const dayOfYear = getDayOfYear(dateStr);
  const v = (vibe || '').toLowerCase();
  
  if (v.includes('speed') || v.includes('interval')) {
    const speedQuotes = [
      "Speed isn't about straining harder; it's about relaxing into higher cadence and turnover.",
      "Attack your surge with tall posture, quiet shoulders, and crisp knee drive.",
      "Short, sharp efforts teach your neuromuscular system that faster paces belong to you."
    ];
    return speedQuotes[dayOfYear % speedQuotes.length];
  }

  if (v.includes('distance') || v.includes('endurance') || v.includes('long')) {
    const enduranceQuotes = [
      "Long runs build the vascular network that makes every subsequent kilometer feel easier.",
      "Patience in the first five kilometers guarantees power in the last five.",
      "The body adapts to the steady, unhurried rhythm of continuous aerobic time on feet."
    ];
    return enduranceQuotes[dayOfYear % enduranceQuotes.length];
  }

  if (v.includes('recovery') || v.includes('mobility')) {
    const recoveryQuotes = [
      "True athletic longevity is won on the days you honor rest as much as hard miles.",
      "Mobility is the unsung hero that keeps your joints gliding smoothly through every stride.",
      "Hydrate, refuel, and let your body absorb the training load."
    ];
    return recoveryQuotes[dayOfYear % recoveryQuotes.length];
  }

  // Balanced default
  const generalQuotes = [
    "Consistency compounds. Every single run writes a new sentence in your athletic journey.",
    "Breathe deep, find your rhythm, and let the road clear your thoughts today.",
    "A smooth, balanced base run lays the bedrock for all your future PR breakthroughs."
  ];
  return generalQuotes[dayOfYear % generalQuotes.length];
}

export interface HealthBenefitSlide {
  id: string;
  food: string;
  bodySystem: string;
  headline: string;
  keyNutrient: string;
  accent: string;
}

interface HealthBenefitSeed {
  food: string;
  bodySystem: string;
  headline: string;
  keyNutrient: string;
}

// 60 evidence-based everyday foods and what they specifically improve in the body
export const MASTER_HEALTH_BENEFITS: HealthBenefitSeed[] = [
  {
    food: 'Beetroot',
    bodySystem: 'Heart & Stamina',
    headline: 'Beetroot boosts nitric oxide to widen blood vessels and increase oxygen flow during workouts.',
    keyNutrient: 'Dietary Nitrates · Best 60–90 min before training'
  },
  {
    food: 'Spinach',
    bodySystem: 'Blood & Muscles',
    headline: 'Spinach delivers iron and folate that help red blood cells carry more oxygen to working muscles.',
    keyNutrient: 'Iron & Folate · Pair with lemon for better absorption'
  },
  {
    food: 'Salmon',
    bodySystem: 'Brain & Joints',
    headline: 'Salmon supplies omega-3 fatty acids that sharpen focus, protect your heart, and calm joint soreness.',
    keyNutrient: 'Omega-3 EPA & DHA · Aim for 2 servings weekly'
  },
  {
    food: 'Eggs',
    bodySystem: 'Muscle & Memory',
    headline: 'Eggs provide complete amino acids to rebuild muscle fibers and choline to support sharp memory.',
    keyNutrient: 'Complete Protein & Choline · Ideal post-workout meal'
  },
  {
    food: 'Blueberries',
    bodySystem: 'Brain & Recovery',
    headline: 'Blueberries shield brain cells with antioxidants and speed up muscle recovery after hard sessions.',
    keyNutrient: 'Anthocyanins · Add a handful to oats or yogurt'
  },
  {
    food: 'Bananas',
    bodySystem: 'Muscles & Heart',
    headline: 'Bananas replenish potassium and fast carbs to prevent muscle cramps and keep your heartbeat steady.',
    keyNutrient: 'Potassium & Vitamin B6 · Easy pre-run fuel'
  },
  {
    food: 'Turmeric',
    bodySystem: 'Joints & Immunity',
    headline: 'Turmeric contains curcumin that calms joint inflammation and helps tired tissues repair faster.',
    keyNutrient: 'Curcumin · Combine with a pinch of black pepper'
  },
  {
    food: 'Oats',
    bodySystem: 'Heart & Energy',
    headline: 'Oats release slow-burning energy and soluble beta-glucan fiber that helps lower bad cholesterol.',
    keyNutrient: 'Beta-Glucan Fiber · Steady 3-hour morning fuel'
  },
  {
    food: 'Greek Yogurt',
    bodySystem: 'Gut & Bones',
    headline: 'Greek yogurt feeds healthy gut bacteria while delivering casein protein and calcium for strong bones.',
    keyNutrient: 'Probiotics & Calcium · Supports overnight repair'
  },
  {
    food: 'Walnuts',
    bodySystem: 'Brain & Heart',
    headline: 'Walnuts nourish brain cell membranes and improve artery flexibility with plant-based omega-3s.',
    keyNutrient: 'ALA Omega-3 & Polyphenols · 4–6 halves daily'
  },
  {
    food: 'Carrots',
    bodySystem: 'Eyes & Skin',
    headline: 'Carrots pack beta-carotene that converts into vitamin A to sharpen night vision and protect skin.',
    keyNutrient: 'Beta-Carotene · Absorb more with a drizzle of oil'
  },
  {
    food: 'Ginger',
    bodySystem: 'Digestion & Joints',
    headline: 'Ginger speeds up stomach emptying, eases bloating, and reduces post-exercise muscle stiffness.',
    keyNutrient: 'Gingerol · Steep fresh slices in warm water'
  },
  {
    food: 'Almonds',
    bodySystem: 'Skin & Nerves',
    headline: 'Almonds deliver vitamin E to guard skin cells and magnesium to relax tight muscles and nerves.',
    keyNutrient: 'Vitamin E & Magnesium · A small handful daily'
  },
  {
    food: 'Tart Cherries',
    bodySystem: 'Sleep & Recovery',
    headline: 'Tart cherries raise natural melatonin for deeper sleep and cut down next-day muscle soreness.',
    keyNutrient: 'Natural Melatonin · Helpful in the evening'
  },
  {
    food: 'Watermelon',
    bodySystem: 'Hydration & Flow',
    headline: 'Watermelon hydrates cells quickly and supplies L-citrulline to boost circulation and ease fatigue.',
    keyNutrient: 'L-Citrulline & Lycopene · Refreshing after cardio'
  },
  {
    food: 'Broccoli',
    bodySystem: 'Bones & Immunity',
    headline: 'Broccoli delivers vitamin K for bone strength and sulforaphane to activate cellular defense.',
    keyNutrient: 'Vitamin K & Sulforaphane · Lightly steam to preserve'
  },
  {
    food: 'Sweet Potatoes',
    bodySystem: 'Stamina & Eyes',
    headline: 'Sweet potatoes refill muscle glycogen cleanly while supporting eye health and steady blood sugar.',
    keyNutrient: 'Complex Carbs & Vitamin A · Great dinner recovery'
  },
  {
    food: 'Garlic',
    bodySystem: 'Immunity & Heart',
    headline: 'Garlic activates allicin to support healthy blood pressure and strengthen immune white blood cells.',
    keyNutrient: 'Allicin · Crush and rest 5 min before cooking'
  },
  {
    food: 'Chia Seeds',
    bodySystem: 'Endurance & Gut',
    headline: 'Chia seeds hold water for lasting hydration while delivering fiber, omega-3s, and bone-building calcium.',
    keyNutrient: 'Soluble Fiber & Calcium · Soak in water or milk'
  },
  {
    food: 'Green Tea',
    bodySystem: 'Focus & Metabolism',
    headline: 'Green tea pairs L-theanine with catechins to promote calm mental focus and support fat oxidation.',
    keyNutrient: 'EGCG & L-Theanine · Clean lift without jitters'
  },
  {
    food: 'Lentils',
    bodySystem: 'Energy & Muscles',
    headline: 'Lentils combine plant protein, iron, and fiber to build lean tissue and prevent afternoon energy crashes.',
    keyNutrient: 'Plant Protein & Iron · Steady glycemic release'
  },
  {
    food: 'Pumpkin Seeds',
    bodySystem: 'Sleep & Immunity',
    headline: 'Pumpkin seeds pack zinc for immune defense and magnesium plus tryptophan for deeper restorative sleep.',
    keyNutrient: 'Zinc & Magnesium · Sprinkle on salads or oats'
  },
  {
    food: 'Avocado',
    bodySystem: 'Heart & Skin',
    headline: 'Avocado fuels heart health with monounsaturated fats and helps your body absorb fat-soluble vitamins.',
    keyNutrient: 'Healthy Fats & Potassium · Supports skin elasticity'
  },
  {
    food: 'Oranges',
    bodySystem: 'Immunity & Collagen',
    headline: 'Oranges flood your body with vitamin C to boost collagen for tendons, ligaments, and resilient skin.',
    keyNutrient: 'Vitamin C & Flavonoids · Eat whole for extra fiber'
  },
  {
    food: 'Dark Chocolate',
    bodySystem: 'Blood Flow & Mood',
    headline: 'Dark chocolate (70%+) improves blood flow to the brain and lifts mood through cocoa flavanols.',
    keyNutrient: 'Cocoa Flavanols & Magnesium · 1–2 small squares'
  },
  {
    food: 'Pomegranate',
    bodySystem: 'Heart & Recovery',
    headline: 'Pomegranate seeds protect arteries from oxidative stress and help muscles bounce back faster.',
    keyNutrient: 'Punicalagins · Potent antioxidant support'
  },
  {
    food: 'Quinoa',
    bodySystem: 'Muscles & Energy',
    headline: 'Quinoa offers all nine essential amino acids and magnesium to fuel muscle contraction and repair.',
    keyNutrient: 'Complete Plant Protein · Gluten-free complex carb'
  },
  {
    food: 'Flaxseeds',
    bodySystem: 'Digestion & Heart',
    headline: 'Ground flaxseeds soothe digestion, balance cholesterol, and support hormone health with lignans.',
    keyNutrient: 'Lignans & Omega-3 · Use freshly ground for absorption'
  },
  {
    food: 'Kiwifruit',
    bodySystem: 'Digestion & Sleep',
    headline: 'Kiwi provides actinidin enzymes that ease protein digestion and vitamin C that strengthens immunity.',
    keyNutrient: 'Vitamin C & Actinidin · Great before bed or meals'
  },
  {
    food: 'Tomatoes',
    bodySystem: 'Heart & Skin',
    headline: 'Cooked tomatoes release lycopene that guards skin against UV damage and supports healthy blood vessels.',
    keyNutrient: 'Lycopene · Cooking with olive oil boosts uptake'
  },
  {
    food: 'Olive Oil',
    bodySystem: 'Heart & Brain',
    headline: 'Extra-virgin olive oil calms chronic inflammation and protects blood vessels with oleocanthal.',
    keyNutrient: 'Polyphenols & Oleic Acid · Best drizzled raw'
  },
  {
    food: 'Mushrooms',
    bodySystem: 'Immunity & Bones',
    headline: 'Mushrooms supply ergothioneine antioxidants and vitamin D to support strong bones and immune cells.',
    keyNutrient: 'Selenium & Vitamin D · Sun-exposed varieties have more'
  },
  {
    food: 'Dates',
    bodySystem: 'Quick Energy & Gut',
    headline: 'Dates give clean natural glucose for immediate stamina along with potassium and gut-friendly fiber.',
    keyNutrient: 'Natural Glucose & Potassium · 2 dates pre-workout'
  },
  {
    food: 'Cinnamon',
    bodySystem: 'Blood Sugar',
    headline: 'Cinnamon helps cells respond better to insulin, keeping blood sugar steadier after carb-rich meals.',
    keyNutrient: 'Cinnamaldehyde · Stir into coffee, oats, or smoothies'
  },
  {
    food: 'Bell Peppers',
    bodySystem: 'Skin & Joints',
    headline: 'Red bell peppers pack even more vitamin C than oranges to strengthen cartilage, skin, and immunity.',
    keyNutrient: 'Vitamin C & Beta-Carotene · Crisp raw or roasted'
  },
  {
    food: 'Chickpeas',
    bodySystem: 'Gut & Satiety',
    headline: 'Chickpeas keep you full longer and nourish beneficial gut microbes with resistant starch and protein.',
    keyNutrient: 'Resistant Starch & Folate · Great roasted or as hummus'
  },
  {
    food: 'Coconut Water',
    bodySystem: 'Electrolytes',
    headline: 'Coconut water restores potassium and sodium naturally after heavy sweating without added syrups.',
    keyNutrient: 'Natural Electrolytes · Ideal post-run rehydration'
  },
  {
    food: 'Cottage Cheese',
    bodySystem: 'Overnight Muscle',
    headline: 'Cottage cheese releases slow-digesting casein protein that repairs muscles steadily while you sleep.',
    keyNutrient: 'Casein Protein & B12 · Smart evening snack'
  },
  {
    food: 'Pineapple',
    bodySystem: 'Digestion & Swelling',
    headline: 'Pineapple contains bromelain enzymes that break down protein efficiently and help calm tissue swelling.',
    keyNutrient: 'Bromelain & Manganese · Supports joint comfort'
  },
  {
    food: 'Papaya',
    bodySystem: 'Gut & Skin',
    headline: 'Papaya delivers papain enzymes for smooth digestion and antioxidants that brighten and repair skin.',
    keyNutrient: 'Papain & Vitamin C · Light morning digestive aid'
  },
  {
    food: 'Brazil Nuts',
    bodySystem: 'Thyroid & Metabolism',
    headline: 'Just one or two Brazil nuts meet your daily selenium needs to keep thyroid metabolism running smoothly.',
    keyNutrient: 'Selenium · 1–2 nuts per day is plenty'
  },
  {
    food: 'Sesame Seeds',
    bodySystem: 'Bones & Joints',
    headline: 'Sesame seeds supply concentrated calcium, copper, and zinc to strengthen bone density and connective tissue.',
    keyNutrient: 'Calcium & Copper · Lightly toasted for flavor'
  },
  {
    food: 'Apples',
    bodySystem: 'Gut & Lungs',
    headline: 'Apples feed healthy gut flora with pectin fiber and contain quercetin that supports lung function.',
    keyNutrient: 'Pectin & Quercetin · Eat with the skin on'
  },
  {
    food: 'Strawberries',
    bodySystem: 'Heart & Skin',
    headline: 'Strawberries boost collagen production and help protect blood vessels with vitamin C and ellagic acid.',
    keyNutrient: 'Vitamin C & Polyphenols · Low-sugar antioxidant boost'
  },
  {
    food: 'Edamame',
    bodySystem: 'Muscles & Bones',
    headline: 'Edamame provides complete plant protein and isoflavones that support lean muscle and bone mineral density.',
    keyNutrient: 'Complete Soy Protein & Folate · Easy protein snack'
  },
  {
    food: 'Sardines',
    bodySystem: 'Bones & Brain',
    headline: 'Sardines pack omega-3s, vitamin D, and bioavailable calcium to fortify bones and protect heart rhythm.',
    keyNutrient: 'Omega-3 & Vitamin D · Nutrient-dense recovery food'
  },
  {
    food: 'Brown Rice',
    bodySystem: 'Energy & Nerves',
    headline: 'Brown rice supplies B vitamins and manganese to convert food into clean cellular energy for workouts.',
    keyNutrient: 'Manganese & B Vitamins · Reliable endurance base'
  },
  {
    food: 'Black Beans',
    bodySystem: 'Heart & Gut',
    headline: 'Black beans strengthen gut health and help regulate blood pressure with fiber, magnesium, and folate.',
    keyNutrient: 'Anthocyanins & Fiber · Steady plant protein'
  },
  {
    food: 'Amla (Gooseberry)',
    bodySystem: 'Immunity & Hair',
    headline: 'Amla delivers ultra-concentrated vitamin C to strengthen immunity, iron absorption, and collagen synthesis.',
    keyNutrient: 'Vitamin C & Tannins · Fresh or warm morning tonic'
  },
  {
    food: 'Moringa Leaves',
    bodySystem: 'Energy & Blood',
    headline: 'Moringa leaves pack iron, calcium, and plant antioxidants that combat fatigue and support cellular repair.',
    keyNutrient: 'Iron, Calcium & Vitamin A · Add to soups or dals'
  },
  {
    food: 'Finger Millet (Ragi)',
    bodySystem: 'Bones & Stamina',
    headline: 'Ragi is exceptionally rich in natural calcium and slow carbs to build bone strength and lasting fullness.',
    keyNutrient: 'Calcium & Slow Carbs · Great morning porridge'
  },
  {
    food: 'Peanut Butter',
    bodySystem: 'Sustained Energy',
    headline: 'Natural peanut butter combines healthy fats, niacin, and protein to curb hunger and stabilize energy.',
    keyNutrient: 'Niacin & Healthy Fats · Pair with banana or toast'
  },
  {
    food: 'Curd & Buttermilk',
    bodySystem: 'Gut & Cooling',
    headline: 'Fresh curd restores friendly gut bacteria, aids mineral absorption, and cools the body after heat training.',
    keyNutrient: 'Live Cultures & B12 · Pairs well with lunch'
  },
  {
    food: 'Cabbage',
    bodySystem: 'Gut & Liver',
    headline: 'Cabbage provides glutamine to nourish the gut lining and sulfur compounds that assist liver detox.',
    keyNutrient: 'Glutamine & Vitamin K · Crunchy raw or fermented'
  },
  {
    food: 'Lemon Water',
    bodySystem: 'Hydration & Kidneys',
    headline: 'Lemon adds natural citrate that helps protect kidney health while making daily hydration refreshing.',
    keyNutrient: 'Citrate & Vitamin C · Great morning hydration habit'
  },
  {
    food: 'Hemp Seeds',
    bodySystem: 'Muscles & Skin',
    headline: 'Hemp seeds offer easily digestible protein and balanced omega-3 and omega-6 fats for calm skin and recovery.',
    keyNutrient: 'Complete Protein & GLA · 2 tbsp on meals'
  },
  {
    food: 'Tofu',
    bodySystem: 'Lean Muscle',
    headline: 'Firm tofu supplies lean plant protein, iron, and calcium to help muscles rebuild without heavy saturated fat.',
    keyNutrient: 'Soy Protein & Calcium · Absorbs spices easily'
  },
  {
    food: 'Cumin Seeds',
    bodySystem: 'Digestion & Iron',
    headline: 'Cumin stimulates digestive enzymes to ease heaviness after meals and adds a gentle boost of dietary iron.',
    keyNutrient: 'Digestive Oils & Iron · Steeped warm or tempered'
  },
  {
    food: 'Fenugreek Seeds',
    bodySystem: 'Blood Sugar & Gut',
    headline: 'Soaked fenugreek seeds deliver soluble fiber that slows sugar spikes and supports smooth digestion.',
    keyNutrient: 'Galactomannan Fiber · Soak a teaspoon overnight'
  },
  {
    food: 'Water & Electrolytes',
    bodySystem: 'Brain & Performance',
    headline: 'Staying hydrated keeps blood volume optimal so your heart pumps easier and your mind stays sharp.',
    keyNutrient: 'Fluid Balance · Sip steadily before thirst hits'
  }
];

const BENEFIT_PALETTES = [
  '#1B7A43',
  '#0F766E',
  '#B44E21',
  '#2554C7',
  '#A85200',
  '#6D28D9',
  '#B81D65',
  '#D61C06',
];

/**
 * Generates a deterministic, non-repeating set of daily food & health benefits for any calendar date.
 */
export function getCuratedDailyBenefits(
  dateStr?: string,
  packOffset: number = 0,
  count: number = 8
): HealthBenefitSlide[] {
  const { serialDay } = getCalendarDayIndex(dateStr);
  const total = MASTER_HEALTH_BENEFITS.length;
  const safeCount = Math.max(1, Math.min(count, total));

  const indices = Array.from({ length: total }, (_, idx) => idx);
  const rng = createDailyRng(serialDay * 8191 + packOffset * 104729 + 53);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  return Array.from({ length: safeCount }, (_, i) => {
    const item = MASTER_HEALTH_BENEFITS[indices[i]];
    return {
      id: `benefit-${serialDay}-${packOffset}-${i}`,
      food: item.food,
      bodySystem: item.bodySystem,
      headline: item.headline,
      keyNutrient: item.keyNutrient,
      accent: BENEFIT_PALETTES[i % BENEFIT_PALETTES.length],
    };
  });
}
