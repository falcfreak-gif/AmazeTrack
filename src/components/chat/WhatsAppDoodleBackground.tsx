import React from 'react';

/**
 * WhatsAppDoodleBackground
 * Handcrafted repeating doodle wallpaper pattern inspired by WhatsApp's iconic chat background,
 * customized with running, athlete, and messaging doodles (shoes, stopwatch, water bottle, 
 * chat bubbles, trophy, hearts, coffee, stars, etc.).
 * 
 * Uses an SVG pattern for crisp, vector rendering on any display density with zero external asset loading.
 */
export function WhatsAppDoodleBackground({
  className = '',
  opacity = 0.055
}: {
  className?: string;
  opacity?: number;
}) {
  return (
    <div
      className={`absolute inset-0 pointer-events-none select-none overflow-hidden bg-[#0B0D0F] ${className}`}
      aria-hidden="true"
    >
      {/* Subtle dark ambient vignette for WhatsApp dark wallpaper depth */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/35 pointer-events-none" />

      {/* Repeating SVG Doodle Pattern */}
      <svg
        className="w-full h-full text-white pointer-events-none"
        style={{ opacity }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern 
            id="whatsapp-chat-doodles" 
            width="320" 
            height="320" 
            patternUnits="userSpaceOnUse"
          >
            <g 
              fill="none" 
              stroke="currentColor" 
              strokeWidth="1.4" 
              strokeLinecap="round" 
              strokeLinejoin="round"
            >
              {/* 1. Running Sneaker / Shoe (x: 24, y: 32) */}
              <g transform="translate(18, 22)">
                <path d="M 6 26 C 14 27 28 27 38 23 C 43 21 46 17 46 13 C 43 11 36 9 30 9 L 22 4 L 14 4 L 10 12 Z" />
                <path d="M 6 26 L 40 26 C 44 26 46 22 46 18" />
                <path d="M 19 8 L 25 14 M 22 6 L 28 12" />
                <circle cx="9" cy="18" r="1.5" fill="currentColor" />
              </g>

              {/* 2. Stopwatch with pusher & hands (x: 104, y: 26) */}
              <g transform="translate(98, 20)">
                <circle cx="16" cy="18" r="13" />
                <path d="M 16 5 L 16 1 M 12 1 L 20 1" />
                <path d="M 25 8 L 27 6" />
                <path d="M 16 18 L 16 11 M 16 18 L 21 21" />
                <circle cx="16" cy="18" r="1.5" fill="currentColor" />
              </g>

              {/* 3. WhatsApp Style Speech Bubble (x: 180, y: 24) */}
              <g transform="translate(175, 18)">
                <rect x="2" y="2" width="28" height="20" rx="6" />
                <path d="M 8 22 L 3 27 L 8 21" />
                <path d="M 8 9 L 24 9 M 8 15 L 18 15" />
              </g>

              {/* 4. Sports Water Bottle (x: 256, y: 20) */}
              <g transform="translate(250, 16)">
                <rect x="6" y="2" width="10" height="5" rx="1.5" />
                <path d="M 9 2 L 9 0 L 13 0 L 13 2" />
                <path d="M 4 7 L 18 7 L 17 32 C 17 35 5 35 5 32 Z" />
                <path d="M 5 15 L 17 15 M 5 21 L 17 21" />
              </g>

              {/* 5. Runner Heart with Pulse (x: 35, y: 92) */}
              <g transform="translate(28, 86)">
                <path d="M 14 6 C 14 0 5 -2 5 5 C 5 13 14 20 14 20 C 14 20 23 13 23 5 C 23 -2 14 0 14 6 Z" />
                <path d="M 3 10 L 8 10 L 11 5 L 15 15 L 18 10 L 25 10" strokeWidth="1.2" />
              </g>

              {/* 6. Coffee Mug with Steam (x: 120, y: 94) */}
              <g transform="translate(114, 88)">
                <path d="M 4 8 L 22 8 L 20 23 C 20 27 6 27 6 23 Z" />
                <path d="M 21 11 C 26 11 26 20 20 20" />
                <path d="M 9 4 C 9 1 11 1 11 -2 M 15 4 C 15 1 17 1 17 -2" strokeWidth="1.1" />
              </g>

              {/* 7. Lightning Speed Bolt (x: 204, y: 90) */}
              <g transform="translate(200, 84)">
                <path d="M 12 1 L 2 15 L 10 15 L 6 27 L 20 11 L 12 11 Z" fill="currentColor" fillOpacity="0.15" />
              </g>

              {/* 8. Star Burst / Sparkle (x: 275, y: 88) */}
              <g transform="translate(270, 82)">
                <path d="M 10 0 L 12 7 L 19 10 L 12 13 L 10 20 L 8 13 L 1 10 L 8 7 Z" />
              </g>

              {/* 9. Winner Trophy (x: 22, y: 156) */}
              <g transform="translate(16, 150)">
                <path d="M 4 2 L 22 2 C 22 14 17 18 13 18 C 9 18 4 14 4 2 Z" />
                <path d="M 4 5 C -1 5 -1 13 5 13 M 22 5 C 27 5 27 13 21 13" />
                <path d="M 13 18 L 13 24 M 7 24 L 19 24" />
                <circle cx="13" cy="8" r="2" fill="currentColor" />
              </g>

              {/* 10. Map Route Pin (x: 95, y: 154) */}
              <g transform="translate(88, 148)">
                <path d="M 13 2 C 7 2 3 6 3 12 C 3 19 13 28 13 28 C 13 28 23 19 23 12 C 23 6 19 2 13 2 Z" />
                <circle cx="13" cy="11" r="3.5" />
              </g>

              {/* 11. WhatsApp Style Smiley Face (x: 168, y: 155) */}
              <g transform="translate(162, 148)">
                <circle cx="14" cy="14" r="12" />
                <path d="M 9 11 L 11 11 M 17 11 L 19 11" strokeWidth="2" />
                <path d="M 8 16 C 11 21 17 21 20 16" />
              </g>

              {/* 12. Music Double Notes ♫ (x: 242, y: 152) */}
              <g transform="translate(238, 145)">
                <ellipse cx="6" cy="19" rx="3.5" ry="2.5" transform="rotate(-15 6 19)" fill="currentColor" />
                <ellipse cx="20" cy="15" rx="3.5" ry="2.5" transform="rotate(-15 20 15)" fill="currentColor" />
                <path d="M 9 18 L 9 3 L 23 0 L 23 14 M 9 6 L 23 3" />
              </g>

              {/* 13. Runner Figure in Motion (x: 32, y: 224) */}
              <g transform="translate(26, 218)">
                <circle cx="15" cy="4" r="3.5" />
                <path d="M 14 8 L 10 18 L 4 25 M 10 18 L 17 25 L 23 23" />
                <path d="M 12 11 L 5 14 M 12 11 L 19 12 L 22 8" />
              </g>

              {/* 14. 5-Point Cute Star (x: 105, y: 226) */}
              <g transform="translate(100, 220)">
                <polygon points="12,1 15,8 23,9 17,14 19,22 12,18 5,22 7,14 1,9 9,8" />
              </g>

              {/* 15. Energy Flame (x: 174, y: 225) */}
              <g transform="translate(168, 218)">
                <path d="M 11 24 C 4 24 2 18 5 11 C 7 6 10 4 10 -1 C 15 2 20 8 19 14 C 20 12 20 9 24 11 C 27 17 23 24 11 24 Z" />
                <path d="M 11 20 C 8 20 7 16 9 13 C 11 11 12 9 12 7 C 14 9 16 12 15 15 C 16 17 14 20 11 20 Z" fill="currentColor" fillOpacity="0.2" />
              </g>

              {/* 16. Finish Flag / Checkered Pennant (x: 248, y: 222) */}
              <g transform="translate(242, 215)">
                <path d="M 4 2 L 4 28" />
                <path d="M 4 4 L 24 10 L 4 17 Z" />
                <path d="M 14 7 L 14 13 M 4 10 L 24 10" strokeWidth="1" />
              </g>

              {/* 17. Sunrise / Morning Run Sun (x: 290, y: 160) */}
              <g transform="translate(284, 154)">
                <circle cx="12" cy="12" r="6" />
                <path d="M 12 2 L 12 0 M 12 24 L 12 22 M 2 12 L 0 12 M 24 12 L 22 12 M 5 5 L 3 3 M 21 21 L 19 19 M 5 19 L 3 21 M 21 5 L 19 7" strokeWidth="1.2" />
              </g>

              {/* 18. Fitness Dumbbell (x: 65, y: 278) */}
              <g transform="translate(58, 272)">
                <path d="M 4 11 L 24 11" strokeWidth="2" />
                <rect x="1" y="5" width="3" height="12" rx="1.5" fill="currentColor" />
                <rect x="24" y="5" width="3" height="12" rx="1.5" fill="currentColor" />
                <rect x="4" y="7" width="2" height="8" rx="1" />
                <rect x="22" y="7" width="2" height="8" rx="1" />
              </g>

              {/* 19. Crown / Champion (x: 145, y: 280) */}
              <g transform="translate(138, 274)">
                <path d="M 2 15 L 4 3 L 10 9 L 16 1 L 22 9 L 28 3 L 30 15 Z" />
                <circle cx="4" cy="3" r="1" fill="currentColor" />
                <circle cx="16" cy="1" r="1" fill="currentColor" />
                <circle cx="28" cy="3" r="1" fill="currentColor" />
              </g>

              {/* 20. Cute Headphones / Audio (x: 228, y: 278) */}
              <g transform="translate(222, 272)">
                <path d="M 3 15 C 3 6 21 6 21 15" />
                <rect x="1" y="12" width="4" height="8" rx="2" fill="currentColor" fillOpacity="0.2" />
                <rect x="19" y="12" width="4" height="8" rx="2" fill="currentColor" fillOpacity="0.2" />
              </g>

              {/* 21. Finisher Medal Ribbon (x: 290, y: 276) */}
              <g transform="translate(284, 270)">
                <circle cx="10" cy="16" r="6" />
                <path d="M 7 10 L 3 2 M 13 10 L 17 2" />
                <polygon points="10,13 11,15 13,15 11,17 12,19 10,18 8,19 9,17 7,15 9,15" strokeWidth="0.8" />
              </g>

              {/* Scattered WhatsApp Doodle Accent Dots & Crosses */}
              <g strokeWidth="1.2" opacity="0.75">
                {/* Crosses '+' */}
                <path d="M 68 38 L 74 38 M 71 35 L 71 41" />
                <path d="M 152 48 L 158 48 M 155 45 L 155 51" />
                <path d="M 228 35 L 234 35 M 231 32 L 231 38" />
                <path d="M 80 102 L 86 102 M 83 99 L 83 105" />
                <path d="M 172 108 L 178 108 M 175 105 L 175 111" />
                <path d="M 252 98 L 258 98 M 255 95 L 255 101" />
                <path d="M 58 172 L 64 172 M 61 169 L 61 175" />
                <path d="M 138 165 L 144 165 M 141 162 L 141 168" />
                <path d="M 218 174 L 224 174 M 221 171 L 221 177" />
                <path d="M 78 238 L 84 238 M 81 235 L 81 241" />
                <path d="M 148 232 L 154 232 M 151 229 L 151 235" />
                <path d="M 224 236 L 230 236 M 227 233 L 227 239" />
                <path d="M 108 288 L 114 288 M 111 285 L 111 291" />
                <path d="M 195 285 L 201 285 M 198 282 L 198 288" />

                {/* Stippled Dots '•' */}
                <circle cx="48" cy="62" r="1.2" fill="currentColor" />
                <circle cx="132" cy="55" r="1.2" fill="currentColor" />
                <circle cx="218" cy="58" r="1.2" fill="currentColor" />
                <circle cx="295" cy="52" r="1.2" fill="currentColor" />
                <circle cx="62" cy="128" r="1.2" fill="currentColor" />
                <circle cx="145" cy="125" r="1.2" fill="currentColor" />
                <circle cx="230" cy="120" r="1.2" fill="currentColor" />
                <circle cx="42" cy="195" r="1.2" fill="currentColor" />
                <circle cx="118" cy="192" r="1.2" fill="currentColor" />
                <circle cx="198" cy="190" r="1.2" fill="currentColor" />
                <circle cx="272" cy="186" r="1.2" fill="currentColor" />
                <circle cx="16" cy="265" r="1.2" fill="currentColor" />
                <circle cx="92" cy="262" r="1.2" fill="currentColor" />
                <circle cx="180" cy="265" r="1.2" fill="currentColor" />
                <circle cx="260" cy="260" r="1.2" fill="currentColor" />
                <circle cx="310" cy="235" r="1.2" fill="currentColor" />
              </g>
            </g>
          </pattern>
        </defs>

        {/* Fill the whole container with the repeating WhatsApp doodle pattern */}
        <rect width="100%" height="100%" fill="url(#whatsapp-chat-doodles)" />
      </svg>
    </div>
  );
}
