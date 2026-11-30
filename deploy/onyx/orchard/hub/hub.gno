// Package hub is a world's Run Hub.
// Progress is the one JSON snapshot. Render is the shared page: a run,
// a solved floor's replay, and the per-tier boards.
// A split floor stays sealed here until its code is solved. An open floor's
// clue is public, which is what GetClue already does.
package hub

import (
	"strconv"
	"strings"

	"gno.land/p/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/progress/v1"
	"gno.land/p/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/run/v1"
	"gno.land/p/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/tier/v1"
	"gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/orchard/lobby/v1"
	"gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/orchard/record/v1"
	floorRoom "gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/orchard/hillside/v1" // world:floor
	"gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/orchard/vault/v1"
)

const (
	world       = "orchard" // world:id
	worldName   = "Orchard" // world:name
	packagePath = "gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/orchard/hub/v1"
	lobbyPath   = "gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/orchard/lobby/v1"
	vaultPath   = "gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/orchard/vault/v1"
	// versus is true for a world whose seats play each other. Its board is a table of players.
	versus = false // world:versus
)

// Progress is the run page's snapshot. format is the progress library's format.
func Progress(runID int64) string {
	if runID < 1 {
		panic("Run does not exist.")
	}
	playerA, playerB, tierID, split, accepted, ready, exists := lobby.GetRun(runID)
	if !exists {
		panic("Run does not exist.")
	}
	return progress.Encode(shot(runID, playerA, playerB, tierID, split, accepted, ready))
}

// Replay is one floor. The floor room decides what a spectator can read.
func Replay(runID int64, floor int) string {
	return floorRoom.Replay(runID, floor)
}

// Board is one tier's ranked finishes.
func Board(tierID string) string {
	if !tier.Known(tierID) {
		return "Unknown tier.\n"
	}
	return boardSection(tierID)
}

// Render is the shared page. A bare path is the run. "board" and "board/<tier>"
// are the boards. "<run>/floor/<n>" is the replay.
func Render(path string) string {
	page := "# " + worldName + " Run\n\n"
	if path == "" {
		base := web(packagePath)
		return page + "Open a run from the " + worldName + " Lobby, then add a colon and its number to this page.\n\n" +
			"[Gentle](" + base + ":board/gentle)\n\n" +
			"[Standard](" + base + ":board/standard)\n\n" +
			"[Hard](" + base + ":board/hard)\n"
	}
	if path == "board" {
		return page + boardSection("gentle") + "\n" + boardSection("standard") + "\n" + boardSection("hard")
	}
	if strings.HasPrefix(path, "board/") {
		tierID := strings.TrimPrefix(path, "board/")
		if !tier.Known(tierID) {
			return page + "Unknown tier.\n"
		}
		return page + boardSection(tierID)
	}
	id, floor, replay, ok := parsePath(path)
	if !ok {
		return page + "Run does not exist.\n"
	}
	if replay {
		return page + "## Floor " + strconv.Itoa(floor) + " · Run " + strconv.FormatInt(id, 10) + "\n\n" + Replay(id, floor)
	}
	return page + runPage(id)
}

func shot(runID int64, playerA, playerB address, tierID string, split, accepted, ready bool) progress.Snapshot {
	reason, endFloor, ended := floorRoom.Ended(runID)
	kept, sealed := floorRoom.Kept(runID)
	n := floorRoom.Floors(tierID)
	floors := make([]progress.Floor, n)
	if ready {
		for i := 1; i <= n; i++ {
			missCode, missSequence, hintCode, hintSequence, codeAt, sequenceAt, revealed, detail := floorRoom.View(runID, i)
			floors[i-1] = progress.Floor{
				MissCode: missCode, MissSequence: missSequence,
				HintCode: hintCode, HintSequence: hintSequence,
				CodeHeight: codeAt, SequenceHeight: sequenceAt, Key: revealed, Detail: detail,
			}
		}
	}
	stage, floor := place(runID, accepted, ready, ended, endFloor, sealed, kept, n)
	banked := 0
	if sealed {
		banked = kept
	} else if vault.HasWon(runID) {
		banked = n
	}
	bankSeat, bankAt := "", 0
	if accepted && !ended && !sealed {
		bankSeat, bankAt = proposal(runID, playerA, playerB)
	}
	keys := lobby.Keys(runID)
	hint, left, unlimited := tries(tierID, stage, floor, ended, floors)
	return progress.Snapshot{
		World: world, RunID: runID, Tier: tierID, Split: split,
		Stage: stage, Floor: floor, InviteDismissed: !accepted && lobby.InviteDismissed(runID),
		SeatA: playerA.String(), SeatB: playerB.String(),
		TriesLeft: left, TriesUnlimited: unlimited, HintLevel: hint,
		BudgetStart: budgetStart(runID, accepted, floor, floors),
		BudgetLen:   floorRoom.Budget(tierID),
		BankSeat:    bankSeat, BankAt: bankAt, Banked: banked,
		Failed: reasonIf(ended, reason), Rank: record.RankOf(lobbyPath, runID),
		PubA: jsonField(keys, "pubA"), PubB: jsonField(keys, "pubB"), Anchor: jsonField(keys, "anchor"),
		Guests: "[]", Floors: floors,
	}
}

func place(runID int64, accepted, ready, ended bool, endFloor int, sealed bool, kept int, floors int) (string, int) {
	if !accepted {
		return progress.StageInvitation, 0
	}
	if ended {
		return progress.StageEnded, endFloor
	}
	if vault.HasWon(runID) {
		return progress.StageComplete, keptOr(sealed, kept, floors)
	}
	if sealed {
		return progress.StageFinale, kept
	}
	if !ready {
		return progress.StageInvitation, 0
	}
	floor, room := floorRoom.Stage(runID)
	switch room {
	case "sequence":
		return progress.StageSequence, floor
	case "finale":
		return progress.StageFinale, floor
	case "orchard":
		return progress.StageOrchard, floor
	case "duel":
		return progress.StageDuel, floor
	default:
		return progress.StageCode, floor
	}
}

func keptOr(sealed bool, kept, floors int) int {
	if sealed {
		return kept
	}
	return floors
}

func tries(tierID, stage string, floor int, ended bool, floors []progress.Floor) (hint, left int, unlimited bool) {
	limit := tier.Attempts(tierID)
	if stage == progress.StageCode || stage == progress.StageSequence {
		item := floors[floor-1]
		used := item.MissCode
		hint = item.HintCode
		if stage == progress.StageSequence {
			used = item.MissSequence
			hint = item.HintSequence
		}
		if limit == 0 {
			return hint, 0, true
		}
		left = limit - used
		if left < 0 {
			left = 0
		}
		return hint, left, false
	}
	if limit == 0 {
		return 0, 0, true
	}
	if ended {
		return 0, 0, false
	}
	return 0, limit, false
}

func budgetStart(runID int64, accepted bool, floor int, floors []progress.Floor) int64 {
	if !accepted {
		return 0
	}
	_, at, ok := lobby.Heights(runID)
	if !ok {
		return 0
	}
	if floor > 1 && floor-1 <= len(floors) && floors[floor-2].SequenceHeight != 0 {
		return floors[floor-2].SequenceHeight
	}
	return at
}

func proposal(runID int64, playerA, playerB address) (string, int) {
	raw := vault.BankOf(runID)
	if raw == "" {
		return "", 0
	}
	by := jsonField(raw, "by")
	floors, _ := strconv.Atoi(jsonField(raw, "floors"))
	if by == playerA.String() {
		return run.SeatA, floors
	}
	if by == playerB.String() {
		return run.SeatB, floors
	}
	return "", floors
}

func reasonIf(ended bool, reason string) string {
	if !ended {
		return ""
	}
	return reason
}

func runPage(id int64) string {
	playerA, playerB, tierID, split, accepted, ready, exists := lobby.GetRun(id)
	if !exists {
		return "Run does not exist.\n"
	}
	path := strconv.FormatInt(id, 10)
	page := "## Run " + path + "\n\nPlayer A · " + playerA.String() +
		"\n\nPlayer B · " + playerB.String() +
		"\n\n" + tierTitle(tierID) + " · " + splitLine(split) + "\n\n"
	base := web(packagePath)
	for floor := 1; floor <= floorRoom.Floors(tierID); floor++ {
		page += "[Floor " + strconv.Itoa(floor) + "](" + base + ":" + path + "/floor/" + strconv.Itoa(floor) + ")\n\n"
	}
	if !accepted {
		if lobby.InviteDismissed(id) {
			return page + "The recipient dismissed this invitation.\n"
		}
		return page + "**Awaiting acceptance.** Player B must accept the invitation.\n\n" +
			"[Accept invitation](" + web(lobbyPath) + "$help&func=AcceptRun&runID=" + path + ")\n"
	}
	if reason, floor, yes := floorRoom.Ended(id); yes {
		return page + "**This run has ended.**\n\nFloor " + strconv.Itoa(floor) + " · " + reason + "\n"
	}
	if vault.HasWon(id) {
		return page + "**Vault open.**\n\nFind guest rooms in the directory.\n"
	}
	if _, yes := floorRoom.Kept(id); yes {
		return page + "**Banked.** Either player can open the vault.\n\n" +
			"[Open the vault](" + web(vaultPath) + "$help&func=OpenVault&runID=" + path + ")\n"
	}
	if !ready {
		return page + "This run is not ready.\n"
	}
	_, room := floorRoom.Stage(id)
	if room == "finale" && versus {
		return page + "**The game is over.** Either player can open the door to record it.\n\n" +
			"[Open the vault](" + web(vaultPath) + "$help&func=OpenVault&runID=" + path + ")\n"
	}
	if room == "finale" {
		return page + "**Ready to open.** The floors are clear.\n\n" +
			"[Open the vault](" + web(vaultPath) + "$help&func=OpenVault&runID=" + path + ")\n"
	}
	page += floorRoom.RoomLine(id)
	if _, yes := floorRoom.BankOpen(id); yes {
		page += "\n[Bank the floors cleared so far](" + web(vaultPath) + "$help&func=Bank&runID=" + path + ")\n"
	}
	if raw := vault.BankOf(id); raw != "" {
		page += "\nA bank is proposed.\n"
	}
	return page
}

func boardSection(tierID string) string {
	if versus {
		return standingsSection(tierID)
	}
	return boardMode(tierID, true) + "\n" + boardMode(tierID, false)
}

// standingsSection is a versus world's table of players for one tier.
func standingsSection(tierID string) string {
	page := "## " + tierTitle(tierID) + "\n\n"
	rows := objects(record.Standings(tierID, 0, 50))
	if len(rows) == 0 {
		return page + "No games yet.\n"
	}
	for _, row := range rows {
		page += jsonField(row, "rank") + ". " + jsonField(row, "player") +
			" · " + jsonField(row, "wins") + " won, " + jsonField(row, "draws") + " drawn, " +
			jsonField(row, "losses") + " lost · " + jsonField(row, "points") + " points\n\n"
	}
	return page
}

func boardMode(tierID string, split bool) string {
	page := "## " + tierTitle(tierID) + " · " + splitLine(split) + "\n\n"
	raw := record.LeaderboardMode(tierID, split, 0, 50)
	rows := objects(raw)
	if len(rows) == 0 {
		return page + "No finishes yet.\n"
	}
	for _, row := range rows {
		run := "Run " + jsonField(row, "runID")
		if jsonField(row, "lobby") != lobbyPath {
			run += " (earlier Lobby)"
		}
		page += jsonField(row, "rank") + ". " + run +
			" · " + jsonField(row, "banked") + " floors · " + jsonField(row, "score") + " blocks\n\n"
	}
	return page
}

func splitLine(split bool) string {
	if split {
		return "split"
	}
	return "open"
}

func tierTitle(id string) string {
	switch id {
	case tier.Gentle:
		return "Gentle"
	case tier.Standard:
		return "Standard"
	case tier.Hard:
		return "Hard"
	default:
		return id
	}
}

func parsePath(path string) (id int64, floor int, replay, ok bool) {
	idPart := path
	floorPart := ""
	if i := strings.Index(path, "/floor/"); i >= 0 {
		idPart = path[:i]
		floorPart = path[i+len("/floor/"):]
		replay = true
		if floorPart == "" || strings.Contains(floorPart, "/") {
			return 0, 0, true, false
		}
	} else if strings.Contains(path, "/") {
		return 0, 0, false, false
	}
	n, err := strconv.ParseInt(idPart, 10, 64)
	if err != nil || n < 1 || strconv.FormatInt(n, 10) != idPart {
		return 0, 0, replay, false
	}
	if !replay {
		return n, 0, false, true
	}
	f, err := strconv.Atoi(floorPart)
	if err != nil || f < 0 || strconv.Itoa(f) != floorPart {
		return 0, 0, true, false
	}
	return n, f, true, true
}

func objects(raw string) []string {
	if len(raw) < 2 || raw[0] != '[' || raw[len(raw)-1] != ']' {
		return nil
	}
	body := raw[1 : len(raw)-1]
	var out []string
	depth := 0
	start := 0
	for i := 0; i < len(body); i++ {
		switch body[i] {
		case '{':
			if depth == 0 {
				start = i
			}
			depth++
		case '}':
			depth--
			if depth == 0 {
				out = append(out, body[start:i+1])
			}
		}
	}
	return out
}

func jsonField(body, name string) string {
	key := `"` + name + `":`
	i := strings.Index(body, key)
	if i < 0 {
		return ""
	}
	rest := body[i+len(key):]
	if len(rest) == 0 {
		return ""
	}
	if rest[0] == '"' {
		rest = rest[1:]
		j := strings.IndexByte(rest, '"')
		if j < 0 {
			return ""
		}
		return rest[:j]
	}
	j := 0
	for j < len(rest) && rest[j] != ',' && rest[j] != '}' {
		j++
	}
	return rest[:j]
}

func web(path string) string {
	return strings.TrimPrefix(path, "gno.land")
}
