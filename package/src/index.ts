// Keeps the screen from dimming and locking in NitroUI apps:
// `UIApplication.isIdleTimerDisabled` on iOS, `FLAG_KEEP_SCREEN_ON` on the
// Activity's window on Android. Modelled on expo-keep-awake, with a plain
// Promise and callback API.
//
// Several tags can be active at once, and the screen stays awake while any is.
// The state is per process, shared by every caller.
import { useEffect, useRef } from 'react'
import { KeepAwake as NativeKeepAwake } from './KeepAwake.nitro'
import type { KeepAwakeState as NativeKeepAwakeState } from './types/KeepAwakeState'

// Types

/** Which tags are keeping the screen awake, and whether the platform says it is. */
export interface KeepAwakeState {
  /** The active tags, in the order they were activated. */
  tags: string[]
  /**
   * Read back from the platform: `UIApplication.isIdleTimerDisabled` on iOS,
   * `FLAG_KEEP_SCREEN_ON` on the Activity's window on Android.
   */
  activated: boolean
}

/** Removes a listener. Calling it again does nothing. */
export type Unsubscribe = () => void

export interface UseKeepAwakeOptions {
  /** Called when the tag couldn't be activated. By default the failure is logged with `console.warn`. */
  onError?: (error: KeepAwakeError) => void
}

// Errors

/**
 * - `INVALID_TAG`: the tag is an empty string.
 * - `TAG_NOT_ACTIVE`: `deactivateKeepAwake` was given a tag that isn't active.
 * - `NO_ACTIVITY`: Android only; there is no Activity whose window could be kept on.
 * - `UNKNOWN`: any other native failure.
 */
export type KeepAwakeErrorCode = 'INVALID_TAG' | 'TAG_NOT_ACTIVE' | 'NO_ACTIVITY' | 'UNKNOWN'

/** Every failure from this package. `message` is the native reason. */
export class KeepAwakeError extends Error {
  readonly code: KeepAwakeErrorCode
  /** The tag the call was given (empty for `getKeepAwakeStateAsync`). */
  readonly tag: string

  constructor(code: KeepAwakeErrorCode, message: string, tag: string) {
    super(message)
    this.name = 'KeepAwakeError'
    this.code = code
    this.tag = tag
  }
}

// Native

/** The tag used when none is given, as `expo-keep-awake`'s `ExpoKeepAwakeTag`. */
export const KeepAwakeDefaultTag = 'NitroUIKeepAwakeDefaultTag'

let native: NativeKeepAwake | undefined
const getNative = (): NativeKeepAwake => (native ??= new NativeKeepAwake())

/**
 * The native error's own message. Nitro prefixes it with the method
 * (`KeepAwake.deactivate(...): `) on iOS, and on Android it's the exception's
 * whole description, its class name and stack trace included.
 */
const nativeReason = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error)
  const firstLine = message.split('\n')[0] ?? message
  return firstLine.replace(/^KeepAwake\.\w+\(\.\.\.\):\s*/, '').replace(/^[\w.$]+(Exception|Error):\s*/, '')
}

const codeFor = (reason: string): KeepAwakeErrorCode => {
  if (reason.includes("isn't active")) return 'TAG_NOT_ACTIVE'
  if (reason.includes("isn't empty")) return 'INVALID_TAG'
  if (reason.includes('no screen')) return 'NO_ACTIVITY'
  return 'UNKNOWN'
}

const call = async <A>(tag: string, run: (keepAwake: NativeKeepAwake) => Promise<A>): Promise<A> => {
  try {
    return await run(getNative())
  } catch (error) {
    const reason = nativeReason(error)
    throw new KeepAwakeError(codeFor(reason), reason, tag)
  }
}

// Nitro structs carry no prototype; hand out plain copies.
const fromNative = ({ tags, activated }: NativeKeepAwakeState): KeepAwakeState => ({ tags: [...tags], activated })

// NitroUI's TypeScript config has no DOM lib, so `console` is reached through globalThis.
const warn = (message: string): void =>
  (globalThis as { console?: { warn: (message: string) => void } }).console?.warn(message)

// API

/**
 * Keeps the screen awake until `tag` is deactivated. Activating a tag that is
 * already active does nothing. Rejects with `INVALID_TAG` for an empty tag, and
 * on Android with `NO_ACTIVITY` when there is no Activity yet.
 */
export async function activateKeepAwakeAsync(tag: string = KeepAwakeDefaultTag): Promise<void> {
  if (tag.length === 0) throw new KeepAwakeError('INVALID_TAG', "Give keep-awake a tag that isn't empty.", tag)
  await call(tag, (k) => k.activate(tag))
}

/**
 * Releases `tag`. The screen may sleep again once no tag is active. Rejects
 * with `TAG_NOT_ACTIVE` when `tag` isn't active.
 */
export async function deactivateKeepAwake(tag: string = KeepAwakeDefaultTag): Promise<void> {
  await call(tag, (k) => k.deactivate(tag))
}

/** The active tags, and the platform's keep-awake flag read back. */
export async function getKeepAwakeStateAsync(): Promise<KeepAwakeState> {
  return fromNative(await call('', (k) => k.getState()))
}

/** Whether keep-awake works here: always true on iOS and Android. */
export async function isAvailableAsync(): Promise<boolean> {
  return true
}

/**
 * Calls `listener` with the new state whenever a tag is activated or released,
 * by any caller. It isn't called with the current state; read that with
 * `getKeepAwakeStateAsync` after adding the listener.
 */
export function addKeepAwakeListener(listener: (state: KeepAwakeState) => void): Unsubscribe {
  const subscription = getNative().addChangeListener((state) => listener(fromNative(state)))
  let removed = false
  return () => {
    if (removed) return
    removed = true
    subscription.remove()
  }
}

/**
 * Keeps the screen awake while the calling component is mounted, under `tag`,
 * and releases the tag when it unmounts or `tag` changes. Give each component
 * its own tag: tags are shared, so a `deactivateKeepAwake` of the same tag
 * releases it under the hook.
 */
export function useKeepAwake(tag: string = KeepAwakeDefaultTag, options: UseKeepAwakeOptions = {}): void {
  // Kept in a ref, so a new `onError` each render doesn't release and re-activate the tag.
  const onErrorRef = useRef(options.onError)
  onErrorRef.current = options.onError
  useEffect(() => {
    let mounted = true
    let activated = false
    activateKeepAwakeAsync(tag).then(
      () => {
        activated = true
        // Unmounted before the activation finished: release it now.
        if (!mounted) deactivateKeepAwake(tag).catch(() => {})
      },
      (error: unknown) => {
        if (!mounted) return
        const failure = error instanceof KeepAwakeError ? error : new KeepAwakeError('UNKNOWN', String(error), tag)
        const onError = onErrorRef.current
        if (onError) onError(failure)
        else warn(`[nitro-ui-keep-awake] ${failure.message}`)
      }
    )
    return () => {
      mounted = false
      // Already released by a `deactivateKeepAwake` of the same tag, or never activated.
      if (activated) deactivateKeepAwake(tag).catch(() => {})
    }
  }, [tag])
}
