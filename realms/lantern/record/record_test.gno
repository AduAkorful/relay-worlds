package record

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/tier/v1"
)

var (
	playerA  = testutils.TestAddress("player-a")
	playerB  = testutils.TestAddress("player-b")
	playerC  = testutils.TestAddress("player-c")
	playerD  = testutils.TestAddress("player-d")
	outsider = testutils.TestAddress("outsider")
	operator = address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
)

const (
	vault1 = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/vault/v1"
	vault2 = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/vault/v2"
	vault3 = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/vault/v3"
	lobby1 = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/lobby/v1"
	lobby2 = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/lobby/v2"
)

// lobbyOf is the Lobby each test Vault is allowed for. vault2 is a later Vault on the same Lobby.
// vault3 belongs to a replacement Lobby that restarts run numbering.
func lobbyOf(vault string) string {
	if vault == vault3 {
		return lobby2
	}
	return lobby1
}

func allow(cur realm, from address, path string) {
	testing.SetRealm(testing.NewUserRealm(from))
	AllowVault(cross(cur), path, lobbyOf(path))
}

func allowFor(cur realm, from address, path, lobby string) {
	testing.SetRealm(testing.NewUserRealm(from))
	AllowVault(cross(cur), path, lobby)
}

func allowAsCode(cur realm, pkgPath, path string) {
	testing.SetRealm(testing.NewCodeRealm(pkgPath))
	AllowVault(cross(cur), path, lobbyOf(path))
}

func drop(cur realm, from address, path string) {
	testing.SetRealm(testing.NewUserRealm(from))
	DropVault(cross(cur), path)
}

func write(cur realm, pkgPath string, id int64, draft ResultDraft) {
	testing.SetRealm(testing.NewCodeRealm(pkgPath))
	WriteResult(cross(cur), id, draft)
}

func finish(a, b address, tierID string, floors int, accept, end int64, misses, hints, hintSum int) ResultDraft {
	return ResultDraft{
		PlayerA: a, PlayerB: b, Tier: tierID, Split: true,
		Banked: floors, Reached: floors, Outcome: "finished",
		AcceptedAt: accept, EndedAt: end,
		Misses: misses, Hints: hints, HintSum: hintSum,
		Floors: tier.Floors(tierID),
	}
}

func TestRender_emptyRecord(t *testing.T) {
	uassert.True(t, strings.Contains(Render(""), "| **Gentle** | 0 |"))
	uassert.Equal(t, "[]", LeaderboardMode("gentle", true, 0, 10))
	uassert.False(t, HasWon(lobby1, 1))
	uassert.False(t, IsMember(lobby1, 1, playerA))
	uassert.Equal(t, int64(0), WonAt(lobby1, 1))
	uassert.Equal(t, 0, RankOf(lobby1, 1))
	uassert.Equal(t, "{}", PairBest(playerA, playerB, "gentle", true))
}

func TestAllowVault_operatorOnly(cur realm, t *testing.T) {
	uassert.AbortsWithMessage(t, cur, "Only the operator can change the allowlist.", func() {
		allow(cur, outsider, vault1)
	})
	uassert.AbortsWithMessage(t, cur, "Connect a wallet and call the record directly.", func() {
		allowAsCode(cur, vault1, vault1)
	})
	uassert.AbortsWithMessage(t, cur, "Only an allowed vault can write the record.", func() {
		write(cur, vault1, 1, finish(playerA, playerB, "gentle", 3, 10, 18, 0, 0, 0))
	})
	allow(cur, operator, vault1)
	uassert.AbortsWithMessage(t, cur, "That vault is already allowed.", func() {
		allow(cur, operator, vault1)
	})
}

func TestWriteResult_recordsAWinAndItsScore(cur realm, t *testing.T) {
	// 8 elapsed, 2 misses at 10, hint sum 45.
	draft := finish(playerA, playerB, "gentle", tier.Floors("gentle"), 10, 18, 2, 3, 45)
	write(cur, vault1, 1, draft)
	uassert.True(t, HasWon(lobby1, 1))
	uassert.True(t, IsMember(lobby1, 1, playerA))
	uassert.True(t, IsMember(lobby1, 1, playerB))
	uassert.False(t, IsMember(lobby1, 1, outsider))
	uassert.Equal(t, int64(18), WonAt(lobby1, 1))
	uassert.Equal(t, 1, RankOf(lobby1, 1))
	got := Result(lobby1, 1)
	uassert.True(t, strings.Contains(got, `"outcome":"finished"`))
	uassert.True(t, strings.Contains(got, `"elapsed":8`))
	uassert.True(t, strings.Contains(got, `"score":73`))
	uassert.True(t, strings.Contains(got, `"ranked":true`))
	uassert.True(t, strings.Contains(got, `"seats":{"a":"`+playerA.String()+`","b":"`+playerB.String()+`"}`))
	uassert.Equal(t, got, PairBest(playerB, playerA, "gentle", true))
	uassert.True(t, strings.Contains(LeaderboardMode("gentle", true, 0, 10), `"rank":1`))
	uassert.True(t, strings.Contains(Render("1"), "[!SUCCESS] Finished"))

	uassert.AbortsWithMessage(t, cur, "That run is already recorded.", func() {
		write(cur, vault1, 1, draft)
	})
}

func TestWriteResult_replacesAPersonalBest(cur realm, t *testing.T) {
	again := finish(playerB, playerA, "gentle", 3, 20, 21, 0, 0, 0)
	write(cur, vault1, 2, again)
	uassert.True(t, HasWon(lobby1, 2))
	uassert.Equal(t, 1, RankOf(lobby1, 2))
	uassert.Equal(t, 0, RankOf(lobby1, 1))
	uassert.True(t, strings.Contains(Result(lobby1, 1), `"ranked":false`))
	board := LeaderboardMode("gentle", true, 0, 10)
	uassert.False(t, strings.Contains(board, `"runID":1`))
	uassert.True(t, strings.Contains(board, `"runID":2`))
	uassert.Equal(t, Result(lobby1, 2), PairBest(playerA, playerB, "gentle", true))
}

func TestLeaderboard_floorsThenScore(cur realm, t *testing.T) {
	banked := ResultDraft{
		PlayerA: playerC, PlayerB: playerD, Tier: "gentle", Split: true,
		Banked: 2, Reached: 2, Outcome: "banked",
		AcceptedAt: 30, EndedAt: 40, Misses: 0, Hints: 0, HintSum: 0, Floors: 3,
	}
	write(cur, vault1, 3, banked)
	uassert.True(t, HasWon(lobby1, 3))
	uassert.Equal(t, 2, RankOf(lobby1, 3))
	uassert.Equal(t, 1, RankOf(lobby1, 2))

	// Same floors as run 1, lower score, so this pair ranks above it.
	sharper := finish(testutils.TestAddress("player-e"), testutils.TestAddress("player-f"), "gentle", 3, 50, 52, 0, 0, 0)
	write(cur, vault1, 4, sharper)
	uassert.Equal(t, 2, RankOf(lobby1, 4))
	uassert.Equal(t, 1, RankOf(lobby1, 2))
	uassert.Equal(t, 3, RankOf(lobby1, 3))
	page := LeaderboardMode("gentle", true, 1, 1)
	uassert.True(t, strings.Contains(page, `"runID":4`))
	uassert.True(t, strings.Contains(page, `"rank":2`))
}

func TestFailedRun_staysOffTheBoard(cur realm, t *testing.T) {
	failed := ResultDraft{
		PlayerA: playerA, PlayerB: playerB, Tier: "hard", Split: true,
		Banked: 0, Reached: 2, Outcome: "failed", Failed: "budget",
		AcceptedAt: 60, EndedAt: 70, Misses: 1, Hints: 1, HintSum: 15, Floors: 7,
	}
	write(cur, vault1, 5, failed)
	uassert.False(t, HasWon(lobby1, 5))
	uassert.True(t, IsMember(lobby1, 5, playerA))
	uassert.Equal(t, int64(0), WonAt(lobby1, 5))
	uassert.Equal(t, 0, RankOf(lobby1, 5))
	uassert.Equal(t, "[]", LeaderboardMode("hard", true, 0, 10))
	uassert.True(t, strings.Contains(Result(lobby1, 5), `"failed":"budget"`))
	uassert.True(t, strings.Contains(Result(lobby1, 5), `"score":35`))
}

func TestSecondVault_keepsExistingWins(cur realm, t *testing.T) {
	uassert.AbortsWithMessage(t, cur, "Only an allowed vault can write the record.", func() {
		write(cur, vault2, 6, finish(playerC, playerD, "standard", 5, 80, 90, 0, 0, 0))
	})
	allow(cur, operator, vault2)
	uassert.True(t, HasWon(lobby1, 1))
	write(cur, vault2, 6, finish(playerC, playerD, "standard", tier.Floors("standard"), 80, 90, 0, 0, 0))
	uassert.True(t, HasWon(lobby1, 6))
	uassert.Equal(t, 1, RankOf(lobby1, 6))
	uassert.True(t, strings.Contains(LeaderboardMode("standard", true, 0, 10), `"runID":6`))

	drop(cur, operator, vault2)
	uassert.AbortsWithMessage(t, cur, "Only an allowed vault can write the record.", func() {
		write(cur, vault2, 7, finish(playerC, playerD, "hard", 7, 90, 100, 0, 0, 0))
	})
	uassert.True(t, HasWon(lobby1, 6))
}

func TestWriteResult_refusesABadResult(cur realm, t *testing.T) {
	uassert.AbortsWithMessage(t, cur, "This tier keeps the clue split.", func() {
		open := finish(playerA, playerB, "standard", 5, 1, 2, 0, 0, 0)
		open.Split = false
		write(cur, vault1, 8, open)
	})
	uassert.AbortsWithMessage(t, cur, "A banked run stops before the last floor.", func() {
		write(cur, vault1, 8, ResultDraft{
			PlayerA: playerA, PlayerB: playerB, Tier: "gentle", Split: false,
			Banked: 3, Reached: 3, Outcome: "banked",
			AcceptedAt: 1, EndedAt: 2, Floors: 3,
		})
	})
	uassert.AbortsWithMessage(t, cur, "The finish is before the acceptance.", func() {
		write(cur, vault1, 8, finish(playerA, playerB, "gentle", 3, 5, 4, 0, 0, 0))
	})
	uassert.PanicsWithMessage(t, cur, "Run does not exist.", func() {
		Result(lobby1, 99)
	})
	uassert.PanicsWithMessage(t, cur, "Use a non-negative offset and a limit between 1 and 50.", func() {
		LeaderboardMode("gentle", true, 0, 0)
	})
}

func TestLeaderboard_modesAndTies(cur realm, t *testing.T) {
	open := finish(playerA, playerB, "gentle", 3, 80, 90, 0, 0, 0)
	open.Split = false
	write(cur, vault1, 30, open)
	later := open
	later.AcceptedAt = 81
	later.EndedAt = 91
	write(cur, vault1, 31, later)
	uassert.Equal(t, 1, RankOf(lobby1, 30))
	uassert.Equal(t, 0, RankOf(lobby1, 31))
	uassert.True(t, strings.Contains(LeaderboardMode("gentle", false, 0, 1), `"runID":30`))
	uassert.False(t, strings.Contains(LeaderboardMode("gentle", true, 0, 50), `"runID":30`))
	uassert.Equal(t, "[]", LeaderboardMode("gentle", false, 100, 50))
}

func TestLeaderboard_publicPageStopsAtOneHundred(cur realm, t *testing.T) {
	for i := 0; i < 101; i++ {
		serial := strconv.Itoa(i)
		a := testutils.TestAddress("board-page-a-" + serial)
		b := testutils.TestAddress("board-page-b-" + serial)
		write(cur, vault1, int64(1000+i), finish(a, b, "gentle", 3, 201, 202, 0, 0, 0))
	}
	lastPage := LeaderboardMode("gentle", true, 99, 50)
	uassert.Equal(t, 1, strings.Count(lastPage, `"runID":`))
	uassert.True(t, strings.Contains(lastPage, `"rank":100`))
	uassert.Equal(t, "[]", LeaderboardMode("gentle", true, 100, 50))
	uassert.True(t, HasWon(lobby1, 1100))
	uassert.Equal(t, 0, RankOf(lobby1, 1100))
}

func TestReplacementLobby_keepsRunNumbersApart(cur realm, t *testing.T) {
	allow(cur, operator, vault3)
	// The replacement Lobby restarts at run 1. Lobby v1's run 1 is untouched.
	write(cur, vault3, 1, finish(playerC, playerD, "hard", tier.Floors("hard"), 400, 410, 0, 0, 0))
	uassert.True(t, HasWon(lobby2, 1))
	uassert.True(t, IsMember(lobby2, 1, playerC))
	uassert.False(t, IsMember(lobby2, 1, playerA))
	uassert.True(t, IsMember(lobby1, 1, playerA))
	uassert.True(t, strings.Contains(Result(lobby1, 1), `"lobby":"`+lobby1+`"`))
	uassert.True(t, strings.Contains(Result(lobby2, 1), `"lobby":"`+lobby2+`"`))
	uassert.True(t, strings.Contains(Result(lobby2, 1), `"tier":"hard"`))
	uassert.Equal(t, 1, RankOf(lobby2, 1))
	uassert.True(t, strings.Contains(LeaderboardMode("hard", true, 0, 10), `"lobby":"`+lobby2+`","runID":1`))
	uassert.True(t, IsLobby(lobby2))
	uassert.False(t, IsLobby(vault3))
	page := Render("1")
	uassert.True(t, strings.Contains(page, "## From ["+strings.ReplaceAll(lobby1, "_", "\\_")+"]"))
	uassert.True(t, strings.Contains(page, "## From ["+strings.ReplaceAll(lobby2, "_", "\\_")+"]"))
	// A Vault bound to the replacement Lobby cannot write Lobby v1's runs.
	uassert.False(t, HasWon(lobby2, 2))
	uassert.AbortsWithMessage(t, cur, "That run is already recorded.", func() {
		write(cur, vault3, 1, finish(playerC, playerD, "hard", tier.Floors("hard"), 400, 410, 0, 0, 0))
	})
	uassert.AbortsWithMessage(t, cur, "A vault and its Lobby are separate realms.", func() {
		allowFor(cur, operator, lobby2, lobby2)
	})
}

func TestLeaderboard_morePointsRankFirst(cur realm, t *testing.T) {
	slow := finish(testutils.TestAddress("points-a"), testutils.TestAddress("points-b"), "gentle", 3, 200, 260, 0, 0, 0)
	slow.Split = false
	slow.Points = 50
	quick := finish(testutils.TestAddress("points-c"), testutils.TestAddress("points-d"), "gentle", 3, 200, 205, 0, 0, 0)
	quick.Split = false
	quick.Points = 30
	write(cur, vault1, 40, quick)
	write(cur, vault1, 41, slow)
	uassert.Equal(t, 1, RankOf(lobby1, 41))
	uassert.Equal(t, 2, RankOf(lobby1, 40))
	uassert.True(t, strings.Contains(Result(lobby1, 41), `"points":50`))
	uassert.AbortsWithMessage(t, cur, "A run has between 1 and 64 floors.", func() {
		none := finish(testutils.TestAddress("points-e"), testutils.TestAddress("points-f"), "gentle", 3, 1, 2, 0, 0, 0)
		none.Floors = 0
		write(cur, vault1, 42, none)
	})
}
