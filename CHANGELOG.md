# Changelog

## 0.1.0 — initial release

- Tagged keep-awake: `activateKeepAwakeAsync(tag?)` and `deactivateKeepAwake(tag?)`. Several tags can be active at once; the screen stays awake while any is.
- `useKeepAwake(tag?, options?)`: holds a tag while a React component is mounted.
- `getKeepAwakeStateAsync()`: the active tags and the platform flag read back.
- `addKeepAwakeListener(listener)`: hears every activation and release, returns an unsubscribe function.
- `isAvailableAsync()`: always true on iOS and Android.
- Typed failures: every rejection is a `KeepAwakeError` with a `code` (`INVALID_TAG`, `TAG_NOT_ACTIVE`, `NO_ACTIVITY`, `UNKNOWN`).
- iOS 16+ (`UIApplication.isIdleTimerDisabled`) and Android 8.0 / API 26+ (`FLAG_KEEP_SCREEN_ON` on the Activity's window).
