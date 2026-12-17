import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';

interface RunStartAnimationProps {
  mode: 'solo' | 'duo';
  countdown: number | null;
  partnerName?: string | null;
  activityLabel?: string | null;
  onSkip: () => void;
}

interface AnimatedSprinterProps {
  color: string;
  glowColor: string;
  strideDuration: number;
  phaseDelay?: number;
  isGo: boolean;
  scale?: number;
}

/**
 * Biomechanically accurate articulated SVG sprinter (facing right).
 *
 * Coordinate convention in SVG (+X forward/right, +Y down):
 * - Positive rotate(deg) swings clockwise (backward/left).
 * - Negative rotate(deg) swings counter-clockwise (forward/right).
 * - Knees bend backward (+deg relative to thigh); elbows bend forward (-deg relative to upper arm).
 * - Contralateral sync: when the front leg drives forward (-deg), the front arm drives back (+deg)
 *   and the back arm punches forward (-deg), switching smoothly every half stride cycle.
 */
function AnimatedSprinter({
  color,
  glowColor,
  strideDuration,
  phaseDelay = 0,
  isGo,
  scale = 1,
}: AnimatedSprinterProps) {
  // Joint anchor points in local 100x108 space
  const hipX = 44;
  const hipY = 58;
  const shoulderX = 53;
  const shoulderY = 35;
  const thighLen = 18.5;
  const shinLen = 17.5;
  const upperArmLen = 13;
  const forearmLen = 12;

  // Negative delays keep all limbs immediately in fluid mid-stride from frame 0,
  // with back limbs strictly 180deg (0.5 cycle) out of phase with front limbs.
  const frontDelay = `${-phaseDelay}s`;
  const backDelay = `${-(phaseDelay + strideDuration * 0.5)}s`;
  const dur = `${strideDuration}s`;

  return (
    <motion.g
      animate={
        isGo
          ? { x: [0, 34], y: [0, -5], opacity: [1, 0.92] }
          : { x: 0, y: 0, opacity: 1 }
      }
      transition={isGo ? { duration: 0.45, ease: [0.22, 1, 0.36, 1] } : { duration: 0.2 }}
    >
      <g transform={`scale(${scale})`}>
        {/* Ground shadow — widens on stance (25%, 75%), tightens during flight (0%, 50%) */}
        <g transform="translate(48, 96)">
          <ellipse
            cx="0"
            cy="0"
            rx="18"
            ry="3"
            fill={glowColor}
            className="rt-joint"
            style={{
              animation: `rt-shadow-pulse ${dur} linear ${frontDelay} infinite`,
            }}
          />
          <ellipse
            cx="-1"
            cy="0"
            rx="10"
            ry="2.2"
            fill="none"
            stroke={color}
            strokeWidth="1.2"
            className="rt-joint"
            style={{
              animation: `rt-footstrike-ripple ${dur} linear ${frontDelay} infinite`,
            }}
          />
        </g>

        {/* Whole body vertical flight/stance oscillation (2 cycles per full L+R stride) */}
        <g transform={`translate(${hipX}, ${hipY})`}>
          <g
            className="rt-joint"
            style={{
              animation: `rt-body-bob ${dur} linear ${frontDelay} infinite`,
            }}
          >
            <g transform={`translate(${-hipX}, ${-hipY})`}>
              {/* ================= BACK ARM (opposite to back leg -> FORWARD at 0%) ================= */}
              <g transform={`translate(${shoulderX - 1.5}, ${shoulderY + 0.5})`}>
                <g
                  className="rt-joint"
                  style={{
                    animation: `rt-upper-arm-cycle ${dur} linear ${backDelay} infinite`,
                  }}
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2={upperArmLen}
                    stroke={color}
                    strokeWidth="4.6"
                    strokeLinecap="round"
                    opacity="0.52"
                  />
                  {/* Back Forearm locked to exact elbow tip (0, upperArmLen) */}
                  <g transform={`translate(0, ${upperArmLen})`}>
                    <g
                      className="rt-joint"
                      style={{
                        animation: `rt-forearm-cycle ${dur} linear ${backDelay} infinite`,
                      }}
                    >
                      <line
                        x1="0"
                        y1="0"
                        x2="0"
                        y2={forearmLen}
                        stroke={color}
                        strokeWidth="4"
                        strokeLinecap="round"
                        opacity="0.52"
                      />
                    </g>
                  </g>
                </g>
              </g>

              {/* ================= BACK LEG (180deg out of phase with front leg) ================= */}
              <g transform={`translate(${hipX - 1}, ${hipY})`}>
                <g
                  className="rt-joint"
                  style={{
                    animation: `rt-thigh-cycle ${dur} linear ${backDelay} infinite`,
                  }}
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2={thighLen}
                    stroke={color}
                    strokeWidth="5.6"
                    strokeLinecap="round"
                    opacity="0.54"
                  />
                  {/* Back Shin locked to exact knee tip (0, thighLen) */}
                  <g transform={`translate(0, ${thighLen})`}>
                    <g
                      className="rt-joint"
                      style={{
                        animation: `rt-shin-cycle ${dur} linear ${backDelay} infinite`,
                      }}
                    >
                      <line
                        x1="0"
                        y1="0"
                        x2="0"
                        y2={shinLen}
                        stroke={color}
                        strokeWidth="4.8"
                        strokeLinecap="round"
                        opacity="0.54"
                      />
                      {/* Running shoe foot tip */}
                      <line
                        x1="0"
                        y1={shinLen}
                        x2="6.2"
                        y2={shinLen + 0.5}
                        stroke={color}
                        strokeWidth="4.2"
                        strokeLinecap="round"
                        opacity="0.54"
                      />
                    </g>
                  </g>
                </g>
              </g>

              {/* ================= TORSO & HEAD (athletic forward sprint posture) ================= */}
              <path
                d={`M ${hipX} ${hipY} Q 47 46 ${shoulderX} ${shoulderY}`}
                fill="none"
                stroke={color}
                strokeWidth="8.2"
                strokeLinecap="round"
              />
              <line
                x1={hipX + 1}
                y1={hipY - 2}
                x2={shoulderX}
                y2={shoulderY + 1}
                stroke="#FFFFFF"
                strokeWidth="1.2"
                strokeLinecap="round"
                opacity="0.22"
              />
              <circle cx="58.5" cy="21.5" r="6.6" fill={color} />

              {/* ================= FRONT LEG ================= */}
              <g transform={`translate(${hipX}, ${hipY})`}>
                <g
                  className="rt-joint"
                  style={{
                    animation: `rt-thigh-cycle ${dur} linear ${frontDelay} infinite`,
                  }}
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2={thighLen}
                    stroke={color}
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                  {/* Front Shin locked to exact knee tip (0, thighLen) */}
                  <g transform={`translate(0, ${thighLen})`}>
                    <g
                      className="rt-joint"
                      style={{
                        animation: `rt-shin-cycle ${dur} linear ${frontDelay} infinite`,
                      }}
                    >
                      <line
                        x1="0"
                        y1="0"
                        x2="0"
                        y2={shinLen}
                        stroke={color}
                        strokeWidth="5"
                        strokeLinecap="round"
                      />
                      {/* Running shoe foot tip */}
                      <line
                        x1="0"
                        y1={shinLen}
                        x2="6.5"
                        y2={shinLen + 0.5}
                        stroke={color}
                        strokeWidth="4.4"
                        strokeLinecap="round"
                      />
                    </g>
                  </g>
                </g>
              </g>

              {/* ================= FRONT ARM (opposite to front leg -> BACK at 0%, FORWARD at 50%) ================= */}
              <g transform={`translate(${shoulderX}, ${shoulderY})`}>
                <g
                  className="rt-joint"
                  style={{
                    animation: `rt-upper-arm-cycle ${dur} linear ${frontDelay} infinite`,
                  }}
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2={upperArmLen}
                    stroke={color}
                    strokeWidth="5"
                    strokeLinecap="round"
                  />
                  {/* Front Forearm locked to exact elbow tip (0, upperArmLen) */}
                  <g transform={`translate(0, ${upperArmLen})`}>
                    <g
                      className="rt-joint"
                      style={{
                        animation: `rt-forearm-cycle ${dur} linear ${frontDelay} infinite`,
                      }}
                    >
                      <line
                        x1="0"
                        y1="0"
                        x2="0"
                        y2={forearmLen}
                        stroke={color}
                        strokeWidth="4.2"
                        strokeLinecap="round"
                      />
                    </g>
                  </g>
                </g>
              </g>
            </g>
          </g>
        </g>
      </g>
    </motion.g>
  );
}

export const RunStartAnimation: React.FC<RunStartAnimationProps> = ({
  mode,
  countdown,
  partnerName,
  activityLabel,
  onSkip,
}) => {
  if (typeof document === 'undefined') return null;

  const isDuo = mode === 'duo';
  const isGo = !countdown || countdown <= 0;
  const partnerFirst = partnerName ? partnerName.trim().split(' ')[0] : 'Partner';

  // Constant ~194 spm elite running cadence so limbs stay 100% seamless across 3-2-1-GO without restarting
  const strideDuration = 0.62;

  // Progress ring fraction (3 -> 33%, 2 -> 66%, 1 -> 92%, GO -> 100%)
  const ringProgress = isGo ? 1 : countdown === 1 ? 0.92 : countdown === 2 ? 0.64 : 0.34;
  const ringCircumference = 2 * Math.PI * 82;

  const cueText = isGo
    ? isDuo
      ? 'Go Together!'
      : `Start ${activityLabel || 'Session'}!`
    : countdown === 1
      ? 'Ready to Launch'
      : countdown === 2
        ? isDuo
          ? 'Live Sync Locked'
          : 'Find Your Rhythm'
        : isDuo
          ? `Syncing with ${partnerFirst}`
          : 'Locking GPS Signal';

  const speedStreaks = [
    { top: '26%', width: 42, delay: 0, dur: strideDuration * 0.95, opacity: 0.38 },
    { top: '44%', width: 64, delay: 0.16, dur: strideDuration * 0.8, opacity: 0.52 },
    { top: '62%', width: 36, delay: 0.31, dur: strideDuration * 1.05, opacity: 0.32 },
    { top: '76%', width: 54, delay: 0.09, dur: strideDuration * 0.88, opacity: 0.42 },
  ];

  const overlay = (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      onClick={onSkip}
      className="fixed inset-0 z-[110] h-app-viewport bg-[#0A0A0A] flex flex-col items-center justify-between px-5 pt-[calc(2rem+var(--safe-top))] pb-[calc(1.75rem+var(--safe-bottom))] text-white cursor-pointer select-none overflow-hidden"
    >
      {/* Top Mode Indicator */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 flex flex-col items-center gap-1.5"
      >
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#141414] border border-[#262626]">
          <span
            className="w-2 h-2 rounded-full animate-pulse"
            style={{ backgroundColor: isDuo ? '#A1A1AA' : '#FFFFFF' }}
          />
          <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-white">
            {isDuo
              ? `Duo ${activityLabel || 'Running'} · ${partnerFirst}`
              : `Solo ${activityLabel || 'Running'}`}
          </span>
        </div>
      </motion.div>

      {/* Center Kinetic Stage: Animated Track Circle + Running Figure(s) + Countdown */}
      <div className="relative z-10 flex flex-col items-center justify-center w-full max-w-[320px]">
        {/* Circular Track Medallion */}
        <div className="relative w-[196px] h-[196px] min-[375px]:w-[216px] min-[375px]:h-[216px] flex items-center justify-center mb-6">
          {/* Expanding pulse wave on each countdown tick / GO burst */}
          <motion.div
            key={`pulse-${countdown ?? 'go'}`}
            initial={{ scale: 0.84, opacity: 0.5 }}
            animate={{ scale: isGo ? 1.48 : 1.24, opacity: 0 }}
            transition={{ duration: isGo ? 0.55 : 0.78, ease: 'easeOut' }}
            className="absolute inset-0 rounded-full border pointer-events-none"
            style={{
              borderColor: isGo
                ? 'rgba(255, 255, 255, 0.75)'
                : 'rgba(255, 255, 255, 0.3)',
            }}
          />

          {/* Flat Charcoal Circular Stage */}
          <div className="absolute inset-2 rounded-full bg-[#141414] border border-[#262626] overflow-hidden">
            {/* Streaming Wind / Speed Lines */}
            {speedStreaks.map((s, idx) => (
              <motion.div
                key={idx}
                className="absolute right-[-30%] h-[1.5px] rounded-full"
                style={{
                  top: s.top,
                  width: s.width,
                  background:
                    isDuo && idx % 2 === 1
                      ? 'linear-gradient(90deg, rgba(161,161,170,0) 0%, rgba(161,161,170,0.75) 100%)'
                      : 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.85) 100%)',
                }}
                animate={{
                  x: ['0%', '-340%'],
                  opacity: [0, s.opacity, 0],
                }}
                transition={{
                  duration: s.dur,
                  repeat: Infinity,
                  delay: s.delay,
                  ease: 'linear',
                }}
              />
            ))}

            {/* Animated Track Horizon & Scrolling Pace Dashes */}
            <div className="absolute bottom-[27%] inset-x-0 h-[1px] bg-[#262626]" />
            <motion.div
              className="absolute bottom-[22%] left-0 flex items-center gap-4 w-[240%]"
              animate={{ x: ['0%', '-50%'] }}
              transition={{
                duration: strideDuration * 1.15,
                repeat: Infinity,
                ease: 'linear',
              }}
            >
              {Array.from({ length: 14 }).map((_, i) => (
                <span
                  key={i}
                  className="h-[2px] w-4 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      isDuo && i % 2 === 1
                        ? 'rgba(161, 161, 170, 0.45)'
                        : 'rgba(255, 255, 255, 0.35)',
                  }}
                />
              ))}
            </motion.div>

            {/* Running Motion SVG Stage */}
            <div className="absolute inset-0 flex items-center justify-center pb-2">
              <svg
                viewBox={isDuo ? '0 0 156 108' : '0 0 100 108'}
                className={isDuo ? 'w-[144px] h-[100px] sm:w-[156px] sm:h-[108px]' : 'w-[104px] h-[104px] sm:w-[112px] sm:h-[112px]'}
                aria-hidden="true"
              >
                {isDuo ? (
                  <>
                    {/* Synchronized tandem pace tether between runners */}
                    <motion.line
                      x1="54"
                      y1="44"
                      x2="96"
                      y2="48"
                      stroke="#71717A"
                      strokeWidth="1.6"
                      strokeDasharray="3 3"
                      animate={{ opacity: [0.35, 0.85, 0.35] }}
                      transition={{ duration: strideDuration, repeat: Infinity, ease: 'easeInOut' }}
                    />

                    {/* Partner Sprinter (Silver Grey) */}
                    <g transform="translate(8, -2)">
                      <AnimatedSprinter
                        color="#A1A1AA"
                        glowColor="rgba(161, 161, 170, 0.35)"
                        strideDuration={strideDuration}
                        phaseDelay={strideDuration * 0.25}
                        isGo={isGo}
                        scale={0.86}
                      />
                    </g>

                    {/* User Sprinter (Pure White) */}
                    <g transform="translate(52, 4)">
                      <AnimatedSprinter
                        color="#FFFFFF"
                        glowColor="rgba(255, 255, 255, 0.4)"
                        strideDuration={strideDuration}
                        phaseDelay={0}
                        isGo={isGo}
                        scale={0.92}
                      />
                    </g>
                  </>
                ) : (
                  <AnimatedSprinter
                    color="#FFFFFF"
                    glowColor="rgba(255, 255, 255, 0.4)"
                    strideDuration={strideDuration}
                    isGo={isGo}
                    scale={1}
                  />
                )}
              </svg>
            </div>
          </div>

          {/* Outer SVG Progress Ring */}
          <svg
            viewBox="0 0 180 180"
            className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
          >
            <circle
              cx="90"
              cy="90"
              r="82"
              fill="none"
              stroke="#262626"
              strokeWidth="4"
            />
            <motion.circle
              cx="90"
              cy="90"
              r="82"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              animate={{ strokeDashoffset: ringCircumference * (1 - ringProgress) }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            />
          </svg>
        </div>

        {/* Kinetic Dotted Countdown Number / GO! */}
        <div className="h-[58px] flex items-center justify-center relative">
          <AnimatePresence mode="popLayout">
            <motion.div
              key={isGo ? 'GO' : String(countdown)}
              initial={{ scale: 0.55, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 1.35, opacity: 0, y: -8 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              className="text-center"
            >
              <span
                className={
                  isGo
                    ? 'font-dotted text-[44px] sm:text-[50px] font-bold tracking-tight text-white leading-none'
                    : 'font-dotted text-[46px] sm:text-[52px] font-bold tracking-tight text-white tabular-nums leading-none'
                }
              >
                {isGo ? 'GO!' : countdown}
              </span>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Dynamic Status Cue */}
        <motion.p
          key={`cue-${cueText}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="text-[12.5px] sm:text-[13.5px] font-bold uppercase tracking-[0.16em] text-[#A1A1AA] mt-1 text-center"
        >
          {cueText}
        </motion.p>

        {/* Duo Legend Pill */}
        {isDuo && (
          <div className="mt-3.5 inline-flex items-center gap-3 px-4 py-1.5 rounded-full bg-[#141414] border border-[#262626] text-[11px] font-bold">
            <span className="inline-flex items-center gap-1.5 text-white">
              <span className="w-2 h-2 rounded-full bg-white" />
              You
            </span>
            <span className="text-[#52525B]">×</span>
            <span className="inline-flex items-center gap-1.5 text-[#A1A1AA]">
              <span className="w-2 h-2 rounded-full bg-[#A1A1AA]" />
              {partnerFirst}
            </span>
          </div>
        )}
      </div>

      {/* Bottom Tap-to-Skip Hint */}
      <span className="relative z-10 text-[11px] text-[#71717A] tracking-wide font-medium">
        Tap anywhere to skip countdown
      </span>
    </motion.div>
  );

  return createPortal(overlay, document.body);
};
