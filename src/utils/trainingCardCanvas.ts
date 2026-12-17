import type { TrainingSessionRecord } from '@/src/types/training';
import { TRAINING_CATEGORY_LABELS } from '@/src/data/trainingExercises';
import { formatHoldSeconds, formatTrainingDuration } from '@/src/services/trainingService';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function renderTrainingShareCard(
  canvas: HTMLCanvasElement,
  session: TrainingSessionRecord,
  options?: { athleteName?: string; accentColor?: string }
) {
  const width = 900;
  const height = 1125; // 4:5 Instagram/feed ratio
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const accent = options?.accentColor || '#2554C6';
  const athleteName = options?.athleteName || 'Athlete';

  // 1. Deep obsidian backdrop with subtle royal-blue atmospheric depth
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width * 0.82, height * 0.14, 20, width * 0.82, height * 0.14, 520);
  glow.addColorStop(0, `${accent}42`);
  glow.addColorStop(0.55, `${accent}14`);
  glow.addColorStop(1, 'rgba(10,10,10,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  const bottomGlow = ctx.createRadialGradient(width * 0.16, height * 0.92, 10, width * 0.16, height * 0.92, 420);
  bottomGlow.addColorStop(0, `${accent}26`);
  bottomGlow.addColorStop(1, 'rgba(10,10,10,0)');
  ctx.fillStyle = bottomGlow;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  for (let gx = 64; gx < width; gx += 64) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  for (let gy = 64; gy < height; gy += 64) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }

  // Outer card frame
  drawRoundedRect(ctx, 36, 36, width - 72, height - 72, 32);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top Header: AmazeTrack Brand + Date
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 30px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('AmazeTrack', 76, 104);

  const dateLabel = new Date(session.date).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 22px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(dateLabel, width - 76, 102);
  ctx.textAlign = 'left';

  // Category Kicker
  const catLabel = TRAINING_CATEGORY_LABELS[session.category] || 'Training';

  // Royal Blue Accent Bar + Kicker Text
  drawRoundedRect(ctx, 76, 148, 44, 6, 3);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.fillStyle = '#93C5FD';
  ctx.font = '600 22px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(catLabel, 136, 159);

  // Exercise Title (with automatic wrap for longer names)
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 58px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  const words = (session.exerciseName || 'Training Session').split(' ');
  const lines: string[] = [];
  let currentLine = '';
  for (const w of words) {
    const candidate = currentLine ? `${currentLine} ${w}` : w;
    if (ctx.measureText(candidate).width > width - 152 && currentLine) {
      lines.push(currentLine);
      currentLine = w;
    } else {
      currentLine = candidate;
    }
  }
  if (currentLine) lines.push(currentLine);

  let cursorY = 236;
  lines.slice(0, 2).forEach((line) => {
    ctx.fillText(line, 76, cursorY);
    cursorY += 68;
  });

  // Muscle Group Subtitle
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 24px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(session.muscleGroup || 'Strength & Conditioning', 76, cursorY + 4);

  // Hero Primary Stat Block
  const heroBoxY = cursorY + 42;
  const heroBoxH = 228;
  drawRoundedRect(ctx, 76, heroBoxY, width - 152, heroBoxH, 26);
  ctx.fillStyle = '#141414';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Accent strip on top edge of hero stat panel
  drawRoundedRect(ctx, 76, heroBoxY, width - 152, 6, 3);
  ctx.fillStyle = accent;
  ctx.fill();

  const isHold = session.metricType === 'hold';
  const primaryCountValue = isHold
    ? formatHoldSeconds(session.totalHoldSec)
    : String(session.totalReps);
  const primaryCountLabel = isHold ? 'Total Hold Time' : 'Total Reps';

  const statCols = [
    { label: 'Sets Completed', value: String(session.totalSets) },
    { label: primaryCountLabel, value: primaryCountValue },
    { label: 'Workout Time', value: formatTrainingDuration(session.durationSec) },
  ];

  const colW = (width - 152) / 3;
  statCols.forEach((col, i) => {
    const cx = 76 + colW * i + colW / 2;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(76 + colW * i, heroBoxY + 42);
      ctx.lineTo(76 + colW * i, heroBoxY + heroBoxH - 42);
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#A1A1AA';
    ctx.font = '600 21px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(col.label, cx, heroBoxY + 84);

    ctx.fillStyle = i === 1 ? '#FFFFFF' : '#F4F4F5';
    ctx.font = '800 56px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(col.value, cx, heroBoxY + 158);
  });
  ctx.textAlign = 'left';

  // Set-by-Set Breakdown Ledger
  const ledgerY = heroBoxY + heroBoxH + 44;
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 22px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('Set Breakdown', 76, ledgerY);

  if (session.totalVolumeKg > 0) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#93C5FD';
    ctx.fillText(`Total Volume: ${session.totalVolumeKg.toLocaleString()} kg`, width - 76, ledgerY);
    ctx.textAlign = 'left';
  }

  const visibleSets = session.sets.slice(0, 6);
  let rowY = ledgerY + 24;
  const rowH = 56;
  const rowGap = 10;

  visibleSets.forEach((set) => {
    drawRoundedRect(ctx, 76, rowY, width - 152, rowH, 14);
    ctx.fillStyle = '#141414';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 22px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(`Set ${set.setNumber}`, 102, rowY + 36);

    const setMetric =
      session.metricType === 'hold'
        ? `${formatHoldSeconds(set.holdSec)} hold`
        : `${set.reps} reps${set.weightKg ? `  ·  ${set.weightKg} kg` : ''}`;

    ctx.fillStyle = '#E4E4E7';
    ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(setMetric, width / 2, rowY + 36);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#A1A1AA';
    ctx.font = '600 20px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(formatTrainingDuration(set.durationSec), width - 102, rowY + 36);
    ctx.textAlign = 'left';

    rowY += rowH + rowGap;
  });

  if (session.sets.length > 6) {
    ctx.fillStyle = '#71717A';
    ctx.font = '600 20px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(`+ ${session.sets.length - 6} more sets logged`, 84, rowY + 22);
  }

  // Bottom Athlete Footer
  const footerY = height - 86;
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(76, footerY - 34);
  ctx.lineTo(width - 76, footerY - 34);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 24px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(athleteName, 76, footerY + 6);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 21px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(
    session.estimatedCalories > 0
      ? `~${session.estimatedCalories} kcal  ·  AmazeTrack Train`
      : 'AmazeTrack Train',
    width - 76,
    footerY + 6
  );
  ctx.textAlign = 'left';
}

export function generateTrainingCardDataUrl(
  session: TrainingSessionRecord,
  options?: { athleteName?: string; accentColor?: string }
): string {
  const canvas = document.createElement('canvas');
  renderTrainingShareCard(canvas, session, options);
  let quality = 0.86;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > 220_000 && quality > 0.45) {
    quality -= 0.08;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
}
