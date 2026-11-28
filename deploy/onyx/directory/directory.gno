// Package directory lists worlds, guest rooms, and campaigns.
// The operator registers worlds and campaigns. A guest room registers itself,
// and the directory stores that caller's package path.
// kind is world, guest, or campaign. Campaigns are listed here so a later
// campaign realm can be named without changing this package.
package directory

import (
	"strings"

	"gno.land/p/nt/avl/v0"
)

const (
	KindWorld    = "world"
	KindGuest    = "guest"
	KindCampaign = "campaign"

	// packagePath is this realm. scripts/prepare-realms rewrites the publisher.
	packagePath = "gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/directory/v1"
)

type worldEntry struct {
	name   string
	status string
	lobby  string
	record string
	hub    string
}

type guestEntry struct {
	world  string
	title  string
	hidden bool
}

type campaignEntry struct {
	name   string
	status string
	path   string
}

var (
	worlds      avl.Tree
	guests      avl.Tree
	guestWorlds avl.Tree // world -> visible paths
	campaigns   avl.Tree
)

// RegisterWorld adds a world. The operator calls it directly.
func RegisterWorld(cur realm, id, name, status, lobby, record, hub string) {
	requireOperator(cur)
	validID(id)
	if campaigns.Has(id) {
		panic("That id is already used.")
	}
	if worlds.Has(id) {
		panic("That world is already registered.")
	}
	worlds.Set(id, worldFields(name, status, lobby, record, hub))
}

// UpdateWorld replaces a world's name, status, and realm paths.
func UpdateWorld(cur realm, id, name, status, lobby, record, hub string) {
	requireOperator(cur)
	existing, ok := worlds.Get(id).(worldEntry)
	if !ok {
		panic("That world is not registered.")
	}
	if existing.lobby != lobby || existing.record != record || existing.hub != hub {
		panic("Register a new world id for a different deployment.")
	}
	worlds.Set(id, worldFields(name, status, lobby, record, hub))
}

// RegisterGuestRoom lists the calling realm under a world.
// A wallet cannot call this. The stored path is the caller's package path.
func RegisterGuestRoom(cur realm, world, title string) {
	if !cur.IsCurrent() {
		panic("A guest room registers itself.")
	}
	prev := cur.Previous()
	if !prev.IsCode() || prev.IsEphemeral() || prev.PkgPath() == "" {
		panic("A guest room registers itself.")
	}
	if !worlds.Has(world) {
		panic("Register for a world that exists.")
	}
	validText(title, "Use a plain title.")
	path := prev.PkgPath()
	if existing, ok := guests.Get(path).(guestEntry); ok {
		if existing.hidden {
			panic("That room is hidden.")
		}
		if existing.world != world {
			panic("That room is already listed.")
		}
		existing.title = title
		guests.Set(path, existing)
		return
	}
	guests.Set(path, guestEntry{world: world, title: title})
	tree, _ := guestWorlds.Get(world).(*avl.Tree)
	if tree == nil {
		tree = avl.NewTree()
		guestWorlds.Set(world, tree)
	}
	tree.Set(path, true)
}

// HideGuestRoom drops a guest room from the public list. The room itself is unchanged.
func HideGuestRoom(cur realm, path string) {
	requireOperator(cur)
	entry, ok := guests.Get(path).(guestEntry)
	if !ok {
		panic("That guest room is not registered.")
	}
	entry.hidden = true
	guests.Set(path, entry)
	if tree, ok := guestWorlds.Get(entry.world).(*avl.Tree); ok {
		tree.Remove(path)
	}
}

// RegisterCampaign lists a campaign realm. The operator calls it directly.
func RegisterCampaign(cur realm, id, name, status, path string) {
	requireOperator(cur)
	validID(id)
	if worlds.Has(id) || campaigns.Has(id) {
		panic("That id is already used.")
	}
	campaigns.Set(id, campaignFields(name, status, path))
}

// UpdateCampaign replaces a campaign's name, status, and realm path.
func UpdateCampaign(cur realm, id, name, status, path string) {
	requireOperator(cur)
	if !campaigns.Has(id) {
		panic("That campaign is not registered.")
	}
	campaigns.Set(id, campaignFields(name, status, path))
}

// Worlds returns every world as a JSON array, in id order.
func Worlds() string {
	return joinJSON(func(add func(string)) {
		worlds.Iterate("", "", func(key string, value any) bool {
			entry := value.(worldEntry)
			add(`{"kind":"` + KindWorld + `","id":"` + key + `","name":"` + entry.name +
				`","status":"` + entry.status + `","lobby":"` + entry.lobby +
				`","record":"` + entry.record + `","hub":"` + entry.hub + `"}`)
			return false
		})
	})
}

// GuestRooms returns the first page for older readers.
func GuestRooms(world string) string { return GuestRoomsPage(world, 0, 50) }

// GuestRoomsPage returns up to 50 visible guest rooms for a world, in path order.
func GuestRoomsPage(world string, offset, limit int) string {
	if offset < 0 || limit < 1 || limit > 50 {
		panic("Use a non-negative offset and a limit between 1 and 50.")
	}
	return joinJSON(func(add func(string)) {
		eachGuest(world, offset, limit, func(path string, entry guestEntry) {
			add(`{"kind":"` + KindGuest + `","world":"` + entry.world + `","path":"` + path +
				`","title":"` + entry.title + `"}`)
		})
	})
}

func eachGuest(world string, offset, limit int, visit func(string, guestEntry)) {
	tree, _ := guestWorlds.Get(world).(*avl.Tree)
	if tree == nil || offset >= tree.Size() {
		return
	}
	tree.IterateByOffset(offset, limit, func(path string, _ any) bool {
		entry, _ := guests.Get(path).(guestEntry)
		visit(path, entry)
		return false
	})
}

// Campaigns returns every campaign as a JSON array, in id order.
func Campaigns() string {
	return joinJSON(func(add func(string)) {
		campaigns.Iterate("", "", func(key string, value any) bool {
			entry := value.(campaignEntry)
			add(`{"kind":"` + KindCampaign + `","id":"` + key + `","name":"` + entry.name +
				`","status":"` + entry.status + `","path":"` + entry.path + `"}`)
			return false
		})
	})
}

// Guest reports one guest room, including a hidden one.
func Guest(path string) (world, title string, hidden, exists bool) {
	entry, ok := guests.Get(path).(guestEntry)
	if !ok {
		return "", "", false, false
	}
	return entry.world, entry.title, entry.hidden, true
}

// Render shows the directory, or one world when path is its id.
func Render(path string) string {
	page := "# Relay Worlds\n\n"
	if path != "" {
		entry, ok := worlds.Get(path).(worldEntry)
		if !ok {
			return page + "That world is not registered.\n"
		}
		page += "## " + entry.name + "\n\n"
		page += "Status · " + entry.status + "\n\n"
		page += "Lobby · " + entry.lobby + "\n\n"
		page += "Record · " + entry.record + "\n\n"
		page += "Run Hub · " + entry.hub + "\n\n"
		page += guestLines(path)
		return page
	}
	if worlds.Size() == 0 {
		page += "No worlds are listed.\n\n"
	} else {
		page += "## Worlds\n\n"
		worlds.Iterate("", "", func(key string, value any) bool {
			entry := value.(worldEntry)
			page += "- " + entry.name + " (" + entry.status + ") · " + key + "\n"
			return false
		})
		page += "\n"
	}
	page += "## Campaigns\n\n"
	if campaigns.Size() == 0 {
		return page + "No campaigns are listed.\n"
	}
	campaigns.Iterate("", "", func(key string, value any) bool {
		entry := value.(campaignEntry)
		page += "- " + entry.name + " (" + entry.status + ") · " + key + "\n"
		return false
	})
	return page
}

func guestLines(world string) string {
	lines := ""
	eachGuest(world, 0, 50, func(path string, entry guestEntry) {
		if lines == "" {
			lines = "## Guest rooms\n\n"
		}
		lines += "- " + entry.title + " · " + path + "\n"
	})
	return lines
}

func requireOperator(cur realm) {
	if !cur.IsCurrent() || !cur.Previous().IsUserCall() {
		panic("Connect a wallet and call the directory directly.")
	}
	if cur.Previous().Address() != operatorAddr() {
		panic("Only the operator can change the directory.")
	}
}

func operatorAddr() address {
	rest := strings.TrimPrefix(packagePath, "gno.land/r/")
	i := strings.Index(rest, "/")
	if i < 1 {
		panic("The directory path is not in a publisher namespace.")
	}
	return address(rest[:i])
}

func worldFields(name, status, lobby, record, hub string) worldEntry {
	validText(name, "Use a plain name.")
	validStatus(status)
	validPath(lobby)
	validPath(record)
	validPath(hub)
	return worldEntry{name: name, status: status, lobby: lobby, record: record, hub: hub}
}

func campaignFields(name, status, path string) campaignEntry {
	validText(name, "Use a plain name.")
	validStatus(status)
	validPath(path)
	return campaignEntry{name: name, status: status, path: path}
}

func validStatus(status string) {
	switch status {
	case "live", "soon", "retired":
		return
	default:
		panic("Status must be live, soon, or retired.")
	}
}

func validID(id string) {
	if len(id) < 1 || len(id) > 32 {
		panic("Use a world id of letters, numbers, and hyphens.")
	}
	for i := 0; i < len(id); i++ {
		c := id[i]
		letter := c >= 'a' && c <= 'z'
		digit := c >= '0' && c <= '9'
		hyphen := c == '-'
		if (!letter && !digit && !hyphen) || (hyphen && (i == 0 || i == len(id)-1)) {
			panic("Use a world id of letters, numbers, and hyphens.")
		}
	}
}

func validText(text, msg string) {
	if len(text) < 1 || len(text) > 80 {
		panic(msg)
	}
	for i := 0; i < len(text); i++ {
		c := text[i]
		if c < ' ' || c == '"' || c == '\\' || c == '`' {
			panic(msg)
		}
	}
}

func validPath(path string) {
	if len(path) < len("gno.land/r/x") || len(path) > 200 || !strings.HasPrefix(path, "gno.land/r/") {
		panic("Use a realm path.")
	}
	for i := 0; i < len(path); i++ {
		c := path[i]
		if c <= ' ' || c == '"' || c == '\\' {
			panic("Use a realm path.")
		}
	}
}

func joinJSON(fill func(add func(string))) string {
	var parts []string
	fill(func(item string) { parts = append(parts, item) })
	return "[" + strings.Join(parts, ",") + "]"
}
