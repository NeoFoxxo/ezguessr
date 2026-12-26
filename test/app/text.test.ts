import { expect, it } from "vitest";
import { plain, plainTitle } from "../../src/text.ts";

it.each([
  ["Beyoncé", "beyonce"],
  ["Don’t Stop 'Til", "dont stop til"],
  ["AC/DC", "ac dc"],
  ["  Hello,   World! ", "hello world"],
  ["宇多田ヒカル", "宇多田ヒカル"],
  ["!!!", "!!!"], // A real band, so there has to be something left to match
])("plain(%j) is %j", (text, expected) => {
  expect(plain(text)).toBe(expected);
});

it.each([
  ["Song (feat. Guest)", "song"],
  ["Song [Live]", "song"],
  ["Song - 2009 Remaster", "song"],
  ["Semi-Charmed Life", "semi charmed life"],
  ["(I Can't Get No) Satisfaction", "i cant get no satisfaction"],
])("plainTitle(%j) is %j", (title, expected) => {
  expect(plainTitle(title)).toBe(expected);
});
