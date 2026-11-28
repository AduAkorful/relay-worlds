// Package switch_room is a world's Switch Room, one order per floor.
// The order is the one the Signal Room created when the code was solved.
// A wrong order is a miss and is returned. The floor record stays in the Signal Room.
package switch_room

import (
	"strconv"
	"strings"

	chainpkg "chain"

	"gno.land/p/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/puzzle/v1"
	"gno.land/p/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/run/v1"
	"gno.land/p/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/tier/v1"
	"gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/lantern/lobby/v1"
	"gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/lantern/signal/v1"
)

// SetSwitches checks the floor's order. A wrong order is returned as a miss.
// outcome is "advanced" or "miss". key is empty on an open run.
func SetSwitches(cur realm, runID int64, floor int, order, key string) (outcome, reason string) {
	defer func() {
		if outcome == "miss" {
			if _, _, ended := signal.Ended(runID); ended {
				chainpkg.Emit("RunMove", "runID", strconv.FormatInt(runID, 10), "action", "SetSwitches", "outcome", "ended", "reason", "That order was incorrect. The run reached its attempt limit.")
				return
			}
		}
		chainpkg.Emit("RunMove", "runID", strconv.FormatInt(runID, 10), "action", "SetSwitches", "outcome", outcome, "reason", reason)
	}()
	caller := requireUser(cur)
	playerA, playerB, tierID := readyRun(runID)
	signal.RefuseKept(runID)
	if floor < 1 || floor > tier.Floors(tierID) {
		panic("That floor is outside this tier.")
	}
	actor := run.Seat(floor, run.Sequence)
	if !run.MayAct(floor, run.Sequence, seatOf(playerA, playerB, caller)) {
		panic(switchRefusal(actor))
	}
	_, _, _, _, codeAt, sequenceAt, _, _ := signal.Floor(runID, floor)
	if sequenceAt != 0 {
		return "advanced", ""
	}
	if codeAt == 0 {
		panic("Play the floors in order.")
	}
	expected, _, _, budgetEnded := signal.OpenSequence(cross(cur), runID, floor)
	if budgetEnded {
		return "ended", "This run has ended."
	}
	signal.MatchKey(runID, floor, key)
	if strings.Join(strings.Fields(order), " ") != expected {
		signal.AddSequenceMiss(cross(cur), runID, floor)
		return "miss", "That switch order is incorrect."
	}
	signal.NoteSequence(cross(cur), runID, floor)
	return "advanced", ""
}

// Hint records the next hint level for the open switch room. Either seat may call it.
// outcome is "hint" or "ended".
func Hint(cur realm, runID int64, floor int) (outcome, reason string) {
	defer func() {
		chainpkg.Emit("RunMove", "runID", strconv.FormatInt(runID, 10), "action", "Hint", "outcome", outcome, "reason", reason)
	}()
	caller := requireUser(cur)
	playerA, playerB, tierID := readyRun(runID)
	signal.RefuseKept(runID)
	if floor < 1 || floor > tier.Floors(tierID) {
		panic("That floor is outside this tier.")
	}
	if _, ok := run.SeatOf(playerA, playerB, caller); !ok {
		panic("Only a member of this run can take a hint.")
	}
	_, _, _, _, codeAt, sequenceAt, _, _ := signal.Floor(runID, floor)
	if codeAt == 0 || sequenceAt != 0 {
		panic("That room is not open.")
	}
	_, budgetEnded := signal.NoteSequenceHint(cross(cur), runID, floor)
	if budgetEnded {
		return "ended", "This run has ended."
	}
	return "hint", ""
}

// PuzzleVersion is the generator fingerprint.
func PuzzleVersion() string { return puzzle.PuzzleVersion() }

// Tiers is the difficulty table.
func Tiers() string { return tier.Tiers() }

// Render shows whether the switch room is open for a run.
func Render(path string) string {
	page := "# Switch Room\n\n"
	if path == "" {
		return page + "Open a run from the Signal Room, then add a colon and its number to this page.\n"
	}
	id, err := strconv.ParseInt(path, 10, 64)
	if err != nil || id < 1 || strconv.FormatInt(id, 10) != path {
		return page + "Run does not exist.\n"
	}
	if _, _, _, _, _, _, exists := lobby.GetRun(id); !exists {
		return page + "Run does not exist.\n"
	}
	floor, room := signal.Stage(id)
	return page + "## Run " + path + "\n\nFloor " + strconv.Itoa(floor) + " · " + room + "\n"
}

func readyRun(runID int64) (playerA, playerB address, tierID string) {
	var split, accepted, ready, exists bool
	playerA, playerB, tierID, split, accepted, ready, exists = lobby.GetRun(runID)
	_ = split
	_ = accepted
	if !exists {
		panic("Run does not exist.")
	}
	if !ready {
		panic("This run is not ready.")
	}
	return playerA, playerB, tierID
}

func requireUser(cur realm) address {
	if !cur.IsCurrent() || !cur.Previous().IsUserCall() {
		panic("Connect a wallet and call the Switch Room directly.")
	}
	return cur.Previous().Address()
}

func seatOf(playerA, playerB, caller address) string {
	seat, _ := run.SeatOf(playerA, playerB, caller)
	return seat
}

func switchRefusal(actor string) string {
	if actor == run.SeatA {
		return "Only Player A can set the switches on this floor."
	}
	return "Only Player B can set the switches on this floor."
}
