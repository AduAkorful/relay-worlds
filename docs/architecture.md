# Relay Worlds architecture

Relay Worlds is a set of two-player games built from independently deployed Gno realms. Each world plays differently. Lantern is a descent of floors: each floor is a code and then a switch order. Orchard is one open floor: a hillside both players plant over eight seasons. The Duel is one game of chess, the two seats against each other, with a move clock. The door records one result, and a guest room reads that result from a stable record.

The packages that will be deployed are the worlds in `realms/worlds.conf`, the shared libraries under `realms/lib/`, the directory under `realms/directory/`, and the names realm under `realms/names/`. `scripts/prepare-realms` writes them into `deploy/onyx/`, and `scripts/upload-onyx` uploaded that bundle to Onyx (`onyx-1`). The React player app plays every world the directory lists.

## Player flow

1. **Start a run.** Player A chooses Gentle, Standard, or Hard, and whether the clue is split. Hard keeps the clue split. Player A invites Player B. The Lobby stores the tier, the split, the create height, and Player A's public key on a split run. Player B accepts. That call stores Player B's key and the chain anchor, and the chain head starts there. An open run stores the public open key and takes no player key.

   Player A can instead post an open seat (`PostSeat`): seat B goes to the first other wallet that calls `TakeSeat`. A seat may carry the SHA-256 of a code that only the invite link holds, and `TakeSeat` checks the code. A seat with no code is public, and `OpenSeats` lists it until someone takes it. `WithdrawRun` lets Player A close an invitation or a seat nobody has taken. `OpenSeat(runID)` tells an open seat and a withdrawal apart.
2. **Play a floor.** Odd floors give the code to Player A and the switches to Player B. Even floors swap the seats. A wrong word or switch order is stored as a miss and returned in the realm's sentence. A wrong floor key is refused and does not count. The switch order is created when the code is solved. Using the last try, or passing the floor's block budget, ends the run. The call that records the ending returns, so the record can commit. A later call refuses the run.
3. **Bank or continue.** Between floors, either seat can propose a bank. The other seat confirms. A code miss or a solved code cancels a proposal. A hint does not. Confirmation seals the run. The rooms then refuse another floor.
4. **Open the door.** Either seat opens the door after a confirmed bank or after the last floor. The door writes one result to the record: `banked`, `finished`, or, on the first member call after an ending, `failed`.
5. **Enter the guest room.** The reference Bonus Room reads the record. A seat of a finished or banked run can enter. `Epilogue` then returns the keeper's sentence.

A fresh run has its own floors and its own clues. The two wallets are partners. Both finish, both bank, or both fail.

Orchard uses the same shared rooms. Its floor room is the hillside. Every run is open, because nothing is hidden: the Lobby and the record are marked `// world:open`. A run is one floor. Each season both players `Plant` one packet from their own pouch on an empty mound, then the season's weather strikes. Frost halves cherries without a pine beside them, a flood washes away hives by running water, and a drought dries a stretch of the stream. `Hillside(runID)` is the whole run as JSON: the mounds and their footpaths, the stream, both pouches, the almanac, and each season's report. The door sends the harvest to the record as points.

The Duel uses the same shared rooms. Its floor room is the hall, and its Lobby and record are marked `// world:open` and `// world:versus`. Player A plays white. `Move(runID, from, to, promo)` plays one legal move, and the hall works out check, mate, stalemate, too little material, the same position three times, and fifty moves without a capture or pawn move. Each move must land within the tier's move time plus a grace, measured in block time from the last move, or from the acceptance for the first: Gentle 60 + 20 seconds, Standard 60 + 10, Hard 30 + 10. After that the move is refused and the waiting seat may `ClaimTime`. Either seat may `Resign`, `OfferDraw` or `AcceptDraw`. A duel never fails, so `Ended` is never true and there is no bank or block budget. `Board(runID)` is the whole game as JSON: the position, each move with the piece it took, the clock, any draw offer, and the result.

Every floor room exports `Floors`, `Budget`, `Points` and `Winner`. The door, the hub and the record use them instead of the shared tier table, so a kind can have its own floor count and budget. The record stores each run's floor count and points, and ranks by floors, then points, then score blocks.

## Realms

Shared libraries live at `gno.land/p/<publisher>/relay_worlds/{run,puzzle,tier,progress,board,page,orchard,duel}/v1`. Realm packages live at `gno.land/r/<publisher>/relay_worlds/...`.

| Package | Owns | Reads |
| --- | --- | --- |
| `run`, `puzzle`, `tier`, `progress`, `board`, `page`, `orchard`, `duel` | Floor roles, the puzzle generator, the tier table, the progress document, pair ranking, the gnoweb page blocks, the Orchard hillside and rules, the Duel's chess rules and clock | |
| Directory | Worlds, guest rooms, and campaign listings | |
| Lantern Lobby | Who is playing, the tier, the split, heights, keys, the chain head, versioned recovery requests, the stake hook | The libraries |
| Lantern record | One result per run, and a board per tier | The libraries |
| Lantern Signal Room | The floor's code, misses, hints, and the order created at the solve | Lobby, libraries |
| Lantern Switch Room | The switch order for the open floor | Signal Room, Lobby, libraries |
| Lantern door | The bank, the seal, and the one result | Lobby, Signal Room, record |
| Lantern Run Hub | Nothing of its own | Lobby, record, Signal Room, door |
| Orchard hillside | The mounds, the garden, both pouches, the almanac, and the harvest | Orchard Lobby, the hillside library |
| Duel hall | The game, the move clock, draw offers, and the result | Duel Lobby, the chess library |
| Bonus Room | Its own unlocks, under a separate publisher | Directory, record |

The names realm gives every wallet one random, unique player name, such as "Amber Heron 4271", the first time a Lobby sees it. Nobody chooses a name and it never changes, so each name on a board is one player in every world. The Lobby, hub, record and door pages show names, and the app reads them in batches with `NamesOf`. Player A and Player B stay the game's roles.

The directory lists worlds and guest rooms. A guest room registers itself. The record does not list guest rooms, and only an allowlisted door path can write a result. The operator is the publisher address in the package path.

The stake hook is reserved and moves no coins. A non-zero stake is refused until the operator names a purse. Only that purse path can mark a run funded. `IsReady` is acceptance, and a funded stake when the stake is not zero.

## Rules the realms enforce

- A write comes from a direct wallet call. `cur.Previous().Address()` is the master wallet, including when the call is signed by a session. Room checks use that address.
- The code seat and the switch seat follow the floor. A member of another run is refused.
- A miss is stored and returned. The transaction commits. A bad role, a bad floor key, or a floor played out of order is refused and does not count as a miss.
- One run never advances another. The puzzle seed includes the run and the floor.
- A split floor's clue stays sealed until that floor's code is solved. An open floor's clue is readable, and the order is appended after the solve.
- Repeating a completed action leaves the stored result in place.

## Record and board

The door writes one draft. The record computes the score. Elapsed blocks run from the acceptance height to the bank confirmation or the open. A same-block finish counts as one block. Score blocks are that elapsed time, plus the tier's miss penalty for each miss, plus the hint costs already taken. A failed run is readable and stays off the board.

Each tier and clue mode has its own casual board. A wallet pair’s personal best qualifies in either seat order. More floors come first, then more points (Orchard's harvest), then fewer score blocks, then the earlier result. A bank can qualify and a later finish can replace it. The public board shows its top 100. Every result stays readable.

Each allowed Vault is bound to one Lobby when the operator calls `AllowVault(vault, lobby)`, and a result is stored under that Lobby and its run ID. A replacement Lobby restarts run numbering without colliding with the earlier one, and a Vault cannot write another Lobby's runs. Run reads name the Lobby: `Result(lobby, runID)`, `RankOf`, `HasWon`, `IsMember`, and `WonAt`. `LeaderboardMode(tier, split, offset, limit)` and `PairBest(a, b, tier, split)` span every Lobby, and each row carries its `lobby`. `HasWon` is a finish or a bank. `IsMember` is false until a result exists.

A versus world's record is different. A result is always `finished` and names `winner` (`a`, `b`, or empty for a draw) and `how` (`mate`, `time`, `resign`, `agreed`, `stalemate`, `material`, `repetition`, `fifty`). There is no pair board. `Standings(tier, offset, limit)` is a table of players: a win is 2 points, a draw 1, then fewer losses. `StandingOf(player, tier)` is one row. `HasWon` is true once the game is recorded, so both seats may enter a guest room.

## Progress

`Progress(runID)` is one JSON object. Its `format` field is `3`. Each floor may also carry a `detail` object. Lantern's detail is the switch order. The chain head stays on the Lobby's `Keys`. The snapshot carries the tier, the split, the floor, the stage, the seats, the tries left, the open room's hint level, the budget, the bank proposal, the banked count, the failure reason, each floor's revealed key, the rank, the seats’ public keys and the original anchor. An Orchard run's open stage is `orchard`. Orchard's detail is the `Hillside` read. A Duel run's open stage is `duel`, and its detail is the `Board` read. `Recovery(runID)` exposes each seat’s versioned request separately. The player app verifies the delivered secret against the anchor before saving it. Guest discovery reads indexed directory pages independently of progress. The player app accepts format 3 only, and draws Orchard's hillside and the Duel's board from `detail`.

`Render` serves the run, `<run>/floor/<n>`, and `board/<tier>`. A split floor that is not solved stays sealed. An open floor that is not solved shows the clue. After a bank, an unsolved floor says the floors are clear.

## A guest room

```go
record.HasWon(lobby, runID)
record.IsMember(lobby, runID, cur.Previous().Address())
```

The reference room is `realms/lantern/bonus`. It deploys under its own publisher and calls `Register`, which lists that package in the directory. `Enter(lobby, runID)` takes the Lobby that numbered the run. `Epilogue(lobby, runID)` is empty until a seat has entered, and then it is the keeper's sentence. The score and the rank stay on the record.

## Player app

`frontend/` is the player app, in React and TypeScript. The chain is the only game state: the app reads the directory, a world's Lobby `Tiers()`, the hub's format 3 `Progress`, and the record, and signs each move through the injected Adena wallet. Every signing action also offers a prefilled gnoweb form. It refuses a node whose chain ID is not the configured one, and has no fallback network.

- **Shell.** The hub, a world page with its board, a run page, My runs (paginated `RunsOf` and `IncomingOf`), and How to play. A run page shows the rail of rooms, the seat marked for the connected wallet, and motion only after a chain read shows a change. Sound starts with the player's first tap or key press on a visit where they have not chosen yet; a one-time note says so, and "Not now" or the top-bar speaker button turns it off and is remembered. The button beside it holds the music and effects levels.
- **Worlds.** Each world has a presentation module in `src/worlds/` (palette, rooms, baton, hero art, finale, epigraphs, How to play) and its game in its own folder. A directory world with no module is shown as coming soon.
  - **The game frame** (`src/ui/GameFrame.tsx`, `src/styles/game.css`): one layout for a world's game screen. The stage sits between a player bar above and below it, and a side panel holds the status, the facts of the game and the chronicle. The panel moves under the stage below 820 px. All three worlds use it. The Duel's chronicle is a plain record of the moves; the pieces' voices are speech bubbles during battle animations only. Orchard's mounds name their number, lattice place and footpath neighbours for screen readers, and the Lantern ledger shows its edition (`CLUE_VERSION`) so partners on different builds can compare.
  - **Lantern** (`src/lantern/`): a floor in the game frame (`LanternTable.tsx`), with the descent, tries as flames, hints and the bank in the side panel. Each room is a puzzle the app draws on the realm's answers (`src/lantern/clue.ts`): the seat that acts sees the room and describes it, and the other holds the keeper's ledger and works the answer out. In the code room the lantern's panes show one colour per letter (some dark on later floors), and the ledger lists tonight's possible signals and a few notes about the colours; exactly one signal fits. In the switch room the levers each carry a colour, and some an etching, and the ledger holds the keeper's instructions; exactly one order fits. The word and the order are the realm's v1 answers, so `PuzzleVersion()` and the realms are unchanged. Both browsers draw the same puzzle from the floor seed and the word, and the app says what each hint level means. `CLUE_VERSION` changes only with a new world, so partners on two builds never see halves that disagree. An open run's `GetClue` and its gnoweb page still show the v1 legend. A right code locks in gold and flares the lantern, and a cleared floor opens its door before the next floor. Both play only from a chain read, and reduced motion skips them. The rooms also cover hints, the bank, rekey and settle. A split floor is generated in the browser from the pair secret when the puzzle version matches; an open floor reads `GetClue`. Floor keys are X25519 and stay in IndexedDB. Moves in the two rooms and the vault can be signed by a session key limited to those three realms, registered with one Adena approval; the Lobby and guest rooms keep their popup.
  - **Orchard** (`src/orchard/`): the hillside drawn in depth from `Hillside`, the almanac, and the game frame's side panel with the pouch (each packet carries its rule), a preview that says what a planting grows and why, knock-on changes included, from the rules port (`explain.ts`), and Plant; on a phone that box docks to the bottom of the screen. Over the drawing, a React overlay (`SeasonEnd.tsx`) names the places still to come in this year's almanac (all of them on a finished hillside), and a tapped season pins its patch. On each read with a new planting it plays what changed: the season's weather over its own patch only, each tree's change floating up ("+3", "−2", "washed away"), and the basket counting to the new harvest. Reduced motion shows the new harvest at once. Also a session key limited to the hillside and the door (one Adena approval), or an Adena popup per `Plant` without one, the budget and `Settle`, and a season-by-season replay of a finished hillside.
  - **The Duel** (`src/duel/`): a flat board with our own Staunton pieces (`staunton.tsx`), drag and drop as well as click-to-move and the keyboard, player bars with the clock and captured material, a numbered move list that can step back through the game, a promotion picker on the square, and a game-over card with Rematch (a new invitation to the same partner). The block-time clock, draws, resignations and time claims are unchanged. The "Battle animations" switch (on by default, kept in the browser) chooses between a capture fight with its sounds and a quick slide with a chess-board sound. Moves are signed by a session key limited to the hall, registered with one Adena approval, with a popup fallback. The older Dawn and Dusk figures (`pieces.tsx`) only decorate the world page and the hub card.
- **Rules ports.** `src/lantern/generate.ts`, `src/orchard/rules.ts` and `src/duel/rules.ts` port the realm libraries. `src/lantern/clue.ts` is not a port: the realms never see it. Each is checked against fixtures the realm library writes. They only preview or check a move before it is signed; the chain decides.
- **Sound.** An original score and sound effects, synthesized by `frontend/sound-src/score.mjs` into `public/audio/score/` (Ogg Vorbis, and AAC for Safari).
  - **Music:** each world has its own looping layers, and the main page, How to play and My runs share the Relay Worlds theme, a trap song (`sound-src/theme.mjs`): its intro plays once a visit, then its hook and verse loop. `src/sound/states.ts` picks a state from the run's progress, the Duel's board or Orchard's hillside, and `src/sound/mix.ts` says which layers play in it. Changes land on the next bar.
  - **Effects:** stingers in each world's key play when a chain read shows the change (a miss, a solved code, a planting, a capture, a win, the partner's move). In the Duel, each beat of a capture has its own sound: the charge, the defender's strike, the attacker's answer and finishing blow in that piece's style, and the fall, where the taken piece cracks in two and its fragments scatter. Each hit inside a beat's file is placed on the frame where the animation shows it. `duel/fight.ts` plays each as its animation starts, and a skipped fight goes quiet. With battle animations off, a move, a capture and a castle each have a short felt-and-wood board sound. In Lantern the room has its own sounds (`sound-src/lantern-fx.mjs`), each placed on its animation's frames: a flint and the flame catching as the code locks, a brass lever's clunk under the hand, the levers slipping back on a wrong order, the tries' flame guttering on a miss, and the floor's heavy door. The run page plays them from chain reads (`runSounds` in `pages/run/RunMotion.tsx`), beside the music's own answer in the world's key. Touch sounds play under the player's own hand. The signing sheet plays a quill when a move is sent and a seal when it is recorded.
  - **Loading:** nothing loads before sound is on, and then only the current style's files. The turn bell still rings in a hidden tab, while the music rests.
  - The score only reflects what the chain shows. It decides nothing.
- **Guest rooms.** Native signing into a guest room requires its exact path in `VITE_REVIEWED_GUEST_PATHS`. Other listed rooms link to gnoweb.

## Realm pages on gnoweb

Every realm's `Render` is a page a player can use without the app. The pages use gnoweb's own blocks (buttons, alerts, tables, frames and icons) through `realms/lib/page`, which also escapes any text that comes from outside the package, such as a guest room's title.

- The directory lists the worlds, and each world's page lists its guest rooms with their publishers.
- A Lobby lists its latest runs, and `:<run>` shows the invitation with the accept form.
- A Run Hub shows `:<run>` with where the run is and the next step's form, `:<run>/floor/<n>` with one floor, and `:board/<tier>` with the boards.
- Each floor room's bare page is that game's rules and tiers, and `:<run>` is the room with its forms. Each floor room exports `Scene(runID, floor)`, the floor drawn in Markdown, which the hub shows too: Lantern's lights and legend once they are public, Orchard's hillside, pouches and almanac, and the Duel's board and moves.
- The record shows `:<run>`'s result, the boards, and the doors allowed to write. The door and the guest room show their state for `:<run>` and the form to act.

Buttons open the realm's prefilled `$help` form. A split Lantern run's moves need the floor key that only the player app holds, so those pages send the player there. `Replay` stays plain text, because the player app reads it.

## Source layout

| Path | Contents |
| --- | --- |
| `realms/lib/` | `run`, `puzzle`, `tier`, `progress`, `board`, `page`, `orchard`, `duel` |
| `realms/directory/` | Worlds, guest rooms, and campaign listings |
| `realms/lantern/` | The shared rooms, and Lantern itself: Lobby, record, Signal Room, Switch Room, door, Run Hub, Bonus Room |
| `realms/kinds/orchard/` | Orchard's hillside. `prepare-realms` copies it for a world whose kind is `orchard` |
| `realms/kinds/duel/` | The Duel's hall. `prepare-realms` copies it for a world whose kind is `duel` |
| `realms/worlds.conf` | The worlds the bundle builds, and each world's kind |
| `scripts/prepare-realms` | The release bundle, one set of rooms per world. It rewrites the local test publishers |
| `scripts/test-realms` | In-place tests, lint, generated Lantern, Orchard and Duel worlds, and the bundle drift check |
| `scripts/play-lantern`, `play-duel`, `play-orchard` | Signed plays of each world on a fresh local `gnodev`, through the player app's own code |
| `deploy/onyx/` | The generated bundle, uploaded to Onyx |
| `frontend/src/chain/` | Chain reads and their strict decoders |
| `frontend/src/wallet/`, `session/`, `keys/` | Adena signing and pending transactions, session keys for each world (`session/scope.ts` names the realms each world's key may call), Lantern's floor keys |
| `frontend/src/lantern/`, `orchard/`, `duel/` | Each world's game screen, rules port and words |
| `frontend/src/worlds/` | Each world's presentation module and the registry |
| `frontend/src/pages/`, `ui/` | Routes, and the shell's shared components |
| `frontend/src/sound/` | The score's player, its mix table, which music each page plays, and the generated manifest |
| `frontend/tests/` | The Vitest suites, in folders that mirror `src/` |
| `frontend/sound-src/` | The synthesizer that writes the score and effects (`score.mjs`, with the theme song in `theme.mjs`), and the audition sketches |
