import { fireEvent, render, screen } from "@testing-library/svelte";
import { expect, it, vi } from "vitest";
import GuessBox from "../../src/GuessBox.svelte";
import type { Song } from "../../src/types.ts";

const song = (title: string, ...artists: string[]): Song => ({ title, artists, seconds: 180 });
const HALO = song("Halo", "Beyoncé");
const HELLO = song("Hello", "Adele");
const SKYFALL = song("Skyfall", "Adele");

function setUp(songs = [HALO, HELLO, SKYFALL]) {
  const guess = vi.fn();
  render(GuessBox, { songs, disabled: false, guess });
  const input = screen.getByRole<HTMLInputElement>("combobox");
  return {
    guess,
    input,
    button: screen.getByRole<HTMLButtonElement>("button", { name: "Guess" }),
    type: (value: string) => fireEvent.input(input, { target: { value } }),
    press: (key: string) => fireEvent.keyDown(input, { key }),
  };
}

const options = () => screen.queryAllByRole("option").map((option) => option.textContent.trim());

it("finds songs where every typed word starts a word", async () => {
  const { type } = setUp();
  await type("beyonce ha");
  expect(options()).toEqual(["Halo by Beyoncé"]);
  await type("ADELE");
  expect(options()).toEqual(["Hello by Adele", "Skyfall by Adele"]);
  await type("fall");
  expect(options()).toEqual([]);
  await type(" ");
  expect(options()).toEqual([]);
});

it("lists a song once, and six at most", async () => {
  const { type } = setUp([HELLO, HELLO, ...Array.from({ length: 9 }, (_, i) => song(`Hello ${i}`, "Someone"))]);
  await type("adele");
  expect(options()).toHaveLength(1);
  await type("hello");
  expect(options()).toHaveLength(6);
});

it("guesses the song clicked, then empties itself", async () => {
  const { type, input, button, guess } = setUp();
  await type("sky");
  expect(button.disabled).toBe(true);
  await fireEvent.mouseDown(screen.getByRole("option"));
  expect(input.value).toBe("Skyfall by Adele");
  expect(options()).toEqual([]);
  await fireEvent.click(button);
  expect(guess).toHaveBeenCalledExactlyOnceWith(SKYFALL);
  expect(input.value).toBe("");
  expect(button.disabled).toBe(true);
});

it("can be used with the keyboard, going around at the ends", async () => {
  const { type, press, input } = setUp();
  await type("adele");
  await press("ArrowUp");
  expect(screen.getByRole("option", { selected: true }).textContent.trim()).toBe("Skyfall by Adele");
  await press("ArrowDown");
  await press("Enter");
  expect(input.value).toBe("Hello by Adele");
});

it("closes the list with Escape", async () => {
  const { type, press } = setUp();
  await type("adele");
  await press("Escape");
  expect(options()).toEqual([]);
});

it("needs a song picked again after the text changes", async () => {
  const { type, press, button, guess } = setUp();
  await type("sky");
  await press("Enter");
  expect(button.disabled).toBe(false);
  await type("skyf");
  expect(button.disabled).toBe(true);
  await fireEvent.submit(button.form!);
  expect(guess).not.toHaveBeenCalled();
});
