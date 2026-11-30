// Package lobby is a world's Lobby. The world values below are filled in per world by scripts/prepare-realms.
// It records the two wallets, the tier, the split, the heights, and the sealed-half keys.
// A later purse can be named once. This package never moves coins.
// Room checks use cur.Previous().Address(), which a session-signed call still sets to the master wallet.
package lobby

import (
	"encoding/hex"
	"strconv"
	"strings"
	"time"

	chainpkg "chain"
	"chain/runtime"

	"gno.land/p/nt/avl/v0"

	"gno.land/p/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/page/v1"
	"gno.land/p/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/puzzle/v1"
	"gno.land/p/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/orchard/v1"
	"gno.land/p/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/tier/v1"
)

const (
	world       = "orchard" // world:id
	worldName   = "Orchard" // world:name
	packagePath = "gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/orchard/lobby/v1"
	floorRoom   = "hillside/v1" // world:floor
	// openOnly is true for a world whose floors hide nothing, so every run is open.
	openOnly = true // world:open
	maxRuns     = 50
)

type run struct {
	playerA    address
	playerB    address
	tier       string
	split      bool
	stake      int64
	funded     bool
	created    int64
	accepted   bool
	acceptedAt int64
	// acceptedTime is the acceptance's block time in Unix seconds. A duel's first move clock starts there.
	acceptedTime int64
	pubA       string
	pubB       string
	anchor     string
	head       string
	recoveryA  recovery
	recoveryB  recovery
}

type recovery struct {
	version   int64
	recipient string
	sender    string
	sealed    string
}

var (
	lastRunID int64
	runs      avl.Tree
	byPlayer  avl.Tree // address -> accepted runs and outgoing invitations
	incoming  avl.Tree // address -> pending incoming invitations
	pursePath string
	openKey   = hex.EncodeToString(puzzle.OpenKey())
)

// CreateRun invites a second wallet and returns the new run ID.
// pub is Player A's 32-byte public key, hex, and only when split is on.
// A stake above zero is stored and left unfunded until the purse calls MarkFunded.
func CreateRun(cur realm, invited address, tierID string, split bool, stake int64, pub string) int64 {
	player := requireUser(cur)
	if !invited.IsValid() || invited == player {
		panic("Invite a valid wallet different from your own.")
	}
	if !tier.Known(tierID) {
		panic("Unknown tier.")
	}
	if openOnly && split {
		panic("This world's runs are open. Nothing is hidden.")
	}
	if !openOnly && !split && tier.SplitLocked(tierID) {
		panic("This tier keeps the clue split.")
	}
	if stake < 0 {
		panic("Stake must not be negative.")
	}
	if stake > 0 && pursePath == "" {
		panic("Stakes are not open yet.")
	}
	entry := run{
		playerA: player,
		playerB: invited,
		tier:    tierID,
		split:   split,
		stake:   stake,
		created: runtime.ChainHeight(),
	}
	if split {
		entry.pubA = canonicalKey(pub, "Use a 32-byte key.")
	} else if pub != "" {
		panic("This run does not take a key.")
	}
	lastRunID++
	save(lastRunID, entry)
	addRun(&byPlayer, player, lastRunID)
	addRun(&incoming, invited, lastRunID)
	chainpkg.Emit("RunCreated", "runID", strconv.FormatInt(lastRunID, 10), "playerA", player.String(), "playerB", invited.String())
	return lastRunID
}

// AcceptRun lets the invited wallet start the run.
// For a split run, pub is Player B's key and anchor is k_0, both 32-byte hex.
func AcceptRun(cur realm, runID int64, pub string, anchor string) {
	player := requireUser(cur)
	entry, ok := load(runID)
	if !ok {
		panic("Run does not exist.")
	}
	if player != entry.playerB {
		panic("Only the invited wallet can accept this run.")
	}
	if entry.accepted {
		return
	}
	if !hasRun(&incoming, player, runID) {
		panic("This invitation was dismissed.")
	}
	if entry.split {
		entry.pubB = canonicalKey(pub, "Use a 32-byte key.")
		entry.anchor = canonicalKey(anchor, "Use a 32-byte anchor.")
		entry.head = entry.anchor
	} else if pub != "" || anchor != "" {
		panic("This run does not take a key.")
	} else {
		entry.anchor = openKey
		entry.head = openKey
	}
	entry.accepted = true
	entry.acceptedAt = runtime.ChainHeight()
	entry.acceptedTime = time.Now().Unix()
	save(runID, entry)
	removeRun(&incoming, player, runID)
	addRun(&byPlayer, player, runID)
}

// Rekey creates or replaces the calling seat's recovery request.
func Rekey(cur realm, runID int64, pub string) {
	player := requireUser(cur)
	entry, ok := load(runID)
	if !ok || !entry.accepted || !entry.split {
		panic("Accept a split invitation before changing keys.")
	}
	seat := seatOf(entry, player)
	if seat == "" {
		panic("Only this seat's wallet can register a new key.")
	}
	slot := recoveryOf(&entry, seat)
	*slot = recovery{version: slot.version + 1, recipient: canonicalKey(pub, "Use a 32-byte key.")}
	save(runID, entry)
}

// SendKey delivers the other seat's ciphertext for the current request only.
func SendKey(cur realm, runID int64, version int64, recipient, sender, sealed string) {
	player := requireUser(cur)
	entry, ok := load(runID)
	if !ok {
		panic("Run does not exist.")
	}
	seat := seatOf(entry, player)
	if seat == "" {
		panic("Only the other seat can send the key.")
	}
	target := "a"
	if seat == "a" {
		target = "b"
	}
	slot := recoveryOf(&entry, target)
	if slot.version == 0 || slot.version != version || slot.recipient != recipient {
		panic("That recovery request has changed.")
	}
	slot.sender = canonicalKey(sender, "Use a 32-byte sender key.")
	validSealed(sealed)
	slot.sealed = sealed
	save(runID, entry)
}

func recoveryOf(entry *run, seat string) *recovery {
	if seat == "a" {
		return &entry.recoveryA
	}
	return &entry.recoveryB
}

// Recovery returns the two independently versioned recovery requests.
func Recovery(runID int64) string {
	entry, ok := load(runID)
	if !ok {
		panic("Run does not exist.")
	}
	return `{"a":` + recoveryJSON(entry.recoveryA) + `,"b":` + recoveryJSON(entry.recoveryB) + "}"
}

func recoveryJSON(slot recovery) string {
	return `{"version":"` + strconv.FormatInt(slot.version, 10) + `","recipient":"` + slot.recipient +
		`","sender":"` + slot.sender + `","sealed":"` + slot.sealed + `"}`
}

// SetPurse names the purse realm. The operator calls it once, directly.
func SetPurse(cur realm, path string) {
	caller := requireUser(cur)
	if caller != operatorAddr() {
		panic("Only the operator can set the purse.")
	}
	if pursePath != "" {
		panic("The purse is already set.")
	}
	validPath(path)
	if path == packagePath {
		panic("The purse is a separate realm.")
	}
	pursePath = path
}

// MarkFunded records that the purse has taken this run's stake. It moves no coins.
func MarkFunded(cur realm, runID int64) {
	requirePurse(cur)
	entry, ok := load(runID)
	if !ok {
		panic("Run does not exist.")
	}
	if entry.stake == 0 {
		panic("This run has no stake.")
	}
	if entry.funded {
		return
	}
	entry.funded = true
	save(runID, entry)
}

// NoteHead stores a revealed floor key after checking it against the chain head.
// The caller must be a realm under this world's path, other than the Lobby.
func NoteHead(cur realm, runID int64, revealed string) {
	requireRoom(cur)
	entry, ok := load(runID)
	if !ok {
		panic("Run does not exist.")
	}
	if !entry.ready() {
		panic("The run is not ready.")
	}
	if !entry.split {
		panic("This run is not split.")
	}
	raw := decodeKey(revealed, "Use a 32-byte key.")
	held := decodeKey(entry.head, "Use a 32-byte key.")
	if !puzzle.Linked(held, raw) {
		panic("That floor key doesn't match this run.")
	}
	entry.head = hex.EncodeToString(raw)
	save(runID, entry)
}

// IsReady reports whether the invitation is accepted and any stake is funded.
func IsReady(runID int64) bool {
	entry, ok := load(runID)
	return ok && entry.ready()
}

// GetRun reports the players, the tier, and whether the run can be played.
func GetRun(runID int64) (playerA, playerB address, tierID string, split, accepted, ready, exists bool) {
	entry, ok := load(runID)
	if !ok {
		return
	}
	return entry.playerA, entry.playerB, entry.tier, entry.split, entry.accepted, entry.ready(), true
}

// Heights reports the create height and the accept height. The accept height is 0 until acceptance.
func Heights(runID int64) (created, acceptedAt int64, exists bool) {
	entry, ok := load(runID)
	if !ok {
		return 0, 0, false
	}
	return entry.created, entry.acceptedAt, true
}

// AcceptedTime reports the acceptance's block time in Unix seconds. It is 0 until acceptance.
func AcceptedTime(runID int64) (unix int64, exists bool) {
	entry, ok := load(runID)
	if !ok {
		return 0, false
	}
	return entry.acceptedTime, true
}

// StakeOf reports the stored stake and whether the purse has marked it funded.
func StakeOf(runID int64) (stake int64, funded, exists bool) {
	entry, ok := load(runID)
	if !ok {
		return 0, false, false
	}
	return entry.stake, entry.funded, true
}

// Head reports the current chain head. For an open run it is the public open key.
func Head(runID int64) (head string, exists bool) {
	entry, ok := load(runID)
	if !ok {
		return "", false
	}
	return entry.head, true
}

// Keys returns the public keys, the anchor, and the chain head. Recovery requests are in Recovery.
func Keys(runID int64) string {
	entry, ok := load(runID)
	if !ok {
		panic("Run does not exist.")
	}
	return `{"pubA":"` + entry.pubA + `","pubB":"` + entry.pubB + `","anchor":"` + entry.anchor +
		`","head":"` + entry.head + `"}`
}

// Purse returns the purse path, or an empty string when none is set.
func Purse() string { return pursePath }

// Tiers is the shared difficulty table. The directory names this Lobby, so the player app reads the table here.
func Tiers() string {
	return orchard.Tiers() // world:tiers
}

// RunsOf lists accepted runs and outgoing invitations, newest first.
func RunsOf(player address, offset, limit int) string {
	return listRuns(&byPlayer, player, offset, limit)
}

// IncomingOf lists pending invitations received by the wallet, newest first.
func IncomingOf(player address, offset, limit int) string {
	return listRuns(&incoming, player, offset, limit)
}

// DismissInvite removes an unaccepted invitation from its recipient's inbox.
func DismissInvite(cur realm, runID int64) {
	player := requireUser(cur)
	entry, ok := load(runID)
	if !ok || player != entry.playerB || entry.accepted {
		panic("Only the recipient can dismiss a pending invitation.")
	}
	removeRun(&incoming, player, runID)
}

// InviteDismissed reports a declined invitation without changing its run URL.
func InviteDismissed(runID int64) bool {
	entry, ok := load(runID)
	return ok && !entry.accepted && !hasRun(&incoming, entry.playerB, runID)
}

func listRuns(index *avl.Tree, player address, offset, limit int) string {
	if offset < 0 {
		panic("Offset must not be negative.")
	}
	if limit < 1 || limit > maxRuns {
		panic("Ask for between 1 and 50 runs.")
	}
	tree, _ := index.Get(player.String()).(*avl.Tree)
	if tree == nil || offset >= tree.Size() {
		return "[]"
	}
	var items []string
	tree.ReverseIterateByOffset(offset, limit, func(_ string, value any) bool {
		id := value.(int64)
		entry, ok := load(id)
		if ok {
			items = append(items, runJSON(id, entry, seatOf(entry, player)))
		}
		return false
	})
	return "[" + strings.Join(items, ",") + "]"
}

// Render shows the Lobby, or one run when path is its canonical decimal ID.
func Render(path string) string {
	if path == "" {
		return homePage()
	}
	id, err := strconv.ParseInt(path, 10, 64)
	entry, ok := load(id)
	if err != nil || strconv.FormatInt(id, 10) != path || !ok {
		return page.Trail(worldName+" Lobby", page.Web(packagePath), "Not found") +
			"# Run not found\n\n" +
			page.Alert(page.Caution, "Run does not exist.", "Check the number, or "+page.Link("see the latest runs", page.Web(packagePath))+".")
	}
	return runPage(id, entry)
}

func homePage() string {
	out := "# " + worldName + " Lobby\n\n" +
		"Every " + worldName + " run starts here. Player A invites a second wallet and picks a tier. " +
		"Player B accepts from that wallet, and the run opens for both of them.\n\n" +
		page.Buttons(
			page.Button(page.Help(packagePath, "CreateRun"), "Invite a second player", ""),
			page.Button(page.Web(worldPrefix()+floorRoom), "How to play", "outline"),
			page.Button(page.At(hubPath(), "board"), "Boards", "outline"),
		)
	if !openOnly {
		out += page.Alert(page.Tip, "Split runs need the player app",
			"A split run gives each player half of every clue, sealed with keys that only the two browsers hold. "+
				"Start and accept a split run from the player app. An open run can be played from these forms.")
	}
	out += "## Latest runs\n\n"
	if lastRunID == 0 {
		return out + "No runs have been created yet.\n"
	}
	head := []string{"Run", "Tier"}
	if !openOnly {
		head = append(head, "Clue")
	}
	head = append(head, "Player A", "Player B", "Status")
	var rows [][]string
	for id := lastRunID; id > 0 && lastRunID-id < 20; id-- {
		entry, ok := load(id)
		if !ok {
			continue
		}
		key := strconv.FormatInt(id, 10)
		row := []string{"**" + page.Link(key, page.At(packagePath, key)) + "**", page.Tier(entry.tier)}
		if !openOnly {
			row = append(row, splitWord(entry.split))
		}
		row = append(row, page.Addr(entry.playerA), page.Addr(entry.playerB), statusWord(id, entry))
		rows = append(rows, row)
	}
	return out + page.Table(head, rows)
}

func runPage(id int64, entry run) string {
	key := strconv.FormatInt(id, 10)
	out := page.Trail(worldName+" Lobby", page.Web(packagePath), "Run "+key) +
		"# " + worldName + " run " + key + "\n\n"
	follow := page.Button(page.At(hubPath(), key), "Follow the run", "outline")
	switch {
	case entry.accepted:
		out += page.Alert(page.Success, "Invitation accepted", "Player B accepted at "+page.Block(entry.acceptedAt)+". The run page shows where it stands.\n\n"+
			page.Button(page.At(hubPath(), key), "Follow the run", ""))
	case InviteDismissed(id):
		out += page.Alert(page.Caution, "Invitation dismissed", "Player B dismissed this invitation. Player A can invite again with a new run.")
	default:
		body := "Only Player B's wallet can accept. Accepting opens the run for both players.\n\n"
		if entry.split {
			body += "This run is split, so accepting needs Player B's key from the player app.\n\n" + follow
		} else {
			body += page.Buttons(page.Button(page.Help(packagePath, "AcceptRun", "runID", key), "Accept the invitation", ""), follow)
		}
		out += page.Alert(page.Warning, "Waiting for Player B", body)
	}
	facts := []string{
		"Player A", page.Addr(entry.playerA),
		"Player B", page.Addr(entry.playerB),
		"Tier", page.Tier(entry.tier),
	}
	if !openOnly {
		facts = append(facts, "Clue", splitSentence(entry.split))
	}
	facts = append(facts, "Invited", page.Block(entry.created))
	if entry.accepted {
		facts = append(facts, "Accepted", page.Block(entry.acceptedAt))
	}
	if entry.stake > 0 {
		funded := "not funded yet"
		if entry.funded {
			funded = "funded"
		}
		facts = append(facts, "Stake", strconv.FormatInt(entry.stake, 10)+" ugnot, "+funded)
	}
	return out + page.Facts(facts...)
}

func statusWord(id int64, entry run) string {
	if entry.accepted {
		return page.Link("Accepted", page.At(hubPath(), strconv.FormatInt(id, 10)))
	}
	if InviteDismissed(id) {
		return "Dismissed"
	}
	return "Waiting for Player B"
}

func splitWord(split bool) string {
	if split {
		return "Split"
	}
	return "Open"
}

func splitSentence(split bool) string {
	if split {
		return "Split: each player sees half of every clue"
	}
	return "Open: both players see the whole clue"
}

func hubPath() string { return worldPrefix() + "hub/v1" }

func (entry run) ready() bool {
	return entry.accepted && (entry.stake == 0 || entry.funded)
}

func runJSON(id int64, entry run, seat string) string {
	return `{"id":` + strconv.FormatInt(id, 10) +
		`,"world":"` + world +
		`","tier":"` + entry.tier +
		`","split":` + jsonBool(entry.split) +
		`,"seat":"` + seat +
		`","accepted":` + jsonBool(entry.accepted) +
		`,"created":` + strconv.FormatInt(entry.created, 10) +
		`,"acceptedAt":` + strconv.FormatInt(entry.acceptedAt, 10) +
		`,"stake":` + strconv.FormatInt(entry.stake, 10) +
		`,"funded":` + jsonBool(entry.funded) +
		`,"ready":` + jsonBool(entry.ready()) + `}`
}

func requireUser(cur realm) address {
	if !cur.IsCurrent() || !cur.Previous().IsUserCall() {
		panic("Connect a wallet and call the Lobby directly.")
	}
	return cur.Previous().Address()
}

func requireRoom(cur realm) {
	if !cur.IsCurrent() {
		panic("A " + worldName + " room records the floor key.")
	}
	prev := cur.Previous()
	path := prev.PkgPath()
	if !prev.IsCode() || prev.IsEphemeral() || path == "" || path != worldPrefix()+floorRoom {
		panic("A " + worldName + " room records the floor key.")
	}
}

func requirePurse(cur realm) {
	if pursePath == "" {
		panic("Stakes are not open yet.")
	}
	if !cur.IsCurrent() {
		panic("Only the purse can mark a run funded.")
	}
	prev := cur.Previous()
	if !prev.IsCode() || prev.IsEphemeral() || prev.PkgPath() != pursePath {
		panic("Only the purse can mark a run funded.")
	}
}

func operatorAddr() address {
	rest := strings.TrimPrefix(packagePath, "gno.land/r/")
	i := strings.Index(rest, "/")
	if i < 1 {
		panic("The Lobby path is not in a publisher namespace.")
	}
	return address(rest[:i])
}

func worldPrefix() string {
	const suffix = "lobby/v1"
	if !strings.HasSuffix(packagePath, suffix) {
		panic("The Lobby path is not a " + worldName + " room.")
	}
	return strings.TrimSuffix(packagePath, suffix)
}

func load(runID int64) (run, bool) {
	if runID < 1 {
		return run{}, false
	}
	entry, ok := runs.Get(strconv.FormatInt(runID, 10)).(run)
	return entry, ok
}

func save(runID int64, entry run) {
	runs.Set(strconv.FormatInt(runID, 10), entry)
}

func indexKey(id int64) string {
	text := strconv.FormatInt(id, 10)
	return strings.Repeat("0", 19-len(text)) + text
}

func addRun(index *avl.Tree, player address, id int64) {
	key := player.String()
	tree, _ := index.Get(key).(*avl.Tree)
	if tree == nil {
		tree = avl.NewTree()
		index.Set(key, tree)
	}
	tree.Set(indexKey(id), id)
}

func hasRun(index *avl.Tree, player address, id int64) bool {
	tree, _ := index.Get(player.String()).(*avl.Tree)
	return tree != nil && tree.Has(indexKey(id))
}

func removeRun(index *avl.Tree, player address, id int64) {
	tree, _ := index.Get(player.String()).(*avl.Tree)
	if tree != nil {
		tree.Remove(indexKey(id))
	}
}

func seatOf(entry run, player address) string {
	if player == entry.playerA {
		return "a"
	}
	if player == entry.playerB {
		return "b"
	}
	return ""
}

func canonicalKey(text, msg string) string {
	return hex.EncodeToString(decodeKey(text, msg))
}

func decodeKey(text, msg string) []byte {
	if len(text) != 64 {
		panic(msg)
	}
	raw, err := hex.DecodeString(text)
	if err != nil || len(raw) != 32 {
		panic(msg)
	}
	return raw
}

func validSealed(text string) {
	if len(text) != 120 {
		panic("Use a sealed key.")
	}
	raw, err := hex.DecodeString(text)
	if err != nil || text != hex.EncodeToString(raw) {
		panic("Use a sealed key.")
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

func jsonBool(v bool) string {
	if v {
		return "true"
	}
	return "false"
}
