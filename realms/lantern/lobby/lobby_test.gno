package lobby

import (
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/puzzle/v1"
)

var (
	playerA  = testutils.TestAddress("player-a")
	playerB  = testutils.TestAddress("player-b")
	outsider = testutils.TestAddress("outsider")
	listerA  = testutils.TestAddress("lister-a")
	listerB  = testutils.TestAddress("lister-b")
	operator = address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
)

const (
	pubA     = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	pubB     = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
	roomPath = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/signal/v1"
	purse    = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/purse/v1"
)

func createAsCode(cur realm, pkgPath string) {
	testing.SetRealm(testing.NewCodeRealm(pkgPath))
	CreateRun(cross(cur), playerB, "gentle", true, 0, pubA)
}

func noteHeadAsUser(cur realm, from address, id int64, revealed string) {
	testing.SetRealm(testing.NewUserRealm(from))
	NoteHead(cross(cur), id, revealed)
}

func setPurseAsCode(cur realm, pkgPath, path string) {
	testing.SetRealm(testing.NewCodeRealm(pkgPath))
	SetPurse(cross(cur), path)
}

func create(cur realm, from, invited address, tierID string, split bool, stake int64, pub string, height int64) int64 {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	return CreateRun(cross(cur), invited, tierID, split, stake, pub)
}

func accept(cur realm, from address, id int64, pub, anchor string, height int64) {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	AcceptRun(cross(cur), id, pub, anchor)
}

func rekey(cur realm, from address, id int64, pub string) {
	testing.SetRealm(testing.NewUserRealm(from))
	Rekey(cross(cur), id, pub)
}

func sendKey(cur realm, from address, id, version int64, recipient, sealed string) {
	testing.SetRealm(testing.NewUserRealm(from))
	SendKey(cross(cur), id, version, recipient, pubA, sealed)
}

func noteHead(cur realm, pkgPath string, id int64, revealed string) {
	testing.SetRealm(testing.NewCodeRealm(pkgPath))
	NoteHead(cross(cur), id, revealed)
}

func setPurse(cur realm, from address, path string) {
	testing.SetRealm(testing.NewUserRealm(from))
	SetPurse(cross(cur), path)
}

func markFunded(cur realm, pkgPath string, id int64) {
	testing.SetRealm(testing.NewCodeRealm(pkgPath))
	MarkFunded(cross(cur), id)
}

func chain() (k0, k1, k2 string) {
	raw2 := []byte("floor-two-key-material-32bytes!!")
	sum1 := sha256.Sum256(raw2)
	sum0 := sha256.Sum256(sum1[:])
	return hex.EncodeToString(sum0[:]), hex.EncodeToString(sum1[:]), hex.EncodeToString(raw2)
}

func TestRender_emptyLobby(t *testing.T) {
	page := Render("")
	uassert.True(t, strings.Contains(page, "$help&amp;func=CreateRun"))
	uassert.True(t, strings.Contains(page, "No runs have been created yet."))
	uassert.Equal(t, "", Purse())
}

func TestCreateRun_refusesBeforeItStores(cur realm, t *testing.T) {
	uassert.AbortsWithMessage(t, cur, "Invite a valid wallet different from your own.", func() {
		create(cur, playerA, playerA, "gentle", true, 0, pubA, 10)
	})
	uassert.AbortsWithMessage(t, cur, "Unknown tier.", func() {
		create(cur, playerA, playerB, "Gentle", true, 0, pubA, 10)
	})
	uassert.AbortsWithMessage(t, cur, "This tier keeps the clue split.", func() {
		create(cur, playerA, playerB, "standard", false, 0, "", 10)
	})
	uassert.AbortsWithMessage(t, cur, "Stakes are not open yet.", func() {
		create(cur, playerA, playerB, "gentle", true, 1, pubA, 10)
	})
	uassert.AbortsWithMessage(t, cur, "This run does not take a key.", func() {
		create(cur, playerA, playerB, "gentle", false, 0, pubA, 10)
	})
	uassert.AbortsWithMessage(t, cur, "Connect a wallet and call the Lobby directly.", func() {
		createAsCode(cur, roomPath)
	})
	uassert.Equal(t, int64(0), lastRunID)
}

func TestCreateAndAccept_recordsTierSplitHeightsAndKeys(cur realm, t *testing.T) {
	k0, _, _ := chain()
	id := create(cur, playerA, playerB, "gentle", true, 0, strings.ToUpper(pubA), 10)
	uassert.Equal(t, int64(1), id)

	a, b, tierID, split, accepted, ready, exists := GetRun(id)
	uassert.True(t, exists)
	uassert.Equal(t, playerA.String(), a.String())
	uassert.Equal(t, playerB.String(), b.String())
	uassert.Equal(t, "gentle", tierID)
	uassert.True(t, split)
	uassert.False(t, accepted)
	uassert.False(t, ready)
	created, acceptedAt, _ := Heights(id)
	uassert.Equal(t, int64(10), created)
	uassert.Equal(t, int64(0), acceptedAt)
	uassert.True(t, strings.Contains(Keys(id), `"pubA":"`+pubA+`"`))
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(id, 10)), "- **Tier** · Gentle"))
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(id, 10)), "Waiting for Player B"))

	uassert.AbortsWithMessage(t, cur, "Only the invited wallet can accept this run.", func() {
		accept(cur, playerA, id, pubB, k0, 12)
	})
	uassert.AbortsWithMessage(t, cur, "Use a 32-byte anchor.", func() {
		accept(cur, playerB, id, pubB, pubA[:32], 12)
	})

	accept(cur, playerB, id, pubB, k0, 12)
	_, _, _, _, accepted, ready, _ = GetRun(id)
	uassert.True(t, accepted)
	uassert.True(t, ready)
	uassert.True(t, IsReady(id))
	_, acceptedAt, _ = Heights(id)
	uassert.Equal(t, int64(12), acceptedAt)
	head, ok := Head(id)
	uassert.True(t, ok)
	uassert.Equal(t, k0, head)
	keys := Keys(id)
	uassert.True(t, strings.Contains(keys, `"pubB":"`+pubB+`"`))
	uassert.True(t, strings.Contains(keys, `"anchor":"`+k0+`"`))
	uassert.True(t, strings.Contains(keys, `"head":"`+k0+`"`))

	testing.SetHeight(30)
	accept(cur, playerB, id, "", "", 30)
	_, acceptedAt, _ = Heights(id)
	uassert.Equal(t, int64(12), acceptedAt)
}

func TestOpenRun_usesThePublicKey(cur realm, t *testing.T) {
	id := create(cur, playerA, playerB, "gentle", false, 0, "", 20)
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(id, 10)), "$help&amp;func=AcceptRun&amp;runID="))
	accept(cur, playerB, id, "", "", 21)
	_, _, _, split, _, ready, _ := GetRun(id)
	uassert.False(t, split)
	uassert.True(t, ready)
	head, _ := Head(id)
	uassert.Equal(t, hex.EncodeToString(puzzle.OpenKey()), head)
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(id, 10)), "Open: both players see the whole clue"))
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(id, 10)), "Invitation accepted"))
	uassert.AbortsWithMessage(t, cur, "This run is not split.", func() {
		noteHead(cur, roomPath, id, pubA)
	})
}

func TestNoteHead_followsTheChain(cur realm, t *testing.T) {
	k0, k1, k2 := chain()
	id := create(cur, playerA, playerB, "hard", true, 0, pubA, 40)
	accept(cur, playerB, id, pubB, k0, 41)

	uassert.AbortsWithMessage(t, cur, "A "+worldName+" room records the floor key.", func() {
		noteHeadAsUser(cur, playerA, id, k1)
	})
	uassert.AbortsWithMessage(t, cur, "A "+worldName+" room records the floor key.", func() {
		noteHead(cur, "gno.land/r/g1vfhkuatn94c82cnvd9eksetjta047h6l4aup75/relay_worlds/lantern/bonus/v1", id, k1)
	})
	uassert.AbortsWithMessage(t, cur, "That floor key doesn't match this run.", func() {
		noteHead(cur, roomPath, id, k2)
	})

	noteHead(cur, roomPath, id, k1)
	head, _ := Head(id)
	uassert.Equal(t, k1, head)
	noteHead(cur, roomPath, id, k2)
	head, _ = Head(id)
	uassert.Equal(t, k2, head)
	uassert.True(t, strings.Contains(Keys(id), `"anchor":"`+k0+`"`))
}

func TestRekey_versionsEachSeat(cur realm, t *testing.T) {
	k0, _, _ := chain()
	id := create(cur, playerA, playerB, "standard", true, 0, pubA, 50)
	uassert.AbortsWithMessage(t, cur, "Accept a split invitation before changing keys.", func() {
		rekey(cur, playerA, id, pubB)
	})
	accept(cur, playerB, id, pubB, k0, 51)
	uassert.AbortsWithMessage(t, cur, "Only this seat's wallet can register a new key.", func() {
		rekey(cur, outsider, id, pubA)
	})
	sealed := strings.Repeat("ab", 60)
	rekey(cur, playerA, id, pubB)
	rekey(cur, playerB, id, pubA)
	rekey(cur, playerA, id, pubA)
	uassert.AbortsWithMessage(t, cur, "That recovery request has changed.", func() {
		sendKey(cur, playerB, id, 1, pubB, sealed)
	})
	sendKey(cur, playerB, id, 2, pubA, sealed)
	sendKey(cur, playerA, id, 1, pubA, sealed)
	got := Recovery(id)
	uassert.True(t, strings.Contains(got, `"a":{"version":"2"`))
	uassert.True(t, strings.Contains(got, `"b":{"version":"1"`))
	uassert.Equal(t, 2, strings.Count(got, sealed))
}

func TestRunsOf_listsNewestFirst(cur realm, t *testing.T) {
	first := create(cur, listerA, listerB, "gentle", false, 0, "", 60)
	second := create(cur, listerA, listerB, "hard", true, 0, pubA, 61)
	page := RunsOf(listerA, 0, 1)
	uassert.True(t, strings.Contains(page, `"id":`+strconv.FormatInt(second, 10)))
	uassert.True(t, strings.Contains(page, `"seat":"a"`))
	uassert.True(t, strings.Contains(page, `"tier":"hard"`))
	uassert.False(t, strings.Contains(page, `"id":`+strconv.FormatInt(first, 10)))
	older := IncomingOf(listerB, 1, 1)
	uassert.True(t, strings.Contains(older, `"id":`+strconv.FormatInt(first, 10)))
	uassert.True(t, strings.Contains(older, `"seat":"b"`))
	uassert.Equal(t, "[]", RunsOf(listerB, 0, 5))
	accept(cur, listerB, first, "", "", 62)
	uassert.True(t, strings.Contains(RunsOf(listerB, 0, 1), `"accepted":true`))
	testing.SetRealm(testing.NewUserRealm(listerB))
	DismissInvite(cross(cur), second)
	uassert.True(t, InviteDismissed(second))
	uassert.Equal(t, "[]", IncomingOf(listerB, 0, 5))
	uassert.Equal(t, "[]", RunsOf(outsider, 0, 10))
	uassert.PanicsWithMessage(t, cur, "Ask for between 1 and 50 runs.", func() {
		RunsOf(listerA, 0, 0)
	})
}

func TestStakeHook_purseMarksARunFunded(cur realm, t *testing.T) {
	uassert.AbortsWithMessage(t, cur, "Only the operator can set the purse.", func() {
		setPurse(cur, outsider, purse)
	})
	uassert.AbortsWithMessage(t, cur, "Connect a wallet and call the Lobby directly.", func() {
		setPurseAsCode(cur, roomPath, purse)
	})
	setPurse(cur, operator, purse)
	uassert.Equal(t, purse, Purse())
	uassert.AbortsWithMessage(t, cur, "The purse is already set.", func() {
		setPurse(cur, operator, purse)
	})

	k0, _, _ := chain()
	id := create(cur, playerA, playerB, "gentle", true, 5, pubA, 70)
	accept(cur, playerB, id, pubB, k0, 71)
	uassert.False(t, IsReady(id))
	stake, funded, exists := StakeOf(id)
	uassert.True(t, exists)
	uassert.Equal(t, int64(5), stake)
	uassert.False(t, funded)

	uassert.AbortsWithMessage(t, cur, "Only the purse can mark a run funded.", func() {
		markFunded(cur, roomPath, id)
	})
	uassert.AbortsWithMessage(t, cur, "This run has no stake.", func() {
		free := create(cur, playerA, playerB, "gentle", false, 0, "", 72)
		markFunded(cur, purse, free)
	})
	markFunded(cur, purse, id)
	uassert.True(t, IsReady(id))
	_, funded, _ = StakeOf(id)
	uassert.True(t, funded)
	markFunded(cur, purse, id)
	uassert.True(t, IsReady(id))
}

func TestTiers_isTheSharedTable(t *testing.T) {
	got := Tiers()
	uassert.True(t, strings.HasPrefix(got, `[{"id":"gentle"`))
	uassert.True(t, strings.Contains(got, `"id":"standard"`))
	uassert.True(t, strings.Contains(got, `"id":"hard"`))
	uassert.True(t, strings.Contains(got, `"splitLocked":true`))
}
