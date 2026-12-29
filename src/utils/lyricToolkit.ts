/**
 * Offline songwriting & lyric-perfecting toolkit engine.
 * Provides deterministic syllable counting, phonetic rhyme-scheme detection,
 * BPM-aware cadence/pacing analysis, cliché checks, rhyme finding, and
 * wordplay / imagery exploration with zero network dependency.
 */

export interface AnalyzedLine {
  lineNumber: number;
  text: string;
  section: string;
  syllables: number;
  wordCount: number;
  endWord: string;
  rhymeLetter: string;
  rhymeColorIndex: number;
  internalRhymes: Array<[string, string]>;
  pacing: 'balanced' | 'dense' | 'sparse' | 'empty';
  cliches: string[];
}

export interface AnalyzedSection {
  name: string;
  lineCount: number;
  avgSyllables: number;
  minSyllables: number;
  maxSyllables: number;
  meterConsistency: number; // 0-100
  rhymeScheme: string;
  estimatedBars: number;
  estimatedSeconds: number;
  lines: AnalyzedLine[];
}

export interface LyricAnalysisReport {
  totalLines: number;
  totalWords: number;
  uniqueWords: number;
  lexicalDiversity: number; // 0-100
  totalSyllables: number;
  estimatedBars: number;
  estimatedDurationSec: number;
  avgSyllablesPerLine: number;
  targetSyllablesRange: [number, number];
  meterConsistency: number; // 0-100
  rhymeDensity: number; // 0-100
  hookLine: string | null;
  hookRepeats: number;
  topWords: Array<{ word: string; count: number }>;
  clicheHits: Array<{ phrase: string; suggestion: string; count: number }>;
  sections: AnalyzedSection[];
  tips: string[];
}

export interface RhymeMatch {
  word: string;
  syllables: number;
}

export interface RhymeResults {
  query: string;
  perfect: RhymeMatch[];
  slant: RhymeMatch[];
  multisyllable: RhymeMatch[];
}

export interface WordplayResults {
  query: string;
  synonyms: string[];
  alliteration: string[];
  imageryPrompts: string[];
  angles: string[];
}

const SYLLABLE_OVERRIDES: Record<string, number> = {
  a: 1,
  i: 1,
  are: 1,
  were: 1,
  our: 1,
  hour: 2,
  hours: 2,
  fire: 2,
  fires: 2,
  wire: 2,
  desire: 3,
  higher: 2,
  tired: 2,
  quiet: 2,
  science: 2,
  world: 1,
  smile: 1,
  smiles: 1,
  while: 1,
  mile: 1,
  style: 1,
  real: 1,
  feel: 1,
  heal: 1,
  love: 1,
  loved: 1,
  move: 1,
  breathe: 1,
  scream: 1,
  dream: 1,
  home: 1,
  gone: 1,
  done: 1,
  one: 1,
  some: 1,
  come: 1,
  time: 1,
  life: 1,
  night: 1,
  light: 1,
  eyes: 1,
  every: 2,
  evening: 2,
  different: 2,
  memory: 3,
  memories: 3,
  beautiful: 3,
  paradise: 3,
  tonight: 2,
  alive: 2,
  alone: 2,
  away: 2,
  always: 2,
  forever: 3,
  never: 2,
  ever: 2,
  over: 2,
  under: 2,
  after: 2,
  before: 2,
  remember: 3,
  forgotten: 3,
  silence: 2,
  shadows: 2,
  shadow: 2,
  echo: 2,
  echoes: 2,
  broken: 2,
  golden: 2,
  silver: 2,
  midnight: 2,
  starlight: 2,
  city: 2,
  baby: 2,
  maybe: 2,
  crazy: 2,
  heavy: 2,
  empty: 2,
  ready: 2,
  steady: 2,
  rhythm: 2,
  people: 2,
  little: 2,
  heaven: 2,
  seven: 2,
  power: 2,
  flower: 2,
  shower: 2,
  tower: 2,
  closer: 2,
  deeper: 2,
  faster: 2,
  falling: 2,
  calling: 2,
  running: 2,
  burning: 2,
  turning: 2,
  waiting: 2,
  fading: 2,
  shaking: 2,
  breathing: 2,
  bleeding: 2,
  leaving: 2,
  glowing: 2,
  flowing: 2,
  knowing: 2,
  electric: 3,
  gravity: 3,
  melody: 3,
  symphony: 3,
  harmony: 3,
  galaxy: 3,
  energy: 3,
  destiny: 3,
  mystery: 3,
  history: 3,
  hurricane: 3,
  atmosphere: 3,
  silhouette: 3,
  violet: 3,
  diamond: 2,
  ocean: 2,
  motion: 2,
  emotion: 3,
  devotion: 3,
  someone: 2,
  something: 2,
  nothing: 2,
  everything: 3,
  anywhere: 3,
  everywhere: 3,
  nowhere: 2,
  create: 2,
  created: 3,
  radio: 3,
  stereo: 3,
  choir: 2,
  poem: 2,
  poet: 2,
  chaos: 2,
  neon: 2,
  realize: 3,
  goodbye: 2,
  goodnight: 2,
  heartache: 2,
  heartbeat: 2,
  "heartbeat's": 2,
  daylight: 2,
  moonlight: 2,
  spotlight: 2,
  sunlight: 2,
  twilight: 2,
  "midnight's": 2,
  because: 2,
  through: 1,
  thought: 1,
  though: 1,
  without: 2,
  within: 2,
  again: 2,
  against: 2,
  between: 2,
  beneath: 2,
  around: 2,
  beyond: 2,
  behind: 2,
  afraid: 2,
  awake: 2,
  asleep: 2,
  apart: 2,
  "alive's": 2,
  "you're": 1,
  "we're": 1,
  "they're": 1,
  "can't": 1,
  "don't": 1,
  "won't": 1,
  "ain't": 1,
  "i'm": 1,
  "i'll": 1,
  "i've": 1,
  "it's": 1,
  "that's": 1,
  "what's": 1,
};

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'up', 'about', 'into', 'over', 'after', 'is', 'are', 'was', 'were',
  'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
  'shall', 'should', 'can', 'could', 'may', 'might', 'must', 'i', 'me', 'my', 'you',
  'your', 'we', 'us', 'our', 'he', 'him', 'his', 'she', 'her', 'it', 'its', 'they',
  'them', 'their', 'this', 'that', 'these', 'those', 'so', 'if', 'as', 'no', 'not',
  'just', 'like', 'all', 'out', 'down', 'off', 'too', 'very',
]);

const CLICHE_LIST: Array<{ phrase: string; suggestion: string }> = [
  { phrase: 'heart on my sleeve', suggestion: 'show vulnerability through a concrete gesture instead' },
  { phrase: 'broken heart', suggestion: 'name the physical sensation or quiet room detail' },
  { phrase: 'end of time', suggestion: 'anchor forever in a smaller, stranger image' },
  { phrase: 'set me free', suggestion: 'describe what freedom sounds, tastes, or moves like' },
  { phrase: 'spread my wings', suggestion: 'swap for an unexpected motion verb' },
  { phrase: 'chase the stars', suggestion: 'pick one vivid landmark in your night sky' },
  { phrase: 'dance in the rain', suggestion: 'focus on soaked sleeves, neon puddles, or static' },
  { phrase: 'against the world', suggestion: 'contrast two specific opposing details' },
  { phrase: 'lost without you', suggestion: 'show the empty routine instead of stating it' },
  { phrase: 'light in the dark', suggestion: 'name the exact source (dashboard glow, matchstick, harbor beacon)' },
  { phrase: 'feel alive', suggestion: 'capture the pulse, breath, or temperature of the moment' },
  { phrase: 'through thick and thin', suggestion: 'reference one real storm you survived together' },
  { phrase: 'take my breath away', suggestion: 'describe the pause or noise stopping in the room' },
  { phrase: 'love is blind', suggestion: 'twist the idiom into something personal' },
  { phrase: 'shine bright', suggestion: 'use a sharper light verb (burn, flare, flicker, ricochet)' },
  { phrase: 'screaming out', suggestion: 'try a quieter contrast for bigger emotional punch' },
  { phrase: 'pieces of me', suggestion: 'name the exact fragments left behind' },
  { phrase: 'fade away', suggestion: 'show how color, volume, or ink disappears' },
];

// Curated songwriting rhyme families for crisp, musical perfect & slant suggestions.
const RHYME_FAMILIES: string[][] = [
  ['night', 'light', 'bright', 'flight', 'sight', 'fight', 'right', 'tight', 'white', 'height', 'might', 'kite', 'bite', 'tonight', 'midnight', 'starlight', 'moonlight', 'daylight', 'sunlight', 'spotlight', 'twilight', 'alright', 'ignite', 'delight', 'invite', 'collide', 'inside', 'outside', 'satellite', 'dynamo', 'alibi', 'neon light', 'city light', 'silver light', 'holding tight', 'out of sight'],
  ['rain', 'pain', 'vain', 'vein', 'chain', 'stain', 'strain', 'train', 'lane', 'plane', 'brain', 'drain', 'grain', 'main', 'plain', 'remain', 'again', 'explain', 'contain', 'sustain', 'refrain', 'domain', 'insane', 'champagne', 'hurricane', 'windowpane', 'pour like rain', 'break the chain', 'through the pain'],
  ['time', 'rhyme', 'shine', 'line', 'fine', 'mine', 'wine', 'sign', 'spine', 'blind', 'find', 'mind', 'kind', 'wind', 'behind', 'remind', 'design', 'divine', 'define', 'align', 'combine', 'unwind', 'paradise', 'valentine', 'borderline', 'out of time', 'crossing lines', 'lose my mind'],
  ['stay', 'away', 'day', 'say', 'way', 'play', 'gray', 'grey', 'ray', 'bay', 'pay', 'may', 'lay', 'pray', 'fade', 'made', 'afraid', 'replay', 'delay', 'betray', 'display', 'today', 'yesterday', 'far away', 'run away', 'fade away', 'every day', 'milky way', 'silver gray', 'ricochet', 'hideaway'],
  ['love', 'above', 'dove', 'glove', 'shove', 'of', 'blood', 'flood', 'mud', 'enough', 'tough', 'rough', 'crush', 'rush', 'touch', 'much', 'hush', 'pulse', 'beloved', 'rising above', 'out of love', 'not enough'],
  ['heart', 'start', 'part', 'art', 'dark', 'spark', 'mark', 'apart', 'restart', 'depart', 'chart', 'smart', 'sharp', 'scar', 'far', 'star', 'car', 'bar', 'guitar', 'bizarre', 'broken part', 'from the start', 'falling apart', 'after dark', 'leave a mark'],
  ['fire', 'higher', 'desire', 'wire', 'tire', 'liar', 'choir', 'spire', 'inspire', 'admire', 'retire', 'entire', 'on fire', 'burning higher', 'live wire', 'cross the wire', 'heart’s desire'],
  ['sky', 'fly', 'high', 'cry', 'try', 'why', 'by', 'my', 'die', 'lie', 'sigh', 'dry', 'shy', 'eye', 'goodbye', 'reply', 'deny', 'defy', 'multiply', 'lullaby', 'butterfly', 'passing by', 'touch the sky', 'neon sky', 'never die', 'alibi'],
  ['free', 'me', 'see', 'be', 'we', 'key', 'sea', 'tree', 'flee', 'knee', 'three', 'breathe', 'leave', 'believe', 'receive', 'deceive', 'agree', 'degree', 'melody', 'harmony', 'symphony', 'memory', 'gravity', 'energy', 'destiny', 'clarity', 'mystery', 'history', 'galaxy', 'set me free', 'next to me', 'neon sea'],
  ['cold', 'hold', 'gold', 'told', 'old', 'bold', 'fold', 'sold', 'mold', 'soul', 'control', 'whole', 'role', 'goal', 'glow', 'slow', 'go', 'no', 'so', 'low', 'show', 'know', 'flow', 'grow', 'throw', 'shadow', 'echo', 'stereo', 'radio', 'domino', 'unfold', 'hearts of gold', 'out of control', 'losing hold'],
  ['home', 'alone', 'stone', 'bone', 'phone', 'tone', 'zone', 'throne', 'own', 'known', 'blown', 'grown', 'shown', 'chrome', 'foam', 'roam', 'poem', 'unknown', 'cyclone', 'microphone', 'coming home', 'all alone', 'carved in stone', 'monochrome', 'overgrown'],
  ['dream', 'seem', 'team', 'beam', 'stream', 'cream', 'gleam', 'scream', 'steam', 'theme', 'scheme', 'scene', 'seen', 'clean', 'mean', 'lean', 'green', 'queen', 'screen', 'between', 'machine', 'routine', 'serene', 'gasoline', 'daydream', 'silver screen', 'in between', 'broken dream'],
  ['fall', 'call', 'wall', 'all', 'tall', 'small', 'hall', 'ball', 'stall', 'crawl', 'recall', 'enthrall', 'waterfall', 'overall', 'freefall', 'after all', 'through the wall', 'stand tall'],
  ['down', 'town', 'drown', 'crown', 'brown', 'frown', 'gown', 'sound', 'found', 'bound', 'ground', 'round', 'around', 'wound', 'pound', 'mound', 'loud', 'cloud', 'crowd', 'proud', 'surround', 'rebound', 'profound', 'underground', 'turn around', 'break down', 'burning down'],
  ['run', 'sun', 'one', 'done', 'fun', 'gun', 'spun', 'stun', 'won', 'none', 'begun', 'undone', 'outrun', 'everyone', 'someone', 'rising sun', 'on the run', 'coming undone', 'second to none'],
  ['feel', 'real', 'heal', 'steal', 'deal', 'seal', 'wheel', 'steel', 'kneel', 'peel', 'reveal', 'conceal', 'ideal', 'surreal', 'unreal', 'still', 'will', 'fill', 'chill', 'thrill', 'spill', 'hill', 'keep it real', 'made of steel', 'how I feel'],
  ['back', 'track', 'black', 'crack', 'pack', 'stack', 'lack', 'flash', 'crash', 'ash', 'dash', 'smash', 'fast', 'last', 'past', 'cast', 'blast', 'glass', 'pass', 'mass', 'never back', 'fade to black', 'off the track', 'rearview glass'],
  ['blue', 'true', 'you', 'do', 'new', 'two', 'too', 'through', 'who', 'view', 'knew', 'flew', 'grew', 'drew', 'few', 'dew', 'clue', 'cue', 'glue', 'shoe', 'pursue', 'renew', 'breakthrough', 'déjà vu', 'rendezvous', 'coming true', 'missing you', 'midnight blue'],
  ['air', 'there', 'where', 'care', 'dare', 'bare', 'rare', 'fair', 'hair', 'pair', 'chair', 'stare', 'flare', 'glare', 'share', 'swear', 'tear', 'wear', 'prayer', 'despair', 'compare', 'repair', 'beware', 'everywhere', 'anywhere', 'nowhere', 'midair', 'atmosphere'],
  ['fade', 'made', 'shade', 'blade', 'grade', 'trade', 'wade', 'spade', 'afraid', 'played', 'stayed', 'prayed', 'parade', 'cascade', 'charade', 'renégade', 'serenade', 'lemonade', 'unafraid', 'self-made', 'window shade'],
  ['beat', 'heat', 'feet', 'meet', 'seat', 'street', 'sweet', 'sheet', 'fleet', 'treat', 'greet', 'complete', 'repeat', 'retreat', 'defeat', 'concrete', 'heartbeat', 'discrete', 'bittersweet', 'down the street', 'on repeat'],
  ['voice', 'choice', 'noise', 'poise', 'rejoice', 'boys', 'toys', 'joy', 'boy', 'coy', 'deploy', 'destroy', 'enjoy', 'white noise', 'inner voice', 'no choice'],
  ['ghost', 'most', 'lost', 'cost', 'coast', 'post', 'host', 'toast', 'close', 'rose', 'chose', 'froze', 'those', 'glows', 'flows', 'knows', 'almost', 'overdose', 'suppose', 'compose', 'dispose', 'west coast', 'like a ghost'],
  ['end', 'bend', 'send', 'mend', 'tend', 'lend', 'friend', 'blend', 'spend', 'trend', 'defend', 'pretend', 'depend', 'ascend', 'transcend', 'suspend', 'amend', 'weekend', 'dead end', 'make amends'],
  ['wake', 'break', 'take', 'make', 'lake', 'cake', 'fake', 'shake', 'ache', 'sake', 'snake', 'awake', 'mistake', 'escape', 'shape', 'tape', 'late', 'wait', 'gate', 'fate', 'hate', 'heartache', 'daybreak', 'earthshake', 'wide awake'],
  ['deep', 'keep', 'sleep', 'weep', 'sweep', 'creep', 'steep', 'leap', 'cheap', 'asleep', 'beneath', 'breathe', 'teeth', 'sweet', 'promises to keep', 'fast asleep', 'six feet deep'],
  ['lost', 'cross', 'boss', 'toss', 'moss', 'gloss', 'frost', 'cost', 'exhaust', 'across', 'double-cross', 'at all costs'],
  ['turn', 'burn', 'learn', 'yearn', 'earn', 'fern', 'stern', 'return', 'concern', 'discern', 'no return', 'watch it burn', 'slow burn'],
  ['breath', 'death', 'left', 'rest', 'best', 'test', 'chest', 'west', 'nest', 'bless', 'mess', 'less', 'guess', 'press', 'stress', 'dress', 'confess', 'obsess', 'possess', 'caress', 'distress', 'out of breath', 'heavy chest', 'second guess'],
  ['spin', 'skin', 'sin', 'win', 'thin', 'grin', 'chin', 'in', 'within', 'begin', 'again', 'been', 'violin', 'adrenaline', 'under my skin', 'let me in'],
];

const WORDPLAY_THEMES: Record<string, { synonyms: string[]; imagery: string[]; angles: string[] }> = {
  night: {
    synonyms: ['midnight', 'dusk', 'velvet dark', 'afterhours', 'twilight', 'nocturne', 'eclipse', 'insomnia'],
    imagery: ['sodium streetlights bleeding on wet asphalt', 'dashboard glowing green at 2:14 AM', 'moths orbiting a flickering neon sign', 'empty elevator hum echoing down the hall'],
    angles: ['Contrast the noise of daytime masks with midnight honesty.', 'Use "night" as a hideout vs. a mirror that refuses to blink.', 'Stack short staccato "n/t" consonants for nocturnal tension.'],
  },
  love: {
    synonyms: ['devotion', 'spark', 'gravity', 'fever', 'pulse', 'shelter', 'surrender', 'orbit'],
    imagery: ['two mismatched coffee mugs on the counter', 'your laugh vibrating through the car window', 'static shock when our sleeves brush', 'half-unpacked suitcase left by the door'],
    angles: ['Show love through an unglamorous everyday habit instead of naming it.', 'Pair soft vowels with one sharp contradiction (warm fire / cold glass).', 'Flip a familiar love phrase on its last syllable for a memorable twist.'],
  },
  rain: {
    synonyms: ['downpour', 'drizzle', 'storm', 'static', 'monsoon', 'mist', 'deluge', 'thunder'],
    imagery: ['wipers keeping sloppy 4/4 time', 'mascara trails reflecting brake lights', 'gutter percussion rattling the tin roof', 'steam fogging up the corner diner glass'],
    angles: ['Match drum cadence to falling rain syllables (short, crisp pairs).', 'Play on dual meanings: clear skies / clear mind, pouring / pouring out.', 'Move from trapped indoors to stepping out soaked and unbothered.'],
  },
  heart: {
    synonyms: ['pulse', 'ribcage', 'engine', 'compass', 'metronome', 'chest', 'core', 'tempo'],
    imagery: ['a snare drum pounding behind my ribs', 'redline needle trembling past the mark', 'skipping a beat like a scratched vinyl record', 'folded note tucked inside a winter coat'],
    angles: ['Frame emotion using audio/music metaphors (feedback, reverb, off-beat).', 'Replace "broken heart" with a concrete object cracked or detuned.', 'Use internal rhyme across "start / smart / apart" for forward drive.'],
  },
  dream: {
    synonyms: ['mirage', 'daydream', 'vision', 'ghost', 'lucid', 'horizon', 'phantom', 'afterimage'],
    imagery: ['Polaroid colors fading in the glovebox', 'stairways floating past a bedroom ceiling', 'half-remembered chorus ringing after waking', 'gold foil peeling off a cheap trophy'],
    angles: ['Blur the line between sleep and ambition using double meanings ("chase", "wake").', 'Contrast grand sky imagery with a grounded alarm-clock reality.', 'Repeat a two-word dreaming hook with one word changed each chorus.'],
  },
  fire: {
    synonyms: ['ember', 'flare', 'ignite', 'blaze', 'spark', 'cinder', 'wildfire', 'glow'],
    imagery: ['strike-anywhere match flaring in cold fingers', 'blue pilot light humming in the dark kitchen', 'orange reflections trembling in twin pupils', 'white ash drifting over quiet concrete'],
    angles: ['Toggle between warmth (comfort) and heat (danger) inside the same verse.', 'Pair sibilant "s/sh" ash sounds with hard "k/t" ignition words.', 'Use "smoke" and "mirror" idioms with fresh literal detail.'],
  },
  time: {
    synonyms: ['clockwork', 'countdown', 'hour', 'moment', 'decade', 'seconds', 'static', 'forever'],
    imagery: ['minute hand dragging through wet honey', 'unread texts piling up like winter mail', 'rust blooming quiet on a bicycle chain', 'hourglass draining light across the carpet'],
    angles: ['Personify time as an impatient landlord, thief, or forgiving friend.', 'Use polyptoton / double meanings: "borrow time", "spare change / spare seconds".', 'Speed up syllable count in the pre-chorus to literally simulate racing time.'],
  },
};

function cleanWord(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^[^a-z0-9'’]+|[^a-z0-9'’]+$/g, '')
    .replace(/’/g, "'");
}

function tokenizeWords(line: string): string[] {
  return line
    .split(/\s+/)
    .map(cleanWord)
    .filter((w) => /[a-z0-9]/i.test(w));
}

export function countSyllables(rawWord: string): number {
  const word = cleanWord(rawWord);
  if (!word) return 0;
  if (SYLLABLE_OVERRIDES[word] !== undefined) return SYLLABLE_OVERRIDES[word];
  if (word.includes('-')) {
    return word
      .split('-')
      .reduce((sum, part) => sum + countSyllables(part), 0);
  }
  const stripped = word.replace(/[^a-z]/g, '');
  if (!stripped) return 0;
  if (SYLLABLE_OVERRIDES[stripped] !== undefined) return SYLLABLE_OVERRIDES[stripped];
  if (stripped.length <= 3) return 1;

  // Trim silent trailing 'e' except consonant+'le'
  let normalized = stripped.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '');
  normalized = normalized.replace(/^y/, '');
  const groups = normalized.match(/[aeiouy]{1,2}/g);
  const base = groups ? groups.length : 1;
  // Bonus for trailing -ism or vowel+tion/sion nuances
  const hasLe = /[^aeiouy]le$/.test(stripped);
  return Math.max(1, base + (hasLe && base === 0 ? 1 : 0));
}

export function countLineSyllables(line: string): number {
  return tokenizeWords(line).reduce((sum, w) => sum + countSyllables(w), 0);
}

/**
 * Returns the approximate stressed ending phonetic key for exact rhyme pairing.
 */
export function getRhymeKey(rawWord: string): string {
  const w = cleanWord(rawWord).replace(/[^a-z]/g, '');
  if (!w) return '';

  // Handle common orthographic equivalents first
  const norm = w
    .replace(/igh(t)?$/, 'ite$1')
    .replace(/eigh(t)?$/, 'ate$1')
    .replace(/ough$/, 'oh')
    .replace(/tion$/, 'shun')
    .replace(/sion$/, 'zhun')
    .replace(/ph/, 'f')
    .replace(/ck$/, 'k')
    .replace(/ee([a-z]?)$/, 'e$1')
    .replace(/ea([a-z]?)$/, 'e$1')
    .replace(/y$/, 'ee');

  const match = norm.match(/[aeiou][^aeiou]*$/);
  if (match) return match[0];
  return norm.slice(-2);
}

/**
 * Returns the trailing vowel nucleus for slant / assonance matching.
 */
export function getAssonanceKey(rawWord: string): string {
  const w = cleanWord(rawWord).replace(/[^a-z]/g, '');
  if (!w) return '';
  const match = w.match(/[aeiouy]+(?=[^aeiouy]*$)/);
  return match ? match[0] : '';
}

function findFamilyIndex(word: string): number {
  const target = cleanWord(word);
  if (!target) return -1;
  for (let i = 0; i < RHYME_FAMILIES.length; i++) {
    if (RHYME_FAMILIES[i].some((entry) => cleanWord(entry) === target)) {
      return i;
    }
  }
  return -1;
}

function computeTargetSyllablesForBpm(bpm: number): [number, number] {
  if (bpm < 80) return [5, 9];
  if (bpm < 105) return [6, 11];
  if (bpm < 130) return [7, 13];
  return [8, 15];
}

function detectInternalRhymes(words: string[]): Array<[string, string]> {
  if (words.length < 3) return [];
  const pairs: Array<[string, string]> = [];
  const seen = new Set<string>();
  const eligible = words.filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  for (let i = 0; i < eligible.length; i++) {
    const keyA = getRhymeKey(eligible[i]);
    if (keyA.length < 2) continue;
    for (let j = i + 1; j < eligible.length; j++) {
      if (eligible[i] === eligible[j]) continue;
      if (getRhymeKey(eligible[j]) === keyA) {
        const sig = [eligible[i], eligible[j]].sort().join('|');
        if (!seen.has(sig)) {
          seen.add(sig);
          pairs.push([eligible[i], eligible[j]]);
          if (pairs.length >= 3) return pairs;
        }
      }
    }
  }
  return pairs;
}

function wordsRhyme(a: string, b: string): boolean {
  const ca = cleanWord(a);
  const cb = cleanWord(b);
  if (!ca || !cb || ca === cb) return false;
  const fa = findFamilyIndex(ca);
  if (fa !== -1 && fa === findFamilyIndex(cb)) return true;
  const ka = getRhymeKey(ca);
  const kb = getRhymeKey(cb);
  return Boolean(ka && kb && ka === kb);
}

/**
 * Full offline structural, rhythmic, rhyme-scheme, and craft analysis of lyrics.
 */
export function analyzeLyrics(lyrics: string, bpm = 104): LyricAnalysisReport {
  const safeBpm = Math.min(220, Math.max(40, Number(bpm) || 104));
  const targetRange = computeTargetSyllablesForBpm(safeBpm);
  const [minTarget, maxTarget] = targetRange;

  const rawLines = (lyrics || '').split(/\r?\n/);
  const sectionsRaw: Array<{ name: string; lines: Array<{ lineNumber: number; text: string }> }> = [];
  let currentSection = { name: 'Verse', lines: [] as Array<{ lineNumber: number; text: string }> };

  rawLines.forEach((raw, idx) => {
    const trimmed = raw.trim();
    const headerMatch = trimmed.match(/^\[([^\]]+)\]$/);
    if (headerMatch) {
      if (currentSection.lines.length > 0) sectionsRaw.push(currentSection);
      currentSection = { name: headerMatch[1].trim() || 'Section', lines: [] };
      return;
    }
    if (!trimmed) {
      if (currentSection.lines.length > 0) {
        sectionsRaw.push(currentSection);
        currentSection = { name: `Section ${sectionsRaw.length + 1}`, lines: [] };
      }
      return;
    }
    currentSection.lines.push({ lineNumber: idx + 1, text: trimmed });
  });
  if (currentSection.lines.length > 0) sectionsRaw.push(currentSection);

  const wordCounts = new Map<string, number>();
  const lineFreq = new Map<string, { text: string; count: number }>();
  const clicheMap = new Map<string, { phrase: string; suggestion: string; count: number }>();

  let totalLines = 0;
  let totalWords = 0;
  let totalSyllables = 0;
  let rhymingLinesCount = 0;
  const allSyllableCounts: number[] = [];

  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const sections: AnalyzedSection[] = sectionsRaw.map((sec) => {
    const groupReps: string[] = [];
    const secSyllables: number[] = [];

    const analyzedLines: AnalyzedLine[] = sec.lines.map((entry) => {
      const words = tokenizeWords(entry.text);
      const syllables = words.reduce((s, w) => s + countSyllables(w), 0);
      const endWord = words[words.length - 1] || '';

      totalLines += 1;
      totalWords += words.length;
      totalSyllables += syllables;
      allSyllableCounts.push(syllables);
      secSyllables.push(syllables);

      for (const w of words) {
        if (!STOP_WORDS.has(w) && w.length >= 3) {
          wordCounts.set(w, (wordCounts.get(w) || 0) + 1);
        }
      }

      const normLine = entry.text.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
      if (normLine.length >= 8) {
        const prev = lineFreq.get(normLine);
        lineFreq.set(normLine, { text: entry.text, count: (prev?.count || 0) + 1 });
      }

      const lowerLine = entry.text.toLowerCase();
      const lineCliches: string[] = [];
      for (const c of CLICHE_LIST) {
        if (lowerLine.includes(c.phrase)) {
          lineCliches.push(c.phrase);
          const prev = clicheMap.get(c.phrase);
          clicheMap.set(c.phrase, {
            phrase: c.phrase,
            suggestion: c.suggestion,
            count: (prev?.count || 0) + 1,
          });
        }
      }

      // Assign rhyme group letter
      let groupIdx = -1;
      if (endWord) {
        for (let i = 0; i < groupReps.length; i++) {
          if (groupReps[i] === endWord || wordsRhyme(groupReps[i], endWord)) {
            groupIdx = i;
            break;
          }
        }
        if (groupIdx === -1) {
          groupReps.push(endWord);
          groupIdx = groupReps.length - 1;
        }
      }

      const rhymeLetter = groupIdx >= 0 ? letters[groupIdx % letters.length] : '·';
      const pacing: AnalyzedLine['pacing'] =
        syllables === 0
          ? 'empty'
          : syllables > maxTarget
            ? 'dense'
            : syllables < minTarget && words.length > 0
              ? 'sparse'
              : 'balanced';

      return {
        lineNumber: entry.lineNumber,
        text: entry.text,
        section: sec.name,
        syllables,
        wordCount: words.length,
        endWord,
        rhymeLetter,
        rhymeColorIndex: Math.max(0, groupIdx) % 6,
        internalRhymes: detectInternalRhymes(words),
        pacing,
        cliches: lineCliches,
      };
    });

    // Count how many lines in this section share their rhyme letter with another line
    const letterFreq = new Map<string, number>();
    for (const l of analyzedLines) {
      if (l.rhymeLetter !== '·') {
        letterFreq.set(l.rhymeLetter, (letterFreq.get(l.rhymeLetter) || 0) + 1);
      }
    }
    for (const l of analyzedLines) {
      if ((letterFreq.get(l.rhymeLetter) || 0) >= 2) rhymingLinesCount += 1;
    }

    const avg = secSyllables.length
      ? secSyllables.reduce((a, b) => a + b, 0) / secSyllables.length
      : 0;
    const variance = secSyllables.length
      ? secSyllables.reduce((sum, s) => sum + Math.abs(s - avg), 0) / secSyllables.length
      : 0;
    const meterConsistency = secSyllables.length
      ? Math.max(0, Math.min(100, Math.round(100 - variance * 14)))
      : 0;

    // Approximate 1 bar per sung lyric line (common 4/4 pop/hip-hop phrasing)
    const estimatedBars = analyzedLines.length * (avg > maxTarget ? 2 : 1);
    const estimatedSeconds = Math.round((estimatedBars * 4 * 60) / safeBpm);

    return {
      name: sec.name,
      lineCount: analyzedLines.length,
      avgSyllables: Math.round(avg * 10) / 10,
      minSyllables: secSyllables.length ? Math.min(...secSyllables) : 0,
      maxSyllables: secSyllables.length ? Math.max(...secSyllables) : 0,
      meterConsistency,
      rhymeScheme: analyzedLines.map((l) => l.rhymeLetter).join(''),
      estimatedBars,
      estimatedSeconds,
      lines: analyzedLines,
    };
  });

  const uniqueWords = wordCounts.size;
  const contentWordTotal = Array.from(wordCounts.values()).reduce((a, b) => a + b, 0);
  const lexicalDiversity = contentWordTotal
    ? Math.round((uniqueWords / contentWordTotal) * 100)
    : 0;

  const avgSyllablesPerLine = allSyllableCounts.length
    ? Math.round((totalSyllables / allSyllableCounts.length) * 10) / 10
    : 0;

  const overallMeter = sections.length
    ? Math.round(sections.reduce((s, sec) => s + sec.meterConsistency, 0) / sections.length)
    : 0;

  const rhymeDensity = totalLines ? Math.round((rhymingLinesCount / totalLines) * 100) : 0;
  const estimatedBars = sections.reduce((s, sec) => s + sec.estimatedBars, 0);
  const estimatedDurationSec = Math.round((estimatedBars * 4 * 60) / safeBpm);

  // Detect hook / most repeated full line
  let hookLine: string | null = null;
  let hookRepeats = 0;
  for (const info of lineFreq.values()) {
    if (info.count >= 2 && info.count > hookRepeats) {
      hookLine = info.text;
      hookRepeats = info.count;
    }
  }

  const topWords = Array.from(wordCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([word, count]) => ({ word, count }));

  const clicheHits = Array.from(clicheMap.values());

  const tips: string[] = [];
  if (totalLines === 0) {
    tips.push('Paste or generate lyrics on the left to inspect syllable meter, rhyme schemes, clichés, and BPM pacing.');
  } else {
    if (rhymeDensity < 45 && totalLines >= 4) {
      tips.push('Rhyme density is low — try pairing end words or weaving internal rhymes inside lines for stronger momentum.');
    }
    if (overallMeter < 65 && totalLines >= 4) {
      tips.push(`Syllable lengths fluctuate widely. Trim dense lines or split phrases toward ${minTarget}–${maxTarget} syllables for ${safeBpm} BPM.`);
    }
    if (!hookLine && totalLines >= 8) {
      tips.push('No repeated hook line detected yet. Repeating a memorable 1–2 line chorus anchor boosts recall immediately.');
    }
    if (clicheHits.length > 0) {
      tips.push(`Found ${clicheHits.length} cliché phrase(s) — swap them for concrete sensory images for a fresher voice.`);
    }
    const denseCount = sections.reduce(
      (s, sec) => s + sec.lines.filter((l) => l.pacing === 'dense').length,
      0
    );
    if (denseCount > 0) {
      tips.push(`${denseCount} line(s) run long for ${safeBpm} BPM — tighten filler words so vocals breathe cleanly.`);
    }
    if (tips.length === 0) {
      tips.push('Strong meter balance, clean rhyme cohesion, and solid pacing for this tempo.');
    }
  }

  return {
    totalLines,
    totalWords,
    uniqueWords,
    lexicalDiversity,
    totalSyllables,
    estimatedBars,
    estimatedDurationSec,
    avgSyllablesPerLine,
    targetSyllablesRange: targetRange,
    meterConsistency: overallMeter,
    rhymeDensity,
    hookLine,
    hookRepeats,
    topWords,
    clicheHits,
    sections,
    tips,
  };
}

/**
 * Offline rhyme finder returning Perfect, Slant/Assonance, and Multi-syllable matches.
 */
export function findRhymes(rawQuery: string): RhymeResults {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return { query: '', perfect: [], slant: [], multisyllable: [] };
  }

  const lastWord = cleanWord(query.split(/\s+/).pop() || query);
  const queryKey = getRhymeKey(lastWord);
  const queryVowel = getAssonanceKey(lastWord);
  const familyIdx = findFamilyIndex(lastWord);

  const perfectSet = new Set<string>();
  const slantSet = new Set<string>();
  const multiSet = new Set<string>();

  const consider = (candidate: string, forcePerfect = false) => {
    const cleaned = candidate.trim().toLowerCase();
    if (!cleaned || cleaned === lastWord || cleaned === query) return;
    if (cleaned.includes(' ')) {
      multiSet.add(cleaned);
      return;
    }
    const syl = countSyllables(cleaned);
    if (forcePerfect) {
      if (syl >= 3) multiSet.add(cleaned);
      else perfectSet.add(cleaned);
      return;
    }
    const cKey = getRhymeKey(cleaned);
    if (queryKey && cKey === queryKey) {
      if (syl >= 3) multiSet.add(cleaned);
      else perfectSet.add(cleaned);
      return;
    }
    const cVowel = getAssonanceKey(cleaned);
    if (queryVowel && cVowel === queryVowel) {
      slantSet.add(cleaned);
    }
  };

  if (familyIdx !== -1) {
    for (const w of RHYME_FAMILIES[familyIdx]) consider(w, true);
  }

  for (let i = 0; i < RHYME_FAMILIES.length; i++) {
    if (i === familyIdx) continue;
    for (const w of RHYME_FAMILIES[i]) {
      consider(w, false);
    }
  }

  const toMatches = (set: Set<string>, limit: number): RhymeMatch[] =>
    Array.from(set)
      .slice(0, limit)
      .map((word) => ({ word, syllables: countLineSyllables(word) }));

  return {
    query: lastWord,
    perfect: toMatches(perfectSet, 24),
    slant: toMatches(slantSet, 20),
    multisyllable: toMatches(multiSet, 16),
  };
}

/**
 * Offline wordplay, imagery, alliteration, and creative angle generator.
 */
export function exploreWordplayOffline(rawQuery: string): WordplayResults {
  const query = rawQuery.trim().toLowerCase();
  const baseWord = cleanWord(query.split(/\s+/)[0] || '');
  const matchedTheme =
    Object.entries(WORDPLAY_THEMES).find(([key]) => query.includes(key) || baseWord === key)?.[1] ||
    null;

  const firstChar = baseWord.match(/^[a-z]/)?.[0] || 's';
  const allLexicon = Array.from(
    new Set(RHYME_FAMILIES.flat().filter((w) => !w.includes(' ') && w.length >= 3))
  );
  const alliteration = allLexicon
    .filter((w) => w.startsWith(firstChar) && w !== baseWord)
    .slice(0, 14);

  if (matchedTheme) {
    return {
      query: rawQuery.trim(),
      synonyms: matchedTheme.synonyms,
      alliteration,
      imageryPrompts: matchedTheme.imagery,
      angles: matchedTheme.angles,
    };
  }

  return {
    query: rawQuery.trim() || 'your theme',
    synonyms: ['resonance', 'afterglow', 'silhouette', 'static', 'horizon', 'undertow', 'ember', 'pulse'],
    alliteration,
    imageryPrompts: [
      `Anchor "${rawQuery.trim() || 'this feeling'}" to a specific time of night and room temperature.`,
      `Describe what "${rawQuery.trim() || 'this moment'}" sounds like through a wall or closed car window.`,
      'Swap one abstract emotion word for a physical object you could drop on the floor.',
      'Pair a soft, held vowel word with a crisp percussive consonant word for vocal contrast.',
    ],
    angles: [
      'Try an internal rhyme on beat 2 and beat 4 of the same line.',
      'Turn a common idiom upside down in the last line of the verse.',
      'Drop syllable count in half on the chorus title line so it rings out effortlessly.',
    ],
  };
}

export function formatDurationCompact(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
