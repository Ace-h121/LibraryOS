import { Events, Window } from '@wailsio/runtime'

/**
 * Fullscreen helpers wrapping the browser Fullscreen API with Wails v3 fallback.
 *
 * Why: on Linux Wayland + GTK4, Wails v3.2.0's `Window.ToggleFullscreen()` and
 * `UnFullscreen()` both gate on `gtk_window_is_fullscreen()`, which can fail to
 * exit fullscreen reliably on some compositors.
 */
export async function isFullscreen(): Promise<boolean> {
  if (document.fullscreenEnabled) {
    return Boolean(document.fullscreenElement)
  }
  return Window.IsFullscreen()
}

export async function toggleFullscreen(): Promise<boolean> {
  if (
    document.fullscreenEnabled &&
    typeof document.documentElement.requestFullscreen === 'function'
  ) {
    if (document.fullscreenElement) {
      await document.exitFullscreen()
      return false
    }
    await document.documentElement.requestFullscreen()
    return true
  }
  const before = await Window.IsFullscreen()
  await Window.ToggleFullscreen()
  return !before
}

export function onFullscreenChange(
  handler: (active: boolean) => void,
): () => void {
  const onDomChange = () => handler(Boolean(document.fullscreenElement))
  document.addEventListener('fullscreenchange', onDomChange)
  const offEnter = Events.On('common:WindowFullscreen', () => handler(true))
  const offExit = Events.On('common:WindowUnFullscreen', () => handler(false))
  return () => {
    document.removeEventListener('fullscreenchange', onDomChange)
    offEnter()
    offExit()
  }
}
