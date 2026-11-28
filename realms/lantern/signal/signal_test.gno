package signal

import (
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/puzzle/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/lobby/v1"
)

var (
	playerA = testutils.TestAddress("player-a")
	playerB = testutils.TestAddress("player-b")
	playerC = testutils.TestAddress("player-c")
	playerD = testutils.TestAddress("player-d")
)

const (
	pubA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	pubB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
)

func create(cur realm, from, invited address, tierID string, split bool, pub string, height int64) int64 {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	return lobby.CreateRun(cross(cur), invited, tierID, split, 0, pub)
}

func accept(cur realm, from address, id int64, pub, anchor string, height int64) {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	lobby.AcceptRun(cross(cur), id, pub, anchor)
}

func solve(cur realm, from address, id int64, floor int, answer, key string, height int64) (string, string) {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	return Solve(cross(cur), id, floor, answer, key)
}

func hint(cur realm, from address, id int64, floor int) (string, string) {
	testing.SetRealm(testing.NewUserRealm(from))
	return Hint(cross(cur), id, floor)
}

func settle(cur realm, from address, id int64, reason string) {
	testing.SetRealm(testing.NewUserRealm(from))
	Settle(cross(cur), id, reason)
}

func markSequence(cur realm, id int64, floor int, height int64) {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewCodeRealm(switchPath()))
	NoteSequence(cross(cur), id, floor)
}

func chain() (k0, k1, k2 string) {
	raw2 := []byte("floor-two-key-material-32bytes!!")
	sum1 := sha256.Sum256(raw2)
	sum0 := sha256.Sum256(sum1[:])
	return hex.EncodeToString(sum0[:]), hex.EncodeToString(sum1[:]), hex.EncodeToString(raw2)
}

func word(id int64, floor int, key []byte, tierID string) string {
	return puzzle.GenerateCode(puzzle.Seed([]byte(Salt), id, floor), key, tierID, floor).Word
}

func TestSolve_openRunMissesThenAdvances(cur realm, t *testing.T) {
	id := create(cur, playerA, playerB, "gentle", false, "", 10)
	uassert.AbortsWithMessage(t, cur, "This run is not ready.", func() {
		solve(cur, playerA, id, 1, "NOPE", "", 11)
	})
	accept(cur, playerB, id, "", "", 12)

	outcome, reason := solve(cur, playerA, id, 1, "nope", "", 13)
	uassert.Equal(t, "miss", outcome)
	uassert.Equal(t, "That code is incorrect.", reason)
	_, _, _, _, _, _, _, order := Floor(id, 1)
	uassert.Equal(t, "", order)
	outcome, reason = hint(cur, playerB, id, 1)
	uassert.Equal(t, "hint", outcome)
	uassert.Equal(t, "", reason)

	answer := word(id, 1, puzzle.OpenKey(), "gentle")
	uassert.AbortsWithMessage(t, cur, "Only Player A can solve the Signal Room on this floor.", func() {
		solve(cur, playerB, id, 1, answer, "", 14)
	})
	outcome, reason = solve(cur, playerA, id, 1, strings.ToLower(answer), "", 15)
	uassert.Equal(t, "advanced", outcome)
	uassert.Equal(t, "", reason)
	_, _, _, _, codeAt, _, revealed, order := Floor(id, 1)
	uassert.Equal(t, int64(15), codeAt)
	uassert.Equal(t, hex.EncodeToString(puzzle.OpenKey()), revealed)
	made := puzzle.GenerateOrderFor(puzzle.Seed([]byte(Salt), id, 1), answer, "gentle", 1)
	uassert.Equal(t, puzzle.DescribeOrder(made), order)
	clue := GetClue(id, 1)
	uassert.True(t, strings.HasPrefix(clue, answer+"|"))
	uassert.True(t, strings.Contains(clue, "\n"+order))
}

func TestSolve_splitKeyIsARefusal(cur realm, t *testing.T) {
	k0, k1, _ := chain()
	id := create(cur, playerA, playerB, "gentle", true, pubA, 20)
	accept(cur, playerB, id, pubB, k0, 21)
	uassert.AbortsWithMessage(t, cur, "That floor key doesn't match this run.", func() {
		solve(cur, playerA, id, 1, "NOPE", pubA, 22)
	})
	miss, _, _, _, _, _, revealed, _ := Floor(id, 1)
	uassert.Equal(t, 0, miss)
	uassert.Equal(t, "", revealed)

	outcome, reason := solve(cur, playerA, id, 1, "NOPE", k1, 23)
	uassert.Equal(t, "miss", outcome)
	uassert.Equal(t, "That code is incorrect.", reason)
	head, _ := lobby.Head(id)
	uassert.Equal(t, k1, head)
	_, _, _, _, _, _, revealed, order := Floor(id, 1)
	uassert.Equal(t, k1, revealed)
	uassert.Equal(t, "", order)

	answer := word(id, 1, mustDecode(k1), "gentle")
	outcome, _ = solve(cur, playerA, id, 1, answer, k1, 24)
	uassert.Equal(t, "advanced", outcome)
}

func TestSolve_floorTwoSwapsTheRole(cur realm, t *testing.T) {
	k0, k1, k2 := chain()
	id := create(cur, playerC, playerD, "gentle", true, pubA, 30)
	accept(cur, playerD, id, pubB, k0, 31)
	answer := word(id, 1, mustDecode(k1), "gentle")
	outcome, _ := solve(cur, playerC, id, 1, answer, k1, 32)
	uassert.Equal(t, "advanced", outcome)
	markSequence(cur, id, 1, 33)
	uassert.Equal(t, 1, Cleared(id))
	floor, room := Stage(id)
	uassert.Equal(t, 2, floor)
	uassert.Equal(t, "code", room)

	next := word(id, 2, mustDecode(k2), "gentle")
	uassert.AbortsWithMessage(t, cur, "Only Player B can solve the Signal Room on this floor.", func() {
		solve(cur, playerC, id, 2, next, k2, 34)
	})
	outcome, _ = solve(cur, playerD, id, 2, next, k2, 35)
	uassert.Equal(t, "advanced", outcome)
}

func TestHint_stopsAtTheTier(cur realm, t *testing.T) {
	k0, _, _ := chain()
	id := create(cur, playerA, playerB, "hard", true, pubA, 40)
	accept(cur, playerB, id, pubB, k0, 41)
	for i := 0; i < 1; i++ {
		outcome, reason := hint(cur, playerB, id, 1)
		uassert.Equal(t, "hint", outcome)
		uassert.Equal(t, "", reason)
	}
	uassert.AbortsWithMessage(t, cur, "No hints are left for this room.", func() {
		hint(cur, playerA, id, 1)
	})
	uassert.AbortsWithMessage(t, cur, "Only a member of this run can take a hint.", func() {
		hint(cur, testutils.TestAddress("outsider"), id, 1)
	})
}

func TestSolve_attemptsEndTheRun(cur realm, t *testing.T) {
	k0, k1, _ := chain()
	id := create(cur, playerA, playerB, "hard", true, pubA, 50)
	accept(cur, playerB, id, pubB, k0, 51)
	var outcome, reason string
	for i := 0; i < 3; i++ {
		outcome, reason = solve(cur, playerA, id, 1, "NOPE", k1, int64(52+i))
	}
	uassert.Equal(t, "miss", outcome)
	uassert.Equal(t, "That code is incorrect.", reason)
	why, floor, yes := Ended(id)
	uassert.True(t, yes)
	uassert.Equal(t, "attempts", why)
	uassert.Equal(t, 1, floor)
	uassert.AbortsWithMessage(t, cur, "This run has ended.", func() {
		solve(cur, playerA, id, 1, "NOPE", k1, 60)
	})
}

func TestSolve_budgetCommitsThenRefuses(cur realm, t *testing.T) {
	k0, k1, _ := chain()
	id := create(cur, playerA, playerB, "hard", true, pubA, 100)
	accept(cur, playerB, id, pubB, k0, 100)
	outcome, reason := solve(cur, playerA, id, 1, "NOPE", k1, 180)
	uassert.Equal(t, "ended", outcome)
	uassert.Equal(t, "This run has ended.", reason)
	why, _, yes := Ended(id)
	uassert.True(t, yes)
	uassert.Equal(t, "budget", why)
	miss, _, _, _, _, _, _, _ := Floor(id, 1)
	uassert.Equal(t, 0, miss)
	uassert.AbortsWithMessage(t, cur, "This run has ended.", func() {
		solve(cur, playerA, id, 1, "NOPE", k1, 181)
	})
}

func TestSettle_lostKeysAreAMembersCall(cur realm, t *testing.T) {
	id := create(cur, playerA, playerB, "gentle", false, "", 70)
	accept(cur, playerB, id, "", "", 71)
	uassert.AbortsWithMessage(t, cur, "This run has not ended.", func() {
		settle(cur, playerA, id, "")
	})
	uassert.AbortsWithMessage(t, cur, "Only split runs can end for lost keys.", func() {
		settle(cur, playerA, id, "keys")
	})
	k0, _, _ := chain()
	sealed := create(cur, playerA, playerB, "standard", true, pubA, 72)
	accept(cur, playerB, sealed, pubB, k0, 73)
	uassert.AbortsWithMessage(t, cur, "Only a member of this run can settle lost keys.", func() {
		settle(cur, testutils.TestAddress("outsider"), sealed, "keys")
	})
	settle(cur, playerA, sealed, "keys")
	why, _, yes := Ended(sealed)
	uassert.True(t, yes)
	uassert.Equal(t, "keys", why)
	uassert.PanicsWithMessage(t, cur, "This run's floors are sealed.", func() {
		GetClue(sealed, 1)
	})
}

func noteAs(cur realm, path string, id int64, floor int) {
	testing.SetRealm(testing.NewCodeRealm(path))
	NoteSequence(cross(cur), id, floor)
}

func solveAsCode(cur realm, path string, id int64) {
	testing.SetRealm(testing.NewCodeRealm(path))
	Solve(cross(cur), id, 1, "NOPE", "")
}

func TestCalls_areDirect(cur realm, t *testing.T) {
	id := create(cur, playerA, playerB, "gentle", false, "", 90)
	accept(cur, playerB, id, "", "", 91)
	uassert.AbortsWithMessage(t, cur, "The Switch Room records the switches.", func() {
		noteAs(cur, "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/lobby/v1", id, 1)
	})
	uassert.AbortsWithMessage(t, cur, "Connect a wallet and call the Signal Room directly.", func() {
		solveAsCode(cur, switchPath(), id)
	})
}

func TestSeal_stopsTheNextFloor(cur realm, t *testing.T) {
	id := create(cur, playerA, playerB, "gentle", false, "", 300)
	accept(cur, playerB, id, "", "", 301)
	answer := word(id, 1, puzzle.OpenKey(), "gentle")
	outcome, _ := solve(cur, playerA, id, 1, answer, "", 302)
	uassert.Equal(t, "advanced", outcome)
	markSequence(cur, id, 1, 303)
	uassert.AbortsWithMessage(t, cur, "The Vault seals a banked run.", func() {
		testing.SetRealm(testing.NewUserRealm(playerA))
		Seal(cross(cur), id, 1)
	})
	testing.SetRealm(testing.NewCodeRealm(doorPath()))
	Seal(cross(cur), id, 1)
	floor, room := Stage(id)
	uassert.Equal(t, 1, floor)
	uassert.Equal(t, "banked", room)
	uassert.AbortsWithMessage(t, cur, "The floors are clear.", func() {
		solve(cur, playerB, id, 2, "NOPE", "", 304)
	})
	uassert.True(t, strings.Contains(GetClue(id, 1), answer))
	uassert.PanicsWithMessage(t, cur, "The floors are clear.", func() {
		GetClue(id, 2)
	})
}

func TestIntegrity_anotherRunCannotUseThisWord(cur realm, t *testing.T) {
	first := create(cur, playerA, playerB, "gentle", false, "", 400)
	accept(cur, playerB, first, "", "", 401)
	second := create(cur, playerC, playerD, "gentle", false, "", 402)
	accept(cur, playerD, second, "", "", 403)

	clue := GetClue(first, 1)
	uassert.False(t, strings.Contains(clue, "\n"), "the order stays hidden until the code is solved")
	left := word(first, 1, puzzle.OpenKey(), "gentle")
	right := word(second, 1, puzzle.OpenKey(), "gentle")
	uassert.True(t, left != right, "the seed includes the run")

	uassert.AbortsWithMessage(t, cur, "Only Player A can solve the Signal Room on this floor.", func() {
		solve(cur, playerC, first, 1, left, "", 404)
	})
	uassert.AbortsWithMessage(t, cur, "Play the floors in order.", func() {
		solve(cur, playerB, first, 2, left, "", 405)
	})

	outcome, reason := solve(cur, playerC, second, 1, left, "", 406)
	uassert.Equal(t, "miss", outcome)
	uassert.Equal(t, "That code is incorrect.", reason)
	miss, _, _, _, _, _, _, order := Floor(second, 1)
	uassert.Equal(t, 1, miss)
	uassert.Equal(t, "", order)

	outcome, _ = solve(cur, playerA, first, 1, left, "", 407)
	uassert.Equal(t, "advanced", outcome)
	_, _, _, _, _, _, _, order = Floor(first, 1)
	uassert.True(t, permutation(order, 4), order)
}

func TestSettle_anyoneRecordsAPassedBudget(cur realm, t *testing.T) {
	k0, _, _ := chain()
	id := create(cur, playerA, playerB, "hard", true, pubA, 500)
	accept(cur, playerB, id, pubB, k0, 500)
	testing.SetHeight(580)
	settle(cur, testutils.TestAddress("budget-outsider"), id, "")
	why, floor, yes := Ended(id)
	uassert.True(t, yes)
	uassert.Equal(t, "budget", why)
	uassert.Equal(t, 1, floor)
}

func permutation(order string, n int) bool {
	parts := strings.Split(order, " ")
	if len(parts) != n {
		return false
	}
	seen := map[string]bool{}
	for _, part := range parts {
		if seen[part] {
			return false
		}
		value, err := strconv.Atoi(part)
		if err != nil || value < 1 || value > n {
			return false
		}
		seen[part] = true
	}
	return len(seen) == n
}

func TestPuzzleVersion_matchesTheLibrary(t *testing.T) {
	uassert.Equal(t, puzzle.PuzzleVersion(), PuzzleVersion())
	uassert.True(t, strings.Contains(Tiers(), `"id":"gentle"`))
}

func mustDecode(text string) []byte {
	raw, err := hex.DecodeString(text)
	if err != nil {
		panic(err)
	}
	return raw
}
