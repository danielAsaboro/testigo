// Plausible fixtures for designing every screen before the P2P layer is wired
// in. Shapes match what the worklet will send: a post is its post.json plus
// what the reader learned while verifying it.

export type Check = 'signed' | 'unchanged' | 'timestamp' | 'group'
export type CheckResult = { id: Check; ok: boolean; title: string; detail: string }

export type Post = {
  id: string
  key: string
  what: string
  where: string
  region: string
  when: string
  ago: string
  media: string[]
  group: string
  heldBy: number
  corroborations: Corroboration[]
  checks: CheckResult[]
  tags: string[]
}

export type Corroboration = { id: string; group: string; ago: string; text: string; media?: string }

const img = (id: string, w = 1400) => `https://images.unsplash.com/${id}?w=${w}&q=70&auto=format&fit=crop`

export const photos = {
  checkpoint: img('photo-1763328002512-6ca1315775e1'),
  emergency: img('photo-1760292883342-419d32af1fe6'),
  burned: img('photo-1631694991074-a89d8814454b'),
  burned2: img('photo-1617841205599-8d19e78d6f05'),
  roadblock: img('photo-1530677003768-e25c2b121303'),
  crowd: img('photo-1591588211599-04eeffe9acc7'),
  crowd2: img('photo-1538444520070-6f046ce1bccf'),
  smoke: img('photo-1569142916960-885f868d6123'),
  street: img('photo-1781617943311-f808dc0ac9a3'),
  overpass: img('photo-1780577155218-d06b415d4187'),
  traffic: img('photo-1783909139381-debe8f576fb3'),
  gas: img('photo-1790757895931-a13fb215e4ed')
}

const passed = (group: string, block: string): CheckResult[] => [
  { id: 'signed', ok: true, title: 'Signed by its post key', detail: 'Ed25519 · key used once' },
  { id: 'unchanged', ok: true, title: 'Unchanged since publishing', detail: 'Every block matches the signed tree' },
  { id: 'timestamp', ok: true, title: 'Existed by ' + block, detail: 'OpenTimestamps · Bitcoin' },
  { id: 'group', ok: true, title: 'Written by a member of ' + group, detail: 'Semaphore proof · member not revealed' }
]

export const regions = ['Tamaulipas', 'Nuevo León', 'Coahuila', 'Chihuahua', 'Sonora', 'Veracruz', 'Guerrero', 'Michoacán']

export const posts: Post[] = [
  {
    id: 'p1',
    key: 'f1e8bdeb0915d9905f1ff2fbe515e0c75fe5e00e3a877302d43ec5f56bc8a171',
    what: 'Armed checkpoint on Highway 85, northbound',
    where: 'Nuevo Laredo, km 42',
    region: 'Tamaulipas',
    when: 'Tonight, about 22:40',
    ago: '18 min',
    media: [photos.checkpoint, photos.emergency],
    group: 'Frontera Norte',
    heldBy: 23,
    tags: ['checkpoint', 'highway'],
    corroborations: [
      { id: 'c1', group: 'Frontera Norte', ago: '9 min', text: 'Still there. Two pickups without plates, five men.', media: photos.gas },
      { id: 'c2', group: 'Reporteros del Golfo', ago: '4 min', text: 'Traffic stopped in both directions near the toll booth.' }
    ],
    checks: passed('Frontera Norte', '2 Nov, 23:41')
  },
  {
    id: 'p2',
    key: '9ffb3f3a9cd68993456c23071b9bd1670372825aa0142256e59fbb4a60793e40',
    what: 'Burned vehicles blocking the Monterrey road',
    where: 'Ciudad Victoria, south exit',
    region: 'Tamaulipas',
    when: 'Today, 19:10',
    ago: '3 h',
    media: [photos.burned, photos.burned2, photos.smoke],
    group: 'Reporteros del Golfo',
    heldBy: 41,
    tags: ['blockade'],
    corroborations: [
      { id: 'c3', group: 'Frontera Norte', ago: '2 h', text: 'Road reopened one lane at 21:00. Army on site.' }
    ],
    checks: passed('Reporteros del Golfo', '2 Nov, 20:02')
  },
  {
    id: 'p3',
    key: '755a871753e615bacac12c43d8c61e727f8dccfb71788d9ff7b1ea0961a96f7d',
    what: 'Families gather outside the state prosecutor’s office',
    where: 'Ciudad Victoria, centro',
    region: 'Tamaulipas',
    when: 'Today, 12:00',
    ago: '10 h',
    media: [photos.crowd, photos.crowd2],
    group: 'Madres Buscadoras',
    heldBy: 112,
    tags: ['protest', 'disappeared'],
    corroborations: [],
    checks: passed('Madres Buscadoras', '2 Nov, 13:15')
  },
  {
    id: 'p4',
    key: 'c4d1a0f2be8e57b6aa61c49fd2b0e5a83f7d9e1c00b4a6f285d3e17ab9c62f10',
    what: 'Retraction: the Highway 85 checkpoint report was false',
    where: 'Nuevo Laredo',
    region: 'Tamaulipas',
    when: 'Tonight, 23:05',
    ago: '6 min',
    media: [],
    group: 'Frontera Norte',
    heldBy: 2,
    tags: ['retraction'],
    corroborations: [],
    checks: [
      { id: 'signed', ok: true, title: 'Signed by its post key', detail: 'Ed25519 · key used once' },
      { id: 'unchanged', ok: true, title: 'Unchanged since publishing', detail: 'Every block matches the signed tree' },
      { id: 'timestamp', ok: true, title: 'Existed by 2 Nov, 23:10', detail: 'OpenTimestamps · Bitcoin' },
      {
        id: 'group',
        ok: false,
        title: 'Not from a current member of Frontera Norte',
        detail: 'The editors removed this member at 22:58, before it was posted'
      }
    ]
  },
  {
    id: 'p5',
    key: '2b7e9c1d04f3a8e65c0d9b1a7e4f2c8d63b5a0e19f7c2d4b8a6e0f3c1d9b7a52',
    what: 'Gunfire reported near Mercado Hidalgo',
    where: 'Reynosa, Colonia Hidalgo',
    region: 'Tamaulipas',
    when: 'Today, 16:30',
    ago: '6 h',
    media: [photos.street],
    group: 'Reporteros del Golfo',
    heldBy: 9,
    tags: ['gunfire'],
    corroborations: [{ id: 'c4', group: 'Reporteros del Golfo', ago: '5 h', text: 'Heard it too, about 20 shots, 16:28.' }],
    checks: passed('Reporteros del Golfo', '2 Nov, 17:20')
  }
]

export const cameraRoll = [
  photos.roadblock,
  photos.overpass,
  photos.traffic,
  photos.gas,
  photos.smoke,
  photos.street,
  photos.emergency,
  photos.crowd2,
  photos.burned2
]

export const group = {
  name: 'Frontera Norte',
  members: 214,
  editors: 5,
  postsToday: 1,
  dailyLimit: 3,
  rootUpdated: 'Today, 22:58'
}

export const curators = [
  { name: 'Reporteros del Golfo', members: 380, following: true },
  { name: 'Madres Buscadoras', members: 1260, following: true },
  { name: 'Observatorio Noreste', members: 96, following: false }
]

export function postById(id: string) {
  return posts.find((p) => p.id === id) || posts[0]
}

export function verified(p: Post) {
  return p.checks.every((c) => c.ok)
}

export function shortKey(key: string) {
  return key.slice(0, 6) + '…' + key.slice(-6)
}

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
