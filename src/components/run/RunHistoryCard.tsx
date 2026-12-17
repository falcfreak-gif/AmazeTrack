import React from 'react';
import { MapPin, Users, ChevronRight, Footprints, PlusSquare, AlertTriangle, Gauge, Timer, Flame } from 'lucide-react';
import { RtCard } from '@/src/components/ui/CardsAndChips';
import { normalizeRoute } from '@/src/components/run/RunDetailModal';
import {
  formatMapSessionTitle,
  formatSpeedKmhFromTotals,
  getMapActivityMeta,
} from '@/src/types/mapActivity';
import { renderMapActivityIcon } from '@/src/components/run/MapActivityPicker';

export function formatRunDurationShort(s: number) {
  if (!s) return '0:00';
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return `${m}:${ss.toString().padStart(2, '0')}`;
}

export function RoutePathPreview({
  route,
  partnerRoute,
  seed,
}: {
  route: any;
  partnerRoute?: any;
  seed: number;
}) {
  const coords = normalizeRoute(route, seed);
  const isDuo = Boolean(partnerRoute && partnerRoute.length > 0);
  const partnerCoords = isDuo ? normalizeRoute(partnerRoute, seed + 10) : [];

  if (coords.length < 2 && partnerCoords.length < 2) return null;

  const allLats = [...coords.map((c) => c[0]), ...partnerCoords.map((c) => c[0])];
  const allLngs = [...coords.map((c) => c[1]), ...partnerCoords.map((c) => c[1])];

  const minLat = Math.min(...allLats);
  const maxLat = Math.max(...allLats);
  const minLng = Math.min(...allLngs);
  const maxLng = Math.max(...allLngs);

  const deltaLat = maxLat - minLat || 0.001;
  const deltaLng = maxLng - minLng || 0.001;

  const points = coords.map(([lat, lng]) => {
    const x = 16 + ((lng - minLng) / deltaLng) * 68;
    const y = 84 - ((lat - minLat) / deltaLat) * 68;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const partnerPoints = partnerCoords.map(([lat, lng]) => {
    const x = 16 + ((lng - minLng) / deltaLng) * 68;
    const y = 84 - ((lat - minLat) / deltaLat) * 68;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const pathD = points.length > 1 ? `M ${points.join(' L ')}` : '';
  const partnerPathD = partnerPoints.length > 1 ? `M ${partnerPoints.join(' L ')}` : '';

  const startPt = points.length > 0 ? points[0].split(',') : null;
  const endPt = points.length > 0 ? points[points.length - 1].split(',') : null;

  const partnerStartPt = partnerPoints.length > 0 ? partnerPoints[0].split(',') : null;
  const partnerEndPt = partnerPoints.length > 0 ? partnerPoints[partnerPoints.length - 1].split(',') : null;

  return (
    <svg viewBox="0 0 100 100" className="w-full h-full p-2 relative z-10">
      {partnerPathD && (
        <>
          <path d={partnerPathD} fill="none" stroke="#0A0A0A" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.7" />
          <path d={partnerPathD} fill="none" stroke="#A1A1AA" strokeWidth="2.4" strokeDasharray="3,2" strokeLinecap="round" strokeLinejoin="round" />
          {partnerStartPt && <circle cx={partnerStartPt[0]} cy={partnerStartPt[1]} r="2.5" fill="#A1A1AA" stroke="#0A0A0A" strokeWidth="0.9" />}
          {partnerEndPt && <circle cx={partnerEndPt[0]} cy={partnerEndPt[1]} r="3" fill="#D4D4D8" stroke="#0A0A0A" strokeWidth="0.9" />}
        </>
      )}

      {pathD && (
        <>
          <path d={pathD} fill="none" stroke="#0A0A0A" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" opacity="0.75" />
          <path d={pathD} fill="none" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          {startPt && <circle cx={startPt[0]} cy={startPt[1]} r="2.8" fill="#A1A1AA" stroke="#FFFFFF" strokeWidth="1" />}
          {endPt && <circle cx={endPt[0]} cy={endPt[1]} r="3.4" fill="#FFFFFF" stroke="#0A0A0A" strokeWidth="1" />}
        </>
      )}
    </svg>
  );
}

interface RunHistoryCardProps {
  run: any;
  onSelect: (run: any) => void;
  onPost: (e: React.MouseEvent, run: any) => void;
  onDelete?: (e: React.MouseEvent, run: any) => void;
}

export function RunHistoryCard({ run, onSelect, onPost }: RunHistoryCardProps) {
  const isDuo = run.type === 'duo' || run.mode === 'duo';
  const activityMeta = getMapActivityMeta(run.activityType);
  const isTimerSession = run.trackingMode === 'timer' || activityMeta.trackingMode === 'timer';
  const isVehicleRide = Boolean(run.isVehicleActivity) || activityMeta.isVehicleActivity;
  const hasVehicleMovement =
    !isTimerSession && !isVehicleRide && Boolean(run.vehicleMovementDetected || run.hasHumanLimitViolation);
  const sessionTitle = formatMapSessionTitle(
    isDuo ? 'duo' : 'solo',
    run.activityType,
    isDuo ? (run.duoPartnerName || run.partnerName || 'Crewmate') : null
  );
  const timerCalories =
    typeof run.calories === 'number'
      ? run.calories
      : Math.round(((Number(run.duration || 0)) / 60) * activityMeta.kcalPerMin);

  return (
    <RtCard
      tappable
      onClick={() => onSelect(run)}
      className="flex flex-col p-0 overflow-hidden relative group cursor-pointer rounded-2xl transition-all"
    >
      {/* Route Preview OR Clean Timer Banner */}
      {isTimerSession ? (
        <div className="h-20 bg-[#0F0F11] relative flex items-center justify-between px-4 overflow-hidden border-b border-[#262626]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-[#1C1C1E] border border-[#2C2C2E] flex items-center justify-center text-white shrink-0">
              {renderMapActivityIcon(activityMeta.id, 18)}
            </div>
            <div className="min-w-0">
              <span className="text-[13px] font-semibold text-white block truncate">
                {activityMeta.label}
              </span>
              <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#A1A1AA]">
                <Timer size={10} strokeWidth={1.8} />
                <span>Timer Session</span>
              </span>
            </div>
          </div>
          <span className="font-dotted font-bold text-[20px] text-white tabular-nums shrink-0">
            {formatRunDurationShort(run.duration || 0)}
          </span>
        </div>
      ) : (
        <div className="h-20 bg-[#0A0A0A] relative flex items-center justify-center overflow-hidden border-b border-[#262626]">
          <div
            className="absolute inset-0 opacity-35 bg-cover bg-center grayscale contrast-125 brightness-75"
            style={{
              backgroundImage:
                'url("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/14/8946/6016")',
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A]/90 via-[#0A0A0A]/40 to-black/30" />

          <RoutePathPreview
            route={run.route}
            partnerRoute={isDuo ? run.partnerRoute : null}
            seed={run.date || 1}
          />

          <div className="absolute bottom-2 left-3.5 z-20 flex items-center gap-2 text-[10.5px] font-medium text-[#D4D4D8]">
            <span className="inline-flex items-center gap-1">
              <MapPin size={10} strokeWidth={1.75} className="text-[#A1A1AA]" />
              Satellite
            </span>
            {isDuo && (
              <>
                <span aria-hidden="true" className="text-[#52525B]">·</span>
                <span className="inline-flex items-center gap-1 text-white">
                  <Users size={10} strokeWidth={1.75} className="text-[#A1A1AA]" />
                  Dual Track
                </span>
              </>
            )}
          </div>

          {/* Vehicle Movement Tag */}
          {hasVehicleMovement && (
            <div className="absolute top-2 left-2 z-20">
              <span className="inline-flex items-center gap-1 px-1.5 py-[2px] rounded bg-[#1C0B10]/92 border border-rose-500/55 text-rose-300 text-[9px] font-semibold tracking-wide leading-tight">
                <AlertTriangle size={8.5} strokeWidth={2} className="text-rose-400 shrink-0" />
                <span>Vehicle Movement</span>
              </span>
            </div>
          )}

          {/* Minimal Quick Actions */}
          <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => onPost(e, run)}
              title="Post this run map & moments"
              aria-label="Post this run map"
              className="h-7 px-2.5 rounded-lg bg-[#0A0A0A]/90 border border-[#262626] hover:border-white/50 text-white text-[10.5px] font-medium flex items-center gap-1 active:scale-95 transition-all cursor-pointer"
            >
              <PlusSquare size={11} strokeWidth={1.75} />
              <span>Post</span>
            </button>
          </div>
        </div>
      )}

      {/* Run Telemetry Footer */}
      <div className="px-4 py-3 text-white">
        <div className="flex justify-between items-center mb-1">
          <span className="text-[14px] font-semibold flex items-center text-white truncate mr-2">
            {isDuo ? (
              <Users size={13.5} strokeWidth={1.6} className="mr-1.5 inline text-[#A1A1AA] shrink-0" />
            ) : (
              <span className="mr-1.5 inline-flex text-[#A1A1AA] shrink-0">
                {renderMapActivityIcon(activityMeta.id, 13.5)}
              </span>
            )}
            <span className="truncate">{sessionTitle}</span>
          </span>
          <span className="text-[11px] font-medium text-[#71717A] shrink-0 tabular-nums">
            {new Date(run.date).toLocaleDateString()}
          </span>
        </div>
        <div className="flex justify-between items-center text-[12.5px] text-[#A1A1AA]">
          <div className="flex items-center gap-2 font-medium overflow-hidden">
            {isTimerSession ? (
              <>
                <span className="font-dotted font-bold text-[15px] text-white tabular-nums">
                  {formatRunDurationShort(run.duration || 0)}
                </span>
                <span aria-hidden="true" className="text-[#3F3F46]">·</span>
                <span className="inline-flex items-center gap-1 font-dotted text-[12.5px] tabular-nums">
                  <Flame size={11.5} strokeWidth={1.6} className="text-[#A1A1AA]" />
                  {timerCalories} kcal
                </span>
                <span aria-hidden="true" className="text-[#3F3F46]">·</span>
                <span className="text-[11.5px] text-[#A1A1AA] truncate">Timer</span>
              </>
            ) : (
              <>
                <span className="font-dotted font-bold text-[15px] text-white tabular-nums">
                  {Number(run.distance || 0).toFixed(2)} km
                </span>
                <span aria-hidden="true" className="text-[#3F3F46]">·</span>
                <span className="font-dotted font-semibold text-[13px] tabular-nums">
                  {formatRunDurationShort(run.duration || 0)}
                </span>
                <span aria-hidden="true" className="text-[#3F3F46]">·</span>
                {activityMeta.tracksSteps && !isVehicleRide ? (
                  <span className="inline-flex items-center gap-1 font-dotted text-[12.5px] tabular-nums">
                    <Footprints size={11.5} strokeWidth={1.6} className="text-[#A1A1AA]" />
                    {(run.steps || Math.round((run.distance || 0) * 1320)).toLocaleString()}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-dotted text-[12.5px] tabular-nums">
                    <Gauge size={11.5} strokeWidth={1.6} className="text-[#A1A1AA]" />
                    {formatSpeedKmhFromTotals(Number(run.distance || 0), Number(run.duration || 0))} km/h
                  </span>
                )}
              </>
            )}
          </div>
          <ChevronRight
            size={15}
            strokeWidth={1.75}
            className="text-[#71717A] group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
          />
        </div>
      </div>
    </RtCard>
  );
}
