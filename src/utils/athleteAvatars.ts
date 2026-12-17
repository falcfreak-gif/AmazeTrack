// Athlete non-human avatar library: Mascots, Speed Emblems, Cyber Bots, and Geometric Shields

export interface AthleteAvatarPreset {
  id: string;
  name: string;
  category: 'mascot' | 'emblem' | 'cyber' | 'shield';
  svgDataUri: string;
  accentColor: string;
}

// Helper to convert inline SVG string to clean data URI
function svgToUri(svgString: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svgString.trim())}`;
}

// ----------------------------------------------------
// 1. SPEED MASCOTS (Geometric Vector Badges)
// ----------------------------------------------------

const SVG_CYBER_CHEETAH = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1A140F" />
      <stop offset="100%" stop-color="#0D0B0A" />
    </linearGradient>
    <linearGradient id="goldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#E25312" />
      <stop offset="50%" stop-color="#FF6D29" />
      <stop offset="100%" stop-color="#FF8A4C" />
    </linearGradient>
    <linearGradient id="accentGlow" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FF6D29" stop-opacity="0.8" />
      <stop offset="100%" stop-color="#FF6D29" stop-opacity="0" />
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="64" fill="url(#bgGrad)" />
  <circle cx="64" cy="64" r="58" stroke="url(#goldGrad)" stroke-width="2.5" fill="none" opacity="0.4" />
  <circle cx="64" cy="64" r="50" fill="#241C16" />
  <!-- Geometric Cheetah / Predator Head -->
  <polygon points="64,28 78,44 88,40 82,54 94,62 76,74 64,102 52,74 34,62 46,54 40,40 50,44" fill="url(#goldGrad)" />
  <!-- Eye slits glowing cyan -->
  <polygon points="56,58 62,60 56,63" fill="#00F0FF" />
  <polygon points="72,58 66,60 72,63" fill="#00F0FF" />
  <!-- Snout and muzzle lines -->
  <polygon points="64,68 60,78 68,78" fill="#120E0A" />
  <polyline points="46,84 64,100 82,84" stroke="#FFB800" stroke-width="3" stroke-linecap="round" fill="none" />
  <circle cx="64" cy="24" r="2.5" fill="#FFB800" />
</svg>
`;

const SVG_AERO_FALCON = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="falconBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#141820" />
      <stop offset="100%" stop-color="#0A0C10" />
    </linearGradient>
    <linearGradient id="aeroGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#00E5FF" />
      <stop offset="60%" stop-color="#0088FF" />
      <stop offset="100%" stop-color="#7000FF" />
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="64" fill="url(#falconBg)" />
  <circle cx="64" cy="64" r="58" stroke="url(#aeroGrad)" stroke-width="2.5" fill="none" opacity="0.4" />
  <!-- Falcon / Raptor Silhouette Wing & Beak -->
  <path d="M26,76 Q48,34 96,30 Q74,48 78,64 Q86,60 102,64 Q78,74 66,94 Q62,80 50,78 Q36,88 26,76 Z" fill="url(#aeroGrad)" />
  <!-- Eye -->
  <circle cx="72" cy="48" r="3.5" fill="#FFF" />
  <circle cx="73" cy="48" r="1.8" fill="#0A0C10" />
  <polygon points="40,96 64,104 88,96 64,90" fill="#00E5FF" opacity="0.7" />
</svg>
`;

const SVG_APEX_WOLF = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="wolfBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1B1D22" />
      <stop offset="100%" stop-color="#0F1014" />
    </linearGradient>
    <linearGradient id="wolfGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#E2E8F0" />
      <stop offset="50%" stop-color="#94A3B8" />
      <stop offset="100%" stop-color="#475569" />
    </linearGradient>
    <linearGradient id="amberEye" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FF8A4C" />
      <stop offset="100%" stop-color="#FF6D29" />
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="64" fill="url(#wolfBg)" />
  <circle cx="64" cy="64" r="58" stroke="url(#amberEye)" stroke-width="2" fill="none" opacity="0.5" />
  <!-- Polygon Wolf Ears and Face -->
  <polygon points="64,24 74,46 94,36 84,62 96,74 76,82 64,104 52,82 32,74 44,62 34,36 54,46" fill="url(#wolfGrad)" />
  <polygon points="64,36 72,50 64,68 56,50" fill="#1E293B" />
  <!-- Glowing Amber Eyes -->
  <polygon points="52,58 60,62 54,65" fill="url(#amberEye)" />
  <polygon points="76,58 68,62 74,65" fill="url(#amberEye)" />
  <!-- Nose -->
  <polygon points="64,80 60,86 68,86" fill="#0F172A" />
</svg>
`;

const SVG_SHADOW_PANTHER = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="pantherBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#181324" />
      <stop offset="100%" stop-color="#0E0A17" />
    </linearGradient>
    <linearGradient id="purpleGlow" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#C084FC" />
      <stop offset="100%" stop-color="#7E22CE" />
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="64" fill="url(#pantherBg)" />
  <circle cx="64" cy="64" r="58" stroke="url(#purpleGlow)" stroke-width="2.5" fill="none" opacity="0.4" />
  <!-- Panther Head -->
  <polygon points="64,30 80,42 96,38 88,58 98,70 78,82 64,102 50,82 30,70 40,58 32,38 48,42" fill="#2E1065" stroke="url(#purpleGlow)" stroke-width="2" />
  <!-- Eyes Glowing Emerald -->
  <polygon points="52,60 60,63 54,66" fill="#10B981" />
  <polygon points="76,60 68,63 74,66" fill="#10B981" />
  <!-- Whisker speed streaks -->
  <line x1="26" y1="74" x2="44" y2="72" stroke="#C084FC" stroke-width="2" stroke-linecap="round" />
  <line x1="102" y1="74" x2="84" y2="72" stroke="#C084FC" stroke-width="2" stroke-linecap="round" />
</svg>
`;

// ----------------------------------------------------
// 2. KINETIC ATHLETIC EMBLEMS
// ----------------------------------------------------

const SVG_LIGHTNING_BOLT = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="boltBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#241505" />
      <stop offset="100%" stop-color="#0E0802" />
    </linearGradient>
    <linearGradient id="boltGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FF9B66" />
      <stop offset="45%" stop-color="#FF6D29" />
      <stop offset="100%" stop-color="#E25312" />
    </linearGradient>
    <filter id="glow">
      <feGaussianBlur stdDeviation="3" result="blur" />
      <feMerge>
        <feMergeNode in="blur" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
  </defs>
  <rect width="128" height="128" rx="64" fill="url(#boltBg)" />
  <circle cx="64" cy="64" r="56" stroke="url(#boltGrad)" stroke-width="2" fill="none" opacity="0.3" />
  <!-- High Voltage Bolt -->
  <polygon points="72,18 36,68 62,68 54,110 92,58 66,58" fill="url(#boltGrad)" filter="url(#glow)" />
</svg>
`;

const SVG_SOLAR_FLAME = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="flameBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#260C08" />
      <stop offset="100%" stop-color="#0F0503" />
    </linearGradient>
    <linearGradient id="flameGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFD600" />
      <stop offset="50%" stop-color="#FF4D00" />
      <stop offset="100%" stop-color="#B30000" />
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="64" fill="url(#flameBg)" />
  <circle cx="64" cy="64" r="56" stroke="#FF4D00" stroke-width="2" fill="none" opacity="0.3" />
  <!-- Triple layered flame -->
  <path d="M64,18 C78,42 96,62 96,82 C96,100 82,112 64,112 C46,112 32,100 32,82 C32,58 54,42 64,18 Z" fill="url(#flameGrad)" />
  <path d="M64,48 C72,62 82,74 82,86 C82,98 74,106 64,106 C54,106 46,98 46,86 C46,70 60,60 64,48 Z" fill="#FFE500" opacity="0.9" />
  <path d="M64,74 C68,82 72,90 72,96 C72,102 68,105 64,105 C60,105 56,102 56,96 C56,88 62,80 64,74 Z" fill="#FFFFFF" />
</svg>
`;

const SVG_CYBER_VISOR = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="visorBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#14171E" />
      <stop offset="100%" stop-color="#0B0D11" />
    </linearGradient>
    <linearGradient id="visorGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#FF6D29" />
      <stop offset="50%" stop-color="#FF8A4C" />
      <stop offset="100%" stop-color="#00F0FF" />
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="64" fill="url(#visorBg)" />
  <circle cx="64" cy="64" r="56" stroke="url(#visorGrad)" stroke-width="2" fill="none" opacity="0.4" />
  <!-- Aerodynamic Helmet Silhouette -->
  <path d="M34,60 C34,36 48,26 64,26 C80,26 94,36 94,60 C94,76 86,96 64,104 C42,96 34,76 34,60 Z" fill="#202531" stroke="#333D4F" stroke-width="2" />
  <!-- Curved Speed Visor HUD -->
  <path d="M38,54 C48,46 80,46 90,54 L86,72 C78,80 50,80 42,72 Z" fill="url(#visorGrad)" />
  <!-- HUD scanline -->
  <line x1="44" y1="62" x2="84" y2="62" stroke="#FFFFFF" stroke-width="2" opacity="0.85" stroke-linecap="round" />
</svg>
`;

const SVG_ALPINE_PEAK = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="peakBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0E1B26" />
      <stop offset="100%" stop-color="#060C12" />
    </linearGradient>
    <linearGradient id="peakGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#38BDF8" />
      <stop offset="100%" stop-color="#0284C7" />
    </linearGradient>
    <linearGradient id="sunGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FF8A4C" />
      <stop offset="100%" stop-color="#FF6D29" />
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="64" fill="url(#peakBg)" />
  <!-- Rising Dawn Sun -->
  <circle cx="64" cy="46" r="22" fill="url(#sunGrad)" />
  <!-- Geometric Mountain Range -->
  <polygon points="64,36 98,98 30,98" fill="url(#peakGrad)" />
  <polygon points="64,36 78,98 50,98" fill="#E0F2FE" opacity="0.95" />
  <polygon points="64,36 70,60 64,54 58,62" fill="#FFFFFF" />
  <!-- Foothill peaks -->
  <polygon points="26,70 52,102 12,102" fill="#0369A1" opacity="0.8" />
  <polygon points="102,70 120,102 80,102" fill="#075985" opacity="0.8" />
</svg>
`;

const SVG_SONIC_PULSE = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="pulseBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#161514" />
      <stop offset="100%" stop-color="#090808" />
    </linearGradient>
    <linearGradient id="neonOrange" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FF8A4C" />
      <stop offset="100%" stop-color="#FF0055" />
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="64" fill="url(#pulseBg)" />
  <!-- Concentric Speed Rings with Dynamic Stride Gap -->
  <circle cx="64" cy="64" r="50" stroke="url(#neonOrange)" stroke-width="3" stroke-dasharray="16 8" fill="none" opacity="0.35" />
  <circle cx="64" cy="64" r="38" stroke="url(#neonOrange)" stroke-width="4" stroke-dasharray="24 6" fill="none" opacity="0.65" />
  <circle cx="64" cy="64" r="26" stroke="#FF6D29" stroke-width="5" fill="none" />
  <circle cx="64" cy="64" r="12" fill="#FFF" />
</svg>
`;

const SVG_NITRO_SHIELD = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="shieldBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1E1924" />
      <stop offset="100%" stop-color="#0B090E" />
    </linearGradient>
    <linearGradient id="shieldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#A855F7" />
      <stop offset="50%" stop-color="#EC4899" />
      <stop offset="100%" stop-color="#FF6D29" />
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="64" fill="url(#shieldBg)" />
  <!-- Shield Crest -->
  <path d="M64,22 L98,36 L98,68 C98,90 64,108 64,108 C64,108 30,90 30,68 L30,36 Z" fill="#2A1B38" stroke="url(#shieldGrad)" stroke-width="3" />
  <!-- Inner Wings / Chevron -->
  <path d="M64,36 L86,46 L86,66 C86,80 64,94 64,94 C64,94 42,80 42,66 L42,46 Z" fill="url(#shieldGrad)" opacity="0.85" />
  <polygon points="64,50 72,66 64,78 56,66" fill="#FFFFFF" />
</svg>
`;

// ----------------------------------------------------
// 3. CYBER BOTS & VECTOR MECHANISMS (DiceBear API)
// ----------------------------------------------------
const DICEBEAR_ROBOT_TURBO = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=TurboCheetah&backgroundColor=1c1a17&radius=50`;
const DICEBEAR_ROBOT_AERO = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=AeroPacer&backgroundColor=1c1a17&radius=50`;
const DICEBEAR_ROBOT_VOLT = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=VoltStride&backgroundColor=1c1a17&radius=50`;
const DICEBEAR_ROBOT_MECHA = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=MechaRunner&backgroundColor=1c1a17&radius=50`;
const DICEBEAR_SHAPE_APEX = `https://api.dicebear.com/9.x/shapes/svg?seed=ApexStride&backgroundColor=1c1a17&radius=50`;
const DICEBEAR_SHAPE_KINETIC = `https://api.dicebear.com/9.x/shapes/svg?seed=KineticSpeed&backgroundColor=1c1a17&radius=50`;
const DICEBEAR_IDENTICON_MATRIX = `https://api.dicebear.com/9.x/identicon/svg?seed=RUN8Elite&backgroundColor=1c1a17&radius=50`;
const DICEBEAR_RINGS_VORTEX = `https://api.dicebear.com/9.x/rings/svg?seed=OrbitSprint&backgroundColor=1c1a17&radius=50`;

// Export the complete, non-human catalog
export const NON_HUMAN_ATHLETE_AVATARS: AthleteAvatarPreset[] = [
  // ⚡ Speed Mascots
  {
    id: 'cyber-cheetah',
    name: 'Cyber Cheetah',
    category: 'mascot',
    svgDataUri: svgToUri(SVG_CYBER_CHEETAH),
    accentColor: '#FF9E00',
  },
  {
    id: 'aero-falcon',
    name: 'Aero Falcon',
    category: 'mascot',
    svgDataUri: svgToUri(SVG_AERO_FALCON),
    accentColor: '#00E5FF',
  },
  {
    id: 'apex-wolf',
    name: 'Apex Wolf',
    category: 'mascot',
    svgDataUri: svgToUri(SVG_APEX_WOLF),
    accentColor: '#94A3B8',
  },
  {
    id: 'shadow-panther',
    name: 'Shadow Panther',
    category: 'mascot',
    svgDataUri: svgToUri(SVG_SHADOW_PANTHER),
    accentColor: '#C084FC',
  },

  // 🔥 Kinetic Athletic Emblems
  {
    id: 'lightning-bolt',
    name: 'Volt Bolt',
    category: 'emblem',
    svgDataUri: svgToUri(SVG_LIGHTNING_BOLT),
    accentColor: '#FFE500',
  },
  {
    id: 'solar-flame',
    name: 'Solar Blaze',
    category: 'emblem',
    svgDataUri: svgToUri(SVG_SOLAR_FLAME),
    accentColor: '#FF4D00',
  },
  {
    id: 'cyber-visor',
    name: 'HUD Visor',
    category: 'emblem',
    svgDataUri: svgToUri(SVG_CYBER_VISOR),
    accentColor: '#FF9E00',
  },
  {
    id: 'alpine-peak',
    name: 'Alpine Peak',
    category: 'emblem',
    svgDataUri: svgToUri(SVG_ALPINE_PEAK),
    accentColor: '#38BDF8',
  },
  {
    id: 'sonic-pulse',
    name: 'Sonic Pulse',
    category: 'emblem',
    svgDataUri: svgToUri(SVG_SONIC_PULSE),
    accentColor: '#FF8A4C',
  },
  {
    id: 'nitro-shield',
    name: 'Nitro Shield',
    category: 'emblem',
    svgDataUri: svgToUri(SVG_NITRO_SHIELD),
    accentColor: '#EC4899',
  },

  // 🤖 Cyber Runner Bots (DiceBear)
  {
    id: 'bot-turbo',
    name: 'Turbo Bot',
    category: 'cyber',
    svgDataUri: DICEBEAR_ROBOT_TURBO,
    accentColor: '#F59E0B',
  },
  {
    id: 'bot-aero',
    name: 'Aero Pacer',
    category: 'cyber',
    svgDataUri: DICEBEAR_ROBOT_AERO,
    accentColor: '#06B6D4',
  },
  {
    id: 'bot-volt',
    name: 'Volt Stride',
    category: 'cyber',
    svgDataUri: DICEBEAR_ROBOT_VOLT,
    accentColor: '#10B981',
  },
  {
    id: 'bot-mecha',
    name: 'Mecha Runner',
    category: 'cyber',
    svgDataUri: DICEBEAR_ROBOT_MECHA,
    accentColor: '#8B5CF6',
  },

  // 🔷 Geometric & Shields
  {
    id: 'shape-apex',
    name: 'Apex Prism',
    category: 'shield',
    svgDataUri: DICEBEAR_SHAPE_APEX,
    accentColor: '#F43F5E',
  },
  {
    id: 'shape-kinetic',
    name: 'Kinetic Matrix',
    category: 'shield',
    svgDataUri: DICEBEAR_SHAPE_KINETIC,
    accentColor: '#3B82F6',
  },
  {
    id: 'identicon-matrix',
    name: 'Cyber Grid',
    category: 'shield',
    svgDataUri: DICEBEAR_IDENTICON_MATRIX,
    accentColor: '#10B981',
  },
  {
    id: 'rings-vortex',
    name: 'Orbit Sprint',
    category: 'shield',
    svgDataUri: DICEBEAR_RINGS_VORTEX,
    accentColor: '#FF6D29',
  },
];

/**
 * Generate a personalized vector athlete monogram badge
 */
export function generateAthleteMonogramUri(name: string, theme: 'solar' | 'volt' | 'neon' | 'cyber' = 'solar'): string {
  const initial = (name && name.trim() ? name.trim().charAt(0) : 'R').toUpperCase();
  
  const gradients = {
    solar: { stop1: '#FF8A4C', stop2: '#FF6D29', bg1: '#231815', bg2: '#161316' },
    volt: { stop1: '#00F0FF', stop2: '#0070F3', bg1: '#0E1724', bg2: '#060A10' },
    neon: { stop1: '#10B981', stop2: '#84CC16', bg1: '#0E1E16', bg2: '#060E0A' },
    cyber: { stop1: '#C084FC', stop2: '#EC4899', bg1: '#1A0E24', bg2: '#0B0610' },
  };

  const g = gradients[theme] || gradients.solar;

  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="monoBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${g.bg1}" />
      <stop offset="100%" stop-color="${g.bg2}" />
    </linearGradient>
    <linearGradient id="monoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${g.stop1}" />
      <stop offset="100%" stop-color="${g.stop2}" />
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="64" fill="url(#monoBg)" />
  <circle cx="64" cy="64" r="56" stroke="url(#monoGrad)" stroke-width="2.5" fill="none" opacity="0.4" />
  <circle cx="64" cy="64" r="46" stroke="url(#monoGrad)" stroke-width="1.5" stroke-dasharray="6 4" fill="none" opacity="0.25" />
  <!-- Stylized Monogram Letter -->
  <text x="64" y="78" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="900" font-size="52" fill="url(#monoGrad)" text-anchor="middle">
    ${initial}
  </text>
  <!-- Kinetic Crown Indicator -->
  <polygon points="64,22 68,28 60,28" fill="${g.stop2}" />
</svg>
`;
  return svgToUri(svg);
}
