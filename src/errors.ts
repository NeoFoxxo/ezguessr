// Stops the search for a song. The button offers a way to carry on, and is empty if there isn't one.
export class PickError extends Error {
  readonly button: string;

  constructor(message: string, button: string) {
    super(message);
    this.button = button;
  }
}

// Anything can be thrown, so this makes sure there's a message to show.
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
