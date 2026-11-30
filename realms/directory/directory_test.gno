package directory

import (
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

// The address in packagePath. Tests call as this wallet.
var operator = address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")

var outsider = testutils.TestAddress("outsider")

const (
	lobbyPath  = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/lobby/v1"
	recordPath = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/record/v1"
	hubPath    = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/hub/v1"
	guestPath  = "gno.land/r/g1vfhkuatn94c82cnvd9eksetjta047h6l4aup75/relay_worlds/lantern/bonus/v1"
	seasonPath = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/campaign/v1"
)

// SetRealm applies only to the next crossing, and only from this frame.
func registerWorld(cur realm, from address, id, name, status string) {
	testing.SetRealm(testing.NewUserRealm(from))
	RegisterWorld(cross(cur), id, name, status, lobbyPath, recordPath, hubPath)
}

func registerWorldAsCode(cur realm, pkgPath, id string) {
	testing.SetRealm(testing.NewCodeRealm(pkgPath))
	RegisterWorld(cross(cur), id, "The Lantern Relay", "live", lobbyPath, recordPath, hubPath)
}

func updateWorld(cur realm, from address, id, status string) {
	testing.SetRealm(testing.NewUserRealm(from))
	UpdateWorld(cross(cur), id, "The Lantern Relay", status, lobbyPath, recordPath, hubPath)
}

func registerGuest(cur realm, pkgPath, world, title string) {
	testing.SetRealm(testing.NewCodeRealm(pkgPath))
	RegisterGuestRoom(cross(cur), world, title)
}

func registerGuestAsUser(cur realm, from address, world, title string) {
	testing.SetRealm(testing.NewUserRealm(from))
	RegisterGuestRoom(cross(cur), world, title)
}

func hideGuest(cur realm, from address, path string) {
	testing.SetRealm(testing.NewUserRealm(from))
	HideGuestRoom(cross(cur), path)
}

func registerCampaign(cur realm, from address, id, name, status, path string) {
	testing.SetRealm(testing.NewUserRealm(from))
	RegisterCampaign(cross(cur), id, name, status, path)
}

func TestRender_emptyDirectory(t *testing.T) {
	page := Render("")
	uassert.True(t, strings.Contains(page, "No worlds are listed."))
	uassert.Equal(t, "[]", Worlds())
	uassert.Equal(t, "[]", Campaigns())
}

func TestRegisterWorld_operatorOnly(cur realm, t *testing.T) {
	uassert.AbortsWithMessage(t, cur, "Only the operator can change the directory.", func() {
		registerWorld(cur, outsider, "lantern", "The Lantern Relay", "live")
	})
	uassert.AbortsWithMessage(t, cur, "Connect a wallet and call the directory directly.", func() {
		registerWorldAsCode(cur, "gno.land/r/demo/relay_proxy", "lantern")
	})
	uassert.Equal(t, "[]", Worlds())

	registerWorld(cur, operator, "lantern", "The Lantern Relay", "live")
	got := Worlds()
	uassert.True(t, strings.Contains(got, `"kind":"world"`))
	uassert.True(t, strings.Contains(got, `"id":"lantern"`))
	uassert.True(t, strings.Contains(got, `"status":"live"`))
	uassert.True(t, strings.Contains(got, `"lobby":"`+lobbyPath+`"`))
	home := Render("")
	uassert.True(t, strings.Contains(home, "[The Lantern Relay](/r/"))
	uassert.True(t, strings.Contains(home, "| Live |"))
	uassert.True(t, strings.Contains(Render("lantern"), "$help&amp;func=CreateRun"))
	uassert.True(t, strings.Contains(Render("nope"), "That world is not registered."))

	uassert.AbortsWithMessage(t, cur, "That world is already registered.", func() {
		registerWorld(cur, operator, "lantern", "The Lantern Relay", "live")
	})
	uassert.AbortsWithMessage(t, cur, "Status must be live, soon, or retired.", func() {
		registerWorld(cur, operator, "harbor", "The Harbor", "test")
	})
	uassert.AbortsWithMessage(t, cur, "Use a world id of letters, numbers, and hyphens.", func() {
		registerWorld(cur, operator, "Lantern", "The Lantern Relay", "live")
	})
}

func TestUpdateWorld_retiresInPlace(cur realm, t *testing.T) {
	updateWorld(cur, operator, "lantern", "retired")
	uassert.True(t, strings.Contains(Worlds(), `"status":"retired"`))
	uassert.AbortsWithMessage(t, cur, "That world is not registered.", func() {
		updateWorld(cur, operator, "missing", "live")
	})
}

func TestRegisterGuestRoom_recordsTheCallerPath(cur realm, t *testing.T) {
	uassert.AbortsWithMessage(t, cur, "A guest room registers itself.", func() {
		registerGuestAsUser(cur, operator, "lantern", "The keeper's epilogue")
	})
	uassert.AbortsWithMessage(t, cur, "Register for a world that exists.", func() {
		registerGuest(cur, guestPath, "harbor", "The keeper's epilogue")
	})

	registerGuest(cur, guestPath, "lantern", "The keeper's epilogue")
	listed := GuestRooms("lantern")
	uassert.True(t, strings.Contains(listed, `"kind":"guest"`))
	uassert.True(t, strings.Contains(listed, `"path":"`+guestPath+`"`))
	uassert.True(t, strings.Contains(listed, `"title":"The keeper's epilogue"`))
	uassert.Equal(t, "[]", GuestRooms("missing"))

	world, title, hidden, exists := Guest(guestPath)
	uassert.True(t, exists)
	uassert.Equal(t, "lantern", world)
	uassert.Equal(t, "The keeper's epilogue", title)
	uassert.False(t, hidden)

	// A guest's title is third-party text. It shows as text, never as a button or a link.
	registerGuest(cur, "gno.land/r/g1guest/relay_worlds/odd/v1", "lantern", "<gno-button href=x label=y /> [go](/x)")
	world_page := Render("lantern")
	uassert.True(t, strings.Contains(world_page, `\<gno-button href=x label=y /\> \[go\]\(/x\)`))
	hideGuest(cur, operator, "gno.land/r/g1guest/relay_worlds/odd/v1")
}

func TestHideGuestRoom_dropsItFromTheList(cur realm, t *testing.T) {
	uassert.AbortsWithMessage(t, cur, "Only the operator can change the directory.", func() {
		hideGuest(cur, outsider, guestPath)
	})
	hideGuest(cur, operator, guestPath)
	uassert.Equal(t, "[]", GuestRooms("lantern"))
	_, _, hidden, exists := Guest(guestPath)
	uassert.True(t, exists, "hiding removes the listing, not the room")
	uassert.True(t, hidden)

	uassert.AbortsWithMessage(t, cur, "That room is hidden.", func() {
		registerGuest(cur, guestPath, "lantern", "The keeper's epilogue")
	})
}

func TestRegisterCampaign_keepsKind(cur realm, t *testing.T) {
	uassert.AbortsWithMessage(t, cur, "That id is already used.", func() {
		registerCampaign(cur, operator, "lantern", "Lantern season", "live", seasonPath)
	})
	registerCampaign(cur, operator, "season", "First season", "soon", seasonPath)
	got := Campaigns()
	uassert.True(t, strings.Contains(got, `"kind":"campaign"`))
	uassert.True(t, strings.Contains(got, `"id":"season"`))
	uassert.True(t, strings.Contains(got, `"status":"soon"`))
	uassert.True(t, strings.Contains(got, `"path":"`+seasonPath+`"`))
	uassert.True(t, strings.Contains(Render("lantern"), "[!WARNING] Retired"))
}

func changeWorldPath(cur realm) {
	testing.SetRealm(testing.NewUserRealm(operator))
	UpdateWorld(cross(cur), "lantern", "Lantern", "live", lobbyPath+"new", recordPath, hubPath)
}

func TestWorldIdentityAndGuestPages(cur realm, t *testing.T) {
	uassert.AbortsWithMessage(t, cur, "Register a new world id for a different deployment.", func() {
		changeWorldPath(cur)
	})
	registerWorld(cur, operator, "side", "Side World", "live")
	a := "gno.land/r/demo/guest_a"
	b := "gno.land/r/demo/guest_b"
	registerGuest(cur, a, "side", "First")
	registerGuest(cur, b, "side", "Second")
	uassert.True(t, strings.Contains(GuestRoomsPage("side", 0, 1), a))
	uassert.False(t, strings.Contains(GuestRoomsPage("side", 0, 1), b))
	uassert.True(t, strings.Contains(GuestRoomsPage("side", 1, 1), b))
	uassert.False(t, strings.Contains(GuestRoomsPage("lantern", 0, 50), a))
}
