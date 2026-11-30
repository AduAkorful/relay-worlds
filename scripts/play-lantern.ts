// Plays the Lantern release on a local gnodev the shell script has already started.
// Player keys live in the temp gnokey home. This file does not contain seeds.
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, diffieHellman } from "node:crypto";

import { createdRunId, decodeTx } from "../frontend/src/chain/tx.ts";
import { makeSeatCode, parseSeatRow, parseSeatRows, seatHash } from "../frontend/src/chain/seats.ts";
import { floorAnchor, floorKey, hexOf } from "../frontend/src/keys/anchor.ts";
import { floorSeed, generateCode, generateOrder, openKey } from "../frontend/src/lantern/generate.ts";
import type { AppConfig } from "../frontend/src/config.ts";
import { getStatus } from "../frontend/src/gno.ts";
import { capFor, LIGHT_MOVE_GAS, readGasPrice, readSessionAccount, sendWithSession, sessionState, SESSION_SECONDS } from "../frontend/src/session/chain.ts";
import { pubKeyBech32 } from "../frontend/src/session/codec.ts";
import { newSessionKey, type SessionKey } from "../frontend/src/session/key.ts";
import { lanternScope } from "../frontend/src/session/scope.ts";
import { parseNames } from "../frontend/src/chain/names.ts";

const rpc = required("RPC");
const remote = required("REMOTE");
const gnokey = required("GNOKEY");
const keyHome = required("KEY_HOME");
const password = required("PASSWORD");
const playerA = required("PLAYER_A");
const playerB = required("PLAYER_B");
const publisher = required("PUBLISHER");

const base = `gno.land/r/${publisher}/relay_worlds`;
const bonus = "gno.land/r/g1vfhkuatn94c82cnvd9eksetjta047h6l4aup75/relay_worlds/lantern/bonus/v1";
const lobby = `${base}/lantern/lobby/v1`;
const signal = `${base}/lantern/signal/v1`;
const switches = `${base}/lantern/switch_room/v1`;
const vault = `${base}/lantern/vault/v1`;
const record = `${base}/lantern/record/v1`;
const hub = `${base}/lantern/hub/v1`;
const directory = `${base}/directory/v1`;

const tiers = {
  gentle: { floors: 3, letters: [4, 4, 5], switches: [4, 4, 4] },
  standard: { floors: 5, letters: [4, 4, 5, 5, 6], switches: [4, 4, 4, 5, 5] },
} as const;

type Seat = "a" | "b";
type TierName = keyof typeof tiers;

const readSizes = new Map<string, number>();

let seats = { a: playerA, b: playerB };
let names = { a: "player-a", b: "player-b" };
let pair = await makePair();
const steps: { name: string; hash: string; gasUsed: number }[] = [];

const worlds = await queryString(`${directory}.Worlds()`);
if (worlds.includes(`"id":"lantern"`)) throw new Error("This chain already has a Lantern world. Start a fresh node.");

call("test1", directory, "RegisterWorld", [
  "lantern",
  "Lantern",
  "live",
  lobby,
  record,
  hub,
]);
call("test1", record, "AllowVault", [vault, lobby]);
call("test1", bonus, "Register", []);

const refusal = call("player-a", lobby, "CreateRun", [playerA, "gentle", "true", "0", pair.pubA], { allowFail: true });
if (refusal.ok || !refusal.out.includes("Invite a valid wallet different from your own.")) {
  throw new Error(`Self-invite did not refuse as expected.\n${refusal.out.slice(-1500)}`);
}

const gentleSplit = await finish("gentle", true);
const gentleOpen = await finish("gentle", false);
const standardBank = await bankOne();
const standardFail = await failStandard();
const seatRuns = await openSeats();
const sessionRun = await sessionKeys();
const playerNames = await checkNames();

const gentleBoard = JSON.parse(await queryString(`${record}.LeaderboardMode("gentle", true, 0, 10)`)) as { runID: number; rank: number }[];
const openBoard = JSON.parse(await queryString(`${record}.LeaderboardMode("gentle", false, 0, 10)`)) as { runID: number; rank: number }[];
const standardBoard = JSON.parse(await queryString(`${record}.LeaderboardMode("standard", true, 0, 10)`)) as { runID: number; rank: number }[];
const hardBoard = JSON.parse(await queryString(`${record}.LeaderboardMode("hard", true, 0, 10)`)) as unknown[];

assert(gentleBoard.length === 1 && gentleBoard[0]?.runID === gentleSplit.id, "Gentle Split board keeps the split result.");
assert(gentleBoard[0]?.rank === 1, "The Gentle Split finish is rank 1.");
assert(openBoard.length === 1 && openBoard[0]?.runID === gentleOpen.id && openBoard[0]?.rank === 1, "Gentle Open has its own board.");
assert(standardBoard.length === 1 && standardBoard[0]?.runID === standardBank.id, "Standard board keeps the bank.");
assert(hardBoard.length === 0, "Hard has no finish.");

const pilotRuns: { id: number; outcome: string }[] = [];
const pilotPairs = Number(process.env.PILOT_PAIRS ?? 1);
for (let number = 2; number <= pilotPairs; number++) {
  seats = { a: required(`PILOT_A_${number}`), b: required(`PILOT_B_${number}`) };
  names = { a: `pilot-a-${number}`, b: `pilot-b-${number}` };
  pair = await makePair();
  pilotRuns.push(await finish("gentle", true));
}
const pilotBoard = JSON.parse(await queryString(`${record}.LeaderboardMode("gentle", true, 0, 50)`)) as unknown[];
assert(pilotBoard.length === pilotPairs, "The pilot board counts all distinct signed pairs.");
await queryString(`${directory}.GuestRoomsPage("lantern", 0, 50)`);

const report = {
  chainId: "dev",
  pilotPairs,
  pilotRuns,
  largestReadBytes: Object.fromEntries(readSizes),
  rpc,
  gnoweb: process.env.GNOWEB ?? "",
  publisher,
  playerA,
  playerB,
  runs: {
    gentleSplit,
    gentleOpen,
    standardBank,
    standardFail,
    seatRuns,
    sessionRun,
  },
  playerNames,
  boards: { gentle: gentleBoard, open: openBoard, standard: standardBoard, hard: hardBoard },
  refusal: {
    sentence: "Invite a valid wallet different from your own.",
    hash: refusal.hash,
  },
  steps,
};
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);

async function finish(tier: TierName, split: boolean) {
  const id = await openRun(tier, split);
  const spec = tiers[tier];
  for (let floor = 1; floor <= spec.floors; floor++) await playFloor(id, tier, split, floor);
  const opened = call(seatName("a"), vault, "OpenVault", [String(id)]);
  const entered = call(seatName("a"), bonus, "Enter", [lobby, String(id)]);
  const result = await readResult(id);
  const progress = await readProgress(id);
  const epilogue = await queryString(`${bonus}.Epilogue("${lobby}", ${id})`);
  assert(result.outcome === "finished", `Run ${id} did not finish.`);
  assert(result.ranked && result.rank > 0, `Run ${id} is ranked on its clue-mode board.`);
  assert(progress.stage === "complete", `Run ${id} stage is ${progress.stage}.`);
  assert(epilogue.includes("The relay lantern lights the path home."), `Run ${id} epilogue is empty.`);
  return { id, split, outcome: result.outcome, ranked: result.ranked, rank: result.rank, stage: progress.stage, hashes: { open: opened.hash, enter: entered.hash } };
}

async function bankOne() {
  const id = await openRun("standard", true);
  await playFloor(id, "standard", true, 1);
  const proposed = call(seatName("a"), vault, "Bank", [String(id)]);
  const confirmed = call(seatName("b"), vault, "Bank", [String(id)]);
  if (!proposed.out.includes("proposed") || !confirmed.out.includes("banked")) {
    throw new Error(`Bank did not complete.\n${proposed.out}\n${confirmed.out}`);
  }
  const opened = call(seatName("b"), vault, "OpenVault", [String(id)]);
  const entered = call(seatName("b"), bonus, "Enter", [lobby, String(id)]);
  const result = await readResult(id);
  const progress = await readProgress(id);
  assert(result.outcome === "banked" && result.banked === 1 && result.ranked, `Run ${id} bank result is wrong.`);
  assert(progress.stage === "complete", `Banked run stage is ${progress.stage}.`);
  const epilogue = await queryString(`${bonus}.Epilogue("${lobby}", ${id})`);
  assert(epilogue.length > 0, "The banked run has no epilogue.");
  return { id, outcome: result.outcome, banked: result.banked, ranked: result.ranked, rank: result.rank, hashes: { propose: proposed.hash, confirm: confirmed.hash, open: opened.hash, enter: entered.hash } };
}

async function failStandard() {
  const id = await openRun("standard", true);
  const material = await floorMaterial(id, "standard", true, 1);
  for (let miss = 1; miss <= 5; miss++) {
    const sent = call(seatName("a"), signal, "Solve", [String(id), "1", "NOPE", material.hex]);
    if (!sent.out.includes("That code is incorrect.")) throw new Error(`Miss ${miss} was not recorded.\n${sent.out.slice(-800)}`);
  }
  const ended = call(seatName("a"), vault, "OpenVault", [String(id)]);
  if (!ended.out.includes("ended")) throw new Error(`The failed run did not record.\n${ended.out.slice(-800)}`);
  const result = await readResult(id);
  const progress = await readProgress(id);
  assert(result.outcome === "failed" && result.ranked === false && result.misses === 5, `Run ${id} failure result is wrong.`);
  assert(progress.stage === "ended" && progress.failed === "attempts", `Failed progress is ${progress.stage} ${progress.failed}.`);
  const board = await queryString(`${record}.LeaderboardMode("standard", true, 0, 10)`);
  assert(!board.includes(`"runID":${id}`), "The failed run is on the board.");
  return { id, outcome: result.outcome, misses: result.misses, ranked: result.ranked, hash: ended.hash };
}

// Open seats: a coded split seat taken from its link, and a public seat withdrawn.
async function openSeats() {
  const code = makeSeatCode();
  const posted = call(seatName("a"), lobby, "PostSeat", ["gentle", "true", "0", pair.pubA, await seatHash(code)]);
  const id = Number(posted.out.match(/\((\d+) int64\)/)?.[1] ?? "");
  assert(Number.isInteger(id) && id > 0, `PostSeat did not return an id.\n${posted.out.slice(-800)}`);
  const receipt = await fetch(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: "receipt", method: "tx", params: { hash: posted.hash } }),
  });
  const decoded = decodeTx(await receipt.json());
  assert(decoded.state === "confirmed" && createdRunId(decoded.events, lobby, seats.a, "") === String(id),
    "The signed PostSeat receipt identifies the open seat.");
  const before = parseSeatRow(JSON.parse(await queryString(`${lobby}.Run(${id})`)));
  assert(before.seatOpen && before.coded && !before.accepted, "The coded seat reads as open and coded.");
  assert(!parseSeatRows(await queryString(`${lobby}.OpenSeats(0, 50)`)).some((row) => row.id === String(id)), "A coded seat is not listed publicly.");
  const anchor = hexOf(await floorAnchor(pair.secret, BigInt(id), tiers.gentle.floors));
  const wrong = call(seatName("b"), lobby, "TakeSeat", [String(id), makeSeatCode(), pair.pubB, anchor], { allowFail: true });
  assert(!wrong.ok && wrong.out.includes("That seat code does not match."), "A wrong seat code is refused.");
  const own = call(seatName("a"), lobby, "TakeSeat", [String(id), code, pair.pubB, anchor], { allowFail: true });
  assert(!own.ok && own.out.includes("Player A cannot take seat B."), "Player A cannot take seat B.");
  call(seatName("b"), lobby, "TakeSeat", [String(id), code, pair.pubB, anchor]);
  const taken = JSON.parse(await queryString(`${hub}.Progress(${id})`)) as { stage: string; floor: number; seats: { b: string } };
  assert(taken.stage === "code" && taken.floor === 1 && taken.seats.b === seats.b, "The taken seat opens floor 1 for Player B.");
  await playFloor(id, "gentle", true, 1);
  const played = await readProgress(id);
  assert(played.floor === 2, `The open-seat run did not reach floor 2 (stage ${played.stage}).`);

  const publicSeat = call(seatName("a"), lobby, "PostSeat", ["gentle", "false", "0", "", ""]);
  const publicId = Number(publicSeat.out.match(/\((\d+) int64\)/)?.[1] ?? "");
  assert(parseSeatRows(await queryString(`${lobby}.OpenSeats(0, 50)`)).some((row) => row.id === String(publicId)), "A public seat is listed.");
  call(seatName("a"), lobby, "WithdrawRun", [String(publicId)]);
  assert(!parseSeatRows(await queryString(`${lobby}.OpenSeats(0, 50)`)).some((row) => row.id === String(publicId)), "A withdrawn seat is not listed.");
  const late = call(seatName("b"), lobby, "TakeSeat", [String(publicId), "", "", ""], { allowFail: true });
  assert(!late.ok && late.out.includes("Player A withdrew this run."), "A withdrawn seat cannot be taken.");
  return { coded: { id, floor: played.floor }, withdrawn: { id: publicId, refusal: late.hash } };
}

// Session keys: one approval per wallet for the signal room, the switch room and the vault,
// with the app's own scope, cap and signer. Every move of a Standard floor, a hint, the bank
// and the vault then go through with no wallet. The Lobby and the guest room stay out of reach.
async function sessionKeys() {
  const scope = lanternScope({ signal, switches, vault });
  const config: AppConfig = { rpcUrl: rpc, chainId: "dev", gnowebUrl: process.env.GNOWEB ?? "", directoryPath: directory };
  const keys = { a: await registerKey(config, "a", scope), b: await registerKey(config, "b", scope) };
  const id = await openRun("standard", true);
  const sent: { name: string; height: string }[] = [];
  const keyed = async (seat: Seat, pkg: string, func: string, args: string[]) => {
    const result = await sendWithSession(config, seats[seat], keys[seat], pkg, func, args, scope.gas);
    if (!result.ok) throw new Error(`${seatName(seat)} ${func} with the session key was refused: ${result.message}`);
    sent.push({ name: `${seatName(seat)} ${func}`, height: result.height });
    process.stderr.write(`ok ${seatName(seat)} ${func} (session key, height ${result.height})\n`);
  };

  const lobbyTry = await sendWithSession(config, seats.a, keys.a, lobby, "WithdrawRun", [String(id)], scope.gas);
  assert(!lobbyTry.ok && lobbyTry.message === "The session key is not allowed to do that.", "A Lantern session key cannot call the Lobby.");
  const guestTry = await sendWithSession(config, seats.a, keys.a, bonus, "Enter", [lobby, String(id)], scope.gas);
  assert(!guestTry.ok && guestTry.message === "The session key is not allowed to do that.", "A Lantern session key cannot enter a guest room.");
  const forged = await sendWithSession(config, seats.b, keys.a, signal, "Hint", [String(id), "1"], scope.gas);
  assert(!forged.ok && forged.message === "This session key is not registered for this wallet.", "One player's key cannot sign for the other.");

  const one = await floorMaterial(id, "standard", true, 1);
  const word = await codeFor(id, "standard", true, 1);
  const missed = await sendWithSession(config, seats.a, keys.a, signal, "Solve", [String(id), "1", "NOPE", one.hex], scope.gas);
  assert(missed.ok, `A wrong word sent with the key lands as a miss (${missed.ok ? "" : missed.message}).`);
  assert((await readProgress(id)).floors?.[0]?.missCode === 1, "The keyed miss is recorded.");
  await keyed("a", signal, "Solve", [String(id), "1", word.word, one.hex]);
  const order = (await generateOrder(one.seed, word.word, tiers.standard.switches[0] ?? 0)).join(" ");
  await keyed("b", switches, "SetSwitches", [String(id), "1", order, one.hex]);
  await keyed("b", signal, "Hint", [String(id), "2"]);
  await keyed("a", vault, "Bank", [String(id)]);
  await keyed("b", vault, "Bank", [String(id)]);
  await keyed("a", vault, "OpenVault", [String(id)]);

  const result = await readResult(id);
  const progress = await readProgress(id);
  assert(result.outcome === "banked" && result.banked === 1, `The keyed run banked floor 1 (${result.outcome}, ${result.banked}).`);
  assert(progress.stage === "guest" || progress.stage === "complete", `The keyed run reached the door (${progress.stage}).`);
  const spent = { a: await readSessionAccount(config, seats.a, keys.a.address), b: await readSessionAccount(config, seats.b, keys.b.address) };
  assert(spent.a && spent.a.spendUsed > 0n && spent.b && spent.b.spendUsed > 0n, "Fees count against each key's cap.");
  return {
    id, outcome: result.outcome, banked: result.banked, moves: sent,
    allowPaths: scope.paths, gasPerMove: scope.gas,
    spent: { a: String(spent.a?.spendUsed ?? 0n), b: String(spent.b?.spendUsed ?? 0n) },
  };
}

/** Registers a key for the seat's wallet with the scope, cap and expiry the app asks Adena for. */
async function registerKey(config: AppConfig, seat: Seat, scope: { paths: string[]; gas: number }): Promise<SessionKey> {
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
    seatName(seat)], { input: `${password}\n`, encoding: "utf8" });
  const out = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.status !== 0 || !out.includes("OK!")) throw new Error(`${seatName(seat)} could not register a session key.\n${out.slice(-1200)}`);
  const state = await sessionState(config, seats[seat], key, scope);
  assert(state.state === "ready", `${seatName(seat)}'s session key is ready for the rooms and the vault (${state.state}).`);
  process.stderr.write(`ok ${seatName(seat)} session key for ${scope.paths.length} realms\n`);
  return key;
}

// Player names: the Lobby gave both wallets a random name on their first run. The names are
// distinct, read back in one NamesOf, and shown on the Lobby's gnoweb page for the run.
async function checkNames() {
  const names = parseNames(await queryString(`gno.land/r/${publisher}/relay_worlds/names/v1.NamesOf("${seats.a},${seats.b}")`));
  const a = names.get(seats.a) ?? "";
  const b = names.get(seats.b) ?? "";
  assert(a && b && a !== b, `Both players have distinct names (${a}, ${b}).`);
  const page = await queryString(`${lobby}.Render("${gentleSplit.id}")`);
  assert(page.includes(`[${a}](/u/${seats.a})`) && page.includes(`[${b}](/u/${seats.b})`), "The Lobby's run page shows both names.");
  process.stderr.write(`ok names ${a} and ${b}\n`);
  return { a, b };
}

async function openRun(tier: TierName, split: boolean) {
  const created = call(seatName("a"), lobby, "CreateRun", [
    seats.b,
    tier,
    split ? "true" : "false",
    "0",
    split ? pair.pubA : "",
  ]);
  const id = Number(created.out.match(/\((\d+) int64\)/)?.[1] ?? "");
  if (!Number.isInteger(id) || id < 1) throw new Error(`CreateRun did not return an id.\n${created.out.slice(-800)}`);
  const receipt = await fetch(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: "receipt", method: "tx", params: { hash: created.hash } }),
  });
  const decoded = decodeTx(await receipt.json());
  assert(decoded.state === "confirmed" && createdRunId(decoded.events, lobby, seats.a, seats.b) === String(id),
    "The signed CreateRun receipt identifies the exact invitation.");
  let anchor = "";
  if (split) anchor = hexOf(await floorAnchor(pair.secret, BigInt(id), tiers[tier].floors));
  call(seatName("b"), lobby, "AcceptRun", [String(id), split ? pair.pubB : "", anchor]);
  const progress = await readProgress(id);
  assert(progress.stage === "code" && progress.floor === 1, `Run ${id} did not open on floor 1.`);
  if (!split) {
    const clue = await queryString(`${signal}.GetClue(${id}, 1)`);
    const expected = await codeFor(id, tier, false, 1);
    assert(clue.startsWith(`${expected.word}|`), `Open clue does not match the generator for run ${id}.`);
  }
  return id;
}

async function playFloor(id: number, tier: TierName, split: boolean, floor: number) {
  const material = await floorMaterial(id, tier, split, floor);
  const code = await codeFor(id, tier, split, floor);
  const solved = call(seatName(codeSeat(floor)), signal, "Solve", [String(id), String(floor), code.word, material.hex]);
  if (solved.out.includes("That code is incorrect.")) throw new Error(`Run ${id} floor ${floor} code did not match.\n${solved.out.slice(-800)}`);
  const order = (await generateOrder(material.seed, code.word, tiers[tier].switches[floor - 1] ?? 0)).join(" ");
  const set = call(seatName(switchSeat(floor)), switches, "SetSwitches", [String(id), String(floor), order, material.hex]);
  if (set.out.includes("That switch order is incorrect.")) throw new Error(`Run ${id} floor ${floor} order did not match.\n${set.out.slice(-800)}`);
}

async function floorMaterial(id: number, tier: TierName, split: boolean, floor: number) {
  const seed = await floorSeed("lantern-v1", id, floor);
  if (!split) return { hex: "", bytes: await openKey(), seed };
  const bytes = await floorKey(pair.secret, BigInt(id), tiers[tier].floors, floor);
  return { hex: hexOf(bytes), bytes, seed };
}

async function codeFor(id: number, tier: TierName, split: boolean, floor: number) {
  const material = await floorMaterial(id, tier, split, floor);
  return generateCode(material.seed, material.bytes, tiers[tier].letters[floor - 1] ?? 0);
}

function codeSeat(floor: number): Seat {
  return floor % 2 === 1 ? "a" : "b";
}

function switchSeat(floor: number): Seat {
  return floor % 2 === 1 ? "b" : "a";
}

function seatName(seat: Seat): string {
  return names[seat];
}

async function readResult(id: number): Promise<{ outcome: string; ranked: boolean; rank: number; banked: number; misses: number }> {
  return JSON.parse(await queryString(`${record}.Result("${lobby}", ${id})`));
}

async function readProgress(id: number): Promise<{ stage: string; floor: number; failed: string; floors?: { missCode?: number }[] }> {
  return JSON.parse(await queryString(`${hub}.Progress(${id})`));
}

function call(account: string, pkg: string, func: string, args: string[], opts?: { allowFail?: boolean }) {
  const result = spawnSync(gnokey, [
    "maketx", "call",
    "-home", keyHome,
    "-insecure-password-stdin",
    "-remote", remote,
    "-chainid", "dev",
    "-gas-wanted", "35000000",
    "-gas-fee", "2000000ugnot",
    ...(opts?.allowFail ? ["-simulate", "skip"] : []),
    "-pkgpath", pkg,
    "-func", func,
    ...args.flatMap((arg) => ["-args", arg]),
    account,
  ], { input: `${password}\n`, encoding: "utf8" });
  const out = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  const hash = out.match(/TX HASH:[ \t]*([A-Za-z0-9+/]{40,}={0,2})/)?.[1] ?? "";
  const ok = result.status === 0 && out.includes("OK!");
  if (!ok && !opts?.allowFail) throw new Error(`${account} ${func} failed\n${out.slice(-1800)}`);
  const gasUsed = Number(out.match(/GAS USED:[ \t]*(\d+)/)?.[1] ?? 0);
  steps.push({ name: `${account} ${func}`, hash, gasUsed });
  process.stderr.write(`${ok ? "ok" : "refused"} ${account} ${func}${hash ? ` ${hash}` : ""}\n`);
  return { ok, out, hash };
}

async function queryString(expr: string): Promise<string> {
  const response = await fetch(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "play",
      method: "abci_query",
      params: { path: "vm/qeval_json", data: Buffer.from(expr).toString("base64"), prove: false },
    }),
  });
  const body = await response.json() as { result?: { response?: { ResponseBase?: { Error?: unknown; Log?: string; Data?: string } } } };
  const query = body.result?.response?.ResponseBase;
  if (!query || query.Error) throw new Error(query?.Log || `Query failed: ${expr}`);
  const decoded = JSON.parse(Buffer.from(query.Data ?? "", "base64").toString("utf8")) as { results?: { V?: { value?: string } }[] };
  const value = decoded.results?.[0]?.V?.value;
  if (typeof value !== "string") throw new Error(`Query did not return a string: ${expr}`);
  const method = /\.([A-Za-z]+)\(/.exec(expr)?.[1] ?? "query";
  readSizes.set(method, Math.max(readSizes.get(method) ?? 0, Buffer.byteLength(value)));
  return value;
}

async function makePair() {
  const alice = generateKeyPairSync("x25519");
  const bob = generateKeyPairSync("x25519");
  const secret = diffieHellman({ privateKey: alice.privateKey, publicKey: bob.publicKey });
  return {
    secret: new Uint8Array(secret),
    pubA: rawHex(alice.publicKey),
    pubB: rawHex(bob.publicKey),
  };
}

function rawHex(key: ReturnType<typeof generateKeyPairSync>["publicKey"]): string {
  const jwk = key.export({ format: "jwk" }) as { x?: string };
  if (!jwk.x) throw new Error("The floor key has no public half.");
  return Buffer.from(jwk.x, "base64url").toString("hex");
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}.`);
  return value;
}

function assert(value: unknown, message: string) {
  if (!value) throw new Error(message);
}
