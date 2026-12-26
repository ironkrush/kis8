type KeyboardLock = { lock?: () => Promise<void>; unlock?: () => void };
const keyboard = () => (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;

/** Call from a click: browsers refuse full screen otherwise. */
export async function enterFullScreen(): Promise<boolean> {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    return false;
  }
  // Chrome and Edge: Esc must then be held down to leave, and shortcuts such as Alt+Tab go to the
  // page where Windows allows it. Other browsers do without.
  void keyboard()?.lock?.().catch(() => {});
  return true;
}

export function leaveFullScreen() {
  keyboard()?.unlock?.();
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
}
