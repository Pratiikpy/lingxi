/**
 * F9, whole game: a Latin name set into Chinese text is spaced from the Chinese beside it (the rule is `spaceAround` in
 * @lingxi/world, applied by the `zhText` tag). The first fix covered the translations file and the founder screens;
 * about 750 other Chinese sentences that put a pet's, a resident's or a player's name in a template did not. This
 * reads every source of the game and its packages and fails any Chinese text that has a value set into it without the
 * tag, so a new sentence cannot bring the gap back. Three shapes are found: a template with Chinese in it, a JSX line
 * that sets an expression beside Chinese text, and Chinese text joined to a value with `+`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { translate } from "./index";
import { zhText } from "./spaced";

const CJK = /[㐀-䶿一-鿿豈-﫿]/;
const REPO = join(import.meta.dirname, "..", "..", "..", "..");
const SOURCES = [
  "apps/web/src",
  "services/api/src",
  ...readdirSync(join(REPO, "packages")).map((p) => `packages/${p}/src`),
];

/** Files that may set a value into Chinese without the tag, and why. */
const EXEMPT: Record<string, string> = {
  "packages/chain/src/homepage.ts":
    "a whole HTML page whose Chinese is fixed data-zh text; no value touches it, and its one sentence with a pet name is built with zhText above the page",
  "packages/chain/src/relayAuth.ts":
    "the text a keeper signs: pet numbers only, and the API builds the same bytes, so it stays exactly as written",
};

function sourceFiles(dir: string): string[] {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names.flatMap((n) => {
    if (n === "node_modules" || n === "dist" || n.startsWith(".")) return [];
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.(ts|tsx|mts)$/.test(n) && !/\.(test|d)\.[mc]?tsx?$/.test(n) ? [p] : [];
  });
}

/** Where Chinese text has a value set into it without `zhText`, as "line: the text" for each. */
export function unspacedChinese(source: string, fileName: string): string[] {
  const sf = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    /x$/.test(fileName) ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const at = (n: ts.Node): string =>
    `${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}: ${n.getText(sf).replace(/\s+/g, " ").slice(0, 100)}`;
  const isLiteral = (n: ts.Expression): boolean =>
    ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isNumericLiteral(n);
  const visit = (n: ts.Node): void => {
    if (ts.isTemplateExpression(n)) {
      const chinese = [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].some((t) => CJK.test(t));
      if (chinese) found.push(at(n));
    } else if (ts.isTaggedTemplateExpression(n) && ts.isTemplateExpression(n.template)) {
      // a tagged template is checked as one, but its own pieces may hold another template: look inside the values only
      if (
        n.tag.getText(sf) !== "zhText" &&
        [n.template.head.text, ...n.template.templateSpans.map((s) => s.literal.text)].some((t) => CJK.test(t))
      )
        found.push(at(n));
      for (const span of n.template.templateSpans) visit(span.expression);
      return;
    } else if ((ts.isJsxElement(n) || ts.isJsxFragment(n)) && n.children.length > 1) {
      n.children.forEach((k, i) => {
        if (ts.isJsxText(k)) return;
        const before = n.children[i - 1];
        const after = n.children[i + 1];
        const touches =
          (before && ts.isJsxText(before) && CJK.test(before.text.slice(-1))) ||
          (after && ts.isJsxText(after) && CJK.test(after.text.charAt(0)));
        if (touches) found.push(at(k));
      });
    } else if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const chineseLiteral = (x: ts.Expression): boolean =>
        (ts.isStringLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x)) && CJK.test(x.text);
      if ((chineseLiteral(n.left) && !isLiteral(n.right)) || (chineseLiteral(n.right) && !isLiteral(n.left)))
        found.push(at(n));
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

describe("every Chinese sentence with a value in it spaces a Latin name (F9)", () => {
  it("finds the three shapes that run a name into Chinese, and passes the tagged one", () => {
    expect(unspacedChinese("const a = `给${name}戴上`;", "a.ts")).toHaveLength(1);
    expect(unspacedChinese("const a = zhText`给${name}戴上`;", "a.ts")).toHaveLength(0);
    expect(unspacedChinese("const a = `Give ${name} the mark`;", "a.ts")).toHaveLength(0);
    expect(unspacedChinese("const a = '关于' + name;", "a.ts")).toHaveLength(1);
    expect(unspacedChinese("const a = '关于' + '一天';", "a.ts")).toHaveLength(0);
    expect(unspacedChinese("const a = <p>可以和{pet.name}养一只</p>;", "a.tsx")).toHaveLength(1);
    expect(unspacedChinese("const a = <p>{pet.name}</p>;", "a.tsx")).toHaveLength(0);
    expect(unspacedChinese("const a = zhText`有${x ? `和${name}` : ''}吗`;", "a.ts")).toHaveLength(1);
    expect(unspacedChinese("const a = `${x}` + `${y}`;", "a.ts")).toHaveLength(0);
  });

  it("no source of the game or its packages sets a value into Chinese without the tag", () => {
    const bad = SOURCES.flatMap((dir) =>
      sourceFiles(join(REPO, dir)).flatMap((f) => {
        const rel = relative(REPO, f).replace(/\\/g, "/");
        if (rel in EXEMPT) return [];
        return unspacedChinese(readFileSync(f, "utf8"), f).map((w) => `${rel}:${w}`);
      }),
    );
    expect(bad).toEqual([]);
  });

  it("the exempt files exist and are still worth their exemption", () => {
    for (const rel of Object.keys(EXEMPT)) {
      const text = readFileSync(join(REPO, rel), "utf8");
      expect(unspacedChinese(text, rel).length, `${rel} no longer needs its exemption`).toBeGreaterThan(0);
    }
  });
});

describe("representative screens read with a space beside a Latin name (F9)", () => {
  const name = "Ember";

  it("the family, the wardrobe and the diary sentences set the name apart", () => {
    expect(zhText`${name}正在朋友家做客，回家后才能养小宝宝。`).toBe("Ember 正在朋友家做客，回家后才能养小宝宝。");
    expect(zhText`${name}和${"Mochi"}要先成为好朋友`).toBe("Ember 和 Mochi 要先成为好朋友");
    expect(zhText`${name}满月啦`).toBe("Ember 满月啦");
    expect(zhText`${name}的百日`).toBe("Ember 的百日");
    expect(zhText`夜里来看${name}。`).toBe("夜里来看 Ember。");
  });

  it("a Chinese name, a number and punctuation are left as they were", () => {
    expect(zhText`${"小灵"}满月啦`).toBe("小灵满月啦");
    expect(zhText`你已经有 ${3} 只宠物了。`).toBe("你已经有 3 只宠物了。");
    expect(zhText`${name}：好的`).toBe("Ember：好的");
    expect(zhText`之后${"小灵"}要休息 ${3} 天。`).toBe("之后小灵要休息 3 天。");
  });

  it("a name with Latin edges but Chinese inside is spaced only at its Latin edges", () => {
    expect(zhText`给${"Ember小灵"}戴上`).toBe("给 Ember小灵戴上");
    expect(zhText`给${"小灵Ember"}戴上`).toBe("给小灵Ember 戴上");
  });

  it("the keyed strings agree with the template ones", () => {
    expect(translate("zh", "me.title", { name })).toBe("关于 Ember");
    expect(translate("zh", "me.title", { name: "小灵" })).toBe("关于小灵");
  });
});
