// Package bonus is a world's reference guest room.
// It is published under a separate namespace from the world's rooms.
// It reads the record and registers itself in the directory.
// It does not import the Vault, and the Vault does not know about it.
package bonus

import (
	"strconv"
	"strings"

	"gno.land/p/nt/avl/v0"

	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/directory/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/record/v1"
)

const (
	// packagePath is this room. scripts/prepare-realms rewrites the publisher.
	// The operator has not confirmed the key that will publish this room.
	packagePath = "gno.land/r/g1vfhkuatn94c82cnvd9eksetjta047h6l4aup75/relay_worlds/lantern/bonus/v1"
	hubPath     = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/hub/v1"
	// lobbyPath is the world's Lobby this page links to. Calls name their Lobby,
	// so a run from a replacement Lobby can still enter.
	lobbyPath = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/lobby/v1"
	worldID     = "lantern"               // world:id
	title       = "The keeper's epilogue" // world:guest_title
	epilogue    = "The relay lantern lights the path home. The keeper records your team as the crew that brought the light back." // world:epilogue
)

var entries avl.Tree

// Register lists this room in the directory. The stored path is this package.
// The world must already be registered. A second call keeps the same listing.
func Register(cur realm) {
	if !cur.IsCurrent() {
		panic("A guest room registers itself.")
	}
	directory.RegisterGuestRoom(cross(cur), worldID, title)
}

// Enter unlocks the epilogue for a winning run when a seat enters.
// lobby is the world's Lobby that numbered the run.
func Enter(cur realm, lobby string, runID int64) {
	if !cur.IsCurrent() || !cur.Previous().IsUserCall() {
		panic("Connect a wallet and call the Bonus Room directly.")
	}
	if !record.HasWon(lobby, runID) {
		panic("Open the Vault before entering the Bonus Room.")
	}
	if !record.IsMember(lobby, runID, cur.Previous().Address()) {
		panic("Only a member of this run can enter the Bonus Room.")
	}
	if HasEntered(lobby, runID) {
		return
	}
	entries.Set(entryKey(lobby, runID), true)
}

// HasEntered reports whether a seat unlocked the epilogue for the Lobby's run.
func HasEntered(lobby string, runID int64) bool {
	return entries.Has(entryKey(lobby, runID))
}

// Epilogue is the keeper's text for a run whose seat has entered.
// It is empty until then. The score and the rank stay on the record.
func Epilogue(lobby string, runID int64) string {
	if !HasEntered(lobby, runID) {
		return ""
	}
	return epilogue
}

func entryKey(lobby string, runID int64) string {
	return lobby + " " + strconv.FormatInt(runID, 10)
}

// Render displays the room for the canonical decimal run ID.
func Render(path string) string {
	page := "# " + title + "\n\n"
	if path == "" {
		return page + "Open this room with your run ID. Add a colon and the run ID to this page's URL.\n"
	}
	runID, err := strconv.ParseInt(path, 10, 64)
	if err != nil || runID <= 0 || strconv.FormatInt(runID, 10) != path {
		return page + "Enter a valid run ID.\n"
	}
	page += "## Run " + path + "\n\n[Back to the run](" + web(hubPath) + ":" + path + ")\n\n"
	if !record.HasWon(lobbyPath, runID) {
		return page + "**Awaiting Vault win.** Open the Vault to unlock the epilogue.\n"
	}
	if HasEntered(lobbyPath, runID) {
		return page + Epilogue(lobbyPath, runID) + "\n"
	}
	base := web(packagePath)
	return page + "**Ready to enter.** Either team member can unlock the epilogue.\n\n" +
		"[Enter the bonus room](" + base + "$help&func=Enter&lobby=" + lobbyPath + "&runID=" + path + ")\n"
}

func web(path string) string {
	return strings.TrimPrefix(path, "gno.land")
}
