import { useEffect, useState } from 'react'
import { Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native'
import { Image } from 'expo-image'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import * as ImagePicker from 'expo-image-picker'
import { useColors, radius, space, type } from '../../lib/theme'
import { cameraRoll, group } from '../../lib/mock'
import { getState, setDraft, useStore, Draft } from '../../lib/store'
import { discard, prepare } from '../../lib/media'
import { usePeerState } from '../../lib/peer'
import { Button, Card, Glass, Icon, LargeTitle, T } from '../../lib/ui'

const STEPS = ['Evidence', 'Clean', 'Details', 'Send'] as const


export default function Report() {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const draft = useStore((s) => s.draft)
  const [step, setStep] = useState(0)
  const demo = useStore((s) => s.demo)
  const peer = usePeerState((s) => ({ joined: !!s.state?.joined, dailyLimit: s.state?.group?.dailyLimit, slotsLeft: s.state?.slotsLeft }))
  const live = !demo && peer.joined
  const limit = live ? peer.dailyLimit ?? group.dailyLimit : group.dailyLimit
  const left = live ? peer.slotsLeft ?? limit : group.dailyLimit - group.postsToday
  // The footer floats, so KeyboardAvoidingView can't lift it: follow the keyboard
  const [keyboard, setKeyboard] = useState(0)
  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', (e) => setKeyboard(e.endCoordinates.height))
    const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboard(0))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])

  const canNext = step === 0 ? draft.media.length > 0 : step === 1 ? draft.recognisable !== null && draft.media.every((m) => draft.prepared[m]) : step === 2 ? draft.what.trim().length > 3 : true

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={[styles.page, { paddingTop: space.s }]}
      contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        <LargeTitle trailing={<T style={[type.mono, { marginBottom: 6 }]} color={c.muted}>{left} of {limit} left today</T>}>Report</LargeTitle>

        <View style={styles.steps}>
          {STEPS.map((s, i) => (
            <Pressable key={s} disabled={i > step} onPress={() => setStep(i)} style={styles.step}>
              <View style={[styles.stepBar, { backgroundColor: i <= step ? c.accent : c.raised }]} />
              <T style={type.footnote} color={i === step ? c.text : c.muted}>
                {s}
              </T>
            </Pressable>
          ))}
        </View>

        {step === 0 ? <Evidence draft={draft} /> : null}
        {step === 1 ? <Clean draft={draft} live={live} /> : null}
        {step === 2 ? <Details draft={draft} /> : null}
        {step === 3 ? <Send draft={draft} live={live} /> : null}

        <View style={{ height: 140 }} />
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: keyboard ? keyboard + space.m : insets.bottom + 72 }]}>
        <Glass style={styles.footerGlass}>
          {step > 0 ? <Button title="Back" kind="secondary" onPress={() => setStep(step - 1)} style={{ flex: 1 }} /> : null}
          <Button
            title={step === 3 ? 'Publish' : 'Continue'}
            icon={step === 3 ? 'paperplane.fill' : undefined}
            disabled={!canNext}
            style={{ flex: 2 }}
            onPress={() => {
              if (step < 3) return setStep(step + 1)
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
              router.push('/publish')
              setStep(0)
            }}
          />
        </Glass>
      </View>
    </KeyboardAvoidingView>
  )
}

function Evidence({ draft }: { draft: Draft }) {
  const c = useColors()
  const [picked, setPicked] = useState<string[]>([])
  const { width } = useWindowDimensions()
  const cols = width >= 900 ? 5 : width >= 640 ? 4 : 3
  const size = (Math.min(width, 1080) - space.page * 2 - 4 * (cols - 1)) / cols
  const toggle = (uri: string) => {
    Haptics.selectionAsync()
    const has = draft.media.includes(uri)
    setDraft({ media: has ? draft.media.filter((m) => m !== uri) : [...draft.media, uri].slice(0, 4) })
  }
  // Picked files join the roll already selected. exif: false keeps location
  // and device tags out of what the app reads; media.js still re-encodes.
  const pick = async (from: 'camera' | 'library') => {
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images', 'videos'], exif: false, quality: 1 }
    if (from === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync()
      if (!perm.granted) return
    }
    const res =
      from === 'camera'
        ? await ImagePicker.launchCameraAsync(options).catch(() => null)
        : await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: true, selectionLimit: 4 })
    if (!res || res.canceled) return
    const uris = res.assets.map((a) => a.uri)
    setPicked((p) => [...uris, ...p])
    setDraft({ media: [...uris, ...draft.media].slice(0, 4) })
  }
  const roll = [...new Set([...draft.media.filter((m) => !cameraRoll.includes(m)), ...picked, ...cameraRoll])]

  return (
    <View style={{ gap: space.l }}>
      <View style={styles.sourceRow}>
        <Button title="Take photo or video" icon="camera.fill" kind="secondary" style={{ flex: 1 }} onPress={() => pick('camera')} />
        <Button title="Library" icon="photo.on.rectangle" kind="secondary" style={{ paddingHorizontal: 20 }} onPress={() => pick('library')} />
      </View>
      <View style={styles.between}>
        <T style={type.headline}>Recent</T>
        <T style={type.mono} color={c.muted}>
          {draft.media.length} of 4
        </T>
      </View>
      <View style={styles.roll}>
        {roll.map((uri, i) => {
          const n = draft.media.indexOf(uri)
          return (
            <Pressable key={uri} onPress={() => toggle(uri)} style={{ width: size, height: size }}>
              <Image source={uri} style={[StyleSheet.absoluteFill, { borderRadius: 6 }]} contentFit="cover" transition={200} />
              {n >= 0 ? <View style={[StyleSheet.absoluteFill, styles.selected, { borderColor: c.accent }]} /> : null}
              <View style={[styles.pick, n >= 0 ? { backgroundColor: c.accent, borderColor: c.accent } : { borderColor: 'rgba(255,255,255,0.9)' }]}>
                {n >= 0 ? <T style={[type.footnote, { fontWeight: '600' }]} color={c.onAccent}>{n + 1}</T> : null}
              </View>
              {uri === cameraRoll[1] ? (
                <View style={styles.duration}>
                  <T style={[type.footnote, { fontWeight: '500' }]} color="#fff">0:42</T>
                </View>
              ) : null}
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

function Clean({ draft, live }: { draft: Draft; live: boolean }) {
  const c = useColors()
  const { width, height } = useWindowDimensions()
  const frame = Math.min(width - space.page * 2, 720)
  const [failed, setFailed] = useState(false)
  const pending = draft.media.filter((m) => !draft.prepared[m])

  // Clean each photo once: re-encode it and look for faces, on this phone
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      for (const uri of pending) {
        try {
          const p = await prepare(uri)
          if (cancelled) return discard(p)
          setDraft({ prepared: { ...getState().draft.prepared, [uri]: p } })
        } catch {
          if (!cancelled) setFailed(true)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [pending.join('|')])

  const faces = draft.media.reduce((n, m) => n + (draft.prepared[m]?.faces?.length || 0), 0)
  const unscanned = draft.media.some((m) => draft.prepared[m] && !draft.prepared[m].faces)
  const kept = draft.media.reduce((n, m) => n + (draft.unblurred[m]?.length || 0), 0)
  const toggle = (uri: string, i: number) => {
    Haptics.selectionAsync()
    const now = draft.unblurred[uri] || []
    setDraft({ unblurred: { ...draft.unblurred, [uri]: now.includes(i) ? now.filter((x) => x !== i) : [...now, i] } })
  }

  return (
    <View style={{ gap: space.xl }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.m }}>
        {draft.media.map((uri) => {
          const p = draft.prepared[uri]
          // Fit the photo in half the screen's height, so a portrait shot
          // doesn't push the questions below the fold
          const ratio = p ? p.width / p.height : 4 / 3
          const w = Math.min(draft.media.length > 1 ? frame * 0.82 : frame, height * 0.5 * ratio)
          const keep = draft.unblurred[uri] || []
          return (
            <View key={uri} style={{ width: w, aspectRatio: ratio, borderRadius: radius.card, overflow: 'hidden', backgroundColor: c.surface }}>
              {p?.video ? (
                <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                  <Icon name="video.fill" size={32} color={c.secondary} />
                </View>
              ) : (
                <Image source={p?.uri || uri} style={StyleSheet.absoluteFill} contentFit="cover" />
              )}
              {p?.faces?.map((f, i) => (
                <Pressable
                  key={i}
                  accessibilityLabel={keep.includes(i) ? 'Blur this face' : 'Keep this face visible'}
                  onPress={() => toggle(uri, i)}
                  style={{ position: 'absolute', left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.width * 100}%`, height: `${f.height * 100}%` }}
                >
                  {keep.includes(i) ? (
                    <View style={[StyleSheet.absoluteFill, { borderRadius: 999, borderWidth: 1.5, borderColor: c.bad }]} />
                  ) : (
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(20,20,20,0.85)', borderRadius: 999, borderWidth: 1.5, borderColor: c.accent }]} />
                  )}
                </Pressable>
              ))}
            </View>
          )
        })}
      </ScrollView>

      <Card style={{ gap: space.l }}>
        <CleanRow icon="location.slash.fill" title="Location, device and time removed" detail="Re-encoded on this phone before sending" />
        {draft.media.some((m) => draft.prepared[m]?.video) ? (
          <CleanRow icon="waveform.slash" title="Sound removed from video" detail="Voices can identify you and bystanders" />
        ) : null}
        {pending.length ? (
          <CleanRow icon="face.dashed" title="Looking for faces" detail="On this phone, with nothing sent" warn />
        ) : failed || unscanned ? (
          <CleanRow icon="face.dashed" title="Check for faces yourself" detail={draft.media.some((m) => draft.prepared[m]?.video) ? 'Faces in video aren’t found yet' : 'This photo couldn’t be scanned'} warn />
        ) : (
          <CleanRow
            icon="face.dashed.fill"
            title={faces ? `${faces - kept} of ${faces} ${faces === 1 ? 'face' : 'faces'} blurred` : 'No faces found'}
            detail={faces ? 'Tap a face to keep it visible. Faces turned away can be missed' : 'Faces turned away can be missed: check the photo yourself'}
            warn={kept > 0}
          />
        )}
      </Card>

      <View style={{ gap: space.m }}>
        <T style={type.headline}>Could someone recognise this place?</T>
        <T style={type.callout} color={c.secondary}>
          Signs, shop fronts and skylines can be matched to a street
        </T>
        <View style={styles.choices}>
          <Choice selected={draft.recognisable === true} title="Yes, it’s recognisable" onPress={() => setDraft({ recognisable: true, delay: 'tonight' })} />
          <Choice selected={draft.recognisable === false} title="No" onPress={() => setDraft({ recognisable: false })} />
        </View>
      </View>
    </View>
  )
}

function CleanRow({ icon, title, detail, warn }: { icon: any; title: string; detail: string; warn?: boolean }) {
  const c = useColors()
  return (
    <View style={{ flexDirection: 'row', gap: space.m }}>
      <View style={{ width: 24, paddingTop: 2 }}>
        <Icon name={icon} size={18} color={warn ? c.accent : c.good} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T style={type.callout}>{title}</T>
        <T style={type.footnote} color={c.muted}>
          {detail}
        </T>
      </View>
    </View>
  )
}

function Choice({ title, selected, onPress, detail }: { title: string; selected: boolean; onPress: () => void; detail?: string }) {
  const c = useColors()
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync()
        onPress()
      }}
      style={[styles.choice, { backgroundColor: c.surface, borderColor: selected ? c.accent : c.line, borderWidth: selected ? 2 : StyleSheet.hairlineWidth }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <T style={type.callout}>{title}</T>
        {detail ? (
          <T style={type.footnote} color={c.muted}>
            {detail}
          </T>
        ) : null}
      </View>
      <Icon name={selected ? 'checkmark.circle.fill' : 'circle'} size={20} color={selected ? c.accent : c.muted} />
    </Pressable>
  )
}

function Field({ label, value, onChange, placeholder, multiline }: { label: string; value: string; onChange: (v: string) => void; placeholder: string; multiline?: boolean }) {
  const c = useColors()
  return (
    <View style={{ gap: space.s }}>
      <T style={[type.footnote, { fontWeight: '500' }]} color={c.secondary}>
        {label}
      </T>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        multiline={multiline}
        style={[type.body, styles.input, { color: c.text, backgroundColor: c.surface, borderColor: c.line }, multiline && { minHeight: 96, paddingTop: 14, textAlignVertical: 'top' }]}
      />
    </View>
  )
}

function Details({ draft }: { draft: Draft }) {
  return (
    <View style={{ gap: space.xl, maxWidth: 720 }}>
      <Field label="What happened" value={draft.what} onChange={(what) => setDraft({ what })} placeholder="Armed checkpoint on Highway 85" multiline />
      <Field label="Where" value={draft.where} onChange={(where) => setDraft({ where })} placeholder="Town and road, not an exact address" />
      <Field label="When" value={draft.when} onChange={(when) => setDraft({ when })} placeholder="Tonight, about 22:40" />
    </View>
  )
}

function Send({ draft, live }: { draft: Draft; live: boolean }) {
  const c = useColors()
  return (
    <View style={{ gap: space.xl, maxWidth: 720 }}>
      <View style={{ gap: space.m }}>
        <T style={type.headline}>When should it go public</T>
        <Choice selected={draft.delay === 'hours'} title="In 1 to 3 hours" detail="A random delay so the time doesn’t point to you" onPress={() => setDraft({ delay: 'hours' })} />
        <Choice selected={draft.delay === 'tonight'} title="After midnight" detail="Best when the place is recognisable" onPress={() => setDraft({ delay: 'tonight' })} />
        <Choice selected={draft.delay === 'now'} title="Now" detail="Fastest, and the easiest to trace" onPress={() => setDraft({ delay: 'now' })} />
      </View>
      <Card style={{ gap: space.m }}>
        <Summary icon="photo.on.rectangle" text={`${draft.media.length} ${draft.media.length === 1 ? 'file' : 'files'}, cleaned`} />
        <Summary icon="person.crop.circle.badge.questionmark" text={`Signed as a member of ${group.name}, not as you`} />
        <Summary
          icon="network.badge.shield.half.filled"
          text={live ? 'Sent straight to your group’s seeder: phones have no Tor yet' : 'Sent only through Tor to seeders abroad'}
        />
        <Summary icon="trash" text="Wiped from this device once a seeder has it" />
      </Card>
    </View>
  )
}

function Summary({ icon, text }: { icon: any; text: string }) {
  const c = useColors()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
      <View style={{ width: 24 }}>
        <Icon name={icon} size={17} />
      </View>
      <T style={[type.callout, { flex: 1 }]} color={c.secondary}>
        {text}
      </T>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.page, maxWidth: 1080, width: '100%', alignSelf: 'center' },
  steps: { flexDirection: 'row', gap: space.s, marginBottom: space.xxl },
  step: { flex: 1, gap: space.s },
  stepBar: { height: 4, borderRadius: 2 },
  sourceRow: { flexDirection: 'row', gap: space.m },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  roll: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  selected: { borderWidth: 3, borderRadius: 6 },
  pick: { position: 'absolute', right: 8, top: 8, width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  duration: { position: 'absolute', left: 8, bottom: 6 },
  choices: { gap: space.m },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.l, borderRadius: radius.control + 4, minHeight: 56 },
  input: { borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.l, minHeight: 52 },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingHorizontal: space.page },
  footerGlass: { flexDirection: 'row', gap: space.s, padding: space.s, borderRadius: 26, width: '100%', maxWidth: 560 }
})
