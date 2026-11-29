package play

import (
	"strconv"
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/duel/hall/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/duel/hub/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/duel/lobby/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/duel/record/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/duel/vault/v1"
	"gno.land/r/g1vfhkuatn94c82cnvd9eksetjta047h6l4aup75/relay_worlds/duel/bonus/v1"
)

var (
	playerA = testutils.TestAddress("duel-play-a")
	playerB = testutils.TestAddress("duel-play-b")
)

const (
	lobbyPath = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/duel/lobby/v1"
	vaultPath = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/duel/vault/v1"
)

var listed bool

func at(unix int64) {
	ctx := testing.GetContext()
	ctx.Height = unix / 5
	ctx.Time = time.Unix(unix, 0)
	testing.SetContext(ctx)
}

func allow(cur realm) {
	if listed {
		return
	}
	testing.SetRealm(testing.NewUserRealm(address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")))
	record.AllowVault(cross(cur), vaultPath, lobbyPath)
	listed = true
}

func openRun(cur realm, tierID string, t0 int64) int64 {
	at(t0 - 5)
	testing.SetRealm(testing.NewUserRealm(playerA))
	id := lobby.CreateRun(cross(cur), playerB, tierID, false, 0, "")
	at(t0)
	testing.SetRealm(testing.NewUserRealm(playerB))
	lobby.AcceptRun(cross(cur), id, "", "")
	return id
}

func playAll(cur realm, id, t int64, moves ...string) int64 {
	for i, uci := range moves {
		from := playerA
		if i%2 == 1 {
			from = playerB
		}
		t += 10
		at(t)
		testing.SetRealm(testing.NewUserRealm(from))
		hall.Move(cross(cur), id, uci[:2], uci[2:4], "")
	}
	return t
}

func TestProgress_followsTheGame(cur realm, t *testing.T) {
	id := openRun(cur, "standard", 10_000)
	got := hub.Progress(id)
	uassert.True(t, strings.Contains(got, `"stage":"duel"`))
	uassert.True(t, strings.Contains(got, `"detail":{"fen":"rnbqkbnr`))
	page := hub.Render(strconv.FormatInt(id, 10))
	uassert.True(t, strings.Contains(page, "Player A moves for white."))
	uassert.False(t, strings.Contains(page, "Bank the floors cleared so far"))
}

func TestOpenVault_recordsTheWinner(cur realm, t *testing.T) {
	allow(cur)
	id := openRun(cur, "gentle", 20_000)
	testing.SetRealm(testing.NewUserRealm(playerA))
	uassert.AbortsWithMessage(t, cur, "Play the floors in order.", func() {
		vault.OpenVault(cross(cur), id)
	})
	end := playAll(cur, id, 20_000, "f2f3", "e7e5", "g2g4", "d8h4")
	winner, how := hall.Winner(id)
	uassert.Equal(t, "b", winner)
	uassert.Equal(t, "mate", how)
	uassert.True(t, strings.Contains(hub.Render(strconv.FormatInt(id, 10)), "**The game is over.**"))
	at(end + 30)
	testing.SetRealm(testing.NewUserRealm(playerA))
	outcome, _ := vault.OpenVault(cross(cur), id)
	uassert.Equal(t, "opened", outcome)
	got := record.Result(lobbyPath, id)
	uassert.True(t, strings.Contains(got, `"outcome":"finished"`))
	uassert.True(t, strings.Contains(got, `"winner":"b","how":"mate"`))
	uassert.True(t, record.HasWon(lobbyPath, id))
	uassert.Equal(t, 0, record.RankOf(lobbyPath, id))
	uassert.Equal(t, "[]", record.LeaderboardMode("gentle", false, 0, 10))
	table := record.Standings("gentle", 0, 10)
	uassert.True(t, strings.HasPrefix(table, `[{"rank":1,"player":"`+playerB.String()+`","wins":1,"draws":0,"losses":0,"points":2}`))
	uassert.True(t, strings.Contains(record.StandingOf(playerA, "gentle"), `"losses":1`))
	uassert.True(t, strings.Contains(hub.Render("board/gentle"), "1 won, 0 drawn, 0 lost · 2 points"))
	// The guest room admits both seats of a game that was played out.
	testing.SetRealm(testing.NewUserRealm(playerA))
	bonus.Enter(cross(cur), lobbyPath, id)
	uassert.True(t, bonus.HasEntered(lobbyPath, id))
	uassert.True(t, strings.Contains(bonus.Epilogue(lobbyPath, id), "wall"))

	// A second game between the same players, drawn, adds to both rows.
	second := openRun(cur, "gentle", 30_000)
	at(30_010)
	testing.SetRealm(testing.NewUserRealm(playerA))
	hall.OfferDraw(cross(cur), second)
	testing.SetRealm(testing.NewUserRealm(playerB))
	hall.AcceptDraw(cross(cur), second)
	vault.OpenVault(cross(cur), second)
	uassert.True(t, strings.Contains(record.StandingOf(playerB, "gentle"), `"wins":1,"draws":1,"losses":0,"points":3`))
	uassert.True(t, strings.Contains(record.StandingOf(playerA, "gentle"), `"wins":0,"draws":1,"losses":1,"points":1`))
}
