# ezguesser

Guess songs from any public Spotify or TIDAL playlist by hearing the first few seconds. Search TIDAL for a playlist by name, or paste a link from either. Playback is by TIDAL.

## Run it

Copy `.env.example` to `.env` and add a TIDAL client ID and secret.

TIDAL playlists need nothing else, and load in full however long they are. TIDAL sends 20 songs at a time and limits how fast they can be read, so expect about 25 seconds for 600 songs.

For Spotify playlists, add a Spotify client ID and secret too, from the [Spotify dashboard](https://developer.spotify.com/dashboard). Without them, or for playlists made by Spotify itself, the game reads Spotify's public embed page, which only has the first 100 songs.

Then:

```sh
npm install
npm run dev
```

## Change the front page playlists

They're listed in `src/presets.ts`. Names and covers are copied from TIDAL (for artists, the artist's name and photo), so update them there if a playlist changes.

## Check it

The game is written in TypeScript. Running and building it doesn't check the types, so do that with:

```sh
npm run check
```

The type check also runs before every commit, using a git hook that `npm install` sets up. To commit without it, use `git commit --no-verify`.

Run the tests with:

```sh
npm test
```

Or use `npm run test:watch` to rerun them as files change. Tests in `test/app` cover the game, using a pretend browser. Tests in `test/worker` cover the Worker, and run in Cloudflare's own runtime. All requests are mocked, so neither reads `.env` or contacts Spotify or TIDAL.

After changing `wrangler.jsonc` or `.env.example`, run `npm run types` to update `worker-configuration.d.ts`.

## Deploy it

```sh
npx wrangler secret put TIDAL_CLIENT_ID
npx wrangler secret put TIDAL_CLIENT_SECRET
npx wrangler secret put SPOTIFY_CLIENT_ID
npx wrangler secret put SPOTIFY_CLIENT_SECRET
npm run deploy
```