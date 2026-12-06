import "server-only";

import { randomInt } from "node:crypto";

const UPPERCASE = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWERCASE = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const SYMBOLS = "!@#$%^&*_-+=";
const ALL = `${UPPERCASE}${LOWERCASE}${DIGITS}${SYMBOLS}`;
const LENGTH = 24;

function pick(characters: string): string {
  return characters[randomInt(0, characters.length)]!;
}

export function generateTemporaryPassword(length = LENGTH): string {
  if (length < 20 || length > 200) throw new Error("Temporary password length must be 20–200");
  const required = [pick(UPPERCASE), pick(LOWERCASE), pick(DIGITS), pick(SYMBOLS)];
  const remaining = Array.from({ length: length - required.length }, () => pick(ALL));
  const values = [...required, ...remaining];
  for (let index = values.length - 1; index > 0; index -= 1) {
    const swap = randomInt(0, index + 1);
    [values[index], values[swap]] = [values[swap]!, values[index]!];
  }
  return values.join("");
}
