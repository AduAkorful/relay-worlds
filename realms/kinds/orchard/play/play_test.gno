package play

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/orchard/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/orchard/hillside/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/orchard/hub/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/orchard/lobby/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/orchard/record/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/orchard/vault/v1"
)

var (
	playerA = testutils.TestAddress("orchard-play-a")
	playerB = testutils.TestAddress("orchard-play-b")
)

const (
	lobbyPath = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/orchard/lobby/v1"
	vaultPath = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/orchard/vault/v1"
)

var listed bool

func allow(cur realm) {
	if listed {
		return
	}
	testing.SetRealm(testing.NewUserRealm(address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")))
	record.AllowVault(cross(cur), vaultPath, lobbyPath)
	listed = true
}

func openRun(cur realm, height int64) int64 {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(playerA))
	id := lobby.CreateRun(cross(cur), playerB, "gentle", false, 0, "")
	testing.SetHeight(height + 1)
	testing.SetRealm(testing.NewUserRealm(playerB))
	lobby.AcceptRun(cross(cur), id, "", "")
	return id
}

// plantAll fills the hillside in mound order, each seat planting its first packet.
func plantAll(cur realm, id int64, height int64) int64 {
	for turn := 0; turn < orchard.Plantings; turn++ {
		from := playerA
		if orchard.SeatFor(turn) == "b" {
			from = playerB
		}
		testing.SetHeight(height)
		testing.SetRealm(testing.NewUserRealm(from))
		// A flood can wash a hive away, so take the first empty mound each time.
		read := hillside.Hillside(id)
		hillside.Plant(cross(cur), id, 0, firstEmpty(read))
		height++
	}
	return height
}

// firstEmpty finds the first mound whose tree is "" in the Hillside read.
func firstEmpty(read string) int {
	parts := strings.Split(read, `{"slot":`)
	for i := 1; i < len(parts); i++ {
		if strings.Contains(parts[i], `"tree":""`) {
			return i - 1
		}
	}
	panic("The hillside is full.")
}

func TestProgress_followsTheHillside(cur realm, t *testing.T) {
	id := openRun(cur, 10)
	got := hub.Progress(id)
	uassert.True(t, strings.Contains(got, `"stage":"orchard"`))
	uassert.True(t, strings.Contains(got, `"floor":1`))
	uassert.True(t, strings.Contains(got, `"detail":{"cols":5`))
	page := hub.Render(strconv.FormatInt(id, 10))
	uassert.True(t, strings.Contains(page, "Player A plants."))
	uassert.False(t, strings.Contains(page, "Bank the floors cleared so far"))
}

func TestOpenVault_recordsTheHarvest(cur realm, t *testing.T) {
	allow(cur)
	id := openRun(cur, 100)
	testing.SetRealm(testing.NewUserRealm(playerA))
	uassert.AbortsWithMessage(t, cur, "Banking is only possible between floors.", func() {
		vault.Bank(cross(cur), id)
	})
	uassert.AbortsWithMessage(t, cur, "Play the floors in order.", func() {
		vault.OpenVault(cross(cur), id)
	})
	height := plantAll(cur, id, 102)
	harvest := hillside.Points(id)
	uassert.True(t, harvest > 0)
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(playerB))
	outcome, _ := vault.OpenVault(cross(cur), id)
	uassert.Equal(t, "opened", outcome)
	got := record.Result(lobbyPath, id)
	uassert.True(t, strings.Contains(got, `"outcome":"finished"`))
	uassert.True(t, strings.Contains(got, `"floors":1`))
	uassert.True(t, strings.Contains(got, `"points":`+strconv.FormatInt(harvest, 10)))
	uassert.True(t, record.HasWon(lobbyPath, id))
	uassert.Equal(t, 1, record.RankOf(lobbyPath, id))
	uassert.True(t, strings.Contains(hub.Progress(id), `"stage":"guest"`) || strings.Contains(hub.Progress(id), `"stage":"complete"`))
}
