import { type MutableRefObject, useEffect, useRef } from 'react'

/**
 * Manages browser history so that Back closes the top overlay (an overlay,
 * drawer, dialog or lightbox) instead of navigating away from the page.
 *
 * Pushes a sentinel history entry when `open` becomes true and pops it
 * on close. If the user presses back while the overlay is dirty, calls
 * `onDirtyBack` so the consumer can show a discard dialog.
 *
 * When closing the overlay after `router.push` (or similar), set
 * `suppressHistoryBackRef.current = true` before closing so we do not call
 * `history.back()`, which would undo the in-app navigation. The same flag
 * holds if the overlay unmounts instead of closing, as when signing out
 * removes it while the navigation is still loading.
 *
 * Overlays whose open state already lives in the URL (a nuqs sheet stack) pass
 * `enabled: false`: the URL push is their back entry, and a sentinel pushed
 * here would copy the URL before nuqs writes it, so nuqs reads the stale URL
 * back and closes the overlay it just opened.
 *
 * Stacked overlays: each sentinel records how many overlay entries sit below
 * it, and an overlay closes only when the back step lands below its own entry.
 * Closing a photo viewer over a scan sheet over a gallery pops the viewer's
 * entry alone, so the overlays underneath stay open.
 *
 * An overlay that unmounts while open drops its entry too, unless the page has
 * already navigated past it. That entry then stays in the middle of history
 * (a drawer link that navigates without closing the drawer), so a back or
 * forward step that lands on an entry no open overlay owns keeps going in the
 * same direction, out of the router's sight.
 */
// The values keep the key names from Cue Quest, where this hook started, so
// entries already in someone's history still match after an upgrade.
export const DEPTH_KEY = '__sheetBackCloseDepth'
const SENTINEL_KEY = '__sheetBackClose'
const ENTRY_KEY = '__sheetBackCloseEntry'
/** On an open overlay's entry whose URL came from one closed above it, so the
 * page below still has the old URL. */
const CARRIED_KEY = '__sheetBackCloseCarried'
// Unique across reloads, so an entry left from an earlier load never matches.
const LOAD_ID = Math.random().toString(36).slice(2)
let entryCount = 0
const OWN_POP_TIMEOUT_MS = 1000

type PopListener = (event: PopStateEvent) => void
type LiveEntry = {
  depth: number
  /**
   * Gives the entry up. An overlay that is staying open pushes it again once
   * the steps back have landed.
   */
  giveUp: () => void
}

type LastEntry = { href: string; depth: number; key: string | undefined }

type Shared = {
  listeners: Set<PopListener>
  stopped: WeakSet<Event>
  /** Steps back this package asked for that have not landed yet. */
  pendingOwnPops: Set<() => void>
  /** The depth of each open overlay's entry. */
  ownedDepths: Map<object, number>
  /** Overlays waiting for those steps to land before they push an entry. */
  waitingPushes: Set<() => void>
  /** Listeners added with onHistoryStep. */
  stepListeners: Set<PopListener>
  /** The entry of each open overlay, by the ref that says it is pushed. */
  liveEntries: Map<MutableRefObject<boolean>, LiveEntry>
  /** Closed overlays waiting to step back off their entries, by depth. */
  waitingSteps: Map<number, () => void>
  /** The entry the last step landed on, or an overlay last pushed. */
  lastEntry: LastEntry
}
const SHARED_KEY = Symbol.for('present-day.back-stack.listeners')

/**
 * Everything here that listens for popstate, in the order it was added. They
 * run from the one window listener this module adds when it loads. Chromium
 * calls a window's listeners in the order they were added, capturing or not,
 * so a listener added later could not keep a step from a router that was
 * already listening. Kept on `window` with the entries and steps they wait on,
 * so overlays from an earlier copy of this module (hot reload) are still heard.
 */
const createShared = (): Shared => ({
  listeners: new Set(),
  stopped: new WeakSet(),
  pendingOwnPops: new Set(),
  ownedDepths: new Map(),
  waitingPushes: new Set(),
  stepListeners: new Set(),
  liveEntries: new Map(),
  waitingSteps: new Map(),
  lastEntry: { href: '', depth: 0, key: undefined },
})
const holder =
  typeof window === 'undefined'
    ? {}
    : (window as unknown as Record<symbol, Shared | undefined>)
// An earlier copy may have made it before it had every field.
const shared = Object.assign(holder[SHARED_KEY] ?? {}, {
  ...createShared(),
  ...holder[SHARED_KEY],
})
holder[SHARED_KEY] = shared
const {
  listeners,
  stopped,
  pendingOwnPops,
  ownedDepths,
  waitingPushes,
  stepListeners,
  liveEntries,
  waitingSteps,
} = shared

/** Keeps the step from the listeners after this one, the app's included. */
function stop(event: PopStateEvent) {
  stopped.add(event)
  event.stopImmediatePropagation()
}

/**
 * Runs `push` once no step back is waited on. A step back lands after an entry
 * pushed meanwhile, and it is measured from where it was asked for: an overlay
 * that opens as another closes would see its own entry left behind and take
 * that for Back.
 */
function pushWhenPopsLand(push: () => void): () => void {
  if (pendingOwnPops.size === 0) {
    push()
    return () => {}
  }
  waitingPushes.add(push)
  return () => waitingPushes.delete(push)
}

/**
 * Steps back off a closing overlay's entry, and off those of the open overlays
 * above it, which push theirs again. At once, unless a step back is still in
 * flight: WebKit drops one that has not started when another is asked for,
 * which would leave an entry behind. A step that had to wait is not taken if
 * the app has navigated since, as it would undo that.
 */
function giveUpEntry(depth: number, entry: PushedEntry | null) {
  const step = (above: EntriesAbove) => {
    popOwnEntry(depth + above.count, above.count + 1)
    for (const live of above.live) live.giveUp()
  }
  if (pendingOwnPops.size === 0) {
    step(entriesAbove(depth) ?? { live: [], count: 0 })
    return
  }
  const wait = () => {
    waitingSteps.delete(depth)
    if (!entry || entry.pathname !== window.location.pathname) return
    if (hasNavigated()) return
    const above = entriesAbove(depth)
    if (!above) return
    if (above.count > 0 || isMarked(entry) || isRewrittenInPlace(entry)) {
      step(above)
    }
  }
  waitingSteps.set(depth, wait)
  waitingPushes.add(wait)
}

/**
 * The open overlays whose entries sit on top of the one at `depth`, lowest
 * first. A step back off that entry would land on it and close them, so their
 * entries go in the same step and are pushed again once it has landed. Null
 * when an entry among them is not one to give up.
 */
function liveEntriesAbove(depth: number): LiveEntry[] | null {
  const byDepth = new Map(
    [...liveEntries.values()].map((live) => [live.depth, live]),
  )
  const above: LiveEntry[] = []
  for (let at = depth + 1; at <= backStackDepth(window.history.state); at++) {
    const live = byDepth.get(at)
    if (live) above.push(live)
    else return null
  }
  return above
}

type EntriesAbove = { live: LiveEntry[]; count: number }

/**
 * As liveEntriesAbove, and counting the entries of overlays that unmounted
 * open or are waiting to step back, which go in the same step and are not
 * pushed again. A closing overlay that waited for another's step back finds
 * them above it: by then they are no longer live, and a step that left them
 * there would land on one and close the open overlays over it.
 */
function entriesAbove(depth: number): EntriesAbove | null {
  const byDepth = new Map(
    [...liveEntries.values()].map((live) => [live.depth, live]),
  )
  const top = backStackDepth(window.history.state)
  const live: LiveEntry[] = []
  for (let at = depth + 1; at <= top; at++) {
    const entry = byDepth.get(at)
    if (entry) live.push(entry)
    else if (!unmountedEntries.has(at) && !waitingSteps.has(at)) return null
  }
  for (let at = depth + 1; at <= top; at++) {
    unmountedEntries.delete(at)
    const waiting = waitingSteps.get(at)
    if (waiting) waitingPushes.delete(waiting)
    waitingSteps.delete(at)
  }
  return { live, count: Math.max(0, top - depth) }
}

function runWaitingPushes() {
  for (const waiting of [...waitingPushes]) {
    if (pendingOwnPops.size > 0) return
    if (waitingPushes.delete(waiting)) waiting()
  }
}

function report(error: unknown) {
  if (typeof window.reportError === 'function') window.reportError(error)
  else
    setTimeout(() => {
      throw error
    })
}

/**
 * Hears the steps through history, including an overlay's own step off its
 * entry, which is kept from every other `popstate` listener on the page. Runs
 * before the overlays hear the step. Returns a function that stops listening.
 *
 * Not heard: a step onto an entry no overlay owns any more, which this package
 * steps past. The step that follows it is.
 *
 * For code that keeps its own entries next to the overlays', such as a stack
 * of sheets in the URL.
 */
export function onHistoryStep(
  listener: (event: PopStateEvent) => void,
): () => void {
  stepListeners.add(listener)
  return () => {
    stepListeners.delete(listener)
  }
}

function onPopState(event: PopStateEvent) {
  skipStrayEntry(event)
  const hear = (listener: PopListener) => {
    try {
      listener(event)
    } catch (error) {
      // One listener throwing must not keep the others from the step.
      report(error)
    }
  }
  if (!stopped.has(event))
    for (const listener of [...stepListeners]) {
      if (stepListeners.has(listener)) hear(listener)
    }
  for (const listener of [...listeners]) {
    if (stopped.has(event)) break
    if (listeners.has(listener)) hear(listener)
  }
  runWaitingPushes()
}

function markPushed(
  pushedRef: MutableRefObject<boolean>,
  depth: number,
  pushed: boolean,
) {
  pushedRef.current = pushed
  if (pushed) {
    ownedDepths.set(pushedRef, depth)
  } else {
    ownedDepths.delete(pushedRef)
    liveEntries.delete(pushedRef)
  }
}

/**
 * Steps back off an overlay's entry without the app router seeing that step.
 * The entry is a copy of the page's URL, so the router has nothing to restore;
 * if it saw the pop it would restore anyway, and that cancels a navigation the
 * same tap started (a row in a drawer that closes the drawer and opens a
 * profile). Overlay listeners were added earlier, so they still see the step
 * and their depth checks still run.
 *
 * With `rewritten`, the app rewrote the entry, and the entry below still has
 * the old URL: a param cleared to close the overlay would come back and reopen
 * it. So the URL and state move down with the step.
 */
function popOwnEntry(depth: number, count = 1, rewritten = false) {
  let { href } = window.location
  let { state } = window.history
  const carry = rewritten || state?.[CARRIED_KEY] === true
  const navigation = carry ? navigationApi() : undefined
  const key = navigation?.currentEntry?.key
  // nuqs writes on a throttle, so it may rewrite once more before the step lands.
  const onEntryChange = () => {
    if (navigation?.currentEntry?.key !== key) return
    href = window.location.href
    state = window.history.state
  }
  navigation?.addEventListener('currententrychange', onEntryChange)

  const onPop = (event: PopStateEvent) => {
    const landing = depth - count
    if (backStackDepth(event.state) !== landing) return
    release()
    if (carry) {
      window.history.replaceState(
        {
          ...event.state,
          ...state,
          [SENTINEL_KEY]: event.state?.[SENTINEL_KEY],
          [DEPTH_KEY]: event.state?.[DEPTH_KEY],
          [ENTRY_KEY]: event.state?.[ENTRY_KEY],
          [CARRIED_KEY]: landing > 0 || undefined,
        },
        '',
        href,
      )
      shared.lastEntry = { href, depth: landing, key: currentKey() }
    }
    if (window.location.href === href) stop(event)
  }
  const timer = window.setTimeout(() => {
    release()
    runWaitingPushes()
  }, OWN_POP_TIMEOUT_MS)
  const release = () => {
    if (!pendingOwnPops.delete(release)) return
    window.clearTimeout(timer)
    listeners.delete(onPop)
    navigation?.removeEventListener('currententrychange', onEntryChange)
  }
  pendingOwnPops.add(release)
  listeners.add(onPop)
  if (count === 1) window.history.back()
  else window.history.go(-count)
}

type PushedEntry = {
  id: string
  pathname: string
  /** Held rather than its index, which goes stale when the browser drops the
   * oldest entry to stay under its cap. */
  entry: HistoryEntryLike | null
}

/** Overlays that unmounted while open, by depth. */
const unmountedEntries = new Map<number, PushedEntry>()

function isMarked({ id }: PushedEntry): boolean {
  const { state } = window.history
  return state?.[SENTINEL_KEY] === true && state[ENTRY_KEY] === id
}

/**
 * Whether the page is still on this entry after something rewrote it, as nuqs
 * does when a form clears its step param on closing. That drops our keys from
 * the state. Without the Navigation API nothing tells a rewritten entry from
 * another one, so the overlay's entry stays rather than risk a wrong step.
 */
function isRewrittenInPlace({ entry }: PushedEntry): boolean {
  if (backStackDepth(window.history.state) > 0) return false
  return entry !== null && navigationApi()?.currentEntry?.key === entry.key
}

/**
 * Overlays that unmount in the same render pop their entries in one step. Each
 * checking history on its own would miss its entry while the step back from
 * the one above it is still pending. The top entry must be one of theirs: a
 * newer overlay may have pushed its own entry at the same depth.
 */
function popUnmountedEntries() {
  // A step back still in flight will move the page; look once it has landed.
  if (pendingOwnPops.size > 0) {
    waitingPushes.add(popUnmountedEntries)
    return
  }
  // On another path the app replaced the page; stepping back would undo that.
  const top = [...unmountedEntries].find(
    ([, pushed]) =>
      pushed.pathname === window.location.pathname &&
      (isMarked(pushed) || isRewrittenInPlace(pushed)),
  )
  if (top) {
    const [depth, pushed] = top
    let count = 0
    while (unmountedEntries.has(depth - count)) count++
    popOwnEntry(depth, count, !isMarked(pushed))
  } else {
    popUnderLiveEntries()
  }
  unmountedEntries.clear()
}

/**
 * An overlay that mounted open in the render another unmounted in has pushed
 * its entry on top of the unmounted one's.
 */
function popUnderLiveEntries() {
  const depth = Math.max(...unmountedEntries.keys())
  if (unmountedEntries.get(depth)?.pathname !== window.location.pathname) return
  const above = liveEntriesAbove(depth)
  if (!above?.length) return
  let count = above.length
  while (unmountedEntries.has(depth + above.length - count)) count++
  popOwnEntry(depth + above.length, count)
  for (const live of above) live.giveUp()
}

function queueUnmountPop(depth: number, entry: PushedEntry) {
  if (unmountedEntries.size === 0) setTimeout(popUnmountedEntries, 0)
  unmountedEntries.set(depth, entry)
}

/**
 * A new entry means any step back still waited on has landed or never will.
 */
function pushSentinel(depth: number): PushedEntry {
  for (const release of pendingOwnPops) release()
  skipFromHref = null
  loadedOnto = null
  entryCount += 1
  const id = `${LOAD_ID}:${entryCount}`
  window.history.pushState(
    { [SENTINEL_KEY]: true, [DEPTH_KEY]: depth, [ENTRY_KEY]: id },
    '',
    window.location.href,
  )
  shared.lastEntry = { href: window.location.href, depth, key: currentKey() }
  return {
    id,
    pathname: window.location.pathname,
    entry: navigationApi()?.currentEntry ?? null,
  }
}

let skipFromHref: string | null = null

/**
 * The overlay entries the document loaded onto, as after a reload with an overlay
 * open. No overlay is open to own them, so a Back from one of them would only
 * land on the page itself and look like it did nothing. Cleared once an overlay
 * opens or the person is elsewhere.
 */
let loadedOnto: { href: string; depth: number } | null = null
/** Set while stepping back past this page's entries to leave it. */
let leavingHref: string | null = null
let leavingTimer: ReturnType<typeof setTimeout> | undefined

function leave(href: string) {
  leavingHref = href
  clearTimeout(leavingTimer)
  // With nothing before the page, back() does nothing and no pop arrives.
  leavingTimer = setTimeout(() => {
    leavingHref = null
  }, OWN_POP_TIMEOUT_MS)
  window.history.back()
}

/**
 * Runs before every overlay's listener. Going forward means the step left this same page at a lower depth;
 * anything else, such as coming back from the page a drawer link opened, is
 * a step back. A forward step with nothing ahead steps back to where it came
 * from, or stays on the entry where the browser can't tell.
 */
function skipStrayEntry(event: PopStateEvent) {
  const href = window.location.href
  const depth = backStackDepth(event.state)
  const from = shared.lastEntry
  shared.lastEntry = { href, depth, key: currentKey() }

  if (leavingHref !== null) {
    if (href === leavingHref) {
      stop(event)
      leave(href)
      return
    }
    leavingHref = null
    clearTimeout(leavingTimer)
    return
  }

  const personStepped = skipFromHref === null && pendingOwnPops.size === 0
  if (
    personStepped &&
    loadedOnto !== null &&
    loadedOnto.href === href &&
    from.href === href &&
    from.depth <= loadedOnto.depth &&
    depth < from.depth
  ) {
    loadedOnto = null
    stop(event)
    leave(href)
    return
  }
  if (loadedOnto !== null && href !== loadedOnto.href) loadedOnto = null

  if (skipFromHref !== null) {
    const skippedOnSamePage = skipFromHref === href
    skipFromHref = null
    if (skippedOnSamePage) stop(event)
  }

  if (depth === 0 || pendingOwnPops.size > 0) return
  for (const owned of ownedDepths.values()) if (owned === depth) return

  skipFromHref = href
  const forward = from.href === href && from.depth < depth
  if (forward && canGoForward() !== false) window.history.forward()
  else window.history.back()
}

function currentKey(): string | undefined {
  return navigationApi()?.currentEntry?.key
}

/**
 * Whether the app has moved the page since the last step or overlay push. Its
 * state can't tell, as an app may copy ours. Without the Navigation API an
 * entry rewritten to another URL counts too.
 */
function hasNavigated(): boolean {
  return shared.lastEntry.key === undefined
    ? shared.lastEntry.href !== window.location.href
    : shared.lastEntry.key !== currentKey()
}

/** Undefined where the Navigation API is missing (jsdom, older browsers). */
function canGoForward(): boolean | undefined {
  return (window as { navigation?: { canGoForward?: boolean } }).navigation
    ?.canGoForward
}

const LISTENER_KEY = Symbol.for('present-day.back-stack')

/** Replaces the listener from an earlier copy of this module (hot reload). */
function installSkipStrayEntry() {
  if (typeof window === 'undefined') return
  const holder = window as unknown as Record<symbol, EventListener | undefined>
  const previous = holder[LISTENER_KEY]
  if (previous) window.removeEventListener('popstate', previous, true)
  holder[LISTENER_KEY] = onPopState as EventListener
  shared.lastEntry = {
    href: window.location.href,
    depth: backStackDepth(window.history.state),
    key: currentKey(),
  }
  loadedOnto = shared.lastEntry.depth > 0 ? { ...shared.lastEntry } : null
  leavingHref = null
  window.addEventListener('popstate', onPopState, true)
}

installSkipStrayEntry()

/** How many overlay entries are stacked at the given history entry. */
export function backStackDepth(state: unknown): number {
  const depth = (state as Record<string, unknown> | null)?.[DEPTH_KEY]
  return typeof depth === 'number' ? depth : 0
}

export function useBackClose({
  open,
  onClose,
  isDirty,
  onDirtyBack,
  suppressHistoryBackRef,
  ignoreNextPopstateRef,
  enabled = true,
}: {
  open: boolean
  /** False leaves history alone entirely (see above). Defaults to true. */
  enabled?: boolean
  onClose: () => void
  isDirty?: () => boolean
  onDirtyBack?: () => void
  suppressHistoryBackRef?: MutableRefObject<boolean>
  /**
   * When a nested overlay (also using `useBackClose`) closes, it calls
   * `history.back()` to drop its sentinel entry after its own `popstate`
   * listener is torn down — so only this overlay’s listener sees that event.
   * Set to true immediately before dismissing the child so this overlay ignores
   * that one `popstate` and stays open.
   */
  ignoreNextPopstateRef?: MutableRefObject<boolean>
}): void {
  const active = open && enabled
  const historyPushedRef = useRef(false)
  const closingFromPopstateRef = useRef(false)
  // Depth of this overlay's own sentinel entry; see backStackDepth.
  const depthRef = useRef(0)
  const entryRef = useRef<PushedEntry | null>(null)
  const pendingUnmountPopRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  )
  const cancelWaitingPushRef = useRef<(() => void) | null>(null)
  const liveRef = useRef<LiveEntry | null>(null)

  const isDirtyRef = useRef(isDirty)
  isDirtyRef.current = isDirty

  const onDirtyBackRef = useRef(onDirtyBack)
  onDirtyBackRef.current = onDirtyBack

  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const suppressRefRef = useRef(suppressHistoryBackRef)
  suppressRefRef.current = suppressHistoryBackRef

  useEffect(() => {
    if (active && !historyPushedRef.current && !cancelWaitingPushRef.current) {
      const push = () => {
        cancelWaitingPushRef.current = null
        depthRef.current = backStackDepth(window.history.state) + 1
        entryRef.current = pushSentinel(depthRef.current)
        markPushed(historyPushedRef, depthRef.current, true)
        liveRef.current = {
          depth: depthRef.current,
          giveUp: () => {
            markPushed(historyPushedRef, depthRef.current, false)
            // Unmounting with the overlay under it, which is closing.
            if (pendingUnmountPopRef.current) return
            cancelWaitingPushRef.current = pushWhenPopsLand(push)
          },
        }
        liveEntries.set(historyPushedRef, liveRef.current)
      }
      cancelWaitingPushRef.current = pushWhenPopsLand(push)
    }

    if (!active) {
      cancelWaitingPushRef.current?.()
      cancelWaitingPushRef.current = null
    }

    if (
      !active &&
      historyPushedRef.current &&
      !closingFromPopstateRef.current
    ) {
      markPushed(historyPushedRef, depthRef.current, false)
      if (suppressHistoryBackRef?.current) {
        suppressHistoryBackRef.current = false
      } else {
        giveUpEntry(depthRef.current, entryRef.current)
      }
    }

    closingFromPopstateRef.current = false
  }, [active, suppressHistoryBackRef])

  // Deferred so React's StrictMode remount, which keeps the refs, finds the
  // entry still there instead of stepping back and pushing again.
  useEffect(() => {
    if (pendingUnmountPopRef.current) {
      clearTimeout(pendingUnmountPopRef.current)
      pendingUnmountPopRef.current = null
    }
    return () => {
      cancelWaitingPushRef.current?.()
      cancelWaitingPushRef.current = null
      if (!historyPushedRef.current) return
      const depth = depthRef.current
      const entry = entryRef.current
      pendingUnmountPopRef.current = setTimeout(() => {
        pendingUnmountPopRef.current = null
        if (!historyPushedRef.current) return
        markPushed(historyPushedRef, depthRef.current, false)
        // A navigation the overlay started may still be loading, so the URL has
        // not moved yet; stepping back now would cancel it.
        const suppress = suppressRefRef.current
        if (suppress?.current) {
          suppress.current = false
          return
        }
        if (entry) queueUnmountPop(depth, entry)
      }, 0)
    }
  }, [])

  useEffect(() => {
    if (!active) return

    const onPop = (event: PopStateEvent) => {
      if (ignoreNextPopstateRef?.current) {
        ignoreNextPopstateRef.current = false
        return
      }

      if (!historyPushedRef.current) return
      // A overlay stacked above this one dropped its entry; ours is still here.
      if (backStackDepth(event.state) >= depthRef.current) return
      markPushed(historyPushedRef, depthRef.current, false)

      if (isDirtyRef.current?.()) {
        entryRef.current = pushSentinel(depthRef.current)
        markPushed(historyPushedRef, depthRef.current, true)
        if (liveRef.current) liveEntries.set(historyPushedRef, liveRef.current)
        onDirtyBackRef.current?.()
        return
      }

      closingFromPopstateRef.current = true
      onCloseRef.current()
    }

    listeners.add(onPop)
    return () => {
      listeners.delete(onPop)
    }
  }, [active, ignoreNextPopstateRef])

  // popstate only fires once the browser has already shown the page under the
  // overlay, and a back swipe has slid it away; asking then brings it back.
  // Where the browser lets a back be canceled first (Chromium, after the user
  // has interacted), ask without leaving the entry at all.
  useEffect(() => {
    if (!active) return
    const navigation = navigationApi()
    if (!navigation) return

    const onNavigate = (event: Event) => {
      const navigate = event as NavigateEventLike
      if (
        navigate.defaultPrevented ||
        !navigate.cancelable ||
        !navigate.userInitiated ||
        navigate.navigationType !== 'traverse' ||
        navigate.destination.index >= (entryRef.current?.entry?.index ?? -1) ||
        !isDirtyRef.current?.()
      ) {
        return
      }
      navigate.preventDefault()
      onDirtyBackRef.current?.()
    }

    navigation.addEventListener('navigate', onNavigate)
    return () => navigation.removeEventListener('navigate', onNavigate)
  }, [active])
}

type NavigateEventLike = Event & {
  navigationType: string
  userInitiated: boolean
  destination: { index: number }
}

type HistoryEntryLike = { readonly index: number; readonly key: string }

type NavigationLike = EventTarget & {
  currentEntry: HistoryEntryLike | null
}

function navigationApi(): NavigationLike | undefined {
  return (window as { navigation?: NavigationLike }).navigation
}
