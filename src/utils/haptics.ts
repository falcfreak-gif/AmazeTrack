import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export type HapticStyle =
  | 'selection'
  | 'light'
  | 'medium'
  | 'heavy'
  | 'success'
  | 'warning'
  | 'error';

const HAPTICS_STORAGE_KEY = 'rt_haptics_enabled';
const HAPTICS_CHANGE_EVENT = 'rt_haptics_changed';

/** Cooldown guard (ms) to prevent overlapping double impulses on the same tap */
let lastHapticTimestamp = 0;
let iosSwitchInput: HTMLInputElement | null = null;
let iosSwitchLabel: HTMLLabelElement | null = null;
let globalDelegationAttached = false;

const WEB_VIBRATION_PATTERNS: Record<HapticStyle, number | number[]> = {
  selection: 6,
  light: 10,
  medium: 18,
  heavy: 28,
  success: [12, 42, 22],
  warning: [18, 45, 18],
  error: [26, 38, 26, 38, 22],
};

export function isHapticsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = localStorage.getItem(HAPTICS_STORAGE_KEY);
    return saved === null ? true : saved === 'true';
  } catch {
    return true;
  }
}

export function setHapticsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(HAPTICS_STORAGE_KEY, String(enabled));
  } catch {
    // ignore storage limits
  }
  window.dispatchEvent(new CustomEvent(HAPTICS_CHANGE_EVENT, { detail: { enabled } }));
  if (enabled) {
    triggerHaptic('selection', { force: true });
  }
}

export function onHapticsPreferenceChange(cb: (enabled: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => {
    const custom = e as CustomEvent<{ enabled: boolean }>;
    cb(typeof custom.detail?.enabled === 'boolean' ? custom.detail.enabled : isHapticsEnabled());
  };
  window.addEventListener(HAPTICS_CHANGE_EVENT, handler);
  return () => window.removeEventListener(HAPTICS_CHANGE_EVENT, handler);
}

/**
 * Safari 17.4+ on iOS triggers native Taptic Engine micro-haptics when a
 * `<input type="checkbox" switch />` is toggled inside a direct user gesture.
 */
function ensureIosTapticSwitch(): HTMLLabelElement | null {
  if (typeof document === 'undefined') return null;
  if (iosSwitchLabel && document.body?.contains(iosSwitchLabel)) {
    return iosSwitchLabel;
  }
  if (!document.body) return null;

  const id = 'rt-ios-taptic-switch';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.id = id;
  input.setAttribute('switch', '');
  input.setAttribute('aria-hidden', 'true');
  input.tabIndex = -1;
  input.style.cssText =
    'position:fixed;top:-100px;left:-100px;width:1px;height:1px;opacity:0;pointer-events:none;';

  const label = document.createElement('label');
  label.htmlFor = id;
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText =
    'position:fixed;top:-100px;left:-100px;width:1px;height:1px;opacity:0;pointer-events:none;';

  document.body.appendChild(input);
  document.body.appendChild(label);
  iosSwitchInput = input;
  iosSwitchLabel = label;
  return label;
}

function triggerIosTapticFallback(): void {
  try {
    if (typeof navigator === 'undefined') return;
    const ua = navigator.userAgent || '';
    const isIos =
      /iP(hone|od|ad)/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!isIos) return;

    const label = ensureIosTapticSwitch();
    if (label && iosSwitchInput) {
      label.click();
    }
  } catch {
    // ignore unsupported browsers
  }
}

/**
 * Trigger crisp tactile haptic feedback across Capacitor native apps,
 * Android Chrome/PWA (Web Vibration API), and iOS Safari 17.4+ (Taptic switch).
 */
export function triggerHaptic(
  style: HapticStyle = 'light',
  options?: { force?: boolean; cooldownMs?: number }
): void {
  if (typeof window === 'undefined') return;
  if (!options?.force && !isHapticsEnabled()) return;

  const now = performance.now();
  const minCooldown = options?.cooldownMs ?? (style === 'selection' ? 24 : 32);
  if (!options?.force && now - lastHapticTimestamp < minCooldown) {
    return;
  }
  lastHapticTimestamp = now;

  // 1. Native Capacitor Haptics (Android / iOS native build)
  if (Capacitor.isNativePlatform()) {
    try {
      switch (style) {
        case 'selection':
          void Haptics.selectionChanged().catch(() =>
            Haptics.impact({ style: ImpactStyle.Light })
          );
          return;
        case 'light':
          void Haptics.impact({ style: ImpactStyle.Light });
          return;
        case 'medium':
          void Haptics.impact({ style: ImpactStyle.Medium });
          return;
        case 'heavy':
          void Haptics.impact({ style: ImpactStyle.Heavy });
          return;
        case 'success':
          void Haptics.notification({ type: NotificationType.Success });
          return;
        case 'warning':
          void Haptics.notification({ type: NotificationType.Warning });
          return;
        case 'error':
          void Haptics.notification({ type: NotificationType.Error });
          return;
      }
    } catch {
      // fall through to web vibration
    }
  }

  // 2. Web Vibration API (Android Chrome / Edge / Samsung Internet / PWA)
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const pattern = WEB_VIBRATION_PATTERNS[style] ?? 10;
      const fired = navigator.vibrate(pattern);
      if (fired) return;
    }
  } catch {
    // ignore permission or browser restrictions
  }

  // 3. iOS Safari 17.4+ native Taptic Engine switch fallback
  triggerIosTapticFallback();
}

/**
 * Installs a lightweight capture-phase pointer listener so every interactive
 * button, tab, switch, and radio across the app delivers instant tactile feedback.
 * Elements can customize intensity via `data-haptic="selection|light|medium|heavy|success|none"`.
 */
export function initGlobalHaptics(): () => void {
  if (typeof window === 'undefined' || globalDelegationAttached) {
    return () => {};
  }
  globalDelegationAttached = true;

  const handlePointerDown = (event: PointerEvent) => {
    if (!isHapticsEnabled()) return;
    // Only react to primary button / touch press
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    const target = event.target as HTMLElement | null;
    if (!target || typeof target.closest !== 'function') return;

    const interactive = target.closest<HTMLElement>(
      '[data-haptic], button:not(:disabled), [role="button"], [role="tab"], [role="radio"], [role="switch"]'
    );
    if (!interactive) return;

    const explicit = interactive.getAttribute('data-haptic');
    if (explicit === 'none') return;

    if (
      explicit === 'selection' ||
      explicit === 'light' ||
      explicit === 'medium' ||
      explicit === 'heavy' ||
      explicit === 'success' ||
      explicit === 'warning' ||
      explicit === 'error'
    ) {
      triggerHaptic(explicit);
      return;
    }

    const role = interactive.getAttribute('role');
    if (role === 'tab' || role === 'radio' || role === 'switch') {
      triggerHaptic('selection');
      return;
    }

    if (interactive.classList.contains('rt-coral-glow-btn')) {
      triggerHaptic('medium');
      return;
    }

    triggerHaptic('light');
  };

  window.addEventListener('pointerdown', handlePointerDown, {
    capture: true,
    passive: true,
  });

  return () => {
    window.removeEventListener('pointerdown', handlePointerDown, { capture: true });
    globalDelegationAttached = false;
  };
}
