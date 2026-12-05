/**
 * F9: a Latin name set into Chinese text gets a space on each side that meets a Chinese character, as "X Layer" already
 * does in the copy ("把 Ember 存上 X Layer", not "把Ember存上 X Layer"). Only values with a Latin letter in them are
 * spaced, and only where they touch an ideograph: a Chinese name, a number or a value beside punctuation is left as is.
 *
 * This is the one place the rule lives. A Chinese sentence that has a value in it is written with the `zhText` tag
 * (`zhText`给${name}戴上``), and the translations file applies `spaceAround` to its `{name}` slots; a guard test
 * (apps/web/src/i18n/zhNames.test.ts) fails any Chinese template that interpolates without the tag.
 */

const IDEOGRAPH = /[㐀-䶿一-鿿豈-﫿]/;
const LATIN_EDGE = /[A-Za-z0-9]/;
const HAS_LATIN = /[A-Za-z]/;

/** `value` as it sits between `before` and `after`, with a space wherever its Latin edge meets an ideograph. */
export function spaceAround(value: string, before: string, after: string): string {
  if (!value || !HAS_LATIN.test(value)) return value;
  const lead = IDEOGRAPH.test(before.slice(-1)) && LATIN_EDGE.test(value.charAt(0)) ? " " : "";
  const trail = IDEOGRAPH.test(after.slice(0, 1)) && LATIN_EDGE.test(value.slice(-1)) ? " " : "";
  return lead + value + trail;
}

/** What a template can hold between its parts. */
type Part = string | number | bigint | boolean | null | undefined;

/** A template tag for Chinese text with names in it: zhText`给${name}戴上` gives "给 Ember 戴上", and "给小灵戴上" unchanged. */
export function zhText(strings: TemplateStringsArray, ...values: readonly Part[]): string {
  let out = strings[0] ?? "";
  values.forEach((v, i) => {
    const after = strings[i + 1] ?? "";
    out += spaceAround(String(v), out, after) + after;
  });
  return out;
}

/**
 * G10-1: text written by someone else (the model's Chinese reply) with `name` in it, spaced by the same rule: a Latin
 * name meeting an ideograph gets a space on that side, a name already spaced or Chinese is left as it is.
 */
export function spaceNameIn(text: string, name: string): string {
  if (!name || !HAS_LATIN.test(name)) return text;
  let out = "";
  let from = 0;
  for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + name.length)) {
    const before = text.slice(0, at);
    const after = text.slice(at + name.length);
    out += text.slice(from, at) + spaceAround(name, before, after);
    from = at + name.length;
  }
  return out + text.slice(from);
}
