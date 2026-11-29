package hall

import (
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/duel/lobby/v1"
)

var (
	playerA = testutils.TestAddress("duel-a")
	playerB = testutils.TestAddress("duel-b")
	playerC = testutils.TestAddress("duel-c")
)

// at sets the block height and the block time in Unix seconds.
func at(height, unix int64) {
	ctx := testing.GetContext()
	ctx.Height = height
	ctx.Time = time.Unix(unix, 0)
	testing.SetContext(ctx)
}

// openRun is accepted at block time t0.
func openRun(cur realm, tierID string, height, t0 int64) int64 {
	at(t0/5-1, t0-5)
	testing.SetRealm(testing.NewUserRealm(playerA))
	id := lobby.CreateRun(cross(cur), playerB, tierID, false, 0, "")
	at(t0/5, t0)
	testing.SetRealm(testing.NewUserRealm(playerB))
	lobby.AcceptRun(cross(cur), id, "", "")
	return id
}

func move(cur realm, from address, id int64, uci string, unix int64) (string, string, string) {
	at(unix/5, unix)
	testing.SetRealm(testing.NewUserRealm(from))
	promo := ""
	if len(uci) == 5 {
		promo = uci[4:]
	}
	outcome, san, captured, _ := Move(cross(cur), id, uci[:2], uci[2:4], promo)
	return outcome, san, captured
}

// playAll alternates the seats from Player A, one move every 10 seconds.
func playAll(cur realm, id int64, t int64, moves ...string) (int64, string, string, string) {
	var outcome, san, captured string
	for i, uci := range moves {
		from := playerA
		if i%2 == 1 {
			from = playerB
		}
		t += 10
		outcome, san, captured = move(cur, from, id, uci, t)
	}
	return t, outcome, san, captured
}

func TestLobby_duelRunsAreOpen(cur realm, t *testing.T) {
	at(10, 1000)
	testing.SetRealm(testing.NewUserRealm(playerA))
	uassert.AbortsWithMessage(t, cur, "This world's runs are open. Nothing is hidden.", func() {
		lobby.CreateRun(cross(cur), playerB, "standard", true, 0, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
	})
	id := openRun(cur, "standard", 20, 2000)
	floor, room := Stage(id)
	uassert.Equal(t, 1, floor)
	uassert.Equal(t, "duel", room)
	uassert.True(t, Untouched(id, 1))
	uassert.True(t, strings.Contains(lobby.Tiers(), `"moveSeconds":60`))
	read := Board(id)
	uassert.True(t, strings.Contains(read, `"fen":"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"`))
	uassert.True(t, strings.Contains(read, `"seat":"a"`))
	uassert.True(t, strings.Contains(read, `"since":2000,"deadline":2060,"closes":2070`))
	uassert.True(t, strings.Contains(read, `"result":null`))
	uassert.True(t, strings.Contains(RoomLine(id), "**Move 1.** Player A moves for white."))
}

func TestMove_checkmateEndsTheGame(cur realm, t *testing.T) {
	id := openRun(cur, "gentle", 100, 10_000)
	_, outcome, san, captured := playAll(cur, id, 10_000, "e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6", "h5f7")
	uassert.Equal(t, "over", outcome)
	uassert.Equal(t, "Qxf7#", san)
	uassert.Equal(t, "p", captured)
	winner, how := Winner(id)
	uassert.Equal(t, "a", winner)
	uassert.Equal(t, "mate", how)
	_, room := Stage(id)
	uassert.Equal(t, "finale", room)
	uassert.Equal(t, 1, Cleared(id))
	read := Board(id)
	uassert.True(t, strings.Contains(read, `{"uci":"h5f7","san":"Qxf7#","captured":"p"}`))
	uassert.True(t, strings.Contains(read, `"result":{"winner":"a","how":"mate"`))
	uassert.True(t, strings.Contains(Replay(id, 1), "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#"))
	uassert.True(t, strings.Contains(Replay(id, 1), "Player A wins by checkmate."))
	uassert.AbortsWithMessage(t, cur, "The game is over.", func() {
		move(cur, playerB, id, "a7a6", 10_100)
	})
}

func TestMove_refusalsChangeNothing(cur realm, t *testing.T) {
	id := openRun(cur, "standard", 200, 20_000)
	uassert.AbortsWithMessage(t, cur, "Player A moves now.", func() {
		move(cur, playerB, id, "e7e5", 20_010)
	})
	uassert.AbortsWithMessage(t, cur, "Only a member of this run can move.", func() {
		move(cur, playerC, id, "e2e4", 20_010)
	})
	uassert.AbortsWithMessage(t, cur, "Name squares from a1 to h8.", func() {
		move(cur, playerA, id, "e2e9", 20_010)
	})
	uassert.AbortsWithMessage(t, cur, "That move is not legal.", func() {
		move(cur, playerA, id, "e2e5", 20_010)
	})
	uassert.AbortsWithMessage(t, cur, "Promote to a queen, rook, bishop or knight.", func() {
		move(cur, playerA, id, "e2e4k", 20_010)
	})
	uassert.AbortsWithMessage(t, cur, "That move is not legal.", func() {
		move(cur, playerA, id, "e2e4q", 20_010)
	})
	uassert.True(t, Untouched(id, 1))
	move(cur, playerA, id, "e2e4", 20_010)
	read := Board(id)
	uassert.True(t, strings.Contains(read, `"seat":"b"`))
	uassert.True(t, strings.Contains(read, `"since":20010`))
}

func TestClock_lateMoveRefusedThenClaimed(cur realm, t *testing.T) {
	id := openRun(cur, "standard", 300, 30_000)
	move(cur, playerA, id, "e2e4", 30_050)
	// B's move closes at 30_050 + 60 + 10. A move at the last second of the grace still lands.
	move(cur, playerB, id, "e7e5", 30_120)
	// A's move closes at 30_120 + 70. A is to move, so only B may claim, and only after that.
	at(30_190/5, 30_190)
	testing.SetRealm(testing.NewUserRealm(playerA))
	uassert.AbortsWithMessage(t, cur, "Only the waiting player can claim the game.", func() {
		ClaimTime(cross(cur), id)
	})
	testing.SetRealm(testing.NewUserRealm(playerB))
	uassert.AbortsWithMessage(t, cur, "The clock has not run out.", func() {
		ClaimTime(cross(cur), id)
	})
	uassert.AbortsWithMessage(t, cur, "Too late. The move time and the grace have passed.", func() {
		move(cur, playerA, id, "g1f3", 30_191)
	})
	at(30_191/5, 30_191)
	testing.SetRealm(testing.NewUserRealm(playerB))
	uassert.Equal(t, "over", ClaimTime(cross(cur), id))
	winner, how := Winner(id)
	uassert.Equal(t, "b", winner)
	uassert.Equal(t, "time", how)
	uassert.True(t, strings.Contains(Replay(id, 1), "Player B wins on time."))
}

func TestClock_theWaitingPlayerClaims(cur realm, t *testing.T) {
	id := openRun(cur, "hard", 400, 40_000)
	move(cur, playerA, id, "d2d4", 40_010)
	// B is to move, so A waits. Hard closes after 30 + 10 seconds.
	at(40_050/5, 40_050)
	testing.SetRealm(testing.NewUserRealm(playerA))
	uassert.AbortsWithMessage(t, cur, "The clock has not run out.", func() {
		ClaimTime(cross(cur), id)
	})
	at(40_051/5, 40_051)
	testing.SetRealm(testing.NewUserRealm(playerA))
	uassert.Equal(t, "over", ClaimTime(cross(cur), id))
	winner, how := Winner(id)
	uassert.Equal(t, "a", winner)
	uassert.Equal(t, "time", how)
	reason, _, ended := Ended(id)
	uassert.False(t, ended)
	uassert.Equal(t, "", reason)
}

func TestDraws_offerAcceptAndDecline(cur realm, t *testing.T) {
	id := openRun(cur, "gentle", 500, 50_000)
	move(cur, playerA, id, "e2e4", 50_010)
	at(50_011/5, 50_011)
	testing.SetRealm(testing.NewUserRealm(playerA))
	uassert.Equal(t, "offered", OfferDraw(cross(cur), id))
	uassert.AbortsWithMessage(t, cur, "You have already offered a draw.", func() { OfferDraw(cross(cur), id) })
	uassert.AbortsWithMessage(t, cur, "There is no draw offer to accept.", func() { AcceptDraw(cross(cur), id) })
	uassert.True(t, strings.Contains(Board(id), `"drawOffer":"a"`))
	// B moves instead, which declines the offer.
	move(cur, playerB, id, "e7e5", 50_020)
	uassert.True(t, strings.Contains(Board(id), `"drawOffer":""`))
	at(50_021/5, 50_021)
	testing.SetRealm(testing.NewUserRealm(playerB))
	OfferDraw(cross(cur), id)
	testing.SetRealm(testing.NewUserRealm(playerA))
	uassert.Equal(t, "over", AcceptDraw(cross(cur), id))
	winner, how := Winner(id)
	uassert.Equal(t, "", winner)
	uassert.Equal(t, "agreed", how)
}

func TestResign_givesTheOtherSeatTheGame(cur realm, t *testing.T) {
	id := openRun(cur, "gentle", 600, 60_000)
	at(60_005/5, 60_005)
	testing.SetRealm(testing.NewUserRealm(playerB))
	uassert.Equal(t, "over", Resign(cross(cur), id))
	winner, how := Winner(id)
	uassert.Equal(t, "a", winner)
	uassert.Equal(t, "resign", how)
	uassert.AbortsWithMessage(t, cur, "The game is over.", func() { Resign(cross(cur), id) })
}

func TestRepetition_drawsTheThirdTime(cur realm, t *testing.T) {
	id := openRun(cur, "gentle", 700, 70_000)
	// The opening position returns after the fourth and the eighth move.
	_, outcome, _, _ := playAll(cur, id, 70_000, "g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1")
	uassert.Equal(t, "moved", outcome)
	outcome, _, _ = move(cur, playerB, id, "f6g8", 70_080)
	uassert.Equal(t, "over", outcome)
	winner, how := Winner(id)
	uassert.Equal(t, "", winner)
	uassert.Equal(t, "repetition", how)
}

func TestFloorContract_hasNothingToBankOrSettle(cur realm, t *testing.T) {
	id := openRun(cur, "gentle", 800, 80_000)
	uassert.Equal(t, 1, Floors("hard"))
	uassert.Equal(t, 0, Budget("standard"))
	uassert.Equal(t, int64(0), Points(id))
	uassert.False(t, BudgetExpired(id, 1))
	_, open := BankOpen(id)
	uassert.False(t, open)
	at(80_001/5, 80_001)
	testing.SetRealm(testing.NewUserRealm(playerA))
	uassert.AbortsWithMessage(t, cur, "A duel never fails. Claim the game on time instead.", func() {
		Settle(cross(cur), id, "")
	})
}
