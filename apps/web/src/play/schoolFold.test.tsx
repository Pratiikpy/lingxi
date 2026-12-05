// @vitest-environment happy-dom
/**
 * B3: Pet School's levels in the Mind tab. The open level and the next locked one show; the levels past it fold into
 * one row that opens them (a new pet's tab was a screen of grey locked cards between its first lesson and the other
 * ways to teach). Learning a level brings the next one into the shown list. In both languages.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PET_SCHOOL, createPet, mindBrain } from "@lingxi/game";
import { useLang } from "../i18n";
import { SchoolLevels } from "./teach/Ways";

const AT = Date.UTC(2026, 11, 1, 9);
const fresh = () =>
  createPet({
    name: "Momo",
    line: "gentle",
    now: AT,
    tzOffsetMin: 0,
    brain: mindBrain({ line: "gentle", lessons: [] }),
  });

let root: Root;
let host: HTMLElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  useLang.setState({ lang: "en" });
});

const draw = (pet: ReturnType<typeof fresh>) =>
  act(() => root.render(createElement(SchoolLevels, { pet, canLearn: true, onPropose: () => undefined })));
const levels = () => host.querySelectorAll(".levels li.level").length;
const more = () => host.querySelector<HTMLButtonElement>(".levels-more");

describe("Pet School's levels fold past the next locked one (B3)", () => {
  it("a new pet sees level 1, level 2 locked, and one row for the other six", () => {
    draw(fresh());
    expect(levels()).toBe(2);
    expect(host.querySelectorAll(".level.level-shut")).toHaveLength(1);
    expect(more()?.textContent).toBe("See 6 more levels");
    expect(more()?.getAttribute("aria-expanded")).toBe("false");
  });

  it("the row opens all eight, and folds them again", () => {
    draw(fresh());
    act(() => more()!.click());
    expect(levels()).toBe(PET_SCHOOL.length);
    expect(more()?.getAttribute("aria-expanded")).toBe("true");
    expect(more()?.textContent).toBe("Show fewer levels");
    act(() => more()!.click());
    expect(levels()).toBe(2);
  });

  it("a learned level brings the next one into the list", () => {
    const pet = { ...fresh(), lessons: [PET_SCHOOL[0]!.rule] };
    draw(pet);
    expect(host.querySelector(".level.done")).not.toBeNull();
    expect(levels()).toBe(3);
    expect(more()?.textContent).toBe("See 5 more levels");
  });

  it("says it in Chinese", () => {
    useLang.setState({ lang: "zh" });
    draw(fresh());
    expect(more()?.textContent).toBe("再看后面 6 关");
  });
});
