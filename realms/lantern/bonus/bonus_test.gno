package bonus

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/directory/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/record/v1"
)

const (
	operator   = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"
	vaultPath  = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/vault/v1"
	recordPath = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/record/v1"
	hubPathOf  = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/hub/v1"
)

var (
	prepared bool
	nextID   int64 = 1
)

func prepare(cur realm) {
	if prepared {
		return
	}
	testing.SetRealm(testing.NewUserRealm(address(operator)))
	directory.RegisterWorld(cross(cur), worldID, "The "+worldID+" world", "live", lobbyPath, recordPath, hubPathOf)
	testing.SetRealm(testing.NewUserRealm(address(operator)))
	record.AllowVault(cross(cur), vaultPath, lobbyPath)
	testing.SetRealm(testing.NewUserRealm(address(operator)))
	Register(cross(cur))
	prepared = true
}

func takeID() int64 {
	id := nextID
	nextID++
	return id
}

func write(cur realm, id int64, a, b address, outcome string, banked, reached int, failed string) {
	testing.SetRealm(testing.NewCodeRealm(vaultPath))
	record.WriteResult(cross(cur), id, record.MakeDraft(a, b, "gentle", false, banked, reached, outcome, failed, 10, 20, 0, 0, 0, 3, 0, "", ""))
}

func enter(cur realm, from address, id int64) {
	testing.SetRealm(testing.NewUserRealm(from))
	Enter(cross(cur), lobbyPath, id)
}

func enterFromCode(cur realm, id int64) {
	testing.SetRealm(testing.NewCodeRealm(vaultPath))
	Enter(cross(cur), lobbyPath, id)
}

func TestPackage_isSeparatelyPublished(t *testing.T) {
	uassert.True(t, strings.HasPrefix(packagePath, "gno.land/r/g1vfhkuatn94c82cnvd9eksetjta047h6l4aup75/"))
	uassert.False(t, strings.Contains(packagePath, operator))
}

func TestRegister_listsThisPackage(cur realm, t *testing.T) {
	prepare(cur)
	rooms := directory.GuestRooms(worldID)
	uassert.True(t, strings.Contains(rooms, `"kind":"guest"`))
	uassert.True(t, strings.Contains(rooms, packagePath))
	uassert.True(t, strings.Contains(rooms, title))
	before := strings.Count(rooms, packagePath)
	testing.SetRealm(testing.NewUserRealm(address(operator)))
	Register(cross(cur))
	uassert.Equal(t, before, strings.Count(directory.GuestRooms(worldID), packagePath))
	world, gotTitle, hidden, exists := directory.Guest(packagePath)
	uassert.True(t, exists)
	uassert.Equal(t, worldID, world)
	uassert.Equal(t, title, gotTitle)
	uassert.False(t, hidden)
}

func TestEnter_deniesOutsidersAndUnwonRuns(cur realm, t *testing.T) {
	prepare(cur)
	a := testutils.TestAddress("bonus-a")
	b := testutils.TestAddress("bonus-b")
	outsider := testutils.TestAddress("bonus-out")
	unwon := takeID()
	failed := takeID()
	won := takeID()
	write(cur, failed, a, b, "failed", 0, 1, "attempts")
	write(cur, won, a, b, "finished", 3, 3, "")

	members := "Only a member of this run can enter the Bonus Room."
	open := "Open the Vault before entering the Bonus Room."
	uassert.AbortsWithMessage(t, cur, open, func() { enter(cur, a, 0) })
	uassert.AbortsWithMessage(t, cur, open, func() { enter(cur, a, unwon) })
	uassert.AbortsWithMessage(t, cur, open, func() { enter(cur, a, failed) })
	uassert.AbortsWithMessage(t, cur, members, func() { enter(cur, outsider, won) })
	uassert.AbortsWithMessage(t, cur, "Connect a wallet and call the Bonus Room directly.", func() {
		enterFromCode(cur, won)
	})
	uassert.False(t, HasEntered(lobbyPath, won))
	uassert.Equal(t, "", Epilogue(lobbyPath, won))
}

func TestEnter_unlocksEitherSeatOfAWin(cur realm, t *testing.T) {
	prepare(cur)
	a := testutils.TestAddress("bonus-seat-a")
	b := testutils.TestAddress("bonus-seat-b")
	first := takeID()
	second := takeID()
	banked := takeID()
	write(cur, first, a, b, "finished", 3, 3, "")
	write(cur, second, a, b, "finished", 3, 3, "")
	write(cur, banked, a, b, "banked", 1, 1, "")

	enter(cur, a, first)
	uassert.True(t, HasEntered(lobbyPath, first))
	uassert.Equal(t, epilogue, Epilogue(lobbyPath, first))
	uassert.False(t, HasEntered(lobbyPath, second))
	uassert.Equal(t, "", Epilogue(lobbyPath, second))
	uassert.True(t, record.RankOf(lobbyPath, first) > 0)
	uassert.Equal(t, 0, record.RankOf(lobbyPath, second))

	before := entries.Size()
	enter(cur, b, first)
	enter(cur, a, first)
	uassert.Equal(t, before, entries.Size())

	enter(cur, b, banked)
	uassert.Equal(t, epilogue, Epilogue(lobbyPath, banked))
	uassert.False(t, HasEntered(lobbyPath, second))
}

func TestRender_states(cur realm, t *testing.T) {
	prepare(cur)
	a := testutils.TestAddress("bonus-page-a")
	b := testutils.TestAddress("bonus-page-b")
	id := takeID()
	write(cur, id, a, b, "finished", 3, 3, "")
	label := strconv.FormatInt(id, 10)

	uassert.True(t, strings.Contains(Render(""), "adding a colon and the run's number"))
	page := Render(label)
	uassert.True(t, strings.Contains(page, "[!SUCCESS] Ready to enter."))
	uassert.True(t, strings.Contains(page, `href="/r/`+operator+`/relay_worlds/lantern/hub/v1:`+label+`" label="Back to the run"`))
	uassert.True(t, strings.Contains(page, "$help&amp;func=Enter&amp;lobby="+lobbyPath+"&amp;runID="+label))
	missing := takeID()
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(missing, 10)), "[!NOTE] Awaiting Vault win."))
	enter(cur, b, id)
	uassert.True(t, strings.Contains(Render(label), epilogue))
	for _, bad := range []string{"0", "01", "x"} {
		uassert.True(t, strings.Contains(Render(bad), "Enter a valid run ID."), "path "+bad)
	}
}
