# Relay Worlds architecture

Relay Worlds is a two-player escape room built from independently deployed Gno realms. A run is a descent of floors. Each floor is a code and then a switch order. The door records one result, and a guest room reads that result from a stable record.

The packages that will be deployed are the Lantern world under `realms/lantern/`, the shared libraries under `realms/lib/`, and the directory under `realms/directory/`. `scripts/prepare-realms` writes them into `deploy/onyx/`. Nothing in that bundle is uploaded. The earlier packages under `realms/lobby`, `realms/signal_room`, `realms/switch_room`, `realms/vault`, `realms/bonus_room`, and `realms/run_hub` stay in the tree. `scripts/verify-realms` still drives those earlier rooms. The React player app reads the Lantern deployment.

## Player flow

1. **Start a run.** Player A chooses Gentle, Standard, or Hard, and whether the clue is split. Hard keeps the clue split. Player A invites Player B. The Lobby stores the tier, the split, the create height, and Player A's public key on a split run. Player B accepts. That call stores Player B's key and the chain anchor, and the chain head starts there. An open run stores the public open key and takes no player key.
2. **Play a floor.** Odd floors give the code to Player A and the switches to Player B. Even floors swap the seats. A wrong word or switch order is stored as a miss and returned in the realm's sentence. A wrong floor key is refused and does not count. The switch order is created when the code is solved. Using the last try, or passing the floor's block budget, ends the run. The call that records the ending returns, so the record can commit. A later call refuses the run.
3. **Bank or continue.** Between floors, either seat can propose a bank. The other seat confirms. A code miss or a solved code cancels a proposal. A hint does not. Confirmation seals the run. The rooms then refuse another floor.
4. **Open the door.** Either seat opens the door after a confirmed bank or after the last floor. The door writes one result to the record: `banked`, `finished`, or, on the first member call after an ending, `failed`.
5. **Enter the guest room.** The reference Bonus Room reads the record. A seat of a finished or banked run can enter. `Epilogue` then returns the keeper's sentence.

A fresh run has its own floors and its own clues. The two wallets are partners. Both finish, both bank, or both fail.

## Realms

Shared libraries live at `gno.land/p/<publisher>/relay_worlds/{run,puzzle,tier,progress,board}/v1`. Realm packages live at `gno.land/r/<publisher>/relay_worlds/...`.

| Package | Owns | Reads |
| --- | --- | --- |
| `run`, `puzzle`, `tier`, `progress`, `board` | Floor roles, the puzzle generator, the tier table, the progress document, pair ranking | |
| Directory | Worlds, guest rooms, and campaign listings | |
| Lantern Lobby | Who is playing, the tier, the split, heights, keys, the chain head, versioned recovery requests, the stake hook | The libraries |
| Lantern record | One result per run, and a board per tier | The libraries |
| Lantern Signal Room | The floor's code, misses, hints, and the order created at the solve | Lobby, libraries |
| Lantern Switch Room | The switch order for the open floor | Signal Room, Lobby, libraries |
| Lantern door | The bank, the seal, and the one result | Lobby, Signal Room, record |
| Lantern Run Hub | Nothing of its own | Lobby, record, Signal Room, door |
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

This is the answer to audit A5. The earlier rooms stored no heights and reverted a wrong answer, so they had no duration and no attempt count. The Lantern Lobby stores the create and accept heights, the rooms store misses and hints, and the record stores the score.

## Progress

`Progress(runID)` is one JSON object. Its `format` field is `3`. The chain head stays on the Lobby's `Keys`. The snapshot carries the tier, the split, the floor, the stage, the seats, the tries left, the open room's hint level, the budget, the bank proposal, the banked count, the failure reason, each floor's revealed key, the rank, the seats’ public keys and the original anchor. `Recovery(runID)` exposes each seat’s versioned request separately. The player app verifies the delivered secret against the anchor before saving it. Guest discovery reads indexed directory pages independently of progress.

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
| `realms/lib/` | `run`, `puzzle`, `tier`, `progress`, `board` |
| `realms/directory/` | Worlds, guest rooms, and campaign listings |
| `realms/lantern/` | The world template, and Lantern itself: Lobby, record, Signal Room, Switch Room, door, Run Hub, Bonus Room |
| `realms/worlds.conf` | The worlds the bundle builds from the template |
| `realms/lobby` and the other earlier packages | The rooms `scripts/verify-realms` still drives |
| `scripts/prepare-realms` | The release bundle, one set of rooms per world. It rewrites the local test publishers |
| `scripts/test-realms` | In-place tests, lint, a generated second world, and the bundle drift check |
| `deploy/onyx/` | The generated bundle. Not uploaded |
| `frontend/` | The player app. It reads the directory and a format 3 run |
| `prototype/` | The design tool. It never imports `frontend/` or `realms/` |
