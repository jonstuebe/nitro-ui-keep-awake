// One screen that calls every function in nitro-ui-keep-awake and shows the
// results: two tags toggled by hand, a third held by `useKeepAwake` while a
// child component is mounted, the state read back from the platform, live
// changes from a listener, and the typed failures.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  activateKeepAwakeAsync,
  addKeepAwakeListener,
  deactivateKeepAwake,
  getKeepAwakeStateAsync,
  isAvailableAsync,
  KeepAwakeDefaultTag,
  KeepAwakeError,
  type KeepAwakeState,
  useKeepAwake
} from 'nitro-ui-keep-awake'
import { ScrollView, ScrollViewContent, TapGestureRecognizer, Text, useColorScheme, useSafeAreaInsets, View } from 'nitro-ui-renderer'

const tagA = 'demo-a'
const tagB = 'demo-b'
const hookTag = 'demo-hook'

const describeError = (error: unknown): string =>
  error instanceof KeepAwakeError
    ? `${error.code}${error.tag === '' ? '' : ` [${error.tag}]`}: ${error.message}`
    : `Unexpected: ${String(error)}`

const describeState = (state: KeepAwakeState) =>
  `${state.activated ? 'kept awake' : 'may sleep'}; tags: ${state.tags.length === 0 ? '(none)' : state.tags.join(', ')}`

// UI pieces

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  const onPressRef = useRef(onPress)
  onPressRef.current = onPress
  const gestures = useMemo(() => {
    const gesture = new TapGestureRecognizer()
    gesture.onTap = () => onPressRef.current()
    return [gesture]
  }, [])
  return (
    <View
      layout={{ paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center' }}
      style={{ cornerRadius: 12, background: 'rgba(120, 120, 128, 0.16)' }}
      gestureRecognizers={gestures}
    >
      <Text fontSize={16} color="#0a84ff">
        {label}
      </Text>
    </View>
  )
}

function Section({ title }: { title: string }) {
  return (
    <Text fontSize={13} color={0x8e8e93ff} layout={{ marginTop: 12 }}>
      {title}
    </Text>
  )
}

function Line({ text }: { text: string }) {
  const colorScheme = useColorScheme()
  return (
    <Text fontSize={15} color={colorScheme === 'dark' ? 'white' : 'black'}>
      {text}
    </Text>
  )
}

/** Holds `hookTag` while mounted. */
function KeepAwakeWhileMounted({ onError }: { onError: (error: KeepAwakeError) => void }) {
  useKeepAwake(hookTag, { onError })
  return <Line text={`useKeepAwake('${hookTag}') is mounted.`} />
}

function KeepAwakeDemo() {
  const insets = useSafeAreaInsets()
  const colorScheme = useColorScheme()
  const [state, setState] = useState<KeepAwakeState | null>(null)
  const [changes, setChanges] = useState(0)
  const [available, setAvailable] = useState('Checking…')
  const [result, setResult] = useState('Nothing done yet.')
  const [hookMounted, setHookMounted] = useState(false)
  const [listening, setListening] = useState(true)

  useEffect(() => {
    isAvailableAsync().then((yes) => setAvailable(yes ? 'Available.' : 'Not available.'))
  }, [])

  useEffect(() => {
    if (!listening) return
    const unsubscribe = addKeepAwakeListener((next) => {
      setState(next)
      setChanges((count) => count + 1)
    })
    // The current state after the listener is in place, so no change is missed.
    getKeepAwakeStateAsync().then(setState, (error) => setResult(describeError(error)))
    return unsubscribe
  }, [listening])

  const run = (action: () => Promise<unknown>, done: string) => {
    action().then(
      () => setResult(done),
      (error) => setResult(describeError(error))
    )
  }

  const toggle = (tag: string) =>
    state?.tags.includes(tag)
      ? run(() => deactivateKeepAwake(tag), `Deactivated ${tag}.`)
      : run(() => activateKeepAwakeAsync(tag), `Activated ${tag}.`)

  const has = (tag: string) => state?.tags.includes(tag) === true

  return (
    <ScrollView layout={{ flex: 1 }} style={{ background: colorScheme === 'dark' ? 'black' : 'white' }}>
      <ScrollViewContent
        layout={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20, paddingHorizontal: 20, gap: 10 }}
      >
        <Text fontSize={28} color={0x0a84ffff}>
          nitro-ui-keep-awake
        </Text>
        <Line text="UIApplication.isIdleTimerDisabled on iOS, FLAG_KEEP_SCREEN_ON on Android. The screen stays awake while any tag is active." />
        <Line text={available} />
        <Line text={state === null ? 'Screen: …' : `Screen: ${describeState(state)}`} />
        <Line text={`Listener: ${listening ? 'on' : 'off'}, ${changes} change(s) heard.`} />
        <Line text={result} />

        <Section title="TAGS" />
        <Button label={`${has(tagA) ? 'Deactivate' : 'Activate'} ${tagA}`} onPress={() => toggle(tagA)} />
        <Button label={`${has(tagB) ? 'Deactivate' : 'Activate'} ${tagB}`} onPress={() => toggle(tagB)} />
        <Button
          label={`${has(KeepAwakeDefaultTag) ? 'Deactivate' : 'Activate'} the default tag`}
          onPress={() =>
            has(KeepAwakeDefaultTag)
              ? run(() => deactivateKeepAwake(), 'Deactivated the default tag.')
              : run(() => activateKeepAwakeAsync(), 'Activated the default tag.')
          }
        />

        <Section title="HOOK" />
        <Button
          label={hookMounted ? `Unmount useKeepAwake (${hookTag})` : `Mount useKeepAwake (${hookTag})`}
          onPress={() => setHookMounted((mounted) => !mounted)}
        />
        {hookMounted ? <KeepAwakeWhileMounted onError={(error) => setResult(describeError(error))} /> : null}

        <Section title="READ BACK AND LISTENER" />
        <Button
          label="Read state from the platform"
          onPress={() =>
            getKeepAwakeStateAsync().then(
              (read) => setResult(`Read back: ${describeState(read)}`),
              (error) => setResult(describeError(error))
            )
          }
        />
        <Button
          label={listening ? 'Remove the listener' : 'Add the listener'}
          onPress={() => setListening((on) => !on)}
        />

        <Section title="FAILURES" />
        <Button
          label="Deactivate an inactive tag (fails)"
          onPress={() => run(() => deactivateKeepAwake('never-activated'), 'Deactivated a tag that was not active?')}
        />
        <Button
          label="Activate an empty tag (fails)"
          onPress={() => run(() => activateKeepAwakeAsync(''), 'Activated an empty tag?')}
        />
        <Line text={`Hand-activated tags stay until deactivated; ${hookTag} is released when its component unmounts.`} />
      </ScrollViewContent>
    </ScrollView>
  )
}

export function App() {
  return <KeepAwakeDemo />
}
