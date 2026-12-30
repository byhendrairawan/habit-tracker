import { type Frequency, SALAT_STEPS } from '@habit/core';
import type { HabitInput } from './store';

/** Warna mengikuti ikonnya, jadi kegiatan sejenis berwarna sama di mana pun ditambahkan. */
const TINT: Record<string, string> = {
  water: '#2f6fb0', drink: '#c2415d', tea: '#cf6a2c', nutrition: '#1e6b47', meal: '#cf6a2c', cook: '#cf6a2c', sweet: '#c2415d', sleep: '#6d55c7', bed: '#6d55c7',
  vitamin: '#c2415d', dental: '#14857a', skincare: '#14857a', shower: '#2f6fb0', sun: '#b7802f', pulse: '#c2415d', eye: '#2f6fb0', smoke: '#56657a',
  walk: '#14857a', run: '#cf6a2c', strength: '#cf6a2c', stretch: '#14857a', bike: '#2f6fb0', swim: '#2f6fb0', ball: '#1e6b47', stairs: '#b7802f',
  meditate: '#1e6b47', wind: '#14857a', gratitude: '#c2415d', journal: '#2f6fb0', detox: '#56657a', headphones: '#6d55c7', grow: '#1e6b47', smile: '#b7802f',
  read: '#6d55c7', language: '#2f6fb0', code: '#14857a', learn: '#b7802f', art: '#c2415d', music: '#6d55c7', camera: '#56657a', puzzle: '#14857a',
  target: '#b7802f', work: '#56657a', mail: '#2f6fb0', save: '#b7802f', cart: '#cf6a2c', clean: '#14857a', laundry: '#2f6fb0', trash: '#56657a', home: '#cf6a2c',
  call: '#1e6b47', family: '#cf6a2c', gift: '#c2415d', pet: '#b7802f', game: '#6d55c7', pray: '#1e6b47', mosque: '#1e6b47',
  briskwalk: '#cf6a2c', hike: '#cf6a2c', trail: '#cf6a2c', sprint: '#cf6a2c', treadmill: '#cf6a2c',
  pushup: '#c2415d', situp: '#c2415d', plank: '#c2415d', squat: '#c2415d', lunge: '#c2415d', burpee: '#c2415d', jumpingjack: '#c2415d', climber: '#c2415d', bridge: '#c2415d', pullup: '#c2415d', jumprope: '#c2415d', hiit: '#c2415d',
  bench: '#2f6fb0', deadlift: '#2f6fb0', press: '#2f6fb0', curl: '#2f6fb0', pulldown: '#2f6fb0', legpress: '#2f6fb0', kettlebell: '#2f6fb0', rower: '#2f6fb0', spinbike: '#2f6fb0',
  yoga: '#6d55c7', pilates: '#6d55c7', gymnastics: '#6d55c7', dance: '#6d55c7',
  basketball: '#1e6b47', volleyball: '#1e6b47', badminton: '#1e6b47', tennis: '#1e6b47', pingpong: '#1e6b47', padel: '#1e6b47', golf: '#1e6b47', bowling: '#1e6b47',
  boxing: '#56657a', martial: '#56657a', archery: '#56657a', horse: '#56657a', skateboard: '#56657a', skate: '#56657a',
  climbing: '#14857a', surf: '#14857a', snorkel: '#14857a', kayak: '#14857a',
  foamroll: '#6d55c7', standup: '#2f6fb0',
};

type Time = HabitInput['timeOfDay'];
interface Opts { n?: number; unit?: string; freq?: Frequency; mini?: string; avoid?: true; salat?: true }

const idea = (name: string, icon: string, timeOfDay: Time = 'anytime', o: Opts = {}): HabitInput => ({
  name, icon, color: TINT[icon]!, frequency: o.freq ?? { kind: 'daily' }, target: o.n ?? 1, unit: o.unit ?? 'kali', timeOfDay, reminder: null, startDate: '',
  ...(o.mini && { mini: o.mini }), ...(o.salat && { salat: true, steps: SALAT_STEPS, target: SALAT_STEPS.length, unit: 'waktu' }), ...(o.avoid && { kind: 'avoid' as const }),
});
const week = (times: number): Frequency => ({ kind: 'perWeek', times });
const month = (times: number): Frequency => ({ kind: 'perMonth', times });
const every = (n: number): Frequency => ({ kind: 'everyN', every: n });
const on = (...days: number[]): Frequency => ({ kind: 'weekdays', days });
const WORKDAYS = on(1, 2, 3, 4, 5);

// i18n-off
/**
 * Kata yang dipakai orang untuk tiap olahraga, Indonesia dan Inggris. Dipakai untuk menebak ikon dari nama
 * dan mencari di pustaka. Yang lebih khusus ditulis lebih dulu: "tenis meja" sebelum "tenis".
 */
export const SPORT_WORDS: [string, string[]][] = [
  ['briskwalk', ['jalan cepat', 'brisk walk', 'power walk', 'walking']],
  ['hike', ['hiking', 'hike', 'mendaki', 'naik gunung', 'pendakian', 'trekking']],
  ['trail', ['lintas alam', 'trail run', 'lari gunung']],
  ['sprint', ['lari interval', 'lari cepat', 'sprint', 'interval run']],
  ['treadmill', ['treadmill']],
  ['pushup', ['push-up', 'push up', 'pushup']],
  ['situp', ['sit-up', 'sit up', 'situp', 'crunch']],
  ['plank', ['plank']],
  ['squat', ['squat', 'jongkok']],
  ['lunge', ['lunge']],
  ['burpee', ['burpee']],
  ['jumpingjack', ['jumping jack']],
  ['climber', ['mountain climb']],
  ['bridge', ['glute bridge', 'hip thrust']],
  ['pullup', ['pull-up', 'pull up', 'pullup', 'chin-up', 'chin up']],
  ['jumprope', ['lompat tali', 'jump rope', 'skipping']],
  ['hiit', ['hiit', 'tabata', 'interval training']],
  ['bench', ['bench press']],
  ['deadlift', ['deadlift']],
  ['press', ['shoulder press', 'overhead press']],
  ['curl', ['bicep', 'bisep', 'curl']],
  ['pulldown', ['lat pull', 'pulldown']],
  ['legpress', ['leg press', 'leg day']],
  ['kettlebell', ['kettlebell']],
  ['rower', ['mesin dayung', 'rowing']],
  ['spinbike', ['sepeda statis', 'stationary bike', 'exercise bike']],
  ['foamroll', ['foam roll', 'pijat otot']],
  ['standup', ['berdiri']],
  ['yoga', ['yoga']],
  ['pilates', ['pilates']],
  ['gymnastics', ['senam', 'aerobik', 'aerobic', 'gymnastic']],
  ['dance', ['zumba', 'menari', 'joget', 'dance', 'dancing']],
  ['basketball', ['basket', 'bola basket']],
  ['volleyball', ['voli', 'bola voli', 'volley']],
  ['badminton', ['badminton', 'bulu tangkis', 'bulutangkis']],
  ['pingpong', ['tenis meja', 'pingpong', 'ping pong', 'table tennis']],
  ['padel', ['padel']],
  ['tennis', ['tenis', 'tennis']],
  ['golf', ['golf']],
  ['bowling', ['boling', 'bowling']],
  ['ball', ['futsal', 'sepak bola', 'bola', 'football', 'soccer']],
  ['boxing', ['tinju', 'boxing', 'muay thai', 'kickbox']],
  ['martial', ['bela diri', 'silat', 'karate', 'taekwondo', 'judo', 'martial art']],
  ['archery', ['panahan', 'memanah', 'archery']],
  ['horse', ['berkuda', 'horse']],
  ['skateboard', ['skateboard']],
  ['skate', ['sepatu roda', 'rollerblade', 'inline skat']],
  ['climbing', ['panjat', 'climbing', 'boulder']],
  ['surf', ['selancar', 'berselancar', 'surfing']],
  ['snorkel', ['snorkel', 'selam', 'menyelam', 'diving']],
  ['kayak', ['kano', 'kayaking', 'mendayung', 'dayung']],
  ['swim', ['renang', 'berenang', 'swim']],
  ['bike', ['sepeda', 'bersepeda', 'gowes', 'bike', 'cycling']],
  ['run', ['lari', 'jogging', 'joging', 'run', 'running']],
  ['strength', ['gym', 'workout', 'fitness', 'angkat beban']],
];
// i18n-on

/** Olahraga dikelompokkan per jenis; tiap kegiatan punya ikon sendiri. */
export const SPORTS: [string, HabitInput[]][] = [
  ['Lari dan jalan', [
    idea('Lari', 'run', 'morning', { n: 3, unit: 'km', freq: week(3), mini: 'pakai sepatu, lari 2 menit' }),
    idea('Jalan cepat', 'briskwalk', 'morning', { n: 30, unit: 'menit', freq: week(4), mini: 'jalan 5 menit' }),
    idea('Hiking', 'hike', 'morning', { freq: month(2), mini: 'jalan menanjak 10 menit' }),
    idea('Lari lintas alam', 'trail', 'morning', { n: 5, unit: 'km', freq: week(1) }),
    idea('Lari interval', 'sprint', 'morning', { n: 6, freq: week(1), mini: '2 kali lari cepat' }),
    idea('Treadmill', 'treadmill', 'afternoon', { n: 20, unit: 'menit', freq: week(3), mini: 'jalan 5 menit' }),
  ]],
  ['Workout di rumah', [
    idea('Push-up', 'pushup', 'morning', { n: 20, mini: '3 push-up' }),
    idea('Sit-up', 'situp', 'morning', { n: 20, mini: '5 sit-up' }),
    idea('Plank', 'plank', 'morning', { n: 2, unit: 'menit', mini: 'plank 20 detik' }),
    idea('Squat', 'squat', 'morning', { n: 30, mini: '5 squat' }),
    idea('Lunge', 'lunge', 'morning', { n: 20, mini: '4 lunge' }),
    idea('Burpee', 'burpee', 'morning', { n: 10, freq: week(3), mini: '2 burpee' }),
    idea('Jumping jack', 'jumpingjack', 'morning', { n: 50, mini: '10 jumping jack' }),
    idea('Mountain climber', 'climber', 'morning', { n: 30, freq: week(3), mini: '6 gerakan' }),
    idea('Glute bridge', 'bridge', 'morning', { n: 20, mini: '5 gerakan' }),
    idea('Pull-up', 'pullup', 'afternoon', { n: 5, freq: week(3), mini: 'bergantung 10 detik' }),
    idea('Lompat tali', 'jumprope', 'morning', { n: 10, unit: 'menit', freq: week(3), mini: 'lompat 1 menit' }),
    idea('HIIT', 'hiit', 'morning', { n: 15, unit: 'menit', freq: week(2), mini: 'satu putaran' }),
  ]],
  ['Gym', [
    idea('Latihan di gym', 'strength', 'afternoon', { n: 45, unit: 'menit', freq: week(3), mini: 'datang dan pemanasan' }),
    idea('Bench press', 'bench', 'afternoon', { n: 3, unit: 'set', freq: week(2), mini: '1 set ringan' }),
    idea('Deadlift', 'deadlift', 'afternoon', { n: 3, unit: 'set', freq: week(1), mini: '1 set ringan' }),
    idea('Shoulder press', 'press', 'afternoon', { n: 3, unit: 'set', freq: week(2), mini: '1 set ringan' }),
    idea('Bicep curl', 'curl', 'afternoon', { n: 3, unit: 'set', freq: week(2), mini: '1 set ringan' }),
    idea('Lat pulldown', 'pulldown', 'afternoon', { n: 3, unit: 'set', freq: week(2), mini: '1 set ringan' }),
    idea('Leg press', 'legpress', 'afternoon', { n: 3, unit: 'set', freq: week(1), mini: '1 set ringan' }),
    idea('Kettlebell swing', 'kettlebell', 'afternoon', { n: 3, unit: 'set', freq: week(2), mini: '1 set ringan' }),
    idea('Mesin dayung', 'rower', 'afternoon', { n: 15, unit: 'menit', freq: week(2), mini: 'dayung 3 menit' }),
    idea('Sepeda statis', 'spinbike', 'afternoon', { n: 20, unit: 'menit', freq: week(3), mini: 'kayuh 5 menit' }),
  ]],
  ['Kelenturan dan irama', [
    idea('Yoga', 'yoga', 'morning', { n: 15, unit: 'menit', freq: week(3), mini: 'satu gerakan' }),
    idea('Pilates', 'pilates', 'morning', { n: 20, unit: 'menit', freq: week(2), mini: 'satu gerakan' }),
    idea('Senam', 'gymnastics', 'morning', { n: 30, unit: 'menit', freq: week(2), mini: 'satu lagu' }),
    idea('Zumba atau menari', 'dance', 'afternoon', { n: 30, unit: 'menit', freq: week(1), mini: 'satu lagu' }),
  ]],
  ['Bola dan raket', [
    idea('Futsal atau sepak bola', 'ball', 'evening', { freq: week(1) }),
    idea('Basket', 'basketball', 'afternoon', { freq: week(1) }),
    idea('Voli', 'volleyball', 'afternoon', { freq: week(1) }),
    idea('Badminton', 'badminton', 'evening', { freq: week(1) }),
    idea('Tenis', 'tennis', 'morning', { freq: week(1) }),
    idea('Tenis meja', 'pingpong', 'evening', { freq: week(1) }),
    idea('Padel', 'padel', 'evening', { freq: week(1) }),
    idea('Golf', 'golf', 'morning', { freq: month(2) }),
    idea('Boling', 'bowling', 'evening', { freq: month(1) }),
  ]],
  ['Bela diri dan ketangkasan', [
    idea('Tinju', 'boxing', 'afternoon', { n: 30, unit: 'menit', freq: week(2), mini: 'pukulan bayangan 2 menit' }),
    idea('Bela diri', 'martial', 'afternoon', { freq: week(2), mini: 'ulang 1 jurus' }),
    idea('Panahan', 'archery', 'afternoon', { freq: week(1) }),
    idea('Berkuda', 'horse', 'morning', { freq: month(2) }),
    idea('Skateboard', 'skateboard', 'afternoon', { freq: week(1) }),
    idea('Sepatu roda', 'skate', 'afternoon', { freq: week(1) }),
  ]],
  ['Air dan alam', [
    idea('Bersepeda', 'bike', 'morning', { n: 30, unit: 'menit', freq: week(2) }),
    idea('Berenang', 'swim', 'afternoon', { n: 30, unit: 'menit', freq: week(1) }),
    idea('Panjat tebing', 'climbing', 'afternoon', { freq: week(1) }),
    idea('Selancar', 'surf', 'morning', { freq: month(2) }),
    idea('Snorkeling atau menyelam', 'snorkel', 'morning', { freq: month(1) }),
    idea('Kano atau kayak', 'kayak', 'morning', { freq: month(2) }),
  ]],
];

/**
 * Pustaka kegiatan per kategori bawaan. Beberapa yang pertama di tiap kategori juga ditawarkan saat sambutan.
 * Nama harus unik; jam pengingat sengaja kosong karena jadwal tiap orang berbeda.
 */
export const IDEAS: Record<string, HabitInput[]> = {
  'cat-kesehatan': [
    idea('Minum air', 'water', 'anytime', { n: 8, unit: 'gelas', mini: 'minum 1 gelas' }),
    idea('Makan sayur dan buah', 'nutrition', 'afternoon'),
    idea('Tidur sebelum jam 11', 'sleep', 'evening'),
    idea('Minum vitamin', 'vitamin', 'morning'),
    idea('Sarapan', 'meal', 'morning'),
    idea('Bawa bekal dari rumah', 'cook', 'morning', { freq: WORKDAYS }),
    idea('Berjemur pagi', 'sun', 'morning', { n: 10, unit: 'menit' }),
    idea('Sikat gigi malam', 'dental', 'evening'),
    idea('Bersihkan sela gigi', 'dental', 'evening', { mini: 'satu gigi saja' }),
    idea('Rawat wajah', 'skincare', 'evening', { mini: 'cuci muka' }),
    idea('Istirahatkan mata', 'eye', 'anytime', { n: 4, freq: WORKDAYS, mini: 'lihat jauh 20 detik' }),
    idea('Timbang badan', 'pulse', 'morning', { freq: week(1) }),
    idea('Catat tekanan darah', 'pulse', 'morning', { freq: week(1) }),
    idea('Minuman manis', 'drink', 'anytime', { avoid: true }),
    idea('Makan tengah malam', 'meal', 'evening', { avoid: true }),
    idea('Merokok', 'smoke', 'anytime', { avoid: true }),
  ],
  'cat-kebugaran': [
    idea('Jalan kaki', 'walk', 'afternoon', { n: 20, unit: 'menit', mini: 'jalan 2 menit' }),
    idea('8.000 langkah', 'walk', 'anytime', { n: 8000, unit: 'langkah' }),
    idea('Peregangan', 'stretch', 'morning', { n: 5, unit: 'menit', mini: 'regangkan bahu 1 menit' }),
    idea('Naik tangga, bukan lift', 'stairs', 'anytime', { freq: WORKDAYS }),
    idea('Berdiri tiap jam', 'standup', 'anytime', { n: 6, freq: WORKDAYS, mini: 'berdiri 1 menit' }),
    idea('Pijat otot dengan foam roller', 'foamroll', 'evening', { n: 10, unit: 'menit', freq: week(2), mini: 'betis saja' }),
  ],
  'cat-olahraga': SPORTS.flatMap(([, list]) => list),
  'cat-pikiran': [
    idea('Meditasi', 'meditate', 'morning', { n: 10, unit: 'menit', mini: 'duduk tenang 1 menit' }),
    idea('Jurnal syukur', 'gratitude', 'evening', { mini: 'tulis 1 hal' }),
    idea('Tanpa gawai sebelum tidur', 'detox', 'evening', { n: 30, unit: 'menit', mini: 'taruh HP di luar kamar' }),
    idea('Latihan napas', 'wind', 'anytime', { n: 3, unit: 'menit', mini: '3 tarikan napas' }),
    idea('Menulis jurnal', 'journal', 'evening', { mini: 'tulis 1 kalimat' }),
    idea('Duduk di luar rumah', 'grow', 'afternoon', { n: 15, unit: 'menit' }),
    idea('Mendengar musik tanpa layar', 'headphones', 'evening', { n: 15, unit: 'menit' }),
    idea('Satu hal yang menyenangkan', 'smile', 'anytime'),
    idea('Sehari tanpa media sosial', 'detox', 'anytime', { freq: week(1) }),
    idea('Buka HP begitu bangun', 'detox', 'morning', { avoid: true }),
    idea('Begadang', 'sleep', 'evening', { avoid: true }),
  ],
  'cat-belajar': [
    idea('Membaca', 'read', 'evening', { n: 10, unit: 'halaman', mini: 'baca 1 halaman' }),
    idea('Belajar bahasa', 'language', 'anytime', { n: 15, unit: 'menit', mini: '3 kosakata' }),
    idea('Latihan koding', 'code', 'anytime', { n: 30, unit: 'menit', mini: 'baca 1 fungsi' }),
    idea('Mengulang pelajaran', 'learn', 'evening', { n: 20, unit: 'menit', mini: 'baca ulang 1 catatan' }),
    idea('Kerjakan latihan soal', 'learn', 'afternoon', { n: 5, unit: 'soal', mini: '1 soal' }),
    idea('Kursus daring', 'learn', 'evening', { freq: week(3), mini: 'tonton 5 menit' }),
    idea('Latihan alat musik', 'music', 'evening', { n: 15, unit: 'menit', mini: '1 lagu' }),
    idea('Menggambar', 'art', 'anytime', { n: 15, unit: 'menit', mini: '1 sketsa kecil' }),
    idea('Mendengar podcast', 'headphones', 'anytime', { freq: week(3) }),
    idea('Memotret', 'camera', 'anytime', { freq: week(2), mini: '1 foto' }),
    idea('Teka-teki atau catur', 'puzzle', 'anytime', { mini: '1 soal' }),
  ],
  'cat-produktivitas': [
    idea('Rencanakan hari', 'journal', 'morning', { mini: 'tulis 1 hal terpenting' }),
    idea('Fokus tanpa gangguan', 'target', 'morning', { n: 50, unit: 'menit', freq: WORKDAYS, mini: 'fokus 10 menit' }),
    idea('Bangun pagi', 'sun', 'morning'),
    idea('Selesaikan tugas tersulit dulu', 'target', 'morning', { freq: WORKDAYS, mini: 'mulai 5 menit' }),
    idea('Balas email dalam satu waktu', 'mail', 'afternoon', { freq: WORKDAYS }),
    idea('Kosongkan kotak masuk', 'mail', 'afternoon', { freq: week(1) }),
    idea('Bereskan meja kerja', 'clean', 'afternoon', { freq: WORKDAYS }),
    idea('Tinjau minggu ini', 'journal', 'evening', { freq: on(0), mini: 'catat 1 hal yang berjalan' }),
    idea('Selesai kerja tepat waktu', 'work', 'afternoon', { freq: WORKDAYS }),
    idea('Siapkan keperluan besok', 'work', 'evening'),
    idea('Rapikan berkas di laptop', 'work', 'anytime', { freq: month(1) }),
    idea('Menunda pekerjaan', 'work', 'anytime', { avoid: true }),
  ],
  'cat-keuangan': [
    idea('Catat pengeluaran', 'save', 'evening', { mini: 'catat 1 pengeluaran' }),
    idea('Menabung', 'save', 'anytime', { freq: week(1) }),
    idea('Hari tanpa belanja', 'cart', 'anytime', { freq: week(2) }),
    idea('Masak daripada pesan antar', 'cook', 'evening', { freq: week(3) }),
    idea('Buat anggaran bulanan', 'save', 'anytime', { freq: month(1) }),
    idea('Tinjau tagihan dan langganan', 'mail', 'anytime', { freq: month(1) }),
    idea('Belajar soal investasi', 'learn', 'anytime', { n: 15, unit: 'menit', freq: week(2) }),
    idea('Belanja impulsif', 'cart', 'anytime', { avoid: true }),
    idea('Jajan kopi', 'tea', 'anytime', { avoid: true }),
  ],
  'cat-rumah': [
    idea('Merapikan tempat tidur', 'bed', 'morning'),
    idea('Bersih-bersih 10 menit', 'clean', 'evening', { n: 10, unit: 'menit', mini: 'rapikan 5 barang' }),
    idea('Siram tanaman', 'grow', 'morning', { freq: every(2) }),
    idea('Cuci piring sebelum tidur', 'cook', 'evening'),
    idea('Mencuci baju', 'laundry', 'morning', { freq: week(2) }),
    idea('Menyapu dan mengepel', 'clean', 'morning', { freq: week(2) }),
    idea('Buang sampah', 'trash', 'evening', { freq: every(2) }),
    idea('Pilah sampah', 'trash', 'anytime'),
    idea('Ganti seprai', 'bed', 'anytime', { freq: every(14) }),
    idea('Bersihkan kamar mandi', 'shower', 'anytime', { freq: week(1) }),
    idea('Memasak di rumah', 'cook', 'afternoon', { freq: week(4) }),
    idea('Singkirkan satu barang tak terpakai', 'home', 'anytime', { freq: week(1) }),
  ],
  'cat-sosial': [
    idea('Hubungi keluarga', 'call', 'anytime', { freq: week(2), mini: 'kirim 1 pesan' }),
    idea('Ucapkan terima kasih', 'gratitude', 'anytime'),
    idea('Makan bersama keluarga', 'family', 'evening', { freq: week(4) }),
    idea('Main dengan anak', 'family', 'afternoon', { n: 20, unit: 'menit', mini: '5 menit penuh perhatian' }),
    idea('Bacakan buku untuk anak', 'read', 'evening', { n: 10, unit: 'menit', mini: '1 halaman' }),
    idea('Bertemu teman', 'smile', 'anytime', { freq: month(2) }),
    idea('Sapa tetangga', 'home', 'anytime', { freq: week(2) }),
    idea('Bantu seseorang', 'gift', 'anytime', { freq: week(1) }),
    idea('Main dengan hewan peliharaan', 'pet', 'afternoon', { n: 10, unit: 'menit' }),
    idea('Main HP saat makan bersama', 'detox', 'anytime', { avoid: true }),
  ],
  'cat-rohani': [
    idea('Salat lima waktu', 'mosque', 'anytime', { salat: true }),
    idea('Mengaji', 'read', 'evening', { n: 1, unit: 'halaman', mini: 'baca 3 ayat' }),
    idea('Zikir pagi', 'pray', 'morning'),
    idea('Zikir petang', 'pray', 'afternoon'),
    idea('Salat Duha', 'mosque', 'morning'),
    idea('Salat Tahajud', 'mosque', 'evening', { freq: week(2) }),
    idea('Puasa Senin Kamis', 'meal', 'anytime', { freq: on(1, 4) }),
    idea('Hafalan ayat', 'learn', 'morning', { n: 1, unit: 'ayat', mini: 'ulang 1 ayat lama' }),
    idea('Sedekah', 'gift', 'anytime', { freq: week(1) }),
    idea('Berdoa sebelum tidur', 'pray', 'evening'),
    idea('Ibadah mingguan', 'pray', 'morning', { freq: week(1) }),
    idea('Membaca kitab suci', 'read', 'morning', { n: 10, unit: 'menit', mini: 'baca 1 ayat' }),
  ],
};

export interface Idea {
  cat: string;
  habit: HabitInput;
  /** Jenis di dalam kategori, sementara ini hanya untuk Olahraga. */
  group?: string;
  /** Kata lain yang juga menemukan kegiatan ini saat dicari. */
  also: string;
}
const GROUP_OF = new Map(SPORTS.flatMap(([group, list]) => list.map((h) => [h, group] as const)));
const ALSO = Object.fromEntries(SPORT_WORDS.map(([icon, words]) => [icon, words.join(' ')]));
export const ALL_IDEAS: Idea[] = Object.entries(IDEAS).flatMap(([cat, list]) => list.map((habit) => ({ cat, habit, group: GROUP_OF.get(habit), also: ALSO[habit.icon] ?? '' })));

/** Banyak kegiatan yang ditawarkan per kategori saat sambutan pertama. */
export const STARTER_COUNT = 3;

export const ideaKey = (name: string) => name.trim().toLowerCase();

/** Tiap kata yang diketik harus mengawali salah satu kata di teks: "ba bu" cocok dengan "Bacakan buku". */
export function matchesIdea(q: string, ...text: string[]): boolean {
  const words = text.join(' ').toLowerCase().split(/[^\p{L}\p{N}]+/u);
  return q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).every((w) => words.some((x) => x.startsWith(w)));
}

/** Saran saat nama diketik; kosong bila namanya sudah persis sama. */
export function suggestIdeas(name: string, avoid: boolean, max = 3): Idea[] {
  const q = ideaKey(name);
  if (q.length < 2 || ALL_IDEAS.some((i) => ideaKey(i.habit.name) === q)) return [];
  return ALL_IDEAS.filter((i) => (i.habit.kind === 'avoid') === avoid && matchesIdea(q, i.habit.name, i.also)).slice(0, max);
}
