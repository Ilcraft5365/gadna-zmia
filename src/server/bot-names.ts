const ENGLISH_FIRST = [
  'Jake', 'Emma', 'Liam', 'Olivia', 'Noah', 'Mia', 'Ethan', 'Chloe', 'Mason', 'Ava',
  'Lucas', 'Zoe', 'Tyler', 'Sarah', 'Mike', 'Jess', 'Alex', 'Ryan', 'Katie', 'Josh',
  'Ben', 'Lily', 'Dan', 'Nina', 'Chris', 'Amy', 'Sam', 'Ella', 'Max', 'Grace',
];

const OTHER_FIRST = [
  'Georgi', 'Ivan', 'Mitko', 'Desi', 'Stefan', 'Vesela', 'Niki', 'Pavel', 'Elena',
  'Carlos', 'Sofia', 'Mateo', 'Lucia', 'Hans', 'Lena', 'Jonas', 'Pierre', 'Camille',
  'Yuki', 'Haruto', 'Mehmet', 'Ayse', 'Dmitri', 'Anya', 'Luca', 'Giulia', 'Piotr',
];

const CYRILLIC = ['Георги', 'Иван', 'Мария', 'Нико', 'Саша', 'Дима', 'Влади', 'Пешо'];

const SURNAMES = [
  'smith', 'jones', 'brown', 'walker', 'miller', 'davis', 'clark', 'young', 'king',
  'ivanov', 'petrov', 'garcia', 'muller', 'rossi', 'tanaka', 'kim', 'lee', 'wright',
];

const TAGS = ['gaming', 'plays', 'yt', 'tv', 'real', 'its', 'not', 'the'];

function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function firstName(): string {
  const roll = Math.random();
  if (roll < 0.72) return pick(ENGLISH_FIRST);
  if (roll < 0.93) return pick(OTHER_FIRST);
  return pick(CYRILLIC);
}

function lowerIfLatin(name: string): string {
  return /^[A-Za-z]+$/.test(name) ? name.toLowerCase() : name;
}

function trailingNumber(): string {
  const roll = Math.random();
  if (roll < 0.4) return String(randInt(1, 99));
  if (roll < 0.7) return String(randInt(1990, 2012)); // birth-year style
  if (roll < 0.85) return String(randInt(1, 9)) + String(randInt(0, 9)) + String(randInt(0, 9));
  return '0' + randInt(1, 9);
}

/** Generates a random, human-looking username (max 18 chars). */
export function generateBotName(): string {
  const first = firstName();
  const lower = lowerIfLatin(first);
  const roll = Math.random();
  let name: string;

  if (lower === first && !/^[A-Za-z]+$/.test(first)) {
    // Non-Latin names stay simple (no Latin surnames or tags mixed in)
    name = roll < 0.6 ? first : `${first}${trailingNumber()}`;
  } else if (roll < 0.16) {
    name = first; // Emma
  } else if (roll < 0.34) {
    name = `${first}${trailingNumber()}`; // Mike92
  } else if (roll < 0.48) {
    name = `${lower}_${pick(SURNAMES)[0]}`; // sarah_k
  } else if (roll < 0.58) {
    name = `${lower}.${pick(SURNAMES)}`; // liam.walker
  } else if (roll < 0.68) {
    name = `${lower}${trailingNumber()}`; // emma2004
  } else if (roll < 0.76) {
    name = `xX_${first}_Xx`; // xX_Tyler_Xx
  } else if (roll < 0.84) {
    name = `${pick(TAGS)}${lower}`; // itsjake
  } else if (roll < 0.92) {
    name = `${lower}_${randInt(1, 99)}`; // ben_07
  } else {
    name = `${first}${pick(SURNAMES)[0].toUpperCase()}${randInt(10, 99)}`; // JakeK42
  }

  return name.slice(0, 18);
}

/** Generates a name that is not present in `taken` (falls back to a numbered name). */
export function generateUniqueBotName(taken: ReadonlySet<string>): string {
  for (let i = 0; i < 12; i++) {
    const name = generateBotName();
    if (!taken.has(name)) return name;
  }
  return `${generateBotName().slice(0, 15)}${randInt(100, 999)}`;
}
