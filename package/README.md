# nitro-ui-keep-awake

Keep the screen awake in NitroUI apps on iOS and Android: tagged activations, read-back state and change listeners.

Modelled on [`expo-keep-awake`](https://docs.expo.dev/versions/latest/sdk/keep-awake/), with a plain Promise and callback API and a React hook.

## Platforms

| Platform | Minimum | Built on |
| --- | --- | --- |
| iOS | 16.0 | `UIApplication.isIdleTimerDisabled` |
| Android | 8.0 (API 26) | `WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON` on the Activity's window |

Requires NitroUI 0.3 (`nitro-ui-renderer` >= 0.3.0), `nitro-core` 1.0 alpha and React 19.

## Install

```sh
bun add nitro-ui-keep-awake
# or
npm install nitro-ui-keep-awake
```

Then link the native module and rebuild the app:

```sh
bun run nitro-ui prepare
bun run nitro-ui ios      # or: bun run nitro-ui android
```

`nitro-ui prepare` links every dependency whose `nitro.json` is a bare Nitro module, so nothing else needs registering.

## Native setup

None. Keeping the screen on needs no Info.plist key, entitlement, Android permission or manifest entry: the window flag on Android is not a wake lock, so `WAKE_LOCK` is not needed.

## Usage

Keep the screen on while a component is mounted:

```tsx
import { useKeepAwake } from 'nitro-ui-keep-awake'

function VideoPlayerScreen() {
  useKeepAwake('video-player')
  return <Player />
}
```

Or turn it on and off yourself:

```ts
import {
  activateKeepAwakeAsync,
  addKeepAwakeListener,
  deactivateKeepAwake,
  getKeepAwakeStateAsync,
  KeepAwakeError
} from 'nitro-ui-keep-awake'

await activateKeepAwakeAsync('download')
// … a long download …
await deactivateKeepAwake('download')

const unsubscribe = addKeepAwakeListener((state) => {
  console.log(state.activated ? 'awake' : 'may sleep', state.tags)
})
console.log(await getKeepAwakeStateAsync()) // { tags: [], activated: false }
unsubscribe()

try {
  await deactivateKeepAwake('never-activated')
} catch (error) {
  if (error instanceof KeepAwakeError && error.code === 'TAG_NOT_ACTIVE') {
    // nothing to release
  }
}
```

Several tags can be active at once, and the screen stays awake while any is. Tags are shared by the whole app (one set per process), so give each place its own tag.

## API

### `activateKeepAwakeAsync(tag?: string): Promise<void>`

Keeps the screen awake until `tag` is deactivated. Activating a tag that is already active does nothing. `tag` defaults to `KeepAwakeDefaultTag`.

Rejects with `INVALID_TAG` for an empty tag, and on Android with `NO_ACTIVITY` when there is no Activity yet.

### `deactivateKeepAwake(tag?: string): Promise<void>`

Releases `tag`. The screen may sleep again once no tag is active. `tag` defaults to `KeepAwakeDefaultTag`.

Rejects with `TAG_NOT_ACTIVE` when `tag` isn't active.

### `useKeepAwake(tag?: string, options?: UseKeepAwakeOptions): void`

A React hook: activates `tag` when the component mounts, and releases it when the component unmounts or `tag` changes. If the component unmounts before the activation finishes, the tag is released as soon as it does.

```ts
interface UseKeepAwakeOptions {
  /** Called when the tag couldn't be activated. By default the failure is logged with console.warn. */
  onError?: (error: KeepAwakeError) => void
}
```

`onError` may change between renders without re-activating the tag.

### `getKeepAwakeStateAsync(): Promise<KeepAwakeState>`

The active tags, and the platform's keep-awake flag read back.

```ts
interface KeepAwakeState {
  /** The active tags, in the order they were activated. */
  tags: string[]
  /** UIApplication.isIdleTimerDisabled on iOS; FLAG_KEEP_SCREEN_ON on the Activity's window on Android. */
  activated: boolean
}
```

`activated` is read from the platform, not derived from `tags`, so it shows when something else has changed the flag.

### `addKeepAwakeListener(listener: (state: KeepAwakeState) => void): Unsubscribe`

Calls `listener` with the new state whenever a tag is activated or released, by any caller (including `useKeepAwake`). It is not called with the current state: read that with `getKeepAwakeStateAsync()` after adding the listener, so no change is missed. Returns `Unsubscribe = () => void`; calling it again does nothing.

### `isAvailableAsync(): Promise<boolean>`

Whether keep-awake works here. Always `true` on iOS and Android.

### `KeepAwakeDefaultTag`

`'NitroUIKeepAwakeDefaultTag'`, the tag used when none is given.

### Errors

Every rejection is a `KeepAwakeError`:

```ts
class KeepAwakeError extends Error {
  readonly code: KeepAwakeErrorCode
  /** The tag the call was given (empty for getKeepAwakeStateAsync). */
  readonly tag: string
}

type KeepAwakeErrorCode =
  | 'INVALID_TAG'     // the tag is an empty string
  | 'TAG_NOT_ACTIVE'  // deactivateKeepAwake was given a tag that isn't active
  | 'NO_ACTIVITY'     // Android: no Activity whose window could be kept on
  | 'UNKNOWN'         // any other native failure
```

`message` is the native reason, without Nitro's method prefix or Android's exception class name.

### Exported types

`KeepAwakeState`, `KeepAwakeError`, `KeepAwakeErrorCode`, `Unsubscribe`, `UseKeepAwakeOptions`.

## Platform differences and limitations

- **iOS**: the idle timer is an app-wide flag. If something else (another SDK, a system alert) turns it back on while the app is in the background, the package disables it again when the app becomes active, as long as a tag is active. If the JS runtime reloads, the native object is released and turns the idle timer back on.
- **Android**: the flag belongs to the Activity's window, so a recreated Activity (rotation, a theme or locale change) starts without it. The package hears when NitroUI attaches a new Activity and sets the flag again while a tag is active. Activating before any Activity exists rejects with `NO_ACTIVITY`. On a JS reload the new native object clears the flag, since the old tags are gone.
- **Both**: the flag only affects the app while it is in the foreground; it doesn't keep the CPU running or stop the device sleeping when the app is in the background. It does not override the user's choice to lock the device with the power button.
- `deactivateKeepAwake` of a tag that isn't active rejects with `TAG_NOT_ACTIVE`, where `expo-keep-awake` resolves. Catch it, or read the state first, when a tag may already be released.
- `useKeepAwake` and a manual `deactivateKeepAwake` of the same tag share it: the manual call releases the tag under the hook.
- Native behavior on devices hasn't been verified for this release; both platforms are built and typechecked.

## Expo equivalent

| `expo-keep-awake` | `nitro-ui-keep-awake` |
| --- | --- |
| `activateKeepAwakeAsync(tag?)` | `activateKeepAwakeAsync(tag?)` |
| `deactivateKeepAwake(tag?)` | `deactivateKeepAwake(tag?)` (rejects for an inactive tag) |
| `useKeepAwake(tag?, options?)` | `useKeepAwake(tag?, { onError })` |
| `isAvailableAsync()` | `isAvailableAsync()` |
| `ExpoKeepAwakeTag` | `KeepAwakeDefaultTag` |
| `addListener` (web only) | `addKeepAwakeListener` (iOS and Android) |
| — | `getKeepAwakeStateAsync()` |

The deprecated `activateKeepAwake()` (no `Async`) has no equivalent.

## License

MIT © 2026 Jon Stuebe
