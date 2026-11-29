// Plays a Duel game whose moves are signed by session keys this script holds,
// with the same code the spike page uses. The main wallets are gnokey keys:
// they open the game and register each session key once.
import { spawnSync } from "node:child_process";
import { newSessionKey, pubKeyBech32, sendWithSession, sessionAccount, qeval } from "./session.js";

const need = k => { const v = process.env[k]; if (!v) throw new Error(`${k} is not set.`); return v; };
const gnokey = need("GNOKEY"), home = need("KEY_HOME"), rpc = need("RPC"), remote = need("REMOTE");
const world = need("WORLD"); // gno.land/r/<publisher>/relay_worlds/duel
const A = need("PLAYER_A"), B = need("PLAYER_B");
const hall = `${world}/hall/v1`, lobby = `${world}/lobby/v1`;
let failures = 0;

function gk(args) {
  const r = spawnSync(gnokey, args, { input: "pw\n", encoding: "utf8" });
  const out = (r.stdout || "") + (r.stderr || "");
  if (r.status !== 0 || !out.includes("OK!")) throw new Error(`gnokey ${args[1]} failed\n${out.slice(-1200)}`);
  return out;
}
const common = ["-home", home, "-insecure-password-stdin", "-remote", remote, "-chainid", "dev", "-broadcast"];
const call = (key, pkg, func, args) => gk(["maketx", "call", ...common, "-gas-wanted", "40000000", "-gas-fee", "1000000ugnot", "-pkgpath", pkg, "-func", func, ...args.flatMap(a => ["-args", a]), key]);
const expect = (label, cond, detail = "") => { console.log(`${cond ? "ok  " : "FAIL"} ${label}${detail ? " — " + detail : ""}`); if (!cond) failures++; };
const board = async id => JSON.parse(JSON.parse(await qeval(rpc, `${hall}.Board(${id})`)).results[0].V.value);

// 1. Main wallets open a game.
call("player-a", lobby, "CreateRun", [B, "standard", "false", "0", ""]);
const runs = JSON.parse(JSON.parse(await qeval(rpc, `${lobby}.RunsOf(address("${A}"), 0, 1)`)).results[0].V.value);
const id = runs[0].id;
call("player-b", lobby, "AcceptRun", [String(id), "", ""]);
console.log(`game ${id} opened by the main wallets`);

// 2. Each main wallet registers a key the script made with WebCrypto (non-extractable).
const keys = {};
for (const [name, main] of [["player-a", A], ["player-b", B]]) {
  const s = await newSessionKey();
  gk(["maketx", "session", "create", ...common, "-gas-wanted", "2000000", "-gas-fee", "1000000ugnot",
    "-pubkey", pubKeyBech32(s.pub), "-expires-at", "2h", "-allow-paths", `vm/exec:${hall}`, "-spend-limit", "50000000ugnot", name]);
  const acc = await sessionAccount(rpc, main, s.address);
  expect(`${name} registered key ${s.address}`, !!acc && acc.allowPaths[0] === `vm/exec:${hall}`, acc ? `account ${acc.accountNumber}` : "not found");
  keys[main] = s;
}

// 3. The game, signed only by the session keys.
const moves = [["f2", "f3"], ["e7", "e5"], ["g2", "g4"], ["d8", "h4"]];
for (let i = 0; i < moves.length; i++) {
  const main = i % 2 ? B : A;
  const r = await sendWithSession({ url: rpc, chainId: "dev", main, session: keys[main], pkgPath: hall, func: "Move", args: [String(id), moves[i][0], moves[i][1], ""] });
  expect(`move ${moves[i].join("")} signed in the page for ${i % 2 ? "B" : "A"}`, r.ok, r.ok ? `height ${r.height}, gas ${r.gasUsed}` : r.log.slice(0, 300));
}
const b = await board(id);
expect("the hall recorded the mate for Player B", b.result && b.result.winner === "b" && b.result.how === "mate", JSON.stringify(b.result));

// 4. Refusals.
const lob = await sendWithSession({ url: rpc, chainId: "dev", main: A, session: keys[A], pkgPath: lobby, func: "CreateRun", args: [B, "standard", "false", "0", ""] });
expect("a session key cannot call the Lobby", !lob.ok && /SessionNotAllowed|session not allowed/i.test(lob.log), lob.log.split("\n").find(l => /Data:|session/.test(l)) || "");
const over = await sendWithSession({ url: rpc, chainId: "dev", main: A, session: keys[A], pkgPath: hall, func: "Resign", args: [String(id)] });
expect("the hall's own refusals still apply", !over.ok && /The game is over/.test(over.log));
// A's key, claiming to sign for B: the chain has no such session.
const accA = await sessionAccount(rpc, A, keys[A].address);
const forged = await sendWithSession({ url: rpc, chainId: "dev", main: B, session: keys[A], pkgPath: hall, func: "Resign", args: [String(id)], account: accA });
expect("one player's key cannot sign for the other", !forged.ok && /unknown session/.test(forged.log), forged.log.split("\n").find(l => /session/.test(l)) || forged.log.slice(0, 200));

console.log(failures ? `${failures} check(s) failed.` : "All checks passed.");
process.exit(failures ? 1 : 0);
