/**
 * F9: a Latin name set into Chinese text gets a space on each side that meets a Chinese character, as "X Layer" already
 * does in the copy ("把 Ember 存上 X Layer", not "把Ember存上 X Layer"). Only values with a Latin letter in them are
 * spaced, and only where they touch an ideograph: a Chinese name, a number or a value beside punctuation is left as is.
 */

const IDEOGRAPH = /[㐀-䶿一-鿿豈-﫿]/;
const LATIN_EDGE = /[A-Za-z0-9]/;
const HAS_LATIN = /[A-Za-z]/;

/** `value` as it sits between `before` and `after`, with a space wherever its Latin edge meets an ideograph. */
export function spaceAround(value: string, before: string, after: string): string {
  if (!value || !HAS_LATIN.test(value)) return value;
  const lead = IDEOGRAPH.test(before.slice(-1)) && LATIN_EDGE.test(value.charAt(0)) ? " " : "";
  const trail = IDEOGRAPH.test(after.slice(0, 1)) && LATIN_EDGE.test(value.slice(-1)) ? " " : "";
  return lead + value + trail;
}

/** A template tag for Chinese text with names in it: zh`给${name}戴上` gives "给 Ember 戴上", and "给小灵戴上" unchanged. */
export function zh(strings: TemplateStringsArray, ...values: Array<string | number>): string {
  let out = strings[0] ?? "";
  values.forEach((v, i) => {
    out += spaceAround(String(v), out, strings[i + 1] ?? "") + (strings[i + 1] ?? "");
  });
  return out;
}
