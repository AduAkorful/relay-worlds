# Deploying Relay Worlds

This guide covers the release bundle and adding a world. Nothing in it is uploaded. The Onyx handoff is [plans/04-onyx-release.md](../plans/04-onyx-release.md). For unit tests, see [testing.md](testing.md).

## Prepare the bundle

`scripts/prepare-realms` copies the libraries and the directory into a new directory, then writes each world in [`realms/worlds.conf`](../realms/worlds.conf) from the `realms/lantern` template: its rooms and, when the world has one, its reference guest room. It rewrites the local test publishers to the two addresses you pass. The Bonus Room publisher must be a different address. No wallet credentials enter the source.

```bash
scripts/prepare-realms <publisher> <new-output-directory> <bonus-publisher>
```

The committed bundle is [`deploy/onyx/`](../deploy/onyx). `scripts/test-realms` regenerates it in a temporary directory and fails if the committed files differ. It also lints that copy.

Deploy libraries before the realms that import them, then the directory, the Lobby, the record, the Signal Room, the Switch Room, the door, the Run Hub, and the Bonus Room. The paths and the order are in the Onyx handoff.

The earlier Lobby v1 and Signal Room v1 uploads are unused. Do not upload them again.

## Adding a world

Every world on the current puzzle (a coloured code, then a switch order) is built from the same template, `realms/lantern`. A world is one line in `realms/worlds.conf`:

```text
id|name|salt|guest room title|guest room epilogue
```

`prepare-realms` copies the template to `relay_worlds/<id>/` and fills in the values the sources mark with `// world:id`, `// world:name`, `// world:salt`, `// world:guest_title` and `// world:epilogue`. Leave the title and epilogue empty for a world with no reference guest room. The salt must be unique and must not change once the world is deployed, because it seeds every floor. The app reads it from the world's Signal Room, so it is never copied into the app.

`scripts/test-realms` generates a made-up second world from the template, runs every room's tests against it, and fails if any Lantern value is left without a marker. When you change the template, keep world-specific text behind a marked constant.

To ship a world:

1. Add its line to `realms/worlds.conf`, regenerate the bundle, and run `scripts/test-realms`.
2. Add a presentation module in `frontend/src/worlds/` (rooms and headings, epigraphs, baton, mark, hero art, clue art and finale) and list it in `registry.ts`. Add its Night and Day palettes to the token generator. A world without clue art gets plain colour swatches.
3. Deploy its packages, allow its door in its record with `AllowVault`, and register it in the directory with `RegisterWorld`. A world in the directory without a presentation module is shown as coming soon.

A new kind of room, such as a different puzzle, is not a template change. It needs its own rooms, generator, progress fields and app screens.

## Local publishers

Realm sources keep `g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5`, which is gnodev's default test1 account, so `gno test` runs in place. The Bonus Room source keeps `g1vfhkuatn94c82cnvd9eksetjta047h6l4aup75`. A local chain uses those paths. The Onyx bundle does not.

## Signed suite for the earlier rooms

`scripts/verify-realms` still drives the earlier Lobby, Signal Room, Switch Room, Vault, Bonus Room, and Run Hub. It is not the Lantern suite. The historical helper `scripts/prepare-bonus` prepares only `realms/bonus_room`.

## A guest room

The Lantern reference room is `realms/lantern/bonus`. It reads the record, not the door:

```go
record.HasWon(lobby, runID)
record.IsMember(lobby, runID, cur.Previous().Address())
```

`lobby` is the world's Lobby path from `Worlds()`. It registers itself with the directory. The record does not list guest rooms, and a new room does not require a new door.

## Player app

The app reads `VITE_RPC_URL`, `VITE_CHAIN_ID`, `VITE_GNOWEB_URL`, and `VITE_DIRECTORY_PATH`. There are no defaults. `VITE_TX_URL_TEMPLATE` is optional and must be an absolute http(s) URL containing `{hash}`. World paths come from `Worlds()`. Use a new world slug for a replacement deployment. Retirement hides creation in the app and leaves direct realm calls available. Guest discovery uses `GuestRoomsPage(world, offset, limit)`. Copy `frontend/.env.example`, or `frontend/.env.onyx.example` once this bundle is active on Onyx. The directory path in that example is `gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/directory/v1`.

Status is the JSON-RPC method `status`. Reads are `abci_query` with path `vm/qeval_json`.

## Local and Onyx acceptance

1. Run the pinned realm suite, the frontend tests and production build, and `scripts/play-lantern` on a fresh local node.
2. The operator verifies control of both publisher keys, uploads the generated bundle, allows the Lantern Vault in the record, and registers Lantern and its reference guest in the directory.
3. Set `VITE_REVIEWED_GUEST_PATHS` to the exact guest realm paths approved for native signing. Leave it empty until review. Other directory listings link to gnoweb with third-party provenance.
4. Do the Plan 20 R8 walkthrough with two funded Onyx wallets in Adena. Create and copy the exact invitation, accept from the invited wallet, clear the split floors, open the vault, check the mode-specific board and proof links, then enter the independently published guest.
5. Record the Onyx run and validate setup and handoffs with the pilot cohort before broader promotion.
