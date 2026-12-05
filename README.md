# Relay Worlds

Relay Worlds is a set of two-player games built from independently deployed Gno.land realms. Each world plays differently, and the chain is the only game state:

- **Lantern:** a descent of floors. In each room one seat sees the lamps or the levers and describes them, while the other holds the keeper's ledger and works out the one signal or order that fits. The seats swap each floor, and the pair can bank the floors they have cleared.
- **Orchard:** a shared hillside planted over eight seasons, with the weather visible in advance. The harvest is the score.
- **The Duel:** a game of chess between the two seats, with a move clock.

A guest room reads each result from the world's record. The React app reads the directory, plays every listed world, signs with Adena, and lists a wallet's runs, each tier's board, how to play, and a share link. The design is in [docs/architecture.md](docs/architecture.md).

The music and sound effects are original. They are synthesized in code (a trap theme song, war drums, bowed strings, brass, fiddle, hurdy-gurdy, lute, bells and the sounds of a fight), with no samples or stock audio, by [`frontend/sound-src/score.mjs`](frontend/sound-src/score.mjs).

## Try it

The app is live at **[relay-worlds.vercel.app](https://relay-worlds.vercel.app)**, on the Onyx testnet.

- **No wallet:** practise any world on one screen, playing both seats: [Lantern](https://relay-worlds.vercel.app/w/lantern/practice), [Orchard](https://relay-worlds.vercel.app/w/orchard/practice) or [the Duel](https://relay-worlds.vercel.app/w/duel/practice). Nothing is signed or sent.
- **A finished game:** [Duel run 3](https://relay-worlds.vercel.app/w/duel/run/3), won by checkmate on Onyx. Step through its moves, or read the same run on gnoweb: [the Run Hub's page](https://onyx.testnets.gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/duel/hub/v1:3).
- **With a friend:** each of you installs [Adena](https://adena.app/) and adds Onyx (`onyx-1`) with testnet GNOT. One of you opens a world, starts a run and shares the invitation link or QR code; the other takes the seat.

## Status

| | |
| --- | --- |
| Network | Onyx testnet (`onyx-1`) |
| Player app | [relay-worlds.vercel.app](https://relay-worlds.vercel.app), deployed from `main` |
| Realms | Lantern, the Duel and Orchard are uploaded from [`deploy/onyx/`](deploy/onyx) by `scripts/upload-onyx` and listed in [the directory](https://onyx.testnets.gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/directory/v1). The earlier Lobby and Signal Room uploads are unused. |
| Publishers | Core realms `g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m`, reference guest rooms `g1rvwn6saqxy4fdpmuhxyvugwvlcjzxhh2cw9zuz` |
| Demo video | Pending |

Each world is also played locally with signed transactions on `gnodev` by `scripts/play-lantern`, `scripts/play-duel` and `scripts/play-orchard`.

| World | Lobby on gnoweb |
| --- | --- |
| Lantern | [lantern/lobby/v1](https://onyx.testnets.gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/lantern/lobby/v1) |
| Orchard | [orchard/lobby/v1](https://onyx.testnets.gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/orchard/lobby/v1) |
| The Duel | [duel/lobby/v1](https://onyx.testnets.gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/duel/lobby/v1) |

## How it fits together

Every world is its own set of realms built from the same template. The app keeps no game state: it reads the realms and asks Adena to sign.

```mermaid
flowchart LR
  app["React app<br/>(reads with vm/qeval_json,<br/>signs with Adena)"]
  dir["Directory"]
  names["Player names"]
  subgraph world["Each world"]
    lobby["Lobby<br/>runs and seats"]
    rooms["Floor rooms<br/>Lantern rooms, hillside or hall"]
    door["Door (vault)"]
    record["Record<br/>results and boards"]
    hub["Run Hub<br/>progress and replays"]
  end
  guest["Guest rooms<br/>(any publisher)"]
  app --> dir
  app --> lobby
  app --> rooms
  app --> hub
  dir -->|lists| lobby
  lobby --> names
  rooms -->|reads seats| lobby
  door -->|checks floors| rooms
  door -->|writes the result| record
  hub -->|reads| lobby
  hub -->|reads| rooms
  guest -->|reads wins| record
  guest -->|registers in| dir
```

## How to play

Open a world from the directory. A wallet that holds a seat can play its turn. Anyone else watches the run the chain already has.

1. Open a world, then rejoin a run by its number. The page is `/w/<world>/run/<id>`.
2. A Lantern floor replay is `/w/<world>/run/<id>/floor/<n>`. It shows the hub's own sentence. A split floor stays sealed until the chain records the solve. A finished Duel or Orchard run replays on its own page.
3. After a win, the page reads the result and independently loads guest rooms. Reviewed guests can be entered in the app.

Anyone with the link can follow the run without a wallet. Proof lines use the block height and a gnoweb link. A finished run can copy or share that link. `/runs` lists the connected wallet's runs, and `/how-to-play` explains the seats. The world page ranks each tier from the record.

## Run the player app

```bash
cd frontend
cp .env.example .env.local   # or .env.onyx.example for the Onyx deployment
npm ci
npm run dev
```

Every value in `.env.local` must point at the same deployment: the RPC URL, chain ID, gnoweb URL, and the directory package path. World, lobby, record, and guest-room paths come from that directory. The app has no defaults and reports any missing value. `VITE_TX_URL_TEMPLATE` and the exact-path `VITE_REVIEWED_GUEST_PATHS` list are optional.

To host it, build with `npm run build` and serve `dist/` with unknown paths rewritten to `index.html`. `vercel.json` and `public/_redirects` (Netlify) already do this.

## Build your own room

Read the world's record and check two reads before granting access. `lobby` is the world's Lobby path from the directory. The record keeps each Lobby's run numbers apart.

```go
record.IsMember(lobby, runID, cur.Previous().Address()) // the caller is a seat on a recorded run
record.HasWon(lobby, runID)                             // the run finished or banked
```

Deploy your room under your own namespace and register it in the directory. The record needs no changes. Start from [`realms/lantern/bonus`](realms/lantern/bonus).

## Develop

| Task | Command |
| --- | --- |
| Realm unit tests, lint, bundle check | `GNO=… GNOROOT=… scripts/test-realms` |
| Player app tests | `cd frontend && npm test` |
| Prepare the release bundle | `scripts/prepare-realms <publisher> <out-dir> <bonus-publisher>` |
| Signed local plays | `scripts/play-lantern`, `scripts/play-duel`, `scripts/play-orchard` |

Use the official **Gno v1.8.0-rc.1** tools ([release](https://github.com/gnolang/gno/releases/tag/v1.8.0-rc.1)) and verify them against the release checksums.

- [Architecture](docs/architecture.md): realms, rules, extension contract, and the player app
- [Deploying and verifying](docs/deploy.md): local `gnodev`, Onyx, and the signed suites
- [Testing](docs/testing.md): what each test layer covers

## License

Copyright 2026 AduAkorful. All rights reserved. The source is published for reading and evaluation. You may copy and adapt the reference Bonus Room to build your own room. See [LICENSE](LICENSE).
