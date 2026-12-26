// Tests replace this with their own replies. Anything they miss fails here instead of reaching the internet.
globalThis.fetch = async (input) => {
  throw new Error(`Unmocked request to ${input instanceof Request ? input.url : input}`);
};
