# Relay Worlds architecture

Relay Worlds is a two-player escape room built from independently deployed Gno realms. A run is a descent of floors. Lantern's floor is a code and then a switch order. Orchard is one open floor: a hillside both players plant over eight seasons. The Duel is one game of chess, the two seats against each other, with a move clock. The door records one result, and a guest room reads that result from a stable record.

The packages that will be deployed are the worlds in `realms/worlds.conf`, the shared libraries under `realms/lib/`, and the directory under `realms/directory/`. `scripts/prepare-realms` writes them into `deploy/onyx/`. Nothing in that bundle is uploaded. The earlier packages under `realms/lobby`, `realms/signal_room`, `realms/switch_room`, `realms/vault`, `realms/bonus_room`, and `realms/run_hub` stay in the tree. `scripts/verify-realms` still drives those earlier rooms. The React player app reads the Lantern deployment. It does not play Orchard or the Duel.

## Player flow

1. **Start a run.** Player A chooses Gentle, Standard, or Hard, and whether the clue is split. Hard keeps the clue split. Player A invites Player B. The Lobby stores the tier, the split, the create height, and Player A's public key on a split run. Player B accepts. That call stores Player B's key and the chain anchor, and the chain head starts there. An open run stores the public open key and takes no player key.
2. **Play a floor.** Odd floors give the code to Player A and the switches to Player B. Even floors swap the seats. A wrong word or switch order is stored as a miss and returned in the realm's sentence. A wrong floor key is refused and does not count. The switch order is created when the code is solved. Using the last try, or passing the floor's block budget, ends the run. The call that records the ending returns, so the record can commit. A later call refuses the run.
3. **Bank or continue.** Between floors, either seat can propose a bank. The other seat confirms. A code miss or a solved code cancels a proposal. A hint does not. Confirmation seals the run. The rooms then refuse another floor.
4. **Open the door.** Either seat opens the door after a confirmed bank or after the last floor. The door writes one result to the record: `banked`, `finished`, or, on the first member call after an ending, `failed`.
5. **Enter the guest room.** The reference Bonus Room reads the record. A seat of a finished or banked run can enter. `Epilogue` then returns the keeper's sentence.

A fresh run has its own floors and its own clues. The two wallets are partners. Both finish, both bank, or both fail.

Orchard uses the same shared rooms. Its floor room is the hillside. Every run is open, because nothing is hidden: the Lobby and the record are marked `// world:open`. A run is one floor. Each season both players `Plant` one packet from their own pouch on an empty mound, then the season's weather strikes. Frost halves cherries without a pine beside them, a flood washes away hives by running water, and a drought dries a stretch of the stream. `Hillside(runID)` is the whole run as JSON: the mounds and their footpaths, the stream, both pouches, the almanac, and each season's report. The door sends the harvest to the record as points.

The Duel uses the same shared rooms. Its floor room is the hall, and its Lobby and record are marked `// world:open` and `// world:versus`. Player A plays white. `Move(runID, from, to, promo)` plays one legal move, and the hall works out check, mate, stalemate, too little material, the same position three times, and fifty moves without a capture or pawn move. Each move must land within the tier's move time plus a grace, measured in block time from the last move, or from the acceptance for the first: Gentle 60 + 20 seconds, Standard 60 + 10, Hard 30 + 10. After that the move is refused and the waiting seat may `ClaimTime`. Either seat may `Resign`, `OfferDraw` or `AcceptDraw`. A duel never fails, so `Ended` is never true and there is no bank or block budget. `Board(runID)` is the whole game as JSON: the position, each move with the piece it took, the clock, any draw offer, and the result.

Every floor room exports `Floors`, `Budget`, `Points` and `Winner`. The door, the hub and the record use them instead of the shared tier table, so a kind can have its own floor count and budget. The record stores each run's floor count and points, and ranks by floors, then points, then score blocks.

## Realms

Shared libraries live at `gno.land/p/<publisher>/relay_worlds/{run,puzzle,tier,progress,board,orchard,duel}/v1`. Realm packages live at `gno.land/r/<publisher>/relay_worlds/...`.

| Package | Owns | Reads |
| --- | --- | --- |
| `run`, `puzzle`, `tier`, `progress`, `board`, `orchard`, `duel` | Floor roles, the puzzle generator, the tier table, the progress document, pair ranking, the Orchard hillside and rules, the Duel's chess rules and clock | |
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

Each tier and clue mode has its own casual board. A wallet pair’s personal best qualifies in either seat order. More floors come first, then fewer score blocks, then the earlier result. A bank can qualify and a later finish can replace it. The public board shows its top 100. Every result stays readable.

Each allowed Vault is bound to one Lobby when the operator calls `AllowVault(vault, lobby)`, and a result is stored under that Lobby and its run ID. A replacement Lobby restarts run numbering without colliding with the earlier one, and a Vault cannot write another Lobby's runs. Run reads name the Lobby: `Result(lobby, runID)`, `RankOf`, `HasWon`, `IsMember`, and `WonAt`. `LeaderboardMode(tier, split, offset, limit)` and `PairBest(a, b, tier, split)` span every Lobby, and each row carries its `lobby`. `HasWon` is a finish or a bank. `IsMember` is false until a result exists.

A versus world's record is different. A result is always `finished` and names `winner` (`a`, `b`, or empty for a draw) and `how` (`mate`, `time`, `resign`, `agreed`, `stalemate`, `material`, `repetition`, `fifty`). There is no pair board. `Standings(tier, offset, limit)` is a table of players: a win is 2 points, a draw 1, then fewer losses. `StandingOf(player, tier)` is one row. `HasWon` is true once the game is recorded, so both seats may enter a guest room.

This is the answer to audit A5. The earlier rooms stored no heights and reverted a wrong answer, so they had no duration and no attempt count. The Lantern Lobby stores the create and accept heights, the rooms store misses and hints, and the record stores the score.

## Progress

`Progress(runID)` is one JSON object. Its `format` field is `3`. Each floor may also carry a `detail` object. Lantern's detail is the switch order. The chain head stays on the Lobby's `Keys`. The snapshot carries the tier, the split, the floor, the stage, the seats, the tries left, the open room's hint level, the budget, the bank proposal, the banked count, the failure reason, each floor's revealed key, the rank, the seats’ public keys and the original anchor. An Orchard run's open stage is `orchard`. Orchard's detail is the `Hillside` read. A Duel run's open stage is `duel`, and its detail is the `Board` read. `Recovery(runID)` exposes each seat’s versioned request separately. The player app verifies the delivered secret against the anchor before saving it. Guest discovery reads indexed directory pages independently of progress. The player app accepts format 3 and ignores `detail`.

`Render` serves the run, `<run>/floor/<n>`, and `board/<tier>`. A split floor that is not solved stays sealed. An open floor that is not solved shows the clue. After a bank, an unsolved floor says the floors are clear.

## A guest room

```go
record.HasWon(lobby, runID)
record.IsMember(lobby, runID, cur.Previous().Address())
```

The reference room is `realms/lantern/bonus`. It deploys under its own publisher and calls `Register`, which lists that package in the directory. `Enter(lobby, runID)` takes the Lobby that numbered the run. `Epilogue(lobby, runID)` is empty until a seat has entered, and then it is the keeper's sentence. The score and the rank stay on the record. The earlier example in `realms/bonus_room` imports the earlier Vault.

## Player app

`frontend/` is the player app in `plans/20-real-frontend.md`. It reads the directory, then a format 3 progress document, and draws the hub, the Lantern world page, a run page, My runs, and how to play. The hub lists the connected wallet's first runs. `/runs` reads paginated `RunsOf` and `IncomingOf` for each available world. The invited wallet can dismiss a pending invitation. The world page board reads `LeaderboardMode` for each tier the Lobby returns. A finished run can share its link, and the top bar can turn sound on. The connected seat is marked on the rail. A chain read plays the arrival or the handoff, and a missing run offers the rejoin field. A spectator sees a sealed card on an unsolved split floor. A member plays the floor: the code, the switches, a hint, the landing and the bank, the vault, a guest room, a rekey, and a settle. An open run reads `GetClue`. A split run generates the floor locally when the puzzle version matches and this browser holds the pair secret. The floor replay shows the hub's own sentence. After a win the page reads `Result` independently of guest discovery and epilogues. Native guest signing requires an exact path in the deployment’s reviewed list. It holds no canonical game state and no fallback network. A node whose chain ID is not the configured one is refused. Adena signs create, accept, and each floor move. The client resolves an invitation from the confirmed Lobby event. The floor form carries public fields, and the signer enters answers and keys on gnoweb. The tier table is the Lobby's `Tiers()` read. The Signal Room, Switch Room, and door are the packages beside a lobby path ending in `/lobby/v1`. A floor's private key stays in the browser. The positional `GetProgress` decoder remains in the client for the earlier rooms' tests.

## Source layout

| Path | Contents |
| --- | --- |
| `realms/lib/` | `run`, `puzzle`, `tier`, `progress`, `board`, `orchard`, `duel` |
| `realms/directory/` | Worlds, guest rooms, and campaign listings |
| `realms/lantern/` | The shared rooms, and Lantern itself: Lobby, record, Signal Room, Switch Room, door, Run Hub, Bonus Room |
| `realms/kinds/orchard/` | Orchard's hillside. `prepare-realms` copies it for a world whose kind is `orchard` |
| `realms/kinds/duel/` | The Duel's hall. `prepare-realms` copies it for a world whose kind is `duel` |
| `realms/worlds.conf` | The worlds the bundle builds, and each world's kind |
| `realms/lobby` and the other earlier packages | The rooms `scripts/verify-realms` still drives |
| `scripts/prepare-realms` | The release bundle, one set of rooms per world. It rewrites the local test publishers |
| `scripts/test-realms` | In-place tests, lint, a generated second world, and the bundle drift check |
| `deploy/onyx/` | The generated bundle. Not uploaded |
| `frontend/` | The player app. It reads the directory and a format 3 run |
| `prototype/` | The design tool. It never imports `frontend/` or `realms/` |
