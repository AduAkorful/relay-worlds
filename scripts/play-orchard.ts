// Plays Orchard on a local gnodev that scripts/play-orchard has already started.
// Every call is signed by a gnokey key in the temp home, as one Adena popup per planting would be.
// Every planting is chosen and predicted with the player app's own rules port, and every read
// goes through the app's own decoders. This file holds no seeds.
import { spawnSync } from "node:child_process";

import type { AppConfig } from "../frontend/src/config.ts";
import { parseBoard } from "../frontend/src/chain/board.ts";
import { readHillside, readOrchardRow, type Hillside, type Tree } from "../frontend/src/chain/orchard.ts";
import { parseProgress } from "../frontend/src/chain/progress.ts";
import { parseResult } from "../frontend/src/chain/record.ts";
import { parseTiers } from "../frontend/src/chain/tiers.ts";
import { createdRunId, decodeTx } from "../frontend/src/chain/tx.ts";
import { parseSeatRows } from "../frontend/src/chain/seats.ts";
import { preview, yields, type Preview } from "../frontend/src/orchard/rules.ts";
import { harvestLine, orchardRowLine } from "../frontend/src/orchard/words.ts";
import { getStatus } from "../frontend/src/gno.ts";
import { parseNames } from "../frontend/src/chain/names.ts";
import { capFor, readGasPrice, readSessionAccount, sendWithSession, sessionState, SESSION_SECONDS } from "../frontend/src/session/chain.ts";
import { pubKeyBech32 } from "../frontend/src/session/codec.ts";
import { newSessionKey, type SessionKey } from "../frontend/src/session/key.ts";
import { orchardScope } from "../frontend/src/session/scope.ts";

const rpc = required("RPC");
const remote = required("REMOTE");
const gnokey = required("GNOKEY");
const keyHome = required("KEY_HOME");
const password = required("PASSWORD");
const playerA = required("PLAYER_A");
const playerB = required("PLAYER_B");
const publisher = required("PUBLISHER");
const bonusPublisher = required("BONUS_PUBLISHER");

const base = `gno.land/r/${publisher}/relay_worlds`;
const directory = `${base}/directory/v1`;
const lobby = `${base}/orchard/lobby/v1`;
const hillside = `${base}/orchard/hillside/v1`;
const vault = `${base}/orchard/vault/v1`;
const record = `${base}/orchard/record/v1`;
const hub = `${base}/orchard/hub/v1`;
const bonus = `gno.land/r/${bonusPublisher}/relay_worlds/orchard/bonus/v1`;

const config: AppConfig = { rpcUrl: rpc, chainId: "dev", gnowebUrl: process.env.GNOWEB ?? "http://127.0.0.1:8891", directoryPath: directory };
type Seat = "a" | "b";
const names: Record<Seat, string> = { a: "player-a", b: "player-b" };
const steps: { name: string; hash: string; gasUsed: number }[] = [];
const checks: string[] = [];

const worlds = await queryString(`${directory}.Worlds()`);
if (worlds.includes(`"id":"orchard"`)) throw new Error("This chain already lists an Orchard world. Start a fresh node.");
gk("test1", directory, "RegisterWorld", ["orchard", "Orchard", "live", lobby, record, hub]);
gk("test1", record, "AllowVault", [vault, lobby]);
gk("test1", bonus, "Register", []);

const tiers = parseTiers(await queryString(`${lobby}.Tiers()`));
const hardTier = tiers.find((row) => row.id === "hard");
pass(tiers.every((row) => row.orchard !== null) && hardTier?.budget === 160, "The Lobby's Tiers() decode with a hillside on every tier, and Hard's budget is 160 blocks.");

// 1. Invite and accept, read back from the CreateRun receipt as the app does.
const self = gk("player-a", lobby, "CreateRun", [playerA, "gentle", "false", "0", ""], { allowFail: true });
pass(!self.ok && self.out.includes("Invite a valid wallet different from your own."), "A self-invite is refused in the Lobby's words.");
const split = gk("player-a", lobby, "CreateRun", [playerB, "gentle", "true", "0", ""], { allowFail: true });
pass(!split.ok, "A split Orchard run is refused: every hillside is open.");
const gentle = await openRun("gentle");

// 2. Refusals before and during play.
const first = await readHillside(config, hillside, gentle);
pass(first.turn === 0 && first.seat === "a" && first.harvest === 0 && first.reports.length === 0, "A new hillside is empty, with Player A to plant.");
const outOfTurn = gk("player-b", hillside, "Plant", [gentle, "0", "0"], { allowFail: true });
pass(!outOfTurn.ok && outOfTurn.out.includes("Player A plants now."), "Player B planting first is refused in the hillside's words.");
const outsider = gk("test1", hillside, "Plant", [gentle, "0", "0"], { allowFail: true });
pass(!outsider.ok && outsider.out.includes("Only a member of this run can plant."), "A wallet outside the run cannot plant.");
const badPacket = gk("player-a", hillside, "Plant", [gentle, "9", "0"], { allowFail: true });
pass(!badPacket.ok && badPacket.out.includes("Choose a seed packet from your pouch."), "A packet outside the pouch is refused.");
const early = gk("player-a", hillside, "Settle", [gentle, ""], { allowFail: true });
pass(!early.ok && early.out.includes("This run has not ended."), "Settle before any deadline is refused.");
const doorEarly = gk("player-a", vault, "OpenVault", [gentle], { allowFail: true });
pass(!doorEarly.ok, "The door stays shut before the harvest.");

// 3. Sixteen plantings, each predicted by the port and checked against the next read.
const planted = await plantOnce(gentle);
const taken = gk(names[(await readHillside(config, hillside, gentle)).seat as Seat], hillside, "Plant", [gentle, "0", String(planted)], { allowFail: true });
pass(!taken.ok && taken.out.includes("That mound is already planted."), "Planting on a planted mound is refused.");
for (let i = 1; i < 16; i++) await plantOnce(gentle);
const done = await readHillside(config, hillside, gentle);
pass(done.turn === 16 && done.seat === "" && done.reports.length === 8 && done.harvestedAt > 0, "After sixteen plantings the harvest is in, with eight season reports.");
const row = await readOrchardRow(config, hillside, gentle);
pass(row.room === "finale" && orchardRowLine(row.hillside, row.room, "a") === `Harvest ${done.harvest}`, `My runs reads "Harvest ${done.harvest}".`);
const after = gk("player-b", hillside, "Plant", [gentle, "0", "0"], { allowFail: true });
pass(!after.ok && after.out.includes("The harvest is in."), "A planting after the harvest is refused.");

// 4. The door, the record's points and the board, then the guest room for both seats.
const enterEarly = gk("player-a", bonus, "Enter", [lobby, gentle], { allowFail: true });
pass(!enterEarly.ok, "The guest room waits for the door.");
gk("player-b", vault, "OpenVault", [gentle]);
const result = parseResult(await queryString(`${record}.Result("${lobby}", ${gentle})`));
pass(result.outcome === "finished" && result.points === done.harvest && result.ranked && result.rank === 1, `The record keeps the harvest as points: ${harvestLine(result)}`, JSON.stringify(result));
const board = parseBoard(await queryString(`${record}.LeaderboardMode("gentle", false, 0, 20)`));
pass(board.length === 1 && board[0]!.points === done.harvest && board[0]!.runId === gentle, "Gentle's board lists the pair with its harvest.");
for (const seat of ["a", "b"] as const) gk(names[seat], bonus, "Enter", [lobby, gentle]);
const epilogue = await queryString(`${bonus}.Epilogue("${lobby}", ${gentle})`);
pass(epilogue.includes("The press turns."), "The guest room's epilogue opens after entry.", epilogue);
const progress = parseProgress(await queryString(`${hub}.Progress(${gentle})`));
pass(progress.stage === "complete" || progress.stage === "guest", `The hub's stage after the door is ${progress.stage}.`);

// 5. A Hard hillside that runs out of blocks. A planting past the deadline ends the run, then Settle is a no-op.
const hard = await openRun("hard");
await plantOnce(hard);
const ticked = await tickPast(hard);
const late = gk("player-b", hillside, "Plant", [hard, "0", "1"], { allowFail: true });
pass(late.ok && late.out.includes(`"ended"`), "A planting after the budget commits the ending instead of a tree.", late.out.slice(-400));
const endedRow = await readOrchardRow(config, hillside, hard);
pass(endedRow.room === "ended" && endedRow.hillside.turn === 1, "The hillside's Stage is ended, with the one tree still on it.");
pass(orchardRowLine(endedRow.hillside, endedRow.room, "b").startsWith("Ended on the budget"), "My runs reads the ending, not a turn.");
gk("player-a", hillside, "Settle", [hard, ""]);
const plantEnded = gk("player-a", hillside, "Plant", [hard, "0", "2"], { allowFail: true });
pass(!plantEnded.ok && plantEnded.out.includes("This run has ended."), "Nothing more can be planted on an ended hillside.");
gk("player-a", vault, "OpenVault", [hard]);
const failed = parseResult(await queryString(`${record}.Result("${lobby}", ${hard})`));
pass(failed.outcome === "failed" && !failed.ranked, `The record keeps the ended run off the board: ${harvestLine(failed)}`, JSON.stringify(failed));
pass(parseBoard(await queryString(`${record}.LeaderboardMode("hard", false, 0, 20)`)).length === 0, "Hard's board is empty.");

// Open seats: a public seat is listed, and Player B takes it from the list.
const posted = gk("player-a", lobby, "PostSeat", ["gentle", "false", "0", "", ""]);
const seatId = posted.out.match(/\((\d+) int64\)/)?.[1] ?? "";
pass(parseSeatRows(await queryString(`${lobby}.OpenSeats(0, 50)`)).some((row) => row.id === seatId), "A public seat is listed in OpenSeats.", seatId);
const ownSeat = gk("player-a", lobby, "TakeSeat", [seatId, "", "", ""], { allowFail: true });
pass(!ownSeat.ok && ownSeat.out.includes("Player A cannot take seat B."), "Player A cannot take their own seat.");
gk("player-b", lobby, "TakeSeat", [seatId, "", "", ""]);
const seated = JSON.parse(await queryString(`${hub}.Progress(${seatId})`)) as { stage: string; seats: { b: string } };
pass(seated.stage === "orchard" && seated.seats.b === playerB, "Player B took the open seat and the hillside opened.", seated.stage);
pass(!parseSeatRows(await queryString(`${lobby}.OpenSeats(0, 50)`)).some((row) => row.id === seatId), "A taken seat leaves the list.");

// Session keys: one approval per wallet for the hillside and the door, with the app's scope,
// cap and signer. A whole Gentle hillside and the harvest book then go through with no wallet.
const scope = orchardScope({ hillside, vault });
const mains: Record<Seat, string> = { a: playerA, b: playerB };
const keys: Record<Seat, SessionKey> = { a: await registerKey("a"), b: await registerKey("b") };
const keyedRun = await openRun("gentle");
const lobbyTry = await sendWithSession(config, playerA, keys.a, lobby, "WithdrawRun", [keyedRun], scope.gas);
pass(!lobbyTry.ok && lobbyTry.message === "The session key is not allowed to do that.", "An Orchard session key cannot call the Lobby.");
const forged = await sendWithSession(config, playerB, keys.a, hillside, "Plant", [keyedRun, "0", "0"], scope.gas);
pass(!forged.ok && forged.message === "This session key is not registered for this wallet.", "One player's key cannot plant for the other.");
const keyedOutOfTurn = await sendWithSession(config, playerB, keys.b, hillside, "Plant", [keyedRun, "0", "0"], scope.gas);
pass(!keyedOutOfTurn.ok && keyedOutOfTurn.message.includes("Player A plants now."), "A keyed planting out of turn gets the hillside's own refusal.", keyedOutOfTurn.ok ? "" : keyedOutOfTurn.message);
for (let i = 0; i < 16; i++) await plantOnce(keyedRun, keys);
const keyedDone = await readHillside(config, hillside, keyedRun);
pass(keyedDone.turn === 16 && keyedDone.seat === "", "Sixteen plantings signed by session keys bring the harvest in.");
await keyed("a", vault, "OpenVault", [keyedRun]);
const keyedResult = parseResult(await queryString(`${record}.Result("${lobby}", ${keyedRun})`));
pass(keyedResult.outcome === "finished" && keyedResult.points === keyedDone.harvest, `The keyed run's harvest is in the book: ${harvestLine(keyedResult)}`);
const keyedGuest = await sendWithSession(config, playerA, keys.a, bonus, "Enter", [lobby, keyedRun], scope.gas);
pass(!keyedGuest.ok && keyedGuest.message === "The session key is not allowed to do that.", "An Orchard session key cannot enter a guest room.");
const keySpent = { a: await readSessionAccount(config, playerA, keys.a.address), b: await readSessionAccount(config, playerB, keys.b.address) };
pass(!!keySpent.a && keySpent.a.spendUsed > 0n && !!keySpent.b && keySpent.b.spendUsed > 0n, "Fees count against each key's cap.");

// Player names: both wallets were named on their first run, distinctly, and the Lobby's page shows them.
const named = parseNames(await queryString(`gno.land/r/${publisher}/relay_worlds/names/v1.NamesOf("${playerA},${playerB}")`));
const nameA = named.get(playerA) ?? "", nameB = named.get(playerB) ?? "";
pass(!!nameA && !!nameB && nameA !== nameB, `Both players have distinct names: ${nameA} and ${nameB}.`);
const lobbyPage = await queryString(`${lobby}.Render("${gentle}")`);
pass(lobbyPage.includes(`[${nameA}](/u/${playerA})`) && lobbyPage.includes(`[${nameB}](/u/${playerB})`), "The Lobby's run page shows both names.");

process.stdout.write(`${JSON.stringify({ chainId: "dev", rpc, publisher, playerA, playerB, runs: { gentle: { id: gentle, harvest: done.harvest, reports: done.reports }, hard: { id: hard, blocksTicked: ticked }, keyed: { id: keyedRun, harvest: keyedDone.harvest, allowPaths: scope.paths, gasPerMove: scope.gas, spent: { a: String(keySpent.a?.spendUsed ?? 0n), b: String(keySpent.b?.spendUsed ?? 0n) } } }, checks, steps }, null, 2)}\n`);

/** Registers a key for the seat's wallet with the scope, cap and expiry the app asks Adena for. */
async function registerKey(seat: Seat): Promise<SessionKey> {
  const key = newSessionKey();
  const price = await readGasPrice(config);
  const status = await getStatus(rpc);
  const expires = Math.floor(Date.parse(status.time) / 1000) + SESSION_SECONDS;
  const result = spawnSync(gnokey, ["maketx", "session", "create",
    "-home", keyHome, "-insecure-password-stdin", "-remote", remote, "-chainid", "dev", "-broadcast",
    "-gas-wanted", "10000000", "-gas-fee", "1000000ugnot",
    "-pubkey", pubKeyBech32(key.pub), "-expires-at", String(expires),
    ...scope.paths.flatMap((path) => ["-allow-paths", `vm/exec:${path}`]),
    "-spend-limit", capFor(price), "-spend-period", "86400",
    names[seat]], { input: `${password}\n`, encoding: "utf8" });
  const out = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.status !== 0 || !out.includes("OK!")) throw new Error(`${names[seat]} could not register a session key.\n${out.slice(-1200)}`);
  const state = await sessionState(config, mains[seat], key, scope);
  pass(state.state === "ready", `${names[seat]}'s session key is ready for the hillside and the door.`, state.state);
  return key;
}

async function keyed(seat: Seat, pkg: string, func: string, args: string[]) {
  const sent = await sendWithSession(config, mains[seat], keys[seat], pkg, func, args, scope.gas);
  if (!sent.ok) throw new Error(`${names[seat]} ${func} with the session key was refused: ${sent.message}`);
  process.stderr.write(`ok ${names[seat]} ${func} ${args.join(" ")} (session key, height ${sent.height})\n`);
}

async function openRun(tier: string): Promise<string> {
  const created = gk("player-a", lobby, "CreateRun", [playerB, tier, "false", "0", ""]);
  const id = created.out.match(/\((\d+) int64\)/)?.[1] ?? "";
  if (!id) throw new Error(`CreateRun did not return an id.\n${created.out.slice(-800)}`);
  const receipt = await fetch(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: "receipt", method: "tx", params: { hash: created.hash } }),
  });
  const decoded = decodeTx(await receipt.json());
  pass(decoded.state === "confirmed" && createdRunId(decoded.events, lobby, playerA, playerB) === id, `The CreateRun receipt names run ${id} (${tier}).`);
  gk("player-b", lobby, "AcceptRun", [id, "", ""]);
  const progress = parseProgress(await queryString(`${hub}.Progress(${id})`));
  pass(progress.stage === "orchard", `Run ${id} opens on the hillside.`, progress.stage);
  return id;
}

/**
 * The seat to plant picks the packet and mound the port says leaves the most harvest after this
 * season's weather, signs it, and checks the read against the port. Returns the mound.
 */
async function plantOnce(id: string, withKeys?: Record<Seat, SessionKey>): Promise<number> {
  const before = await readHillside(config, hillside, id);
  const seat = before.seat;
  if (seat !== "a" && seat !== "b") throw new Error(`Run ${id} has no seat to plant.`);
  let best: { packet: number; mound: number; tree: Tree; look: Preview; score: number } | null = null;
  before.hands[seat].forEach((tree, packet) => before.mounds.forEach((m, mound) => {
    if (m.tree !== "") return;
    const look = preview(before, tree, mound);
    const score = look.weather ? look.weather.harvest : look.planted;
    if (!best || score > best.score) best = { packet, mound, tree, look, score };
  }));
  const pick = best as { packet: number; mound: number; tree: Tree; look: Preview; score: number } | null;
  if (!pick) throw new Error(`Run ${id}: no free mound.`);
  let gain = pick.look.planted - pick.look.before;
  if (withKeys) await keyed(seat, hillside, "Plant", [id, String(pick.packet), String(pick.mound)]);
  else {
    const sent = gk(names[seat], hillside, "Plant", [id, String(pick.packet), String(pick.mound)]);
    gain = Number(sent.out.match(/\("(?:planted|harvested)" string\)\s*\((-?\d+) int\)/)?.[1] ?? NaN);
  }
  const next = await readHillside(config, hillside, id);
  same(next.turn, before.turn + 1, `run ${id} turn`);
  same(next.mounds[pick.mound]!.tree, pick.tree, `run ${id} mound ${pick.mound}`);
  same(gain, pick.look.planted - pick.look.before, `run ${id} gain`);
  same(next.harvest, pick.score, `run ${id} harvest after turn ${next.turn}`);
  if (pick.look.weather) same(next.reports.at(-1), pick.look.weather.report, `run ${id} season ${next.reports.length} report`);
  else same(next.reports.length, before.reports.length, `run ${id} report count`);
  // Every mound's yield on the chain is the port's yield for the new hillside.
  const port = yields(next.mounds).map((v) => Math.max(0, v));
  same(next.mounds.map((m) => m.grown).join(","), port.join(","), `run ${id} yields after turn ${next.turn}`);
  // The new packet came from the bag, and the pouch keeps three while the bag lasts.
  if (before.bag > 0) same(next.hands[seat].length, before.hands[seat].length, `run ${id} pouch size`);
  const line = `${names[seat]} plants ${pick.tree === "apple" ? "an" : "a"} ${pick.tree} on mound ${pick.mound}: harvest ${pick.look.before} → ${next.harvest}${pick.look.weather ? `. ${pick.look.weather.report}` : ""}`;
  checks.push(line);
  process.stderr.write(`check ${line}\n`);
  return pick.mound;
}

/** Makes blocks until the run's budget has passed, as two players taking their time would on Onyx. */
async function tickPast(id: string): Promise<number> {
  let ticks = 0;
  for (; ticks < 400; ticks++) {
    if ((await queryRaw(`${hillside}.BudgetExpired(${id}, 1)`)).includes("true")) return ticks;
    run("test1", ["maketx", "send", "-home", keyHome, "-insecure-password-stdin", "-remote", remote, "-chainid", "dev", "-broadcast",
      "-gas-wanted", "2000000", "-gas-fee", "1000000ugnot", "-send", "1ugnot", "-to", publisher, "test1"], "tick", { quiet: true });
  }
  throw new Error(`Run ${id}'s budget never passed.`);
}

function same(got: unknown, want: unknown, what: string) {
  if (got !== want) throw new Error(`${what}: the chain shows ${JSON.stringify(got)}, the port expected ${JSON.stringify(want)}.`);
}

function gk(account: string, pkg: string, func: string, args: string[], opts?: { allowFail?: boolean }) {
  const result = run(account, [
    "maketx", "call",
    "-home", keyHome, "-insecure-password-stdin", "-remote", remote, "-chainid", "dev", "-broadcast",
    "-gas-wanted", "80000000", "-gas-fee", "2000000ugnot",
    ...(opts?.allowFail ? ["-simulate", "skip"] : []),
    "-pkgpath", pkg, "-func", func,
    ...args.flatMap((arg) => ["-args", arg]),
    account,
  ], `${func} ${args.join(" ")}`.trim());
  if (!result.ok && !opts?.allowFail) throw new Error(`${account} ${func} failed\n${result.out.slice(-1800)}`);
  return result;
}

function run(account: string, args: string[], label: string, opts?: { quiet?: boolean }) {
  const result = spawnSync(gnokey, args, { input: `${password}\n`, encoding: "utf8" });
  const out = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  const hash = out.match(/TX HASH:[ \t]*([A-Za-z0-9+/]{40,}={0,2})/)?.[1] ?? "";
  const ok = result.status === 0 && out.includes("OK!");
  if (!opts?.quiet) {
    steps.push({ name: `${account} ${label}`, hash, gasUsed: Number(out.match(/GAS USED:[ \t]*(\d+)/)?.[1] ?? 0) });
    process.stderr.write(`${ok ? "ok" : "refused"} ${account} ${label}${hash ? ` ${hash}` : ""}\n`);
  }
  return { ok, out, hash };
}

async function queryRaw(expr: string): Promise<string> {
  const response = await fetch(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: "play", method: "abci_query", params: { path: "vm/qeval", data: Buffer.from(expr).toString("base64"), prove: false } }),
  });
  const body = await response.json() as { result?: { response?: { ResponseBase?: { Error?: unknown; Log?: string; Data?: string } } } };
  const query = body.result?.response?.ResponseBase;
  if (!query || query.Error) throw new Error(query?.Log || `Query failed: ${expr}`);
  return Buffer.from(query.Data ?? "", "base64").toString("utf8");
}

async function queryString(expr: string): Promise<string> {
  const response = await fetch(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: "play", method: "abci_query", params: { path: "vm/qeval_json", data: Buffer.from(expr).toString("base64"), prove: false } }),
  });
  const body = await response.json() as { result?: { response?: { ResponseBase?: { Error?: unknown; Log?: string; Data?: string } } } };
  const query = body.result?.response?.ResponseBase;
  if (!query || query.Error) throw new Error(query?.Log || `Query failed: ${expr}`);
  const decoded = JSON.parse(Buffer.from(query.Data ?? "", "base64").toString("utf8")) as { results?: { V?: { value?: string } }[] };
  const value = decoded.results?.[0]?.V?.value;
  if (typeof value !== "string") throw new Error(`Query did not return a string: ${expr}`);
  return value;
}

function pass(value: unknown, message: string, detail = "") {
  if (!value) throw new Error(`${message}${detail ? ` (${detail})` : ""}`);
  checks.push(message);
  process.stderr.write(`check ${message}\n`);
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}.`);
  return value;
}
