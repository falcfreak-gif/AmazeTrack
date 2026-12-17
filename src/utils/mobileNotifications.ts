import { auth, db } from '@/src/firebase/config';
import { doc, setDoc, updateDoc, arrayUnion } from 'firebase/firestore';

export type NotificationStatus = 'granted' | 'denied' | 'default' | 'unsupported';

/**
 * Checks current browser & OS notification permission state
 */
export function getNotificationPermissionState(): NotificationStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission as NotificationStatus;
}

/**
 * Requests notification permission from user and registers push subscription
 */
export async function requestMobileNotificationPermission(): Promise<NotificationStatus> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    console.warn('Notifications not supported in this browser environment');
    return 'unsupported';
  }

  try {
    const permission = await Notification.requestPermission();

    if (permission === 'granted') {
      // Send initial welcome notification to confirm OS delivery
      await sendMobileNotification('AmazeTrack Notifications Active 🏃', {
        body: "You will now receive run invites and crew messages even when you're not inside the app.",
        url: '/home',
        tag: 'welcome-notice'
      });

      // Register push subscription if Service Worker is active
      await registerPushSubscription();
    }

    return permission as NotificationStatus;
  } catch (err) {
    console.error('Error requesting notification permission:', err);
    return 'denied';
  }
}

/**
 * Sends an OS mobile system notification via Service Worker
 * Works on Android (Chrome/Samsung/Edge) and iOS (when installed to Home Screen)
 */
export async function sendMobileNotification(
  title: string,
  options?: {
    body?: string;
    url?: string;
    tag?: string;
    icon?: string;
    badge?: string;
    data?: any;
  }
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  if (Notification.permission !== 'granted') {
    return false;
  }

  const notificationOptions: any = {
    body: options?.body || 'New alert from AmazeTrack',
    icon: options?.icon || '/icon.png?v=amazetrack-v28',
    badge: options?.badge || '/icon.png?v=amazetrack-v28',
    // Mobile vibration pattern: buzz, pause, buzz
    vibrate: [250, 100, 250],
    tag: options?.tag || 'amazetrack-notice',
    renotify: true,
    requireInteraction: true,
    data: {
      url: options?.url || '/',
      timestamp: Date.now(),
      ...(options?.data || {})
    }
  };

  try {
    // 1. Preferred method: Use Service Worker registration (required on mobile Chrome & iOS PWA)
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.ready;
      if (registration && 'showNotification' in registration) {
        await registration.showNotification(title, notificationOptions);
        return true;
      }
    }

    // 2. Secondary fallback: Desktop Window Notification
    new Notification(title, notificationOptions);
    return true;
  } catch (err) {
    console.warn('Failed to display mobile notification:', err);
    return false;
  }
}

/**
 * Schedules a delayed test notification so the user can test leaving the app on their mobile
 */
export async function scheduleTestMobileNotification(delaySeconds = 4): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  const perm = await requestMobileNotificationPermission();
  if (perm !== 'granted') {
    return false;
  }

  const title = 'AmazeTrack Mobile Alert 🏃';
  const options = {
    body: `Success! You received this alert outside the app on your mobile device.`,
    url: '/connections',
    tag: 'test-mobile-bg'
  };

  // Dispatch through service worker timer
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg.active) {
        reg.active.postMessage({
          type: 'SCHEDULED_NOTIFICATION',
          title,
          options,
          delayMs: delaySeconds * 1000
        });
        return true;
      }
    } catch {
      // fallback to setTimeout
    }
  }

  setTimeout(() => {
    sendMobileNotification(title, options);
  }, delaySeconds * 1000);

  return true;
}

/**
 * Saves Push Subscription / device registration in Firestore under the user profile
 */
async function registerPushSubscription(): Promise<void> {
  const user = auth.currentUser;
  if (!user || !('serviceWorker' in navigator)) return;

  try {
    const registration = await navigator.serviceWorker.ready;
    if (!('pushManager' in registration)) return;

    let sub = await registration.pushManager.getSubscription();
    
    // Store device token in user profile
    const userDocRef = doc(db, 'users', user.uid);
    const deviceData = {
      endpoint: sub ? sub.endpoint : 'web-notification-granted',
      updatedAt: Date.now(),
      userAgent: navigator.userAgent,
      platform: navigator.platform
    };

    await updateDoc(userDocRef, {
      notificationsEnabled: true,
      lastNotificationDevice: deviceData,
      pushSubscriptions: arrayUnion(deviceData)
    }).catch(async () => {
      await setDoc(userDocRef, {
        notificationsEnabled: true,
        lastNotificationDevice: deviceData,
        pushSubscriptions: [deviceData]
      }, { merge: true });
    });
  } catch (err) {
    console.warn('Could not register push subscription:', err);
  }
}
