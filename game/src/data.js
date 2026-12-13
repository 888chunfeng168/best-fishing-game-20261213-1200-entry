// Lantern Tide catalogue: the fish that live in the cove, the three places
// you can stand, and the gear the harbour shop sells. Everything the game
// needs to know about *what* is out there lives here; main.js decides
// *when* it bites and art.js decides how it looks.
//
// A species row reads: how deep it cruises, which spots it favours, which
// hours it feeds, how hard it fights, and what the shop pays per kilo.
// Rarity is a weight, not a promise: bait, spot, hour and cast distance
// all bend the odds before the dice roll.

// depth: 0 surface .. 1 bottom.  hours: [from, to] in 24h clock, wraps.
// spots: affinity per spot id.  fight: 0 gentle .. 1 violent.
// body/belly/fin: the three colours art.js paints the fish with.
// shape: which silhouette art.js draws (round, long, flat, eel, spiky).
export const SPECIES = [
  { id: 'minnow',   name: 'Copper Minnow',   rarity: 30, kg: [0.05, 0.3],  price: 14,  depth: 0.15, hours: [5, 21],  spots: { shallows: 3, reeds: 2, deep: 0.4 }, fight: 0.08, shape: 'round', body: '#c98a4b', belly: '#f2d8a7', fin: '#8a5a2b', note: 'Small, bright, everywhere at dawn.' },
  { id: 'perch',    name: 'Lantern Perch',   rarity: 24, kg: [0.2, 1.1],   price: 26,  depth: 0.35, hours: [6, 20],  spots: { shallows: 2, reeds: 3, deep: 1 },   fight: 0.25, shape: 'round', body: '#d9a441', belly: '#f7e3ae', fin: '#7a4d16', note: 'Its flank glows amber in low light.' },
  { id: 'dace',     name: 'Silver Dace',     rarity: 22, kg: [0.15, 0.8],  price: 22,  depth: 0.25, hours: [5, 19],  spots: { shallows: 3, reeds: 1, deep: 1 },   fight: 0.2,  shape: 'long',  body: '#b9c9d4', belly: '#eef4f7', fin: '#6d8595', note: 'Darts like a thrown coin.' },
  { id: 'bream',    name: 'Mud Bream',       rarity: 18, kg: [0.4, 2.2],   price: 30,  depth: 0.8,  hours: [7, 22],  spots: { shallows: 1, reeds: 2, deep: 3 },   fight: 0.35, shape: 'flat',  body: '#8a7a52', belly: '#d8c9a0', fin: '#5c4f33', note: 'Slow, heavy, honest money.' },
  { id: 'pikelet',  name: 'Reed Pikelet',    rarity: 13, kg: [0.5, 3.0],   price: 44,  depth: 0.45, hours: [6, 18],  spots: { shallows: 0.5, reeds: 4, deep: 1 }, fight: 0.55, shape: 'long',  body: '#5f7d4a', belly: '#cfd8a8', fin: '#38502a', note: 'Ambushes from the reed shadows.' },
  { id: 'catfish',  name: 'Whisker Catfish', rarity: 11, kg: [0.8, 5.5],   price: 40,  depth: 0.9,  hours: [16, 4],  spots: { shallows: 0.3, reeds: 1, deep: 4 }, fight: 0.6,  shape: 'round', body: '#5a5f74', belly: '#b9bcc9', fin: '#363a4d', note: 'Wakes up when the lanterns light.' },
  { id: 'trout',    name: 'Ember Trout',     rarity: 9,  kg: [0.4, 2.4],   price: 68,  depth: 0.4,  hours: [5, 10],  spots: { shallows: 2, reeds: 1, deep: 2 },   fight: 0.65, shape: 'long',  body: '#b65c3d', belly: '#f3d9b8', fin: '#7c3520', note: 'A dawn fish. Gone by breakfast.' },
  { id: 'koi',      name: 'Paper Koi',       rarity: 6,  kg: [0.6, 3.2],   price: 95,  depth: 0.3,  hours: [9, 17],  spots: { shallows: 3, reeds: 2, deep: 0.5 }, fight: 0.5,  shape: 'round', body: '#e8e2d4', belly: '#ffffff', fin: '#c94f38', note: 'White as a festival lantern, red-capped.' },
  { id: 'eel',      name: 'Glass Eel',       rarity: 5,  kg: [0.3, 1.6],   price: 110, depth: 0.7,  hours: [18, 3],  spots: { shallows: 0.5, reeds: 3, deep: 2 }, fight: 0.7,  shape: 'eel',   body: '#7fb3a8', belly: '#d9f0e8', fin: '#3f7a6e', note: 'You see the water bend before you see it.' },
  { id: 'sturgeon', name: 'Old Sturgeon',    rarity: 3.2, kg: [4, 14],     price: 85,  depth: 0.95, hours: [0, 24],  spots: { shallows: 0, reeds: 0.5, deep: 5 }, fight: 0.85, shape: 'spiky', body: '#6b6f66', belly: '#c9cabb', fin: '#42463e', note: 'Older than the pier. It knows.' },
  { id: 'moonfish', name: 'Moonfish',        rarity: 1.6, kg: [1, 4.5],    price: 210, depth: 0.2,  hours: [19, 2],  spots: { shallows: 1, reeds: 1, deep: 3 },   fight: 0.75, shape: 'flat',  body: '#a8c4e0', belly: '#f4f9ff', fin: '#5d84b0', note: 'Only rises when the moon touches water.' },
  { id: 'king',     name: 'Lantern King',    rarity: 0.7, kg: [3, 9],      price: 340, depth: 0.55, hours: [17, 23], spots: { shallows: 0.5, reeds: 2, deep: 3 }, fight: 0.95, shape: 'spiky', body: '#c94f38', belly: '#f7d774', fin: '#7c2415', note: 'The cove keeps one. Maybe it keeps you.' },
];

// The three places to stand. castRange scales how far a full-power cast
// reaches; snag is the chance a long cast into the reeds tangles.
export const SPOTS = [
  { id: 'shallows', name: 'Sunny Shallows', key: '1', castRange: 0.82, snag: 0,    blurb: 'Warm sand, small bright fish, easy casting.' },
  { id: 'reeds',    name: 'Reed Shadows',   key: '2', castRange: 1.0,  snag: 0.1,  blurb: 'Pikelets and eels hide here. Long casts can snag.' },
  { id: 'deep',     name: 'The Deep Drop',  key: '3', castRange: 1.18, snag: 0,    blurb: 'Cold dark water. Heavy fish, heavy fights.' },
];

// Bait tiers: each one bends the rarity table toward the good end and
// shortens the wait. You buy a pouch once; it lasts the whole day.
export const BAITS = [
  { id: 'crumb', name: 'Bread Crumb',  price: 0,   luck: 0,    wait: 1.0,  blurb: 'Free. The minnows approve.' },
  { id: 'worm',  name: 'Garden Worm',  price: 60,  luck: 0.35, wait: 0.85, blurb: 'Honest bait for honest fish.' },
  { id: 'shrimp', name: 'Pink Shrimp', price: 160, luck: 0.7,  wait: 0.72, blurb: 'Trout and koi cannot resist.' },
  { id: 'glow',  name: 'Glow Lure',    price: 340, luck: 1.15, wait: 0.6,  blurb: 'It shines. Things in the dark come to look.' },
];

// Rods lengthen the cast and soften the fight; lines raise the tension
// the tackle can survive before it snaps.
export const RODS = [
  { id: 'twig',   name: 'Hazel Twig',     price: 0,   cast: 1.0,  control: 1.0,  blurb: 'Cut this morning. It bends. Mostly.' },
  { id: 'cane',   name: 'Split Cane Rod', price: 120, cast: 1.12, control: 1.18, blurb: 'A real rod. Casts further, forgives more.' },
  { id: 'carbon', name: 'Carbon Lantern', price: 320, cast: 1.26, control: 1.4,  blurb: 'Feather-light, stubborn as wire.' },
];

export const LINES = [
  { id: 'twine', name: 'Kitchen Twine',  price: 0,   strength: 1.0,  blurb: 'Snaps if a big fish looks at it.' },
  { id: 'nylon', name: 'Nylon Line',     price: 90,  strength: 1.35, blurb: 'Proper line. The sturgeon respects it.' },
  { id: 'braid', name: 'Braided Silk',   price: 260, strength: 1.8,  blurb: 'Holds the Lantern King. Probably.' },
];

// One day of fishing: the clock runs from first light to lantern time,
// and the harbour pays a bonus for beating the day's target value.
export const DAY = {
  startHour: 6,
  endHour: 21,
  minutesPerCast: 14,     // every cast, landed or not, eats daylight
  target: 420,            // coins of fish for the harbour bonus
  bonus: 150,
  startCoins: 40,
};

// Harbour milestones: small one-off coin bonuses for a day well fished,
// announced as floating text when they land. Checked in main.js on landing.
export const MILESTONES = [
  { id: 'first',   label: 'First fish of the day', bonus: 10,  test: (g) => g.catches.length === 1 },
  { id: 'five',    label: 'Five fish today',       bonus: 25,  test: (g) => g.catches.length === 5 },
  { id: 'ten',     label: 'Ten fish today',        bonus: 60,  test: (g) => g.catches.length === 10 },
  { id: 'target',  label: 'Day target beaten',     bonus: 40,  test: (g) => g.totalValue >= DAY.target },
  { id: 'species', label: 'Six species known',     bonus: 50,  test: (g) => Object.keys(g.collection).length >= 6 },
];

// Weather rolls once per day and nudges both the wait and the odds.
export const WEATHERS = [
  { id: 'calm',   name: 'Glass calm',   wait: 1.0,  luck: 0,    sky: 0 },
  { id: 'breeze', name: 'Soft breeze',  wait: 0.9,  luck: 0.1,  sky: 1 },
  { id: 'overcast', name: 'Overcast',   wait: 0.8,  luck: 0.25, sky: 2 },
  { id: 'drizzle', name: 'Warm drizzle', wait: 0.68, luck: 0.45, sky: 3 }, // rain knocks insects in; fish look up
];
