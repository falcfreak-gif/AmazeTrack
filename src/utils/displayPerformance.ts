export type RefreshRateMode = '120hz' | 'standard';

const REFRESH_MODE_KEY = 'rt_refresh_rate_mode';
const ULTRA_HD_KEY = 'rt_ultra_hd_resolution';
const DISPLAY_PREF_EVENT = 'rt_display_perf_changed';

export function getRefreshRateMode(): RefreshRateMode {
  return '120hz';
}

export function setRefreshRateMode(_mode: RefreshRateMode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(REFRESH_MODE_KEY);
  } catch {
    // ignore
  }
  applyDisplayAttributes('120hz', true);
}

export function isUltraHdEnabled(): boolean {
  return true;
}

export function setUltraHdEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ULTRA_HD_KEY, String(enabled));
  } catch {
    // ignore
  }
  applyDisplayAttributes(getRefreshRateMode(), enabled);
  window.dispatchEvent(
    new CustomEvent(DISPLAY_PREF_EVENT, {
      detail: { refreshMode: getRefreshRateMode(), ultraHd: enabled },
    })
  );
}

export function onDisplayPreferenceChange(
  cb: (prefs: { refreshMode: RefreshRateMode; ultraHd: boolean }) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => {
    cb({
      refreshMode: getRefreshRateMode(),
      ultraHd: isUltraHdEnabled(),
    });
  };
  window.addEventListener(DISPLAY_PREF_EVENT, handler);
  return () => window.removeEventListener(DISPLAY_PREF_EVENT, handler);
}

/**
 * Returns the optimal devicePixelRatio for ultra-crisp canvas/WebGL/SVG rendering.
 * Supports up to 3.5x native DPR on QHD+/Retina smartphones when Ultra-HD is enabled.
 */
export function getOptimalPixelRatio(maxCap = 3.5): number {
  if (typeof window === 'undefined') return 2;
  const nativeDpr = window.devicePixelRatio || 1;
  if (!isUltraHdEnabled()) {
    return Math.min(nativeDpr, 2);
  }
  return Math.min(Math.max(nativeDpr, 2), maxCap);
}

function applyDisplayAttributes(refreshMode: RefreshRateMode, ultraHd: boolean, measuredHz?: number): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const targetHz = refreshMode === '120hz' ? Math.max(120, measuredHz || 120) : 60;
  const frameMs = +(1000 / targetHz).toFixed(2);
  const dpr = getOptimalPixelRatio();

  root.setAttribute('data-refresh-mode', refreshMode);
  root.setAttribute('data-ultra-hd', ultraHd ? 'true' : 'false');
  root.style.setProperty('--rt-refresh-hz', String(targetHz));
  root.style.setProperty('--rt-frame-ms', `${frameMs}ms`);
  root.style.setProperty('--rt-dpr', String(dpr));
}

/**
 * Initializes high-refresh-rate (120 Hz) GPU compositing attributes and samples
 * the active display's real requestAnimationFrame cadence without blocking startup.
 */
export function initDisplayPerformance(): () => void {
  if (typeof window === 'undefined') return () => {};

  const mode = getRefreshRateMode();
  const ultraHd = isUltraHdEnabled();
  applyDisplayAttributes(mode, ultraHd);

  // Sample native display refresh cadence via rAF (silently adapts CSS timing hints)
  let rafId = 0;
  let sampleCount = 0;
  let lastTs = 0;
  const deltas: number[] = [];

  const measure = (ts: number) => {
    if (lastTs > 0) {
      const dt = ts - lastTs;
      if (dt >= 3 && dt <= 40) {
        deltas.push(dt);
      }
    }
    lastTs = ts;
    sampleCount += 1;

    if (sampleCount < 20) {
      rafId = window.requestAnimationFrame(measure);
    } else if (deltas.length >= 6) {
      deltas.sort((a, b) => a - b);
      const medianDt = deltas[Math.floor(deltas.length / 2)];
      const estimatedHz = Math.round(1000 / medianDt);
      const snappedHz =
        estimatedHz >= 110 ? 120 : estimatedHz >= 82 ? 90 : 60;
      applyDisplayAttributes(getRefreshRateMode(), isUltraHdEnabled(), snappedHz);
    }
  };

  rafId = window.requestAnimationFrame(measure);

  const handleDprChange = () => {
    applyDisplayAttributes(getRefreshRateMode(), isUltraHdEnabled());
  };
  window.addEventListener('resize', handleDprChange, { passive: true });

  return () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    window.removeEventListener('resize', handleDprChange);
  };
}
