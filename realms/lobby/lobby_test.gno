package lobby

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

var (
	playerA  = testutils.TestAddress("player-a")
	playerB  = testutils.TestAddress("player-b")
	outsider = testutils.TestAddress("outsider")
)

// create and accept set the caller for exactly one crossing call, because
// testing.SetRealm applies only to the next realm crossing. SetRealm must run in
// the same frame as the crossing call.
func create(cur realm, from address, invited address) int64 {
	testing.SetRealm(testing.NewUserRealm(from))
	return CreateRun(cross(cur), invited)
}

func accept(cur realm, from address, id int64) {
	testing.SetRealm(testing.NewUserRealm(from))
	AcceptRun(cross(cur), id)
}

func key(id int64) string {
	return strconv.FormatInt(id, 10)
}

func TestRender_emptyLobby(t *testing.T) {
	// Runs before any CreateRun call in this package.
	page := Render("")
	uassert.True(t, strings.Contains(page, "$help&func=CreateRun"))
	uassert.True(t, strings.Contains(page, "No runs have been created."))
}

func TestCreateRun_recordsPendingRun(cur realm, t *testing.T) {
	first := create(cur, playerA, playerB)
	second := create(cur, playerA, playerB)
	uassert.True(t, second == first+1, "run IDs must increase by one")

	a, b, accepted, exists := GetRun(first)
	uassert.True(t, exists)
	uassert.Equal(t, playerA.String(), a.String())
	uassert.Equal(t, playerB.String(), b.String())
	uassert.False(t, accepted)
}

func TestCreateRun_rejectsSelfAndInvalidInvites(cur realm, t *testing.T) {
	before := lastRunID
	msg := "Invite a valid wallet different from your own."
	uassert.AbortsWithMessage(t, cur, msg, func() { create(cur, playerA, playerA) })
	uassert.AbortsWithMessage(t, cur, msg, func() { create(cur, playerA, address("invalid")) })
	uassert.AbortsWithMessage(t, cur, msg, func() { create(cur, playerA, address("")) })
	uassert.True(t, lastRunID == before, "rejected invites must not allocate a run")
}

func TestCreateRun_rejectsRealmCallers(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/demo/relay_proxy"))
	uassert.AbortsWithMessage(t, cur, "Connect a wallet and call the Lobby directly.", func() {
		CreateRun(cross(cur), playerB)
	})
}

func TestAcceptRun_onlyInvitedWallet(cur realm, t *testing.T) {
	id := create(cur, playerA, playerB)

	uassert.AbortsWithMessage(t, cur, "Run does not exist.", func() { accept(cur, playerB, 0) })
	uassert.AbortsWithMessage(t, cur, "Run does not exist.", func() { accept(cur, playerB, id+1000) })
	for _, wallet := range []address{playerA, outsider} {
		uassert.AbortsWithMessage(t, cur, "Only the invited wallet can accept this run.", func() {
			accept(cur, wallet, id)
		})
	}
	_, _, accepted, _ := GetRun(id)
	uassert.False(t, accepted)

	accept(cur, playerB, id)
	_, _, accepted, _ = GetRun(id)
	uassert.True(t, accepted)

	// A repeat acceptance is a no-op rather than an error.
	accept(cur, playerB, id)
	a, b, accepted, exists := GetRun(id)
	uassert.True(t, exists && accepted)
	uassert.Equal(t, playerA.String(), a.String())
	uassert.Equal(t, playerB.String(), b.String())
}

func TestAcceptRun_rejectsRealmCallers(cur realm, t *testing.T) {
	id := create(cur, playerA, playerB)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/demo/relay_proxy"))
	uassert.AbortsWithMessage(t, cur, "Connect a wallet and call the Lobby directly.", func() {
		AcceptRun(cross(cur), id)
	})
}

func TestAcceptRun_isolatesRuns(cur realm, t *testing.T) {
	first := create(cur, playerA, playerB)
	second := create(cur, playerA, playerB)
	accept(cur, playerB, first)
	_, _, acceptedFirst, _ := GetRun(first)
	_, _, acceptedSecond, _ := GetRun(second)
	uassert.True(t, acceptedFirst)
	uassert.False(t, acceptedSecond)
}

func TestGetRun_unknownRun(t *testing.T) {
	for _, id := range []int64{0, -1, lastRunID + 1} {
		_, _, accepted, exists := GetRun(id)
		uassert.False(t, exists)
		uassert.False(t, accepted)
	}
}

func TestRender_runPages(cur realm, t *testing.T) {
	id := create(cur, playerA, playerB)
	path := key(id)

	pending := Render(path)
	uassert.True(t, strings.Contains(pending, "**Awaiting acceptance.**"))
	uassert.True(t, strings.Contains(pending, "$help&func=AcceptRun&runID="+path+")"))
	uassert.True(t, strings.Contains(pending, playerA.String()))
	uassert.True(t, strings.Contains(pending, playerB.String()))

	accept(cur, playerB, id)
	accepted := Render(path)
	uassert.True(t, strings.Contains(accepted, "**Invitation accepted.**"))
	uassert.False(t, strings.Contains(accepted, "func=AcceptRun"))
}

func TestRender_rejectsNonCanonicalIDs(t *testing.T) {
	for _, path := range []string{"0", "-1", "01", "+1", "1.0", "abc", " 1", "99999999"} {
		uassert.True(t, strings.Contains(Render(path), "Run does not exist."), "path "+path)
	}
}

func TestRender_listsTenMostRecentRuns(cur realm, t *testing.T) {
	for i := 0; i < 11; i++ {
		create(cur, playerA, playerB)
	}
	page := Render("")
	uassert.True(t, strings.Contains(page, "## Recent runs"))
	uassert.Equal(t, 10, strings.Count(page, "- [Run "))
	uassert.True(t, strings.Contains(page, "- [Run "+key(lastRunID)+"]"))
	uassert.False(t, strings.Contains(page, "- [Run "+key(lastRunID-10)+"]"))
}
