package switch_room

import (
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/puzzle/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/lobby/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/signal/v1"
)

var (
	playerA = testutils.TestAddress("player-a")
	playerB = testutils.TestAddress("player-b")
)

func create(cur realm, from, invited address, height int64) int64 {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	return lobby.CreateRun(cross(cur), invited, "gentle", false, 0, "")
}

func accept(cur realm, from address, id int64, height int64) {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	lobby.AcceptRun(cross(cur), id, "", "")
}

func solveCode(cur realm, from address, id int64, height int64) {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	answer := puzzle.GenerateCode(puzzle.Seed([]byte(signal.Salt), id, 1), puzzle.OpenKey(), "gentle", 1).Word
	outcome, _ := signal.Solve(cross(cur), id, 1, answer, "")
	if outcome != "advanced" {
		panic(outcome)
	}
}

func switches(cur realm, from address, id int64, floor int, order string, height int64) (string, string) {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	return SetSwitches(cross(cur), id, floor, order, "")
}

func TestPuzzleVersion_matchesTheLibrary(t *testing.T) {
	uassert.Equal(t, puzzle.PuzzleVersion(), PuzzleVersion())
	uassert.True(t, strings.Contains(Tiers(), `"id":"hard"`))
}

func TestSetSwitches_missThenTheCreatedOrder(cur realm, t *testing.T) {
	id := create(cur, playerA, playerB, 10)
	accept(cur, playerB, id, 11)
	uassert.AbortsWithMessage(t, cur, "Play the floors in order.", func() {
		switches(cur, playerB, id, 1, "1 2 3 4", 12)
	})
	solveCode(cur, playerA, id, 13)
	_, _, _, _, _, _, _, order := signal.Floor(id, 1)
	uassert.True(t, order != "")

	outcome, reason := switches(cur, playerB, id, 1, "9 9 9 9", 14)
	uassert.Equal(t, "miss", outcome)
	uassert.Equal(t, "That switch order is incorrect.", reason)
	_, misses, _, _, _, _, _, _ := signal.Floor(id, 1)
	uassert.Equal(t, 1, misses)

	uassert.AbortsWithMessage(t, cur, "Only Player B can set the switches on this floor.", func() {
		switches(cur, playerA, id, 1, order, 15)
	})
	outcome, reason = switches(cur, playerB, id, 1, " "+order+" ", 16)
	uassert.Equal(t, "advanced", outcome)
	uassert.Equal(t, "", reason)
	uassert.Equal(t, 1, signal.Cleared(id))
	outcome, _ = switches(cur, playerB, id, 1, order, 17)
	uassert.Equal(t, "advanced", outcome)
}

func takeHint(cur realm, from address, id int64, floor int) (string, string) {
	testing.SetRealm(testing.NewUserRealm(from))
	return Hint(cross(cur), id, floor)
}

func TestHint_waitsForTheCode(cur realm, t *testing.T) {
	id := create(cur, playerA, playerB, 20)
	accept(cur, playerB, id, 21)
	uassert.AbortsWithMessage(t, cur, "That room is not open.", func() {
		takeHint(cur, playerA, id, 1)
	})
	solveCode(cur, playerA, id, 22)
	outcome, reason := takeHint(cur, playerA, id, 1)
	uassert.Equal(t, "hint", outcome)
	uassert.Equal(t, "", reason)
	_, _, _, hints, _, _, _, _ := signal.Floor(id, 1)
	uassert.Equal(t, 1, hints)
}
