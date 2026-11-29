package hillside

import (
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/orchard/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/orchard/lobby/v1"
)

var (
	playerA = testutils.TestAddress("orchard-a")
	playerB = testutils.TestAddress("orchard-b")
	playerC = testutils.TestAddress("orchard-c")
)

func openRun(cur realm, tierID string, height int64) int64 {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(playerA))
	id := lobby.CreateRun(cross(cur), playerB, tierID, false, 0, "")
	testing.SetHeight(height + 1)
	testing.SetRealm(testing.NewUserRealm(playerB))
	lobby.AcceptRun(cross(cur), id, "", "")
	return id
}

func plant(cur realm, from address, id int64, packet, mound int, height int64) (string, int, string, string) {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	return Plant(cross(cur), id, packet, mound)
}

func planter(turn int) address {
	if orchard.SeatFor(turn) == "b" {
		return playerB
	}
	return playerA
}

// firstFree is the lowest mound nobody has planted.
func firstFree(id int64) int {
	h := hillsideOf(id, "gentle")
	p := loadPlot(id, h)
	for i, kind := range p.planted {
		if kind == orchard.Empty {
			return i
		}
	}
	panic("The hillside is full.")
}

func TestLobby_keepsOrchardRunsOpen(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(playerA))
	uassert.AbortsWithMessage(t, cur, "This world's runs are open. Nothing is hidden.", func() {
		lobby.CreateRun(cross(cur), playerB, "standard", true, 0, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
	})
	// Standard keeps the clue split in a world with a clue. Orchard has none, so an open Standard run is allowed.
	id := openRun(cur, "standard", 5)
	floor, room := Stage(id)
	uassert.Equal(t, 1, floor)
	uassert.Equal(t, "orchard", room)
	uassert.True(t, strings.Contains(lobby.Tiers(), `"grid":[6,4]`))
	uassert.Equal(t, orchard.Version(), PuzzleVersion())
}

func TestPlant_aWholeHillside(cur realm, t *testing.T) {
	id := openRun(cur, "gentle", 100)
	uassert.True(t, Untouched(id, 1))
	uassert.True(t, strings.Contains(RoomLine(id), "**Season 1 of 8.** Player A plants."))
	height := int64(102)
	for turn := 0; turn < orchard.Plantings; turn++ {
		outcome, _, weather, _ := plant(cur, planter(turn), id, 0, firstFree(id), height)
		if turn%2 == 1 {
			uassert.True(t, weather != "")
		} else {
			uassert.Equal(t, "", weather)
		}
		if turn == orchard.Plantings-1 {
			uassert.Equal(t, "harvested", outcome)
		} else {
			uassert.Equal(t, "planted", outcome)
		}
		height++
	}
	floor, room := Stage(id)
	uassert.Equal(t, 1, floor)
	uassert.Equal(t, "finale", room)
	uassert.Equal(t, 1, Cleared(id))
	read := Hillside(id)
	uassert.True(t, strings.Contains(read, `"turn":16`))
	uassert.True(t, strings.Contains(read, `"seat":""`))
	uassert.True(t, strings.Contains(read, `"harvestedAt":117`))
	// Season 1 is always fair, and every season left a report.
	uassert.True(t, strings.Contains(read, `"reports":["Fair weather. The hillside rested."`))
	uassert.Equal(t, 8, len(loadPlot(id, hillsideOf(id, "gentle")).reports))
	h := hillsideOf(id, "gentle")
	uassert.Equal(t, int64(orchard.Total(h, gardenOf(loadPlot(id, h)))), Points(id))
	uassert.AbortsWithMessage(t, cur, "The harvest is in.", func() {
		plant(cur, playerA, id, 0, 0, height)
	})
	uassert.Equal(t, "", RoomLine(id))
}

func TestPlant_refusalsChangeNothing(cur realm, t *testing.T) {
	id := openRun(cur, "gentle", 200)
	uassert.AbortsWithMessage(t, cur, "Player A plants now.", func() {
		plant(cur, playerB, id, 0, 0, 202)
	})
	uassert.AbortsWithMessage(t, cur, "Only a member of this run can plant.", func() {
		plant(cur, playerC, id, 0, 0, 202)
	})
	uassert.AbortsWithMessage(t, cur, "Choose a seed packet from your pouch.", func() {
		plant(cur, playerA, id, 3, 0, 202)
	})
	uassert.AbortsWithMessage(t, cur, "There is no such mound.", func() {
		plant(cur, playerA, id, 0, 99, 202)
	})
	plant(cur, playerA, id, 0, 0, 202)
	uassert.AbortsWithMessage(t, cur, "That mound is already planted.", func() {
		plant(cur, playerB, id, 0, 0, 203)
	})
	read := Hillside(id)
	uassert.True(t, strings.Contains(read, `"turn":1`))
	uassert.True(t, strings.Contains(read, `"seat":"b"`))
	// A drew a fresh packet. The bag started at 22 and the hands took 6.
	uassert.True(t, strings.Contains(read, `"bag":15`))
}

func TestPlant_theBudgetEndsTheRun(cur realm, t *testing.T) {
	id := openRun(cur, "standard", 300)
	plant(cur, playerA, id, 0, 0, 302)
	uassert.False(t, BudgetExpired(id, 1))
	testing.SetHeight(301 + 240)
	uassert.True(t, BudgetExpired(id, 1))
	outcome, _, _, _ := plant(cur, playerB, id, 0, 1, 301+240)
	uassert.Equal(t, "ended", outcome)
	reason, floor, yes := Ended(id)
	uassert.True(t, yes)
	uassert.Equal(t, "budget", reason)
	uassert.Equal(t, 1, floor)
	uassert.AbortsWithMessage(t, cur, "This run has ended.", func() {
		plant(cur, playerB, id, 0, 1, 301+241)
	})
}

func TestSettle_noLostKeysOnAnOpenRun(cur realm, t *testing.T) {
	id := openRun(cur, "gentle", 400)
	testing.SetRealm(testing.NewUserRealm(playerA))
	uassert.AbortsWithMessage(t, cur, "Only split runs can end for lost keys.", func() {
		Settle(cross(cur), id, "keys")
	})
	uassert.AbortsWithMessage(t, cur, "This run has not ended.", func() {
		Settle(cross(cur), id, "")
	})
}
