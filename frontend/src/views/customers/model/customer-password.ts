const LOWERCASE = 'abcdefghijklmnopqrstuvwxyz';
const UPPERCASE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const NUMBERS = '0123456789';
const SPECIAL = '!@#$%^&*';
const ALL = LOWERCASE + UPPERCASE + NUMBERS + SPECIAL;
const PASSWORD_LENGTH = 12;

function randomIndex(max: number): number {
  const range = 0x1_0000_0000;
  const limit = Math.floor(range / max) * max;
  const value = new Uint32Array(1);
  do {
    crypto.getRandomValues(value);
  } while (value[0]! >= limit);
  return value[0]! % max;
}

function pick(characters: string): string {
  return characters[randomIndex(characters.length)]!;
}

export function generateCustomerPassword(): string {
  const characters = [
    pick(LOWERCASE),
    pick(UPPERCASE),
    pick(NUMBERS),
    pick(SPECIAL),
  ];
  while (characters.length < PASSWORD_LENGTH) characters.push(pick(ALL));

  for (let index = characters.length - 1; index > 0; index--) {
    const swapIndex = randomIndex(index + 1);
    [characters[index], characters[swapIndex]] = [
      characters[swapIndex]!,
      characters[index]!,
    ];
  }
  return characters.join('');
}
