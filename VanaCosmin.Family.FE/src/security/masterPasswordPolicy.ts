export const MASTER_PASSWORD_MIN_LENGTH = 14;
export const MASTER_PASSWORD_MIN_WORDS = 4;

export const countWords = (value: string) =>
  value.split(/[\s\-_.,;:+/\\|]+/u).filter((word) => /\p{L}/u.test(word)).length;

export const isLongEnough = (value: string) =>
  value.length >= MASTER_PASSWORD_MIN_LENGTH || countWords(value) >= MASTER_PASSWORD_MIN_WORDS;
