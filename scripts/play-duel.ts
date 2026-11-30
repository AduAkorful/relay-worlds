// Plays the Duel on a local gnodev that scripts/play-duel has already started.
// Main wallets are gnokey keys in the temp home: they open games, register one session key
// each, open the door and enter the guest room. Every hall call is signed by a session key,
// with the player app's own signer, and every move is checked first by the app's rules port.
// This file holds no seeds. The session keys live only in this process.
import { spawnSync } from "node:child_process";

import type { AppConfig } from "../frontend/src/config.ts";
import { parseStandings } from "../frontend/src/chain/board.ts";
import { readDuelBoard, type DuelBoard } from "../frontend/src/chain/duel.ts";
import { createdRunId, decodeTx } from "../frontend/src/chain/tx.ts";
import { parseSeatRows } from "../frontend/src/chain/seats.ts";
import { apply, checkMove, fromFen, legalMoves, toFen, uciOf } from "../frontend/src/duel/rules.ts";
import { capFor, feeFor, MOVE_GAS, readGasPrice, readSessionAccount, sendWithSession, sessionState, SESSION_SECONDS } from "../frontend/src/session/chain.ts";
import { pubKeyBech32 } from "../frontend/src/session/codec.ts";
import { newSessionKey, type SessionKey } from "../frontend/src/session/key.ts";
import { getStatus } from "../frontend/src/gno.ts";
import { parseNames } from "../frontend/src/chain/names.ts";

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
const lobby = `${base}/duel/lobby/v1`;
const hall = `${base}/duel/hall/v1`;
const vault = `${base}/duel/vault/v1`;
const record = `${base}/duel/record/v1`;
const hub = `${base}/duel/hub/v1`;
const bonus = `gno.land/r/${bonusPublisher}/relay_worlds/duel/bonus/v1`;
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const config: AppConfig = { rpcUrl: rpc, chainId: "dev", gnowebUrl: process.env.GNOWEB ?? "http://127.0.0.1:8891", directoryPath: directory };
type Seat = "a" | "b";
const mains: Record<Seat, string> = { a: playerA, b: playerB };
const names: Record<Seat, string> = { a: "player-a", b: "player-b" };
const steps: { name: string; signer: string; hash: string; gasUsed?: number }[] = [];
const checks: string[] = [];

const worlds = await queryString(`${directory}.Worlds()`);
if (worlds.includes(`"id":"duel"`)) throw new Error("This chain already lists a Duel world. Start a fresh node.");
gk("test1", directory, "RegisterWorld", ["duel", "The Duel", "live", lobby, record, hub]);
gk("test1", record, "AllowVault", [vault, lobby]);
gk("test1", bonus, "Register", []);

// 1. Invite and accept, read back from the CreateRun receipt as the app does.
const self = gk("player-a", lobby, "CreateRun", [playerA, "standard", "false", "0", ""], { allowFail: true });
pass(!self.ok && self.out.includes("Invite a valid wallet different from your own."), "A self-invite is refused in the Lobby's words.");
const mate = await openGame("standard");

// 2. One session key per wallet, limited to the hall, with the app's cap and expiry.
const keys = { a: await register("a"), b: await register("b") };
const lobbyTry = await sendWithSession(config, playerA, keys.a, lobby, "CreateRun", [playerB, "standard", "false", "0", ""]);
pass(!lobbyTry.ok && lobbyTry.message === "The session key is not allowed to do that.", "A session key cannot call the Lobby.", lobbyTry.ok ? "" : lobbyTry.message);
const forged = await sendWithSession(config, playerB, keys.a, hall, "Resign", [String(mate.id)]);
pass(!forged.ok && forged.message === "This session key is not registered for this wallet.", "One player's key cannot sign for the other.", forged.ok ? "" : forged.message);

// 3. A game to mate. The port refuses an illegal move before anything is signed.
const opening = await readDuelBoard(config, hall, String(mate.id));
pass(opening.fen === START && opening.seat === "a" && opening.result === null, "The hall's first Board is the start position, Player A to move.");
const illegal = checkMove(fromFen(opening.fen)!, "e2", "e5", "");
pass(!illegal.ok && illegal.reason === "That move is not legal.", "The port refuses e2e5 in the hall's words, with nothing signed.");
const wrongSeat = await sendWithSession(config, playerB, keys.b, hall, "Move", [String(mate.id), "e7", "e5", ""]);
pass(!wrongSeat.ok, "The hall refuses Player B moving first.", wrongSeat.ok ? "" : wrongSeat.message);
for (const uci of ["e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6", "h5f7"]) await move(mate.id, uci);
const mated = await readDuelBoard(config, hall, String(mate.id));
pass(mated.result?.winner === "a" && mated.result.how === "mate" && mated.seat === "", "The hall records checkmate for Player A.", JSON.stringify(mated.result));
pass(mated.moves.at(-1)?.captured === "p" && mated.moves.at(-1)?.san === "Qxf7#", "The last move reads Qxf7# and took a pawn.", JSON.stringify(mated.moves.at(-1)));
pass(replayMatches(mated), "Replaying the hall's moves with the port gives the hall's final position.");
const over = await sendWithSession(config, playerB, keys.b, hall, "Resign", [String(mate.id)]);
pass(!over.ok && over.message === "The game is over.", "A finished game refuses another call.", over.ok ? "" : over.message);

// 4. A late move is refused, then the waiting player claims the game on time. Hard is 30 + 10 s.
const late = await openGame("hard");
await move(late.id, "e2e4");
const early = await sendWithSession(config, playerA, keys.a, hall, "ClaimTime", [String(late.id)]);
pass(!early.ok && early.message === "The clock has not run out.", "A claim before the grace closes is refused.", early.ok ? "" : early.message);
const lateBoard = await waitPast(late.id);
const tooLate = await sendWithSession(config, playerB, keys.b, hall, "Move", [String(late.id), "e7", "e5", ""]);
pass(!tooLate.ok && tooLate.message === "Too late. The move time and the grace have passed.", "Player B's move after the grace is refused.", tooLate.ok ? "" : tooLate.message);
const wrongClaim = await sendWithSession(config, playerB, keys.b, hall, "ClaimTime", [String(late.id)]);
pass(!wrongClaim.ok && wrongClaim.message === "Only the waiting player can claim the game.", "The player out of time cannot claim.", wrongClaim.ok ? "" : wrongClaim.message);
await session("a", "ClaimTime", [String(late.id)]);
const claimed = await readDuelBoard(config, hall, String(late.id));
pass(claimed.result?.winner === "a" && claimed.result.how === "time", "The hall records Player A's win on time.", JSON.stringify(claimed.result));

// 5. A draw offer, accepted.
const draw = await openGame("gentle");
for (const uci of ["g1f3", "g8f6"]) await move(draw.id, uci);
await session("a", "OfferDraw", [String(draw.id)]);
const offered = await readDuelBoard(config, hall, String(draw.id));
pass(offered.drawOffer === "a", "The Board shows Player A's offer.");
const twice = await sendWithSession(config, playerA, keys.a, hall, "OfferDraw", [String(draw.id)]);
pass(!twice.ok && twice.message === "You have already offered a draw.", "A second offer is refused.", twice.ok ? "" : twice.message);
await session("b", "AcceptDraw", [String(draw.id)]);
const drawn = await readDuelBoard(config, hall, String(draw.id));
pass(drawn.result?.winner === "" && drawn.result.how === "agreed", "The hall records an agreed draw.", JSON.stringify(drawn.result));

// 6. The door records each verdict with a main wallet, then both seats enter the guest room.
const vaultTry = await sendWithSession(config, playerA, keys.a, vault, "OpenVault", [String(mate.id)]);
pass(!vaultTry.ok && vaultTry.message === "The session key is not allowed to do that.", "A session key cannot open the door.");
const enterEarly = gk("player-a", bonus, "Enter", [lobby, String(mate.id)], { allowFail: true });
pass(!enterEarly.ok && enterEarly.out.includes("Open the Vault before entering the Bonus Room."), "The guest room waits for the verdict.");
const results: Record<string, unknown> = {};
for (const [game, seat] of [[mate, "b"], [late, "a"], [draw, "b"]] as const) {
  gk(names[seat], vault, "OpenVault", [String(game.id)]);
  const result = JSON.parse(await queryString(`${record}.Result("${lobby}", ${game.id})`)) as { winner: string; how: string };
  results[game.id] = result;
}
pass(JSON.stringify(results[mate.id]).includes(`"winner":"a"`) && JSON.stringify(results[mate.id]).includes(`"how":"mate"`), "The record keeps the mate with its winner.", JSON.stringify(results[mate.id]));
pass(JSON.stringify(results[late.id]).includes(`"how":"time"`), "The record keeps the time win.", JSON.stringify(results[late.id]));
pass(JSON.stringify(results[draw.id]).includes(`"how":"agreed"`), "The record keeps the draw.", JSON.stringify(results[draw.id]));
for (const seat of ["a", "b"] as const) gk(names[seat], bonus, "Enter", [lobby, String(mate.id)]);
gk("player-b", bonus, "Enter", [lobby, String(draw.id)]);
const epilogue = await queryString(`${bonus}.Epilogue("${lobby}", ${mate.id})`);
pass(epilogue.includes("The hall falls quiet."), "The guest room's epilogue opens after entry.", epilogue);
pass((await queryString(`${bonus}.Epilogue("${lobby}", ${draw.id})`)).length > 0, "A drawn game also opens the guest room.");
const progress = JSON.parse(await queryString(`${hub}.Progress(${mate.id})`)) as { stage: string };
pass(progress.stage === "guest" || progress.stage === "complete", `The hub's stage after the door is ${progress.stage}.`);

const table: Record<string, unknown> = {};
for (const tier of ["standard", "hard", "gentle"]) {
  const rows = parseStandings(await queryString(`${record}.Standings("${tier}", 0, 20)`));
  table[tier] = rows;
}
const standard = table.standard as ReturnType<typeof parseStandings>;
const gentle = table.gentle as ReturnType<typeof parseStandings>;
pass(standard[0]?.player === playerA && standard[0].points === 2 && standard[0].wins === 1 && standard[1]?.losses === 1, "Standard's table: Player A 2 points, Player B a loss.");
pass(gentle.length === 2 && gentle.every((row) => row.points === 1 && row.draws === 1), "Gentle's table: a draw is a point each.");

const spent = { a: await readSessionAccount(config, playerA, keys.a.address), b: await readSessionAccount(config, playerB, keys.b.address) };
const price = await readGasPrice(config);
// Open seats: a public seat is listed, and Player B takes it from the list.
const posted = gk("player-a", lobby, "PostSeat", ["gentle", "false", "0", "", ""]);
const seatId = posted.out.match(/\((\d+) int64\)/)?.[1] ?? "";
pass(parseSeatRows(await queryString(`${lobby}.OpenSeats(0, 50)`)).some((row) => row.id === seatId), "A public seat is listed in OpenSeats.", seatId);
const ownSeat = gk("player-a", lobby, "TakeSeat", [seatId, "", "", ""], { allowFail: true });
pass(!ownSeat.ok && ownSeat.out.includes("Player A cannot take seat B."), "Player A cannot take their own seat.");
gk("player-b", lobby, "TakeSeat", [seatId, "", "", ""]);
const seated = JSON.parse(await queryString(`${hub}.Progress(${seatId})`)) as { stage: string; seats: { b: string } };
pass(seated.stage === "duel" && seated.seats.b === playerB, "Player B took the open seat and the hall opened.", seated.stage);
pass(!parseSeatRows(await queryString(`${lobby}.OpenSeats(0, 50)`)).some((row) => row.id === seatId), "A taken seat leaves the list.");

// Player names: both wallets were named on their first game, distinctly, and the Lobby's page shows them.
const named = parseNames(await queryString(`gno.land/r/${publisher}/relay_worlds/names/v1.NamesOf("${playerA},${playerB}")`));
const nameA = named.get(playerA) ?? "", nameB = named.get(playerB) ?? "";
pass(!!nameA && !!nameB && nameA !== nameB, `Both players have distinct names: ${nameA} and ${nameB}.`);
const lobbyPage = await queryString(`${lobby}.Render("${mate.id}")`);
pass(lobbyPage.includes(`[${nameA}](/u/${playerA})`) && lobbyPage.includes(`[${nameB}](/u/${playerB})`), "The Lobby's run page shows both names.");

const report = {
  chainId: "dev",
  rpc,
  gnoweb: config.gnowebUrl,
  publisher,
  playerA,
  playerB,
  games: {
    mate: { id: mate.id, tier: "standard", result: mated.result, moves: mated.moves.map((m) => m.san).join(" ") },
    time: { id: late.id, tier: "hard", result: claimed.result, closes: lateBoard.clock.closes },
    draw: { id: draw.id, tier: "gentle", result: drawn.result },
  },
  sessions: {
    feePerCall: `${feeFor(MOVE_GAS, price)}ugnot`,
    cap: capFor(price),
    a: { address: keys.a.address, spendUsed: `${spent.a?.spendUsed ?? 0n}ugnot` },
    b: { address: keys.b.address, spendUsed: `${spent.b?.spendUsed ?? 0n}ugnot` },
  },
  standings: table,
  checks,
  steps,
};
process.stdout.write(`${JSON.stringify(report, (_, v) => (typeof v === "bigint" ? String(v) : v), 2)}\n`);

async function openGame(tier: string) {
  const created = gk("player-a", lobby, "CreateRun", [playerB, tier, "false", "0", ""]);
  const id = Number(created.out.match(/\((\d+) int64\)/)?.[1] ?? "");
  if (!Number.isInteger(id) || id < 1) throw new Error(`CreateRun did not return an id.\n${created.out.slice(-800)}`);
  const receipt = await fetch(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: "receipt", method: "tx", params: { hash: created.hash } }),
  });
  const decoded = decodeTx(await receipt.json());
  pass(decoded.state === "confirmed" && createdRunId(decoded.events, lobby, playerA, playerB) === String(id), `The CreateRun receipt names game ${id} (${tier}).`);
  gk("player-b", lobby, "AcceptRun", [String(id), "", ""]);
  const progress = JSON.parse(await queryString(`${hub}.Progress(${id})`)) as { stage: string };
  pass(progress.stage === "duel", `Game ${id} opens on the hall.`, progress.stage);
  return { id };
}

/** Registers a fresh key for the seat's wallet with the cap and expiry the app asks Adena for. */
async function register(seat: Seat): Promise<SessionKey> {
  const key = newSessionKey();
  const price = await readGasPrice(config);
  const status = await getStatus(rpc);
  const expires = Math.floor(Date.parse(status.time) / 1000) + SESSION_SECONDS;
  const out = run(names[seat], ["maketx", "session", "create",
    "-home", keyHome, "-insecure-password-stdin", "-remote", remote, "-chainid", "dev", "-broadcast",
    "-gas-wanted", "10000000", "-gas-fee", "1000000ugnot",
    "-pubkey", pubKeyBech32(key.pub), "-expires-at", String(expires),
    "-allow-paths", `vm/exec:${hall}`, "-spend-limit", capFor(price), "-spend-period", "86400",
    names[seat]], "session create");
  if (!out.ok) throw new Error(`${names[seat]} could not register a session key.\n${out.out.slice(-1200)}`);
  const state = await sessionState(config, mains[seat], key, { paths: [hall], gas: MOVE_GAS });
  pass(state.state === "ready", `${names[seat]}'s session key is ready for the hall only.`, state.state);
  return key;
}

/** One move: the port checks it, the seat's session key signs it, and the next Board shows it. */
async function move(id: number, uci: string) {
  const before = await readDuelBoard(config, hall, String(id));
  const seat = before.seat;
  if (seat !== "a" && seat !== "b") throw new Error(`Game ${id} has no seat to move.`);
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promo = uci.slice(4);
  const pos = fromFen(before.fen);
  if (!pos) throw new Error(`The port cannot read game ${id}'s position.`);
  const checked = checkMove(pos, from, to, promo);
  if (!checked.ok) throw new Error(`The port refused ${uci}: ${checked.reason}`);
  await session(seat, "Move", [String(id), from, to, promo]);
  const after = await readDuelBoard(config, hall, String(id));
  const last = after.moves.at(-1);
  if (last?.uci !== uci || last.san !== checked.san) throw new Error(`Game ${id}: the hall recorded ${last?.uci} ${last?.san}, the port expected ${uci} ${checked.san}.`);
  if (after.fen.split(" ").slice(0, 4).join(" ") !== toFen(apply(pos, checked.move)).split(" ").slice(0, 4).join(" ")) {
    throw new Error(`Game ${id}: the hall's position after ${uci} differs from the port's.`);
  }
}

async function session(seat: Seat, func: string, args: string[]) {
  const sent = await sendWithSession(config, mains[seat], keys[seat], hall, func, args);
  if (!sent.ok) throw new Error(`${names[seat]} ${func} ${args.join(" ")} was refused: ${sent.message}`);
  steps.push({ name: `${names[seat]} ${func} ${args.slice(1).join("")}`.trim(), signer: "session", hash: sent.hash });
  process.stderr.write(`ok ${names[seat]} ${func} ${args.join(" ")} (session key, height ${sent.height})\n`);
}

/** Makes blocks until the hall's block time is past the grace, as players' traffic would on Onyx. */
async function waitPast(id: number): Promise<DuelBoard> {
  for (let i = 0; i < 60; i++) {
    const board = await readDuelBoard(config, hall, String(id));
    if (board.clock.now > board.clock.closes) return board;
    run("test1", ["maketx", "send", "-home", keyHome, "-insecure-password-stdin", "-remote", remote, "-chainid", "dev", "-broadcast",
      "-gas-wanted", "2000000", "-gas-fee", "1000000ugnot", "-send", "1ugnot", "-to", publisher, "test1"], "tick", { quiet: true });
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error(`Game ${id}'s block time never passed the grace.`);
}

function replayMatches(board: DuelBoard): boolean {
  let pos = fromFen(START);
  for (const { uci } of board.moves) {
    const found = pos && legalMoves(pos).find((m) => uciOf(m) === uci);
    if (!pos || !found) return false;
    pos = apply(pos, found);
  }
  return !!pos && toFen(pos).split(" ")[0] === board.fen.split(" ")[0];
}

function gk(account: string, pkg: string, func: string, args: string[], opts?: { allowFail?: boolean }) {
  const result = run(account, [
    "maketx", "call",
    "-home", keyHome, "-insecure-password-stdin", "-remote", remote, "-chainid", "dev", "-broadcast",
    "-gas-wanted", "40000000", "-gas-fee", "2000000ugnot",
    ...(opts?.allowFail ? ["-simulate", "skip"] : []),
    "-pkgpath", pkg, "-func", func,
    ...args.flatMap((arg) => ["-args", arg]),
    account,
  ], func);
  if (!result.ok && !opts?.allowFail) throw new Error(`${account} ${func} failed\n${result.out.slice(-1800)}`);
  return result;
}

function run(account: string, args: string[], label: string, opts?: { quiet?: boolean }) {
  const result = spawnSync(gnokey, args, { input: `${password}\n`, encoding: "utf8" });
  const out = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  const hash = out.match(/TX HASH:[ \t]*([A-Za-z0-9+/]{40,}={0,2})/)?.[1] ?? "";
  const ok = result.status === 0 && out.includes("OK!");
  if (!opts?.quiet) {
    steps.push({ name: `${account} ${label}`, signer: "wallet", hash, gasUsed: Number(out.match(/GAS USED:[ \t]*(\d+)/)?.[1] ?? 0) });
    process.stderr.write(`${ok ? "ok" : "refused"} ${account} ${label}${hash ? ` ${hash}` : ""}\n`);
  }
  return { ok, out, hash };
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
