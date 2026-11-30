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

	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/names/v1"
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

var (
	seatA     = testutils.TestAddress("seat-a")
	seatB     = testutils.TestAddress("seat-b")
	seatLate  = testutils.TestAddress("seat-late")
	seatCode  = "invite-link-code-0123456789abcdef"
	seatCode2 = "a-different-code"
)

func seatHash(code string) string {
	sum := sha256.Sum256([]byte(code))
	return hex.EncodeToString(sum[:])
}

func post(cur realm, from address, tierID string, split bool, pub, hash string, height int64) int64 {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	return PostSeat(cross(cur), tierID, split, 0, pub, hash)
}

func take(cur realm, from address, id int64, code, pub, anchor string, height int64) {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	TakeSeat(cross(cur), id, code, pub, anchor)
}

func withdraw(cur realm, from address, id int64) {
	testing.SetRealm(testing.NewUserRealm(from))
	WithdrawRun(cross(cur), id)
}

func TestPostSeat_publicSeatIsTakenOnce(cur realm, t *testing.T) {
	id := post(cur, seatA, "gentle", false, "", "", 80)
	open, coded, withdrawn := OpenSeat(id)
	uassert.True(t, open)
	uassert.False(t, coded)
	uassert.False(t, withdrawn)
	_, b, _, _, accepted, _, _ := GetRun(id)
	uassert.Equal(t, "", b.String())
	uassert.False(t, accepted)
	uassert.False(t, InviteDismissed(id))
	listed := OpenSeats(0, 50)
	uassert.True(t, strings.Contains(listed, `"id":`+strconv.FormatInt(id, 10)))
	uassert.True(t, strings.Contains(listed, `"seatOpen":true`))
	uassert.True(t, strings.Contains(listed, `"playerA":"`+seatA.String()+`"`))
	uassert.True(t, strings.Contains(RunsOf(seatA, 0, 1), `"seatOpen":true`))
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(id, 10)), "Seat B is open"))
	uassert.True(t, strings.Contains(Render(""), "Seat open"))

	uassert.AbortsWithMessage(t, cur, "Player A cannot take seat B.", func() {
		take(cur, seatA, id, "", "", "", 81)
	})
	uassert.AbortsWithMessage(t, cur, "Seat B is open. Take it with TakeSeat.", func() {
		accept(cur, seatB, id, "", "", 81)
	})
	uassert.AbortsWithMessage(t, cur, "This seat is public and takes no code.", func() {
		take(cur, seatB, id, seatCode, "", "", 81)
	})
	take(cur, seatB, id, "", "", "", 82)
	_, b, _, _, accepted, ready, _ := GetRun(id)
	uassert.Equal(t, seatB.String(), b.String())
	uassert.True(t, accepted)
	uassert.True(t, ready)
	_, acceptedAt, _ := Heights(id)
	uassert.Equal(t, int64(82), acceptedAt)
	head, _ := Head(id)
	uassert.Equal(t, hex.EncodeToString(puzzle.OpenKey()), head)
	uassert.True(t, strings.Contains(RunsOf(seatB, 0, 1), `"seat":"b"`))
	uassert.False(t, strings.Contains(OpenSeats(0, 50), `"id":`+strconv.FormatInt(id, 10)+`,`))

	take(cur, seatB, id, "", "", "", 83) // the same wallet again is a no-op
	uassert.AbortsWithMessage(t, cur, "Someone has already taken this seat.", func() {
		take(cur, seatLate, id, "", "", "", 83)
	})
	uassert.AbortsWithMessage(t, cur, "Only Player A can withdraw a run nobody has accepted.", func() {
		withdraw(cur, seatA, id)
	})
}

func TestPostSeat_codedSeatNeedsTheLinkCode(cur realm, t *testing.T) {
	k0, _, _ := chain()
	id := post(cur, seatA, "gentle", true, pubA, strings.ToUpper(seatHash(seatCode)), 90)
	open, coded, _ := OpenSeat(id)
	uassert.True(t, open)
	uassert.True(t, coded)
	uassert.False(t, strings.Contains(OpenSeats(0, 50), `"id":`+strconv.FormatInt(id, 10)+`,`))
	uassert.AbortsWithMessage(t, cur, "This seat needs the code from the invite link.", func() {
		take(cur, seatB, id, "", pubB, k0, 91)
	})
	uassert.AbortsWithMessage(t, cur, "That seat code does not match.", func() {
		take(cur, seatB, id, seatCode2, pubB, k0, 91)
	})
	uassert.AbortsWithMessage(t, cur, "Use a 32-byte key.", func() {
		take(cur, seatB, id, seatCode, "", k0, 91)
	})
	take(cur, seatB, id, seatCode, pubB, k0, 92)
	head, _ := Head(id)
	uassert.Equal(t, k0, head)
	uassert.True(t, strings.Contains(Keys(id), pubB))
	uassert.AbortsWithMessage(t, cur, "Use a 32-byte seat hash.", func() {
		post(cur, seatA, "gentle", true, pubA, "abc", 93)
	})
}

func TestWithdrawRun_closesSeatsAndInvitations(cur realm, t *testing.T) {
	seat := post(cur, seatA, "gentle", false, "", "", 100)
	named := create(cur, seatA, seatB, "gentle", false, 0, "", 100)
	uassert.AbortsWithMessage(t, cur, "Only Player A can withdraw a run nobody has accepted.", func() {
		withdraw(cur, seatB, seat)
	})
	withdraw(cur, seatA, seat)
	withdraw(cur, seatA, seat) // twice is a no-op
	withdraw(cur, seatA, named)
	_, _, withdrawn := OpenSeat(seat)
	uassert.True(t, withdrawn)
	uassert.True(t, InviteDismissed(seat))
	uassert.True(t, InviteDismissed(named))
	uassert.False(t, strings.Contains(OpenSeats(0, 50), `"id":`+strconv.FormatInt(seat, 10)+`,`))
	uassert.False(t, strings.Contains(IncomingOf(seatB, 0, 50), `"id":`+strconv.FormatInt(named, 10)+`,`))
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(seat, 10)), "Invitation withdrawn"))
	uassert.True(t, strings.Contains(Run(seat), `"withdrawn":true`))
	uassert.True(t, strings.Contains(Run(seat), `"seatOpen":true`))
	uassert.True(t, strings.Contains(Run(named), `"seatOpen":false`))
	uassert.AbortsWithMessage(t, cur, "Player A withdrew this run.", func() {
		take(cur, seatB, seat, "", "", "", 101)
	})
	uassert.AbortsWithMessage(t, cur, "Player A withdrew this invitation.", func() {
		accept(cur, seatB, named, "", "", 101)
	})
	uassert.AbortsWithMessage(t, cur, "This run invited a named wallet. Accept it with AcceptRun.", func() {
		take(cur, seatB, named, "", "", "", 101)
	})
}

func TestNames_everySeatIsNamedOnEntry(cur realm, t *testing.T) {
	host := testutils.TestAddress("names-host")
	guest := testutils.TestAddress("names-guest")
	poster := testutils.TestAddress("names-poster")
	taker := testutils.TestAddress("names-taker")
	uassert.Equal(t, "", names.NameOf(host))

	// An invitation names Player A and the invited wallet at once.
	id := create(cur, host, guest, "gentle", false, 0, "", 90)
	hostName, guestName := names.NameOf(host), names.NameOf(guest)
	uassert.NotEqual(t, "", hostName)
	uassert.NotEqual(t, "", guestName)
	uassert.NotEqual(t, hostName, guestName)
	page := Render(strconv.FormatInt(id, 10))
	uassert.True(t, strings.Contains(page, "["+hostName+"](/u/"+host.String()+")"), page)
	uassert.True(t, strings.Contains(page, "["+guestName+"](/u/"+guest.String()+")"))
	accept(cur, guest, id, "", "", 91)
	uassert.Equal(t, guestName, names.NameOf(guest))

	// An open seat names Player A when posted and Player B when taken.
	seat := post(cur, poster, "gentle", false, "", "", 92)
	uassert.NotEqual(t, "", names.NameOf(poster))
	uassert.Equal(t, "", names.NameOf(taker))
	take(cur, taker, seat, "", "", "", 93)
	uassert.NotEqual(t, "", names.NameOf(taker))
	uassert.True(t, strings.Contains(Render(""), names.NameOf(taker)))

	// A second run keeps everyone's name.
	create(cur, host, taker, "gentle", false, 0, "", 94)
	uassert.Equal(t, hostName, names.NameOf(host))
}
