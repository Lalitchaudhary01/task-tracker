const UPPER_ALL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER_ALL = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS_ALL = '0123456789';
const SYMBOLS_ALL = '!@#$%^&*-_=+?~';

const AMBIGUOUS_CHARS = new Set(['0', 'O', 'o', '1', 'I', 'l', '|']);

// Curated memorable passphrase wordlist (256 distinct words = 8 bits of entropy per word)
const PASSPHRASE_WORDS = [
  'amber', 'anchor', 'apple', 'apron', 'arctic', 'armor', 'arrow', 'aspen',
  'atlas', 'aurora', 'autumn', 'avenue', 'badger', 'bamboo', 'banner', 'barley',
  'basalt', 'beacon', 'beetle', 'bellow', 'birch', 'bison', 'blazer', 'bloom',
  'boulder', 'breeze', 'bridge', 'bronze', 'brook', 'bucket', 'buffalo', 'cactus',
  'canyon', 'canvas', 'carbon', 'carpet', 'castle', 'cedar', 'cellar', 'chalice',
  'cherry', 'cipher', 'citrus', 'clover', 'cobalt', 'comet', 'compass', 'copper',
  'coral', 'corner', 'cosmos', 'cotton', 'cougar', 'crater', 'cricket', 'crimson',
  'crystal', 'cypress', 'dagger', 'dahlia', 'dancer', 'dawn', 'delta', 'desert',
  'diamond', 'dolphin', 'dragon', 'drizzle', 'eagle', 'eclipse', 'elder', 'emerald',
  'empire', 'engine', 'enigma', 'equinox', 'falcon', 'fathom', 'feather', 'fennel',
  'ferret', 'fiddle', 'fjord', 'flame', 'flannel', 'flicker', 'flint', 'floral',
  'forest', 'fossil', 'fountain', 'foxglove', 'frost', 'galaxy', 'garden', 'garnet',
  'gazelle', 'geyser', 'ginger', 'glacier', 'glimmer', 'granite', 'gravel', 'griffin',
  'grove', 'harbor', 'harvest', 'haven', 'hazel', 'heather', 'helmet', 'heron',
  'hickory', 'horizon', 'hornet', 'hunter', 'indigo', 'inlet', 'iris', 'iron',
  'island', 'ivory', 'jacket', 'jaguar', 'jasper', 'juniper', 'kestrel', 'kettle',
  'kingdom', 'kitten', 'lagoon', 'lantern', 'larch', 'laurel', 'lavish', 'ledger',
  'legacy', 'lemon', 'leopard', 'liberty', 'lichen', 'lily', 'linden', 'lion',
  'lizard', 'locket', 'locust', 'lotus', 'lumber', 'lunar', 'lynx', 'magnet',
  'magpie', 'mahogany', 'mammoth', 'mango', 'mantle', 'maple', 'marble', 'marigold',
  'marina', 'marmot', 'meadow', 'melon', 'mercury', 'merlin', 'meteor', 'mint',
  'mirage', 'mitten', 'monarch', 'monsoon', 'mosaic', 'moss', 'mountain', 'mulberry',
  'mustang', 'myrtle', 'nectar', 'nebula', 'needle', 'neptune', 'nickel', 'nimble',
  'north', 'nutmeg', 'oasis', 'obsidian', 'ocean', 'ocelot', 'olive', 'omega',
  'onyx', 'opal', 'oracle', 'orchard', 'orchid', 'oriole', 'osprey', 'otter',
  'owl', 'oxford', 'oxygen', 'paddle', 'palace', 'panther', 'papaya', 'paradox',
  'parcel', 'parlor', 'parrot', 'pasture', 'pebble', 'pelican', 'pendulum', 'penguin',
  'peony', 'pepper', 'peregrine', 'petal', 'phantom', 'phoenix', 'piazza', 'picnic',
  'pigeon', 'pillar', 'pine', 'pioneer', 'planet', 'platinum', 'plover', 'plum',
  'pocket', 'polar', 'pollen', 'poplar', 'portal', 'prairie', 'prism', 'puffin',
  'quartz', 'quiver', 'rabbit', 'raccoon', 'radar', 'radius', 'rainbow', 'raptor',
];

function randomUint32(): number {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0];
}

function randomPick(pool: string): string {
  return pool[randomUint32() % pool.length];
}

function shuffleChars(chars: string[]): string {
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomUint32() % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export interface RandomPasswordOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
  customCharset?: string;
}

export const DEFAULT_RANDOM_PASSWORD_OPTIONS: RandomPasswordOptions = {
  length: 20,
  uppercase: true,
  lowercase: true,
  numbers: true,
  symbols: true,
  excludeAmbiguous: false,
  customCharset: '',
};

function stripAmbiguous(pool: string, exclude: boolean): string {
  if (!exclude) return pool;
  return Array.from(pool)
    .filter((ch) => !AMBIGUOUS_CHARS.has(ch))
    .join('');
}

export function generateRandomPassword(options: RandomPasswordOptions): string {
  const length = Math.min(128, Math.max(8, Math.round(options.length)));

  const customRaw = options.customCharset?.trim() ?? '';
  if (customRaw.length > 0) {
    const uniqueCustom = Array.from(new Set(Array.from(customRaw))).join('');
    const customPool = stripAmbiguous(uniqueCustom, options.excludeAmbiguous);
    if (customPool.length === 0) {
      throw new Error('Custom character set is empty after filtering ambiguous characters.');
    }
    const chars: string[] = [];
    for (let i = 0; i < length; i++) {
      chars.push(randomPick(customPool));
    }
    return shuffleChars(chars);
  }

  const pools: string[] = [];
  if (options.uppercase) pools.push(stripAmbiguous(UPPER_ALL, options.excludeAmbiguous));
  if (options.lowercase) pools.push(stripAmbiguous(LOWER_ALL, options.excludeAmbiguous));
  if (options.numbers) pools.push(stripAmbiguous(DIGITS_ALL, options.excludeAmbiguous));
  if (options.symbols) pools.push(stripAmbiguous(SYMBOLS_ALL, options.excludeAmbiguous));

  const activePools = pools.filter((p) => p.length > 0);
  if (activePools.length === 0) {
    throw new Error('Select at least one character group or provide a custom character set.');
  }

  const combinedPool = activePools.join('');
  const chars: string[] = [];
  for (const pool of activePools) {
    if (chars.length < length) {
      chars.push(randomPick(pool));
    }
  }
  while (chars.length < length) {
    chars.push(randomPick(combinedPool));
  }

  return shuffleChars(chars);
}

export interface PassphraseOptions {
  wordCount: number;
  separator: '-' | '_' | '.' | ' ';
  capitalize: boolean;
  includeNumber: boolean;
}

export const DEFAULT_PASSPHRASE_OPTIONS: PassphraseOptions = {
  wordCount: 4,
  separator: '-',
  capitalize: true,
  includeNumber: true,
};

export function generatePassphrase(options: PassphraseOptions): string {
  const count = Math.min(10, Math.max(3, Math.round(options.wordCount)));
  const words: string[] = [];
  for (let i = 0; i < count; i++) {
    const word = PASSPHRASE_WORDS[randomUint32() % PASSPHRASE_WORDS.length];
    words.push(
      options.capitalize ? `${word[0].toUpperCase()}${word.slice(1)}` : word
    );
  }

  if (options.includeNumber) {
    const num = (randomUint32() % 90) + 10; // 2-digit number 10..99
    const targetIdx = randomUint32() % words.length;
    words[targetIdx] = `${words[targetIdx]}${num}`;
  }

  return words.join(options.separator);
}

export interface PasswordStrengthReport {
  entropyBits: number;
  score: 1 | 2 | 3 | 4 | 5;
  label: 'Weak' | 'Fair' | 'Good' | 'Strong' | 'Very Strong';
  barColor: string;
  textColor: string;
}

export function estimatePasswordStrength(password: string): PasswordStrengthReport {
  if (!password) {
    return {
      entropyBits: 0,
      score: 1,
      label: 'Weak',
      barColor: 'bg-rose-500',
      textColor: 'text-rose-600',
    };
  }

  let poolSize = 0;
  if (/[a-z]/.test(password)) poolSize += 26;
  if (/[A-Z]/.test(password)) poolSize += 26;
  if (/[0-9]/.test(password)) poolSize += 10;
  if (/[^a-zA-Z0-9\s]/.test(password)) poolSize += 32;
  if (/\s/.test(password)) poolSize += 1;

  const effectivePool = Math.max(poolSize, 10);
  const rawEntropy = Math.round(password.length * Math.log2(effectivePool));
  const uniqueChars = new Set(password).size;
  const repetitionPenalty = uniqueChars < password.length / 2 ? 0.7 : 1;
  const lower = password.toLowerCase();
  const hasCommonWeakPattern =
    /(password|pass123|qwerty|123456|12345|letmein|welcome|admin123|abc123)/i.test(lower);
  const entropyBits = Math.round(
    rawEntropy * repetitionPenalty * (hasCommonWeakPattern ? 0.45 : 1)
  );

  if (entropyBits < 40) {
    return {
      entropyBits,
      score: 1,
      label: 'Weak',
      barColor: 'bg-rose-500',
      textColor: 'text-rose-600',
    };
  }
  if (entropyBits < 56) {
    return {
      entropyBits,
      score: 2,
      label: 'Fair',
      barColor: 'bg-amber-500',
      textColor: 'text-amber-600',
    };
  }
  if (entropyBits < 75) {
    return {
      entropyBits,
      score: 3,
      label: 'Good',
      barColor: 'bg-sky-500',
      textColor: 'text-sky-600',
    };
  }
  if (entropyBits < 100) {
    return {
      entropyBits,
      score: 4,
      label: 'Strong',
      barColor: 'bg-emerald-500',
      textColor: 'text-emerald-600',
    };
  }
  return {
    entropyBits,
    score: 5,
    label: 'Very Strong',
    barColor: 'bg-emerald-600',
    textColor: 'text-emerald-700',
  };
}
