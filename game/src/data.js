// Turbo Archipelago GP — roster, kart garage, routes and commentary script.
// Every kart spends the same 15 stat points; no kart is strictly best.

export const RACERS = [
  { name: 'NARA',  color: 0xe63b2e, accent: 0xffd23e, skill: 1.00, blurb: 'Island ace' },
  { name: 'KAI',   color: 0x0ea5e9, accent: 0xffffff, skill: 0.99, blurb: 'Wave rider' },
  { name: 'SARI',  color: 0xec4899, accent: 0xfff7d6, skill: 0.98, blurb: 'Drift queen' },
  { name: 'BIMO',  color: 0x22c55e, accent: 0x14532d, skill: 0.97, blurb: 'Jungle runner' },
  { name: 'LUNA',  color: 0x8b5cf6, accent: 0x67e8f9, skill: 0.99, blurb: 'Night owl' },
  { name: 'RAKA',  color: 0xf97316, accent: 0x1f2937, skill: 0.96, blurb: 'Volcano kid' },
  { name: 'TIA',   color: 0x14b8a6, accent: 0xfef08a, skill: 0.97, blurb: 'Harbor fox' },
  { name: 'JOKO',  color: 0xfacc15, accent: 0x7c2d12, skill: 0.95, blurb: 'Old timer' },
];

// SPD top speed · ACC acceleration · HND handling · DRF drift charge · OFF offroad grip
export const KARTS = [
  { id: 'standard', name: 'STANDARD GT',  stats: { SPD: 3, ACC: 3, HND: 3, DRF: 3, OFF: 3 },
    desc: 'Balanced all-rounder. Forgiving everywhere, master of nothing.' },
  { id: 'arrow',    name: 'ARROW X1',     stats: { SPD: 5, ACC: 3, HND: 2, DRF: 3, OFF: 2 },
    desc: 'Long low wedge with a shark fin. Fastest on straights, nervous in corners.' },
  { id: 'buggy',    name: 'BUGGY BOUNCE', stats: { SPD: 2, ACC: 4, HND: 2, DRF: 2, OFF: 5 },
    desc: 'Tall buggy on giant wheels. Launches hard and shrugs off sand and grass.' },
  { id: 'viper',    name: 'DRIFT VIPER',  stats: { SPD: 2, ACC: 3, HND: 5, DRF: 4, OFF: 1 },
    desc: 'Wide flat splitter machine. Charges mini-turbos fast, hates leaving the road.' },
];

export const DIFFS = [
  { name: 'CHILL', aiTop: 38.6 },
  { name: 'PRO',   aiTop: 41.9 },
  { name: 'TURBO', aiTop: 43.7 },
];

// radius(t) = R * (1 + sum amp_i * cos(freq_i * t + phase_i)); elev(t) likewise.
export const ROUTES = [
  {
    name: 'PALM COAST', tag: 'Sweeping beach bends', roadHalf: 8.5, R: 116,
    mods: [[0.16, 2, 0.4], [0.10, 3, 2.1], [0.05, 5, 4.0]], elev: [[0, 1, 0]],
    sky: 'sky-palm', ground: 'tex-grass', fog: 0xbfe6f5, fogNear: 190, fogFar: 720,
    sun: 0xfff2d8, sunI: 2.6, hemiSky: 0xbfe9ff, hemiGround: 0x8a9a5b, hemiI: 0.95,
    road: 0x3d4450, water: 0x1b9bc4, accent: '#ffb020', mood: 0,
  },
  {
    name: 'VOLCANO SUNSET', tag: 'Hairpins over lava', roadHalf: 7.5, R: 124,
    mods: [[0.20, 3, 1.2], [0.13, 5, 0.2], [0.07, 8, 3.3]], elev: [[5.5, 2, 0.6], [3.0, 3, 2.4]],
    sky: 'sky-volcano', ground: 'tex-basalt', fog: 0xf2a56b, fogNear: 160, fogFar: 640,
    sun: 0xffb37a, sunI: 2.4, hemiSky: 0xffd2a8, hemiGround: 0x4a3428, hemiI: 0.85,
    road: 0x37303a, water: 0xd95f26, accent: '#ff7a1a', mood: 1,
  },
  {
    name: 'NEON HARBOR', tag: 'Tight night chicanes', roadHalf: 6.8, R: 138,
    mods: [[0.14, 4, 2.8], [0.11, 6, 0.9], [0.06, 9, 5.1]], elev: [[1.2, 2, 1.0]],
    sky: 'sky-neon', ground: 'tex-asphalt', fog: 0x14263f, fogNear: 150, fogFar: 620,
    sun: 0x9fd8ff, sunI: 1.5, hemiSky: 0x35507a, hemiGround: 0x101826, hemiI: 0.9,
    road: 0x232a36, water: 0x0d3a5c, accent: '#22d3ee', mood: 2,
  },
];

export const ITEMS = {
  BOOST:  { icon: '🚀', label: 'BOOST' },
  SHIELD: { icon: '🛡', label: 'SHIELD' },
  PEEL:   { icon: '🍌', label: 'PEEL' },
  STAR:   { icon: '⭐', label: 'STAR' },
};

// Piper commentary voice lines (assets/voice/*.ogg) with on-screen subtitles.
export const VOICE = {
  go1:      ['go1', 'And they are away! What a launch from the grid!'],
  go2:      ['go2', 'Lights out and away we go in the Archipelago!'],
  rocket:   ['rocket', 'Rocket start! Perfect timing on the throttle!'],
  early:    ['early', 'Too eager on the gas! That start is ruined!'],
  overtake: [['overtake1', 'What a move! Up a place and hunting for more!'],
             ['overtake2', 'Side by side... and through! Brilliant racing!'],
             ['overtake3', 'Another position gained! The crowd loves it!']],
  lostpos:  ['lostpos', 'Position lost! They will want that place back!'],
  p1:       [['p1a', 'Into the lead! P1 and pulling away!'],
             ['p1b', 'The lead is theirs! Can anyone answer?']],
  lap2:     ['lap2', 'Lap two of three. The race is taking shape!'],
  finallap: ['finallap', 'Final lap! Everything on the line now!'],
  peel:     ['peel', 'Banana peel! A full spin-out on track!'],
  shield:   ['shield', 'The shield absorbs it! Still rolling!'],
  drift:    ['drift', 'Super mini-turbo! That drift was textbook!'],
  star:     ['star', 'Star power! Untouchable and flying!'],
  boost:    ['boost', 'Boost deployed! Look at that speed!'],
  coin:     ['coin', 'Coins collected! Top speed is climbing!'],
  wrongway: ['wrongway', 'Off the road! They need to get back on track!'],
  win:      ['win', 'Victory! Champion of the Archipelago Grand Prix!'],
  podium:   ['podium', 'A podium finish! A trophy for the cabinet!'],
  finish:   ['finish', 'Across the line! A hard-fought Grand Prix!'],
  track0:   ['track0', 'Welcome to Palm Coast! Sun, sand and sweeping bends!'],
  track1:   ['track1', 'Volcano Sunset! Hairpins over rivers of lava!'],
  track2:   ['track2', 'Neon Harbor! Tight chicanes under the city lights!'],
};

export const TIPS = [
  'Drift through corners to charge a mini-turbo!',
  'Hold GAS in the last beat of the countdown for a rocket start.',
  'Coins raise your top speed. A peel spin knocks two loose!',
  'Trailing racers draw stronger items. Never give up!',
  'The Buggy Bounce barely slows down off-road.',
  'A shield blocks one peel. A star makes you untouchable.',
];
