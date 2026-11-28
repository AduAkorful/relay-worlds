// Package record is a world's record. The world values below are filled in per world by scripts/prepare-realms.
// Guest rooms read it. They never read the Vault, so a later Vault can be allowlisted
// without stranding them. Each allowed Vault is bound to one Lobby, and a result is
// stored under that Lobby and its run ID, so a replacement Lobby that restarts run
// numbering never collides with an earlier one. Every run read names the Lobby.
// Each tier and clue mode has a board of each pair's best result: more floors banked,
// then fewer score blocks.
package record

import (
	"strconv"
	"strings"

	"gno.land/p/nt/avl/v0"

	"gno.land/p/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/board/v1"
	"gno.land/p/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/tier/v1"
)

const (
	world       = "lantern" // world:id
	worldName   = "Lantern" // world:name
	packagePath = "gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/lantern/record/v1"
	maxRows     = 50
)

// ResultDraft is the result a Vault submits. The record computes the score.
type ResultDraft struct {
	PlayerA    address
	PlayerB    address
	Tier       string
	Split      bool
	Banked     int
	Reached    int
	Outcome    string
	Failed     string
	AcceptedAt int64
	EndedAt    int64
	Misses     int
	Hints      int
	HintSum    int
}

type stored struct {
	lobby      string
	runID      int64
	playerA    address
	playerB    address
	tier       string
	split      bool
	banked     int
	reached    int
	outcome    string
	failed     string
	acceptedAt int64
	endedAt    int64
	misses     int
	hints      int
	hintSum    int
	elapsed    int64
	score      int64
}

var (
	results avl.Tree // lobby path and run id -> stored
	bests   avl.Tree // pair, tier and clue mode -> personal-best result key
	boards  avl.Tree // tier and clue mode -> result keys ordered by score
	vaults  avl.Tree // vault package path -> the lobby path it writes for
	lobbies avl.Tree // lobby path -> true, every Lobby a Vault was ever bound to
)

// AllowVault lets one Vault package write results for one Lobby's runs.
// The operator calls it directly. The Vault cannot choose another Lobby later.
func AllowVault(cur realm, path, lobby string) {
	requireOperator(cur)
	validPath(path)
	validPath(lobby)
	if path == packagePath || lobby == packagePath {
		panic("The record cannot list itself.")
	}
	if path == lobby {
		panic("A vault and its Lobby are separate realms.")
	}
	if vaults.Has(path) {
		panic("That vault is already allowed.")
	}
	vaults.Set(path, lobby)
	lobbies.Set(lobby, true)
}

// DropVault removes a Vault package from the allowlist. Results already stored stay.
func DropVault(cur realm, path string) {
	requireOperator(cur)
	if !vaults.Has(path) {
		panic("That vault is not allowed.")
	}
	vaults.Remove(path)
}

// MakeDraft builds a result in this realm. Another realm cannot allocate the struct itself.
func MakeDraft(playerA, playerB address, tierID string, split bool, banked, reached int, outcome, failed string, acceptedAt, endedAt int64, misses, hints, hintSum int) ResultDraft {
	return ResultDraft{
		PlayerA: playerA, PlayerB: playerB, Tier: tierID, Split: split,
		Banked: banked, Reached: reached, Outcome: outcome, Failed: failed,
		AcceptedAt: acceptedAt, EndedAt: endedAt,
		Misses: misses, Hints: hints, HintSum: hintSum,
	}
}

// WriteResult stores one run under the calling Vault's Lobby.
// A second write of the same run is refused. A pair's slower win is stored and left off the board.
func WriteResult(cur realm, runID int64, draft ResultDraft) {
	lobby := requireVault(cur)
	if runID < 1 {
		panic("Run does not exist.")
	}
	id := resultKey(lobby, runID)
	if results.Has(id) {
		panic("That run is already recorded.")
	}
	entry := checked(draft)
	entry.lobby = lobby
	entry.runID = runID
	if won(entry) {
		updateBest(id, entry)
	}
	results.Set(id, entry)
}

// HasWon reports whether the Lobby's run finished or banked at least one floor.
func HasWon(lobby string, runID int64) bool {
	entry, ok := load(lobby, runID)
	return ok && won(entry)
}

// IsMember reports whether the wallet is a seat on the Lobby's recorded run.
func IsMember(lobby string, runID int64, wallet address) bool {
	entry, ok := load(lobby, runID)
	return ok && (wallet == entry.playerA || wallet == entry.playerB)
}

// WonAt reports the block height of a win. It is 0 when the run has no win.
func WonAt(lobby string, runID int64) int64 {
	entry, ok := load(lobby, runID)
	if !ok || !won(entry) {
		return 0
	}
	return entry.endedAt
}

// Result returns one of the Lobby's runs as JSON.
func Result(lobby string, runID int64) string {
	entry, ok := load(lobby, runID)
	if !ok {
		panic("Run does not exist.")
	}
	return resultJSON(entry)
}

// IsLobby reports whether a Vault was ever allowed to write for this Lobby.
func IsLobby(lobby string) bool { return lobbies.Has(lobby) }

// LeaderboardMode returns a page from the top 100 personal bests.
func LeaderboardMode(tierID string, split bool, offset, limit int) string {
	if !tier.Known(tierID) {
		panic("Unknown tier.")
	}
	if offset < 0 || limit < 1 || limit > maxRows {
		panic("Use a non-negative offset and a limit between 1 and 50.")
	}
	tree, _ := boards.Get(boardKey(tierID, split)).(*avl.Tree)
	if tree == nil || offset >= 100 || offset >= tree.Size() {
		return "[]"
	}
	if limit > 100-offset {
		limit = 100 - offset
	}
	var items []string
	tree.IterateByOffset(offset, limit, func(_ string, value any) bool {
		entry, _ := results.Get(value.(string)).(stored)
		items = append(items, rowJSON(entry, offset+len(items)+1))
		return false
	})
	return "[" + strings.Join(items, ",") + "]"
}

// PairBest returns the pair's best result for a tier and clue mode.
func PairBest(a, b address, tierID string, split bool) string {
	if !tier.Known(tierID) {
		panic("Unknown tier.")
	}
	if !a.IsValid() || !b.IsValid() || a == b {
		return "{}"
	}
	id, _ := bests.Get(pairMode(a, b, tierID, split)).(string)
	entry, ok := results.Get(id).(stored)
	if !ok {
		return "{}"
	}
	return resultJSON(entry)
}

// RankOf returns the run's 1-based public rank, or zero outside the top 100.
// A run that is not its pair's best in its tier and clue mode is not ranked.
func RankOf(lobby string, runID int64) int {
	entry, ok := load(lobby, runID)
	if !ok {
		return 0
	}
	id := resultKey(lobby, runID)
	if best, _ := bests.Get(pairMode(entry.playerA, entry.playerB, entry.tier, entry.split)).(string); best != id {
		return 0
	}
	tree, _ := boards.Get(boardKey(entry.tier, entry.split)).(*avl.Tree)
	if tree == nil {
		return 0
	}
	index, rank := 0, 0
	tree.IterateByOffset(0, 100, func(_ string, value any) bool {
		index++
		if value.(string) == id {
			rank = index
			return true
		}
		return false
	})
	return rank
}

// Render shows the record, or one run ID's results for every bound Lobby.
func Render(path string) string {
	page := "# " + worldName + " record\n\n"
	if path == "" {
		if results.Size() == 0 {
			return page + "No results are recorded.\n"
		}
		page += "## Boards\n\n"
		for _, id := range []string{tier.Gentle, tier.Standard, tier.Hard} {
			page += "- " + id + " · " + strconv.Itoa(boardSize(id, true)+boardSize(id, false)) + "\n"
		}
		return page
	}
	id, err := strconv.ParseInt(path, 10, 64)
	if err != nil || id <= 0 || strconv.FormatInt(id, 10) != path {
		return page + "Run does not exist.\n"
	}
	found := false
	lobbies.Iterate("", "", func(lobby string, _ any) bool {
		entry, ok := load(lobby, id)
		if !ok {
			return false
		}
		found = true
		page += "## Run " + path + "\n\n"
		page += "Lobby · " + lobby + "\n\n"
		page += "Outcome · " + entry.outcome + "\n\n"
		page += "Floors · " + strconv.Itoa(entry.banked) + " banked, " + strconv.Itoa(entry.reached) + " reached\n\n"
		page += "Score · " + strconv.FormatInt(entry.score, 10) + "\n\n"
		return false
	})
	if !found {
		return page + "Run does not exist.\n"
	}
	return page
}

func checked(d ResultDraft) stored {
	if !d.PlayerA.IsValid() || !d.PlayerB.IsValid() || d.PlayerA == d.PlayerB {
		panic("The two seats must be different wallets.")
	}
	if !tier.Known(d.Tier) {
		panic("Unknown tier.")
	}
	if !d.Split && tier.SplitLocked(d.Tier) {
		panic("This tier keeps the clue split.")
	}
	floors := tier.Floors(d.Tier)
	switch d.Outcome {
	case "finished":
		if d.Failed != "" || d.Banked != floors || d.Reached != floors {
			panic("A finished run banks every floor.")
		}
	case "banked":
		if d.Failed != "" || d.Banked < 1 || d.Banked >= floors || d.Reached != d.Banked {
			panic("A banked run stops before the last floor.")
		}
	case "failed":
		if d.Banked != 0 || d.Reached < 1 || d.Reached > floors || !knownFailure(d.Failed) {
			panic("A failed run names its floor and why it ended.")
		}
	default:
		panic("Use finished, banked, or failed.")
	}
	if d.AcceptedAt < 1 || d.EndedAt < d.AcceptedAt {
		panic("The finish is before the acceptance.")
	}
	if d.Misses < 0 || d.Hints < 0 || d.HintSum < 0 {
		panic("Misses and hints must not be negative.")
	}
	elapsed := board.Elapsed(d.AcceptedAt, d.EndedAt, true)
	score := board.Blocks(elapsed, d.Misses, tier.MissPenalty(d.Tier), d.HintSum)
	return stored{
		playerA: d.PlayerA, playerB: d.PlayerB, tier: d.Tier, split: d.Split,
		banked: d.Banked, reached: d.Reached, outcome: d.Outcome, failed: d.Failed,
		acceptedAt: d.AcceptedAt, endedAt: d.EndedAt,
		misses: d.Misses, hints: d.Hints, hintSum: d.HintSum,
		elapsed: elapsed, score: score,
	}
}

func knownFailure(reason string) bool {
	switch reason {
	case "attempts", "budget", "keys":
		return true
	default:
		return false
	}
}

func won(entry stored) bool {
	return entry.outcome == "finished" || entry.outcome == "banked"
}

func updateBest(id string, entry stored) {
	key := pairMode(entry.playerA, entry.playerB, entry.tier, entry.split)
	previous, _ := bests.Get(key).(string)
	nextKey := scoreKey(id, entry)
	previousKey := ""
	if other, ok := results.Get(previous).(stored); ok {
		previousKey = scoreKey(previous, other)
		if nextKey >= previousKey {
			return
		}
	}
	mode := boardKey(entry.tier, entry.split)
	tree, _ := boards.Get(mode).(*avl.Tree)
	if tree == nil {
		tree = avl.NewTree()
		boards.Set(mode, tree)
	}
	if previousKey != "" {
		tree.Remove(previousKey)
	}
	tree.Set(nextKey, id)
	bests.Set(key, id)
}

func boardSize(tierID string, split bool) int {
	tree, _ := boards.Get(boardKey(tierID, split)).(*avl.Tree)
	if tree == nil {
		return 0
	}
	return tree.Size()
}

func scoreKey(id string, entry stored) string {
	return fixed(int64(tier.Floors(entry.tier)-entry.banked)) + fixed(entry.score) + fixed(entry.endedAt) + id
}

func fixed(n int64) string {
	text := strconv.FormatInt(n, 10)
	return strings.Repeat("0", 19-len(text)) + text
}

func boardKey(tierID string, split bool) string { return tierID + "|" + jsonBool(split) }

func pairMode(a, b address, tierID string, split bool) string {
	return board.PairKey(a, b) + "|" + boardKey(tierID, split)
}

// resultKey keeps each Lobby's run numbers apart. The fixed-width ID keeps one Lobby's
// runs in order, and a Lobby path never contains a space.
func resultKey(lobby string, runID int64) string {
	return lobby + " " + fixed(runID)
}

func load(lobby string, runID int64) (stored, bool) {
	if runID < 1 || lobby == "" {
		return stored{}, false
	}
	entry, ok := results.Get(resultKey(lobby, runID)).(stored)
	return entry, ok
}

func resultJSON(entry stored) string {
	rank := RankOf(entry.lobby, entry.runID)
	return `{"world":"` + world +
		`","lobby":"` + entry.lobby +
		`","runID":` + strconv.FormatInt(entry.runID, 10) +
		`,"tier":"` + entry.tier +
		`","split":` + jsonBool(entry.split) +
		`,"seats":{"a":"` + entry.playerA.String() + `","b":"` + entry.playerB.String() + `"}` +
		`,"banked":` + strconv.Itoa(entry.banked) +
		`,"reached":` + strconv.Itoa(entry.reached) +
		`,"outcome":"` + entry.outcome +
		`","failed":"` + entry.failed +
		`","acceptedAt":` + strconv.FormatInt(entry.acceptedAt, 10) +
		`,"endedAt":` + strconv.FormatInt(entry.endedAt, 10) +
		`,"elapsed":` + strconv.FormatInt(entry.elapsed, 10) +
		`,"misses":` + strconv.Itoa(entry.misses) +
		`,"hints":` + strconv.Itoa(entry.hints) +
		`,"hintSum":` + strconv.Itoa(entry.hintSum) +
		`,"score":` + strconv.FormatInt(entry.score, 10) +
		`,"ranked":` + jsonBool(rank > 0) +
		`,"rank":` + strconv.Itoa(rank) + `}`
}

func rowJSON(entry stored, rank int) string {
	return `{"rank":` + strconv.Itoa(rank) +
		`,"lobby":"` + entry.lobby +
		`","runID":` + strconv.FormatInt(entry.runID, 10) +
		`,"tier":"` + entry.tier +
		`","seats":{"a":"` + entry.playerA.String() + `","b":"` + entry.playerB.String() + `"}` +
		`,"banked":` + strconv.Itoa(entry.banked) +
		`,"score":` + strconv.FormatInt(entry.score, 10) +
		`,"elapsed":` + strconv.FormatInt(entry.elapsed, 10) + `}`
}

func requireOperator(cur realm) {
	if !cur.IsCurrent() || !cur.Previous().IsUserCall() {
		panic("Connect a wallet and call the record directly.")
	}
	if cur.Previous().Address() != operatorAddr() {
		panic("Only the operator can change the allowlist.")
	}
}

// requireVault returns the Lobby the calling Vault is bound to.
func requireVault(cur realm) string {
	if !cur.IsCurrent() {
		panic("Only an allowed vault can write the record.")
	}
	prev := cur.Previous()
	lobby, ok := vaults.Get(prev.PkgPath()).(string)
	if !prev.IsCode() || prev.IsEphemeral() || !ok {
		panic("Only an allowed vault can write the record.")
	}
	return lobby
}

func operatorAddr() address {
	rest := strings.TrimPrefix(packagePath, "gno.land/r/")
	i := strings.Index(rest, "/")
	if i < 1 {
		panic("The record path is not in a publisher namespace.")
	}
	return address(rest[:i])
}

func validPath(path string) {
	if len(path) < len("gno.land/r/x") || len(path) > 200 || !strings.HasPrefix(path, "gno.land/r/") {
		panic("Use a realm path.")
	}
	for i := 0; i < len(path); i++ {
		c := path[i]
		if c <= ' ' || c == '"' || c == '\\' {
			panic("Use a realm path.")
		}
	}
}

func jsonBool(v bool) string {
	if v {
		return "true"
	}
	return "false"
}
