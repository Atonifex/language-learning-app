/** Counted nouns for UI copy: plural(1, "word") → "1 word", plural(1200, "word") → "1,200 words". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}
