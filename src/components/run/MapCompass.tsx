import React, { useMemo, useEffect, useRef } from 'react';
import { Navigation2 } from 'lucide-react';
import { cn } from '@/src/lib/utils';
import { requestDeviceOrientationPermission } from '@/src/utils/orientationUtils';

export interface CompassHeadingInfo {
  degrees: number;
  cardinal: string;
  cardinalFull: string;
  actionText: string;
  primaryCardinal: 'NORTH' | 'SOUTH' | 'EAST' | 'WEST' | 'NORTHEAST' | 'SOUTHEAST' | 'SOUTHWEST' | 'NORTHWEST';
}

export interface GeolocationTelemetry {
  lat?: number;
  lng?: number;
  altitude?: number | null;
  speed?: number | null;
  accuracy?: number | null;
  targetBearing?: number | null;
  targetLabel?: string;
  targetDistanceKm?: number | null;
}

/**
 * Normalizes degrees and extracts 16-point cardinal azimuth info
 */
export function getHeadingDetails(deg: number | null, isMoving = false): CompassHeadingInfo {
  if (deg === null || isNaN(deg)) {
    return {
      degrees: 0,
      cardinal: 'N',
      cardinalFull: 'North',
      actionText: isMoving ? 'Running North' : 'Facing North',
      primaryCardinal: 'NORTH'
    };
  }

  const normalized = ((deg % 360) + 360) % 360;
  const rounded = Math.round(normalized);

  const cardinalSegments: {
    label: string;
    full: string;
    min: number;
    max: number;
    primary: 'NORTH' | 'SOUTH' | 'EAST' | 'WEST' | 'NORTHEAST' | 'SOUTHEAST' | 'SOUTHWEST' | 'NORTHWEST';
  }[] = [
    { label: 'N', full: 'North', min: 348.75, max: 360, primary: 'NORTH' },
    { label: 'N', full: 'North', min: 0, max: 11.25, primary: 'NORTH' },
    { label: 'NNE', full: 'North-North-East', min: 11.25, max: 33.75, primary: 'NORTH' },
    { label: 'NE', full: 'North-East', min: 33.75, max: 56.25, primary: 'NORTHEAST' },
    { label: 'ENE', full: 'East-North-East', min: 56.25, max: 78.75, primary: 'EAST' },
    { label: 'E', full: 'East', min: 78.75, max: 101.25, primary: 'EAST' },
    { label: 'ESE', full: 'East-South-East', min: 101.25, max: 123.75, primary: 'EAST' },
    { label: 'SE', full: 'South-East', min: 123.75, max: 146.25, primary: 'SOUTHEAST' },
    { label: 'SSE', full: 'South-South-East', min: 146.25, max: 168.75, primary: 'SOUTH' },
    { label: 'S', full: 'South', min: 168.75, max: 191.25, primary: 'SOUTH' },
    { label: 'SSW', full: 'South-South-West', min: 191.25, max: 213.75, primary: 'SOUTH' },
    { label: 'SW', full: 'South-West', min: 213.75, max: 236.25, primary: 'SOUTHWEST' },
    { label: 'WSW', full: 'West-South-West', min: 236.25, max: 258.75, primary: 'WEST' },
    { label: 'W', full: 'West', min: 258.75, max: 281.25, primary: 'WEST' },
    { label: 'WNW', full: 'West-North-West', min: 281.25, max: 303.75, primary: 'WEST' },
    { label: 'NW', full: 'North-West', min: 303.75, max: 326.25, primary: 'NORTHWEST' },
    { label: 'NNW', full: 'North-North-West', min: 326.25, max: 348.75, primary: 'NORTH' },
  ];

  const match = cardinalSegments.find(s => rounded >= s.min && rounded < s.max) || {
    label: 'N',
    full: 'North',
    primary: 'NORTH' as const
  };

  return {
    degrees: rounded,
    cardinal: match.label,
    cardinalFull: match.full,
    actionText: isMoving ? `Running ${match.full}` : `Facing ${match.full}`,
    primaryCardinal: match.primary
  };
}

/**
 * Calculates forward azimuth / bearing (in degrees from 0-360) from point A to point B
 */
export function calculateBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  const θ = Math.atan2(y, x);
  return ((θ * 180) / Math.PI + 360) % 360;
}

/**
 * High-performance hook providing continuous 60fps angular interpolation (Shortest-path Lerp)
 */
function useSmoothCompassRotation(targetHeading: number | null, invert = false) {
  const elemRef = useRef<HTMLDivElement | null>(null);
  const targetAngleRef = useRef<number>(targetHeading ?? 0);
  const currentAngleRef = useRef<number>(targetHeading ?? 0);
  const rafIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (targetHeading === null || isNaN(targetHeading)) return;
    const target = invert ? ((360 - targetHeading) % 360) : targetHeading;

    const current = currentAngleRef.current;
    const delta = ((((target - current) % 360) + 540) % 360) - 180;

    // Hysteresis deadband: ignore micro sensor noise jitter (< 0.8 degrees)
    if (Math.abs(delta) < 0.8) return;

    targetAngleRef.current = current + delta;
  }, [targetHeading, invert]);

  useEffect(() => {
    let active = true;

    const animate = () => {
      if (!active) return;

      const target = targetAngleRef.current;
      const current = currentAngleRef.current;
      const diff = target - current;

      if (Math.abs(diff) > 0.3) {
        currentAngleRef.current += diff * 0.12;
      } else {
        currentAngleRef.current = target;
      }

      if (elemRef.current) {
        elemRef.current.style.transform = `rotate(${currentAngleRef.current.toFixed(1)}deg) translateZ(0)`;
      }

      rafIdRef.current = requestAnimationFrame(animate);
    };

    rafIdRef.current = requestAnimationFrame(animate);

    return () => {
      active = false;
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  return elemRef;
}

interface MapCompassProps {
  heading: number | null;
  isMoving?: boolean;
  onResetNorth?: () => void;
  onToggleHeadingFollow?: (enabled: boolean) => void;
  isHeadingFollowActive?: boolean;
  className?: string;
  variant?: 'floating-hud' | 'compact-dock' | 'card';
  telemetry?: GeolocationTelemetry;
  onCalibrateLocationDirection?: () => Promise<void> | void;
  onManualHeadingSet?: (heading: number) => void;
}

export const MapCompass: React.FC<MapCompassProps> = React.memo(({
  heading,
  isMoving = false,
  onResetNorth,
  onToggleHeadingFollow,
  isHeadingFollowActive = true,
  className,
  variant = 'floating-hud',
  telemetry,
  onCalibrateLocationDirection,
}) => {
  // Accurate needle rotation: 0° = North (UP), 90° = East (RIGHT), 180° = South (DOWN), 270° = West (LEFT)
  const needleRef = useSmoothCompassRotation(heading, false);
  const info = useMemo(() => getHeadingDetails(heading, isMoving), [heading, isMoving]);

  // Tapping the compass re-centers & calibrates heading without disabling default phone map rotation
  const handleCompassTap = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await requestDeviceOrientationPermission();

    if (isHeadingFollowActive) {
      if (onResetNorth) {
        onResetNorth();
      } else if (onCalibrateLocationDirection) {
        await onCalibrateLocationDirection();
      }
    } else {
      onToggleHeadingFollow?.(true);
      if (onCalibrateLocationDirection) {
        await onCalibrateLocationDirection();
      } else if (onResetNorth) {
        onResetNorth();
      }
    }

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(25);
    }
  };

  // 1. COMPACT DOCK VARIANT
  if (variant === 'compact-dock') {
    return (
      <button
        type="button"
        onClick={handleCompassTap}
        data-haptic="selection"
        className={cn(
          "w-10 h-10 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-white flex flex-col items-center justify-center transition-colors active:scale-95 cursor-pointer relative group select-none",
          className
        )}
        title={`Compass: ${info.degrees.toString().padStart(3, '0')}° ${info.cardinal} (${info.cardinalFull})`}
        aria-label={`Compass heading ${info.degrees} degrees ${info.cardinalFull}`}
      >
        <div
          ref={needleRef}
          className="relative w-5 h-5 flex items-center justify-center will-change-transform pointer-events-none"
        >
          <div
            className="absolute -top-1 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[3.5px] border-l-transparent border-r-[3.5px] border-r-transparent border-b-[10px] border-b-white"
          />
          <div className="w-1.5 h-1.5 rounded-full bg-white ring-1 ring-[#0A0A0A] z-10" />
          <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[3.5px] border-l-transparent border-r-[3.5px] border-r-transparent border-t-[10px] border-t-[#52525B]" />
        </div>

        <span className="text-[8px] font-bold font-dotted tabular-nums tracking-tighter leading-none mt-0.5 text-white">
          {info.cardinal}
        </span>
      </button>
    );
  }

  // 2. PRIMARY FLOATING MAP COMPASS
  return (
    <div className={cn("pointer-events-auto select-none flex flex-col items-center space-y-1", className)}>
      {/* Circular Accurate Compass Bezel */}
      <button
        type="button"
        onClick={handleCompassTap}
        data-haptic="selection"
        className="relative w-10 h-10 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] p-0 transition-colors duration-150 flex items-center justify-center cursor-pointer active:scale-95"
        title={
          isHeadingFollowActive
            ? `Compass: ${info.degrees}° ${info.cardinal} • Tap to reset North-Up`
            : `Compass: ${info.degrees}° ${info.cardinal} (${info.cardinalFull}) • Tap to calibrate`
        }
        aria-label={`Compass heading ${info.degrees} degrees ${info.cardinalFull}`}
      >
        <div className="absolute inset-0.5 rounded-full bg-[#0A0A0A] border border-[#262626] flex items-center justify-center overflow-hidden">
          <span
            className={cn(
              "absolute top-0.5 text-[6.5px] font-bold tracking-widest leading-none transition-colors",
              info.cardinal.includes('N') ? "text-white font-black" : "text-[#71717A]"
            )}
          >
            N
          </span>
          <span
            className={cn(
              "absolute bottom-0.5 text-[6.5px] font-bold tracking-widest leading-none transition-colors",
              info.cardinal.includes('S') ? "text-white font-black" : "text-[#52525B]"
            )}
          >
            S
          </span>
          <span
            className={cn(
              "absolute right-0.5 text-[6px] font-bold leading-none transition-colors",
              info.cardinal.includes('E') ? "text-white font-black" : "text-[#52525B]"
            )}
          >
            E
          </span>
          <span
            className={cn(
              "absolute left-0.5 text-[6px] font-bold leading-none transition-colors",
              info.cardinal.includes('W') ? "text-white font-black" : "text-[#52525B]"
            )}
          >
            W
          </span>

          <div className="absolute w-[66%] h-[1px] bg-[#262626]" />
          <div className="absolute h-[66%] w-[1px] bg-[#262626]" />
        </div>

        {/* Smooth 120Hz Accurate Rotating Needle */}
        <div
          ref={needleRef}
          className="relative w-6 h-6 flex items-center justify-center z-10 pointer-events-none will-change-transform"
        >
          <div
            className="absolute -top-0.5 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[3px] border-l-transparent border-r-[3px] border-r-transparent border-b-[10px] border-b-white"
          />

          <div className="w-1.5 h-1.5 rounded-full bg-[#0A0A0A] border border-white z-20 flex items-center justify-center">
            <div className="w-0.5 h-0.5 rounded-full bg-white" />
          </div>

          <div className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[3px] border-l-transparent border-r-[3px] border-r-transparent border-t-[10px] border-t-[#52525B]" />
        </div>

        {/* Live Degrees Readout */}
        <div className="absolute -bottom-1.5 bg-[#141414] border border-[#262626] px-1.5 py-0 rounded-full text-[7.5px] font-dotted tabular-nums font-bold text-white">
          {info.degrees.toString().padStart(3, '0')}°
        </div>
      </button>

      {telemetry?.targetBearing !== null && telemetry?.targetBearing !== undefined && (
        <div
          className="px-1.5 py-0.5 rounded-full bg-[#141414] border border-[#262626] text-[7.5px] font-bold text-white flex items-center space-x-1"
          title={`Bearing to ${telemetry.targetLabel || 'Partner'}: ${Math.round(telemetry.targetBearing)}°`}
        >
          <div
            className="w-2 h-2 flex items-center justify-center text-white"
            style={{ transform: `rotate(${telemetry.targetBearing}deg)` }}
          >
            <Navigation2 size={7} className="fill-white" />
          </div>
          <span className="font-dotted tabular-nums">{Math.round(telemetry.targetBearing)}°</span>
        </div>
      )}
    </div>
  );
});
