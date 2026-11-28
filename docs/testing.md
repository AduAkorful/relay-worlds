# Testing Relay Worlds

There are three layers of checks. CI runs the first two on every push and pull request.

## Realm unit tests

`scripts/test-realms` runs `gno test` and `gno lint` on the libraries, the directory, and the Lantern realms in place. It then regenerates the Onyx bundle, fails if `deploy/onyx/` differs, and lints that bundle.

```bash
GNO=/path/to/gno GNOROOT=/path/to/gno-v1.8.0-rc.1-checkout scripts/test-realms
```

`GNO` must be the pinned **v1.8.0-rc.1** binary, and `GNOROOT` must be the matching source checkout, which supplies the standard library. The script covers:

- **Libraries** in `realms/lib`: floor roles, the tier table, the progress JSON, pair ranking, and the puzzle generator. `realms/lib/puzzle/fixtures.json` is also checked against the TypeScript port in `realms/lib/puzzle/port`.
- **Directory** in `realms/directory`: operator-only worlds and campaigns, a guest room recorded under its own package path, and hiding that drops the listing only. Each JSON entry carries `kind` (`world`, `guest`, or `campaign`).
- **Lantern Lobby** in `realms/lantern/lobby`: tier and split, create and accept heights, public keys, the anchor and chain head, versioned requests for both seats, and the stake hook. A non-zero stake is refused until a purse is named, and the purse marks a run funded. The package moves no coins.
- **Lantern record** in `realms/lantern/record`: an operator allowlist of Vault paths, a full `Result`, and a per-tier board. A pair can replace its best by tier and clue mode. The board sorts by floors kept, score, and result order, and serves the top 100.
- **Lantern Signal Room** in `realms/lantern/signal`: the floor's code, the chain-link check, a returned miss, attempt and budget endings, hints, and `GetClue` for open runs. The switch order is stored only when the code is solved. A word from another run is a miss, a skipped floor is refused, and any wallet can record a budget that has already passed.
- **Lantern Switch Room** in `realms/lantern/switch_room`: the order created by the Signal Room, a returned miss, and sequence hints. The directory is `switch_room` because the package name has to match it, and `switch` is a Gno keyword.
- **Lantern door** in `realms/lantern/vault`: a two-seat bank between floors, cancellation when the next floor's code is missed or solved, the final open, and one result written to the record. A failed run is written on the first member call and that call returns, so the write commits. A confirmed bank seals the rooms.
- **Lantern Run Hub** in `realms/lantern/hub`: one format 3 progress read, a sealed or revealed floor replay, and a page for each tier's board. Core progress stays independent of the guest directory.
- **Lantern Bonus Room** in `realms/lantern/bonus`: a separate publisher reads the record, registers itself in the directory, and returns the epilogue after a seat enters a win. A failed or unrecorded run is refused.

The library packages, the directory, the Lantern Lobby, the Lantern record, the Lantern rooms, the Lantern door, and the Lantern Run Hub use the local test publisher `g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5` in their module paths. The Bonus Room uses `g1vfhkuatn94c82cnvd9eksetjta047h6l4aup75`. `scripts/prepare-realms` rewrites both when it writes `deploy/onyx/`. The operator has not confirmed the key that will publish the Bonus Room. `realms/gnowork.toml` is the workspace that links the sources.

A separate pass, recorded in `plans/19-build-plan.md` §8 step 11, removed one rule at a time. Each removal failed that package's tests, and each change was restored. The rules were the floor role, the attempt ending, the per-run seed, the chain link, the bank agreement, the record's door allowlist, the purse path, the first-win ranking, and the hint penalty.

## Earlier packages

These suites live next to the earlier rooms and are not part of `scripts/test-realms`:

- **Lobby:** invitations, self and invalid invites, acceptance by the invited wallet only, idempotent acceptance, and the Recent runs list.
- **Signal Room:** namespace-owner publishing, puzzle validation, one-time publication, Player A-only solves, wrong answers, normalized answers, a hidden switch order until the solve, and run isolation.
- **Switch Room:** Player B only, the Signal Room completing for the same run first, wrong orders, normalized orders, and run isolation.
- **Vault:** unknown, pending, and incomplete runs, outsiders, either member opening, one win record, and the `HasWon` and `IsMember` reads.
- **Bonus Room:** separate namespace, members of winning runs only, and per-run unlocks.
- **Run Hub:** every `GetProgress` stage, unknown runs, run isolation, and next-action links.

Every realm also rejects writes that arrive through another realm instead of a direct wallet call.

Tests that set a caller must call `testing.SetRealm` in the same frame as the one crossing call it applies to. That is why each test file uses small helpers such as `newRun` and `solve`.

Template tests (`*_test.gno.in`) use the markers `@PUBLISHER@`, `@BONUS_PUBLISHER@`, and `@LOBBY_PATH@` through `@HUB_PATH@`. They never ship in prepared packages.

## Player app tests

```bash
cd frontend
npm ci
npm test
npm run build
```

Vitest covers configuration validation, run ID parsing, Run Hub result decoding, RPC error handling, transaction link encoding, and color swatches.

## Signed end-to-end suite

`scripts/verify-realms` signs real transactions against a local `gnodev` node or Onyx with four test wallets. It checks the earlier rooms: accepted and rejected calls, on-chain state, and the served gnoweb pages. It does not drive the Lantern bundle. See [deploy.md](deploy.md).

`scripts/play-lantern` starts a fresh local node and plays the Lantern bundle: ranked Gentle finishes on separate Split and Open boards, a ranked standard bank, a failed standard run, and a self-invite refusal. The player keys are generated for that run and are not committed. The 2026-11-27 record is `plans/21-frontend-verification.md`.

Set `PILOT_PAIRS=5` to add four disposable pairs to the normal signed play. The JSON report includes per-transaction gas usage and the largest decoded response in bytes for each query method. This measures a small local workload. Onyx wallet gas estimation and public traffic are checked separately.
