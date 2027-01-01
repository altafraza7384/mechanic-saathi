import { Capacitor, registerPlugin } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { categoryLabel, type SosRequest } from "./types";
import { t } from "./i18n";

export type PermissionKind =
  | "notifications"
  | "overlay"
  | "battery"
  | "fullScreen"
  | "autostart";
export type RowState = "granted" | "missing" | "notNeeded";

export interface PermissionRow {
  kind: PermissionKind;
  state: RowState;
}

interface NativeStatus {
  notifications: boolean;
  overlay: boolean;
  batteryExempt: boolean;
  autostartSupported: boolean;
  fullScreenIntent?: boolean;
}

interface MechanicPermissionsPlugin {
  checkStatus(): Promise<NativeStatus>;
  openOverlaySettings(): Promise<void>;
  openFullScreenIntentSettings(): Promise<void>;
  openBatterySettings(): Promise<void>;
  openAutostartSettings(): Promise<{ opened: boolean; fallback: boolean }>;
  startOnlineService(): Promise<void>;
  stopOnlineService(): Promise<void>;
}

const AUTOSTART_CONFIRMED_KEY = "ms_autostart_confirmed";
export const PERMISSIONS_DONE_KEY = "ms_permissions_done";

const Native = registerPlugin<MechanicPermissionsPlugin>("MechanicPermissions", {
  web: {
    async checkStatus(): Promise<NativeStatus> {
      return {
        notifications: true,
        overlay: true,
        batteryExempt: true,
        autostartSupported: false,
        fullScreenIntent: true,
      };
    },
    async openOverlaySettings(): Promise<void> {},
    async openFullScreenIntentSettings(): Promise<void> {},
    async openBatterySettings(): Promise<void> {},
    async openAutostartSettings(): Promise<{ opened: boolean; fallback: boolean }> {
      return { opened: false, fallback: true };
    },
    async startOnlineService(): Promise<void> {},
    async stopOnlineService(): Promise<void> {},
  },
});

export const isNative = Capacitor.isNativePlatform();

export function permissionsDone(): boolean {
  try {
    return localStorage.getItem(PERMISSIONS_DONE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markPermissionsDone(): void {
  try {
    localStorage.setItem(PERMISSIONS_DONE_KEY, "1");
  } catch {
    // Private-mode storage failure: acceptable.
  }
}

export async function getPermissionRows(): Promise<PermissionRow[]> {
  if (!isNative) {
    return [
      { kind: "notifications", state: "granted" },
      { kind: "fullScreen", state: "granted" },
      { kind: "overlay", state: "granted" },
      { kind: "battery", state: "granted" },
      { kind: "autostart", state: "notNeeded" },
    ];
  }
  let s: NativeStatus;
  try {
    s = await Native.checkStatus();
  } catch {
    return [
      { kind: "notifications", state: "missing" },
      { kind: "fullScreen", state: "missing" },
      { kind: "overlay", state: "missing" },
      { kind: "battery", state: "missing" },
      { kind: "autostart", state: "missing" },
    ];
  }
  let autostartConfirmed = false;
  try {
    autostartConfirmed = localStorage.getItem(AUTOSTART_CONFIRMED_KEY) === "1";
  } catch {
    autostartConfirmed = false;
  }
  return [
    { kind: "notifications", state: s.notifications ? "granted" : "missing" },
    {
      kind: "fullScreen",
      state: s.fullScreenIntent === false ? "missing" : "granted",
    },
    { kind: "overlay", state: s.overlay ? "granted" : "missing" },
    { kind: "battery", state: s.batteryExempt ? "granted" : "missing" },
    {
      kind: "autostart",
      state: !s.autostartSupported
        ? "notNeeded"
        : autostartConfirmed
          ? "granted"
          : "missing",
    },
  ];
}

/** Opens the right prompt/settings screen for a row. Fail-soft by design. */
export async function requestPermission(kind: PermissionKind): Promise<void> {
  if (!isNative) return;
  try {
    if (kind === "notifications") {
      await LocalNotifications.requestPermissions();
      return;
    }
    if (kind === "fullScreen") {
      await Native.openFullScreenIntentSettings();
      return;
    }
    if (kind === "overlay") {
      await Native.openOverlaySettings();
      return;
    }
    if (kind === "battery") {
      await Native.openBatterySettings();
      return;
    }
    const res = await Native.openAutostartSettings();
    if (res?.opened) {
      try {
        localStorage.setItem(AUTOSTART_CONFIRMED_KEY, "1");
      } catch {
        // Ignore storage errors.
      }
    }
  } catch {
    // Fail-soft: never crash on OEM ROM settings quirks.
  }
}

const SOS_CHANNEL_ID = "sos_requests";

export async function ensureSosChannel(): Promise<void> {
  if (!isNative) return;
  try {
    await LocalNotifications.createChannel({
      id: SOS_CHANNEL_ID,
      name: "SOS Requests",
      description: t("notif.channelDesc"),
      importance: 4,
      visibility: 1,
      vibration: true,
    });
  } catch {
    // Channel creation failure must not break going online.
  }
}

function hashRequestId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (Math.imul(31, h) + id.charCodeAt(i)) | 0;
  }
  return ((h & 0x7fffffff) % 1000000000) + 1;
}

// True once this phone has saved its FCM token. The native full-screen alert
// then handles new requests; a local notification here would reuse the same
// notification id and replace the full-screen one with a plain banner.
let nativePushActive = false;
export function setNativePushActive(v: boolean): void {
  nativePushActive = v;
}

/** Heads-up notification for a new SOS request. Fail-soft by design. */
export async function notifyNewRequest(r: SosRequest): Promise<void> {
  if (!isNative || nativePushActive) return;
  try {
    await LocalNotifications.schedule({
      notifications: [
        {
          id: hashRequestId(r.id),
          title: t("notif.title", { n: categoryLabel(r.category) }),
          body: r.areaText ?? t("notif.fallbackBody"),
          extra: { requestId: r.id },
          channelId: SOS_CHANNEL_ID,
          smallIcon: "ic_stat_mechanic",
          iconColor: "#00285C",
        },
      ],
    });
  } catch {
    // The list still shows the request; a missed ping is not fatal.
  }
}

export async function cancelRequestNotification(requestId: string): Promise<void> {
  if (!isNative) return;
  try {
    await LocalNotifications.cancel({
      notifications: [{ id: hashRequestId(requestId) }],
    });
  } catch {
    // Ignore; stale notifications clear when tapped or on reboot.
  }
}

/** Foreground service control. No-ops on web. */
export async function startOnlineService(): Promise<void> {
  if (!isNative) return;
  try {
    await Native.startOnlineService();
  } catch {
    // The listener still works while the app is foregrounded.
  }
}

export async function stopOnlineService(): Promise<void> {
  if (!isNative) return;
  try {
    await Native.stopOnlineService();
  } catch {
    // Ignore; the service stops when the app process ends.
  }
}
