import { useEffect, useRef, useState } from 'react'
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useColorScheme } from 'react-native'
import { Worklet } from 'react-native-bare-kit'
import { useLocalSearchParams } from 'expo-router'
import b4a from 'b4a'
import bundle from '../lib/reader.bundle.js'

type Media = { path: string; type: string; size: number; ok: boolean; image: string | null }
type Post = { what: string; where: string | null; when: string | null; tags: string[] }
type Msg =
  | { type: 'status'; text: string }
  | { type: 'peers'; count: number }
  | { type: 'error'; message: string }
  | { type: 'post'; post: Post; media: Media[]; hasProof: boolean }

export default function Reader() {
  const dark = useColorScheme() === 'dark'
  const c = dark ? colors.dark : colors.light
  const ipc = useRef<Worklet['IPC'] | null>(null)
  const [key, setKey] = useState('')
  const [status, setStatus] = useState('')
  const [peers, setPeers] = useState(0)
  const [result, setResult] = useState<Extract<Msg, { type: 'post' }> | null>(null)
  // testigo://?key=<hex> opens a post directly, e.g. from a link sent by AirDrop.
  const { key: linked } = useLocalSearchParams<{ key?: string }>()

  useEffect(() => {
    const worklet = new Worklet()
    worklet.start('/reader.bundle', bundle)
    ipc.current = worklet.IPC

    let buffered = ''
    worklet.IPC.on('data', (data: Uint8Array) => {
      buffered += b4a.toString(data)
      let i
      while ((i = buffered.indexOf('\n')) !== -1) {
        const msg: Msg = JSON.parse(buffered.slice(0, i))
        buffered = buffered.slice(i + 1)
        if (msg.type === 'status') setStatus(msg.text)
        else if (msg.type === 'peers') setPeers(msg.count)
        else if (msg.type === 'error') setStatus(msg.message)
        else if (msg.type === 'post') {
          setResult(msg)
          setStatus('')
        }
      }
    })

    return () => worklet.terminate()
  }, [])

  useEffect(() => {
    if (!linked) return
    setKey(linked)
    open(linked)
  }, [linked])

  function open(k = key) {
    setResult(null)
    ipc.current?.write(b4a.from(JSON.stringify({ type: 'open', key: k }) + '\n'))
  }

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={styles.page}>
      <View style={styles.row}>
        <TextInput
          style={[styles.input, { color: c.text, borderColor: c.line }]}
          value={key}
          onChangeText={setKey}
          placeholder="Post key"
          placeholderTextColor={c.muted}
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={() => open()}
        />
        <Pressable style={[styles.button, { backgroundColor: c.text }]} onPress={() => open()}>
          <Text style={{ color: c.bg, fontWeight: '600' }}>Open</Text>
        </Pressable>
      </View>

      <Text style={[styles.meta, { color: c.muted }]}>
        {peers} {peers === 1 ? 'peer' : 'peers'}
        {status ? ` · ${status}` : ''}
      </Text>

      {result && (
        <View style={styles.post}>
          <Text style={[styles.what, { color: c.text }]}>{result.post.what}</Text>
          <Text style={{ color: c.muted }}>{[result.post.where, result.post.when].filter(Boolean).join(' · ')}</Text>

          {result.media.map((m) => (
            <View key={m.path} style={styles.media}>
              {m.image ? <Image source={{ uri: m.image }} style={styles.image} resizeMode="contain" /> : null}
              <Text style={{ color: m.ok ? c.muted : c.bad }}>
                {m.ok ? 'Matches its hash' : 'Does not match its hash'} · {(m.size / 1024).toFixed(0)} KB
              </Text>
            </View>
          ))}

          <Text style={{ color: c.muted }}>
            {result.hasProof ? 'Group proof attached, not checked on this device yet' : 'No group proof'}
          </Text>
        </View>
      )}
    </ScrollView>
  )
}

const colors = {
  light: { bg: '#ffffff', text: '#111111', muted: '#6b6b6b', line: '#d4d4d4', bad: '#b42318' },
  dark: { bg: '#111111', text: '#f2f2f2', muted: '#9a9a9a', line: '#333333', bad: '#f97066' }
}

const styles = StyleSheet.create({
  page: { padding: 24, gap: 16, maxWidth: 820, width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', gap: 12, marginTop: 48 },
  input: { flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, height: 44, fontFamily: 'Menlo' },
  button: { borderRadius: 8, paddingHorizontal: 20, height: 44, justifyContent: 'center' },
  meta: { fontSize: 13 },
  post: { gap: 12 },
  what: { fontSize: 22, fontWeight: '600' },
  media: { gap: 6 },
  image: { width: '100%', aspectRatio: 4 / 3, borderRadius: 8 }
})
