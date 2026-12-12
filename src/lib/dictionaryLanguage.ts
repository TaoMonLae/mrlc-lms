export function dictionaryWordLanguage(word: string) {
  return /[က-႟]/.test(word) ? 'mnw' : undefined;
}
