package hub

import (
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/puzzle/v1"
	"gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/run/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/directory/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/lobby/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/record/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/signal/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/vault/v1"
)

const switchPkg = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/switch_room/v1"

var listed bool

func allow(cur realm) {
	if listed {
		return
	}
	testing.SetRealm(testing.NewUserRealm(address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")))
	record.AllowVault(cross(cur), vaultPath, lobbyPath)
	listed = true
}

func create(cur realm, from, invited address, tierID string, split bool, pub string, height int64) int64 {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	return lobby.CreateRun(cross(cur), invited, tierID, split, 0, pub)
}

func accept(cur realm, from address, id int64, pub, anchor string, height int64) {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	lobby.AcceptRun(cross(cur), id, pub, anchor)
}

func solve(cur realm, from address, id int64, floor int, answer, key string, height int64) {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	outcome, reason := signal.Solve(cross(cur), id, floor, answer, key)
	if outcome != "advanced" && outcome != "miss" && outcome != "ended" {
		panic(outcome + " " + reason)
	}
}

func mark(cur realm, id int64, floor int, height int64) {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewCodeRealm(switchPkg))
	signal.NoteSequence(cross(cur), id, floor)
}

func word(id int64, floor int) string {
	return puzzle.GenerateCode(puzzle.Seed([]byte(signal.Salt), id, floor), puzzle.OpenKey(), "gentle", floor).Word
}

func TestRender_emptyHub(cur realm, t *testing.T) {
	page := Render("")
	uassert.True(t, strings.Contains(page, worldName+" runs"))
	uassert.True(t, strings.Contains(page, ":board/gentle"))
	uassert.True(t, strings.Contains(Render("board/standard"), "No finishes yet."))
	uassert.True(t, strings.Contains(Render("board/nope"), "Unknown tier."))
	uassert.True(t, strings.Contains(Render("0"), "Run does not exist."))
	uassert.PanicsWithMessage(t, cur, "Run does not exist.", func() {
		Progress(0)
	})
}

func TestProgress_walksABankAndAnOpen(cur realm, t *testing.T) {
	allow(cur)
	a := testutils.TestAddress("hub-a")
	b := testutils.TestAddress("hub-b")
	id := create(cur, a, b, "gentle", false, "", 10)
	got := Progress(id)
	uassert.True(t, strings.Contains(got, `"format":3`))
	uassert.True(t, strings.Contains(got, `"stage":"invitation"`))
	uassert.True(t, strings.Contains(got, `"triesLeft":null`))
	uassert.True(t, strings.Contains(got, `"guests":[`))
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(id, 10)), "Awaiting acceptance"))

	accept(cur, b, id, "", "", 11)
	got = Progress(id)
	uassert.True(t, strings.Contains(got, `"stage":"code"`))
	uassert.True(t, strings.Contains(got, `"floor":1`))
	uassert.True(t, strings.Contains(got, `"budget":{"start":11,"length":0}`))
	uassert.True(t, strings.Contains(Replay(id, 1), "This floor is not solved yet."))
	uassert.True(t, strings.Contains(Replay(id, 9), "That floor is outside this tier."))

	solve(cur, a, id, 1, "NOPE", "", 12)
	got = Progress(id)
	uassert.True(t, strings.Contains(got, `"missCode":1`))
	answer := word(id, 1)
	solve(cur, a, id, 1, answer, "", 13)
	mark(cur, id, 1, 14)
	replay := Replay(id, 1)
	uassert.True(t, strings.Contains(replay, answer))
	uassert.True(t, strings.Contains(replay, "Misses · 1 code"))
	got = Progress(id)
	uassert.True(t, strings.Contains(got, `"stage":"code"`))
	uassert.True(t, strings.Contains(got, `"floor":2`))
	uassert.True(t, strings.Contains(got, `"budget":{"start":14,"length":0}`))
	page := Render(strconv.FormatInt(id, 10))
	uassert.True(t, strings.Contains(page, "Player B solves the Signal Room."))
	uassert.True(t, strings.Contains(page, "Bank the floors cleared so far"))

	testing.SetHeight(15)
	testing.SetRealm(testing.NewUserRealm(a))
	outcome, _ := vault.Bank(cross(cur), id)
	uassert.Equal(t, "proposed", outcome)
	got = Progress(id)
	uassert.True(t, strings.Contains(got, `"bank":{"seat":"a","floor":1}`))
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(id, 10)), "A bank is proposed."))

	testing.SetRealm(testing.NewUserRealm(b))
	signal.Hint(cross(cur), id, 2)
	got = Progress(id)
	uassert.True(t, strings.Contains(got, `"bank":{"seat":"a","floor":1}`))
	uassert.True(t, strings.Contains(got, `"hintLevel":1`))

	testing.SetHeight(17)
	testing.SetRealm(testing.NewUserRealm(b))
	outcome, _ = vault.Bank(cross(cur), id)
	uassert.Equal(t, "banked", outcome)
	got = Progress(id)
	uassert.True(t, strings.Contains(got, `"stage":"finale"`))
	uassert.True(t, strings.Contains(got, `"banked":1`))
	uassert.True(t, strings.Contains(got, `"bank":{"seat":"","floor":0}`))
	uassert.True(t, strings.Contains(Replay(id, 2), "The floors are clear."))

	testing.SetHeight(20)
	testing.SetRealm(testing.NewUserRealm(a))
	vault.OpenVault(cross(cur), id)
	got = Progress(id)
	wantStage := `"stage":"complete"`
	uassert.True(t, strings.Contains(got, wantStage))
	uassert.True(t, strings.Contains(got, `"banked":1`))
	uassert.True(t, strings.Contains(got, `"rank":`+strconv.Itoa(record.RankOf(lobbyPath, id))))
	uassert.True(t, record.RankOf(lobbyPath, id) > 0)
	uassert.True(t, strings.Contains(Render("board/gentle"), "Run "+strconv.FormatInt(id, 10)))
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(id, 10)+"/floor/1"), answer))
}

func TestReplay_splitFloorStaysSealed(cur realm, t *testing.T) {
	a := testutils.TestAddress("hub-seal-a")
	b := testutils.TestAddress("hub-seal-b")
	const pubA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	const pubB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
	raw := []byte("floor-one-key-material-32bytes!!")
	sum := sha256.Sum256(raw)
	k0 := hex.EncodeToString(sum[:])
	k1 := hex.EncodeToString(raw)
	id := create(cur, a, b, "gentle", true, pubA, 30)
	accept(cur, b, id, pubB, k0, 31)
	uassert.True(t, strings.Contains(Replay(id, 1), "Sealed until this floor is solved."))
	uassert.AbortsWithMessage(t, cur, "This run's floors are sealed.", func() {
		signal.GetClue(id, 1)
	})
	answer := puzzle.GenerateCode(puzzle.Seed([]byte(signal.Salt), id, 1), raw, "gentle", 1).Word
	solve(cur, a, id, 1, answer, k1, 32)
	replay := Replay(id, 1)
	uassert.True(t, strings.Contains(replay, answer))
	uassert.False(t, strings.Contains(replay, "Sealed until this floor is solved."))
	got := Progress(id)
	uassert.True(t, strings.Contains(got, `"key":"`+k1+`"`))
	uassert.True(t, strings.Contains(got, `"pubA":"`+pubA+`"`))
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(id, 10)), "Player B sets the order."))
	uassert.True(t, run.Seat(1, run.Sequence) == run.SeatB)
}

func TestProgress_recordsAFailure(cur realm, t *testing.T) {
	a := testutils.TestAddress("hub-fail-a")
	b := testutils.TestAddress("hub-fail-b")
	const pubA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	const pubB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
	raw := []byte("floor-one-key-material-32bytes!!")
	sum := sha256.Sum256(raw)
	id := create(cur, a, b, "hard", true, pubA, 40)
	accept(cur, b, id, pubB, hex.EncodeToString(sum[:]), 41)
	solve(cur, a, id, 1, "NOPE", hex.EncodeToString(raw), 42)
	got := Progress(id)
	uassert.True(t, strings.Contains(got, `"triesLeft":2`))
	uassert.True(t, strings.Contains(got, `"budget":{"start":41,"length":80}`))
	solve(cur, a, id, 1, "NOPE", hex.EncodeToString(raw), 43)
	solve(cur, a, id, 1, "NOPE", hex.EncodeToString(raw), 44)
	got = Progress(id)
	uassert.True(t, strings.Contains(got, `"stage":"ended"`))
	uassert.True(t, strings.Contains(got, `"failed":"attempts"`))
	uassert.True(t, strings.Contains(got, `"triesLeft":0`))
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(id, 10)), "This run has ended on floor"))
}

func TestProgress_remainsIndependentOfGuests(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")))
	if !strings.Contains(directory.Worlds(), `"id":"`+world+`"`) {
		directory.RegisterWorld(cross(cur), world, worldName, "live", lobbyPath, recordPath(), packagePath)
	}
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/guest/v1"))
	directory.RegisterGuestRoom(cross(cur), world, "Epilogue")
	a := testutils.TestAddress("hub-guest-a")
	b := testutils.TestAddress("hub-guest-b")
	id := create(cur, a, b, "gentle", false, "", 50)
	got := Progress(id)
	uassert.True(t, strings.Contains(got, `"guests":[]`))
	uassert.False(t, strings.Contains(got, `"title":"Epilogue"`))
}

func TestRender_openSeatAndWithdrawn(cur realm, t *testing.T) {
	host := testutils.TestAddress("hub-seat-host")
	testing.SetHeight(300)
	testing.SetRealm(testing.NewUserRealm(host))
	id := lobby.PostSeat(cross(cur), "gentle", false, 0, "", "")
	key := strconv.FormatInt(id, 10)
	uassert.True(t, strings.Contains(Render(key), "Seat B is open"))
	uassert.False(t, strings.Contains(Progress(id), `"inviteDismissed"`))
	testing.SetRealm(testing.NewUserRealm(host))
	lobby.WithdrawRun(cross(cur), id)
	uassert.True(t, strings.Contains(Render(key), "Invitation withdrawn"))
	uassert.True(t, strings.Contains(Progress(id), `"inviteDismissed":true`))
}
