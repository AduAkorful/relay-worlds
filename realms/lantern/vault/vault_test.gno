package vault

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
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/lobby/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/record/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/signal/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/switch_room/v1"
)

const switchPath = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/switch_room/v1"

var listed bool

func allow(cur realm) {
	if listed {
		return
	}
	testing.SetRealm(testing.NewUserRealm(address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")))
	record.AllowVault(cross(cur), packagePath, lobbyPath)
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

func clear(cur realm, id int64, floor int, seatA, seatB address, height int64) {
	from := seatA
	if run.Seat(floor, run.Code) == run.SeatB {
		from = seatB
	}
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	answer := puzzle.GenerateCode(puzzle.Seed([]byte(signal.Salt), id, floor), puzzle.OpenKey(), "gentle", floor).Word
	outcome, reason := signal.Solve(cross(cur), id, floor, answer, "")
	if outcome != "advanced" {
		panic(outcome + " " + reason)
	}
	testing.SetRealm(testing.NewCodeRealm(switchPath))
	signal.NoteSequence(cross(cur), id, floor)
}

func bank(cur realm, from address, id int64, height int64) (string, string) {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	return Bank(cross(cur), id)
}

func bankFromCode(cur realm, id int64) {
	testing.SetRealm(testing.NewCodeRealm(switchPath))
	Bank(cross(cur), id)
}

func open(cur realm, from address, id int64, height int64) (string, string) {
	testing.SetHeight(height)
	testing.SetRealm(testing.NewUserRealm(from))
	return OpenVault(cross(cur), id)
}

func chain() (k0, k1 string) {
	raw := []byte("floor-one-key-material-32bytes!!")
	sum0 := sha256.Sum256(raw)
	return hex.EncodeToString(sum0[:]), hex.EncodeToString(raw)
}

func TestRender_emptyVault(t *testing.T) {
	uassert.True(t, strings.Contains(Render(""), worldName+" Vault"))
	uassert.False(t, HasWon(0))
	uassert.False(t, IsMember(0, testutils.TestAddress("nobody")))
	uassert.Equal(t, "", BankOf(0))
}

func TestBank_refusesBeforeTheLanding(cur realm, t *testing.T) {
	a := testutils.TestAddress("door-early-a")
	b := testutils.TestAddress("door-early-b")
	outsider := testutils.TestAddress("door-early-c")
	uassert.AbortsWithMessage(t, cur, "Run does not exist.", func() {
		bank(cur, a, 1<<20, 1)
	})
	id := create(cur, a, b, "gentle", false, "", 10)
	uassert.AbortsWithMessage(t, cur, "This run is not ready.", func() {
		bank(cur, a, id, 11)
	})
	accept(cur, b, id, "", "", 12)
	uassert.AbortsWithMessage(t, cur, "Banking is only possible between floors.", func() {
		bank(cur, a, id, 13)
	})
	uassert.AbortsWithMessage(t, cur, "Only a member of this run can bank.", func() {
		bank(cur, outsider, id, 14)
	})
	uassert.AbortsWithMessage(t, cur, "Connect a wallet and call the Vault directly.", func() {
		bankFromCode(cur, id)
	})
	uassert.False(t, IsMember(id, outsider))
	uassert.True(t, IsMember(id, a))
}

func TestBank_needsBothSeatsAndDiesOnTheNextMove(cur realm, t *testing.T) {
	allow(cur)
	a := testutils.TestAddress("door-bank-a")
	b := testutils.TestAddress("door-bank-b")
	id := create(cur, a, b, "gentle", false, "", 100)
	accept(cur, b, id, "", "", 101)
	clear(cur, id, 1, a, b, 102)

	outcome, reason := bank(cur, a, id, 103)
	uassert.Equal(t, "proposed", outcome)
	uassert.Equal(t, "", reason)
	uassert.True(t, strings.Contains(BankOf(id), a.String()))
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(id, 10)), "A bank of 1 floor is proposed"))
	uassert.AbortsWithMessage(t, cur, "Your partner must confirm the bank.", func() {
		bank(cur, a, id, 104)
	})
	_, keptYes := signal.Kept(id)
	uassert.False(t, keptYes)
	uassert.False(t, HasWon(id))

	// A hint is not a move. The proposal stays, and the partner can confirm.
	testing.SetRealm(testing.NewUserRealm(b))
	hintOutcome, _ := signal.Hint(cross(cur), id, 2)
	uassert.Equal(t, "hint", hintOutcome)
	uassert.True(t, strings.Contains(BankOf(id), a.String()))

	outcome, _ = bank(cur, b, id, 105)
	uassert.Equal(t, "banked", outcome)
	uassert.Equal(t, "", BankOf(id))
	floors, at, yes := Kept(id)
	uassert.True(t, yes)
	uassert.Equal(t, 1, floors)
	uassert.Equal(t, int64(105), at)
	keptFloors, keptYes := signal.Kept(id)
	uassert.True(t, keptYes)
	uassert.Equal(t, 1, keptFloors)
	uassert.False(t, HasWon(id))
	uassert.AbortsWithMessage(t, cur, "Run does not exist.", func() {
		record.Result(lobbyPath, id)
	})

	uassert.AbortsWithMessage(t, cur, "The floors are clear.", func() {
		testing.SetHeight(106)
		testing.SetRealm(testing.NewUserRealm(b))
		signal.Solve(cross(cur), id, 2, "NOPE", "")
	})
	uassert.AbortsWithMessage(t, cur, "The floors are clear.", func() {
		testing.SetHeight(107)
		testing.SetRealm(testing.NewUserRealm(a))
		switch_room.SetSwitches(cross(cur), id, 2, "1 2 3 4", "")
	})
	uassert.AbortsWithMessage(t, cur, "The floors are clear.", func() {
		bank(cur, a, id, 108)
	})

	outcome, reason = open(cur, b, id, 120)
	uassert.Equal(t, "opened", outcome)
	uassert.Equal(t, "", reason)
	uassert.True(t, HasWon(id))
	uassert.True(t, IsMember(id, b))
	got := record.Result(lobbyPath, id)
	uassert.True(t, strings.Contains(got, `"outcome":"banked"`))
	uassert.True(t, strings.Contains(got, `"banked":1`))
	uassert.True(t, strings.Contains(got, `"reached":1`))
	uassert.True(t, strings.Contains(got, `"endedAt":105`))
	uassert.True(t, strings.Contains(got, `"hints":1`))
	uassert.True(t, strings.Contains(got, `"hintSum":15`))
	// 4 blocks plus one gentle hint.
	uassert.True(t, strings.Contains(got, `"score":19`))
	uassert.True(t, strings.Contains(got, `"ranked":true`))
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(id, 10)), "Vault open"))

	outcome, _ = open(cur, a, id, 121)
	uassert.Equal(t, "opened", outcome)
	uassert.True(t, strings.Contains(record.Result(lobbyPath, id), `"endedAt":105`))
}

func TestBank_aMissCancelsAndTheNextLandingIsANewProposal(cur realm, t *testing.T) {
	allow(cur)
	a := testutils.TestAddress("door-cancel-a")
	b := testutils.TestAddress("door-cancel-b")
	id := create(cur, a, b, "gentle", false, "", 200)
	accept(cur, b, id, "", "", 201)
	clear(cur, id, 1, a, b, 202)
	outcome, _ := bank(cur, a, id, 203)
	uassert.Equal(t, "proposed", outcome)

	testing.SetHeight(204)
	testing.SetRealm(testing.NewUserRealm(b))
	miss, text := signal.Solve(cross(cur), id, 2, "NOPE", "")
	uassert.Equal(t, "miss", miss)
	uassert.Equal(t, "That code is incorrect.", text)
	uassert.Equal(t, "", BankOf(id))
	uassert.AbortsWithMessage(t, cur, "Banking is only possible between floors.", func() {
		bank(cur, b, id, 205)
	})

	clear(cur, id, 2, a, b, 206)
	outcome, _ = bank(cur, b, id, 207)
	uassert.Equal(t, "proposed", outcome)
	uassert.True(t, strings.Contains(BankOf(id), b.String()))
	_, keptYes := signal.Kept(id)
	uassert.False(t, keptYes)

	outcome, _ = bank(cur, a, id, 208)
	uassert.Equal(t, "banked", outcome)
	floors, _, yes := Kept(id)
	uassert.True(t, yes)
	uassert.Equal(t, 2, floors)

	other := create(cur, a, b, "gentle", false, "", 209)
	accept(cur, b, other, "", "", 210)
	clear(cur, other, 1, a, b, 211)
	uassert.Equal(t, "", BankOf(other))
	outcome, _ = bank(cur, a, other, 212)
	uassert.Equal(t, "proposed", outcome)
}

func TestOpenVault_writesAFinish(cur realm, t *testing.T) {
	allow(cur)
	a := testutils.TestAddress("door-finish-a")
	b := testutils.TestAddress("door-finish-b")
	id := create(cur, a, b, "gentle", false, "", 300)
	accept(cur, b, id, "", "", 301)
	testing.SetRealm(testing.NewUserRealm(a))
	hintOutcome, _ := signal.Hint(cross(cur), id, 1)
	uassert.Equal(t, "hint", hintOutcome)
	clear(cur, id, 1, a, b, 302)
	clear(cur, id, 2, a, b, 303)
	uassert.AbortsWithMessage(t, cur, "Play the floors in order.", func() {
		open(cur, a, id, 304)
	})
	clear(cur, id, 3, a, b, 305)
	uassert.AbortsWithMessage(t, cur, "The floors are clear.", func() {
		bank(cur, b, id, 306)
	})
	uassert.AbortsWithMessage(t, cur, "Only a member of this run can open the Vault.", func() {
		open(cur, testutils.TestAddress("door-finish-c"), id, 307)
	})
	outcome, _ := open(cur, a, id, 310)
	uassert.Equal(t, "opened", outcome)
	got := record.Result(lobbyPath, id)
	uassert.True(t, strings.Contains(got, `"outcome":"finished"`))
	uassert.True(t, strings.Contains(got, `"banked":3`))
	uassert.True(t, strings.Contains(got, `"endedAt":310`))
	uassert.True(t, strings.Contains(got, `"score":24`))
	uassert.True(t, strings.Contains(got, `"hints":1`))
	uassert.True(t, HasWon(id))
	uassert.Equal(t, int64(310), record.WonAt(lobbyPath, id))
}

func TestOpenVault_recordsAFailure(cur realm, t *testing.T) {
	allow(cur)
	a := testutils.TestAddress("door-fail-a")
	b := testutils.TestAddress("door-fail-b")
	const pubA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	const pubB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
	k0, k1 := chain()
	id := create(cur, a, b, "hard", true, pubA, 400)
	accept(cur, b, id, pubB, k0, 401)
	var outcome, reason string
	for i := 0; i < 3; i++ {
		testing.SetHeight(int64(402 + i))
		testing.SetRealm(testing.NewUserRealm(a))
		outcome, reason = signal.Solve(cross(cur), id, 1, "NOPE", k1)
	}
	uassert.Equal(t, "miss", outcome)
	uassert.Equal(t, "That code is incorrect.", reason)
	uassert.AbortsWithMessage(t, cur, "Only a member of this run can open the Vault.", func() {
		open(cur, testutils.TestAddress("door-fail-c"), id, 410)
	})
	outcome, reason = open(cur, b, id, 410)
	uassert.Equal(t, "ended", outcome)
	uassert.Equal(t, "This run has ended.", reason)
	uassert.False(t, HasWon(id))
	got := record.Result(lobbyPath, id)
	uassert.True(t, strings.Contains(got, `"outcome":"failed"`))
	uassert.True(t, strings.Contains(got, `"failed":"attempts"`))
	uassert.True(t, strings.Contains(got, `"reached":1`))
	uassert.True(t, strings.Contains(got, `"banked":0`))
	uassert.True(t, strings.Contains(got, `"misses":3`))
	uassert.True(t, strings.Contains(got, `"ranked":false`))
	uassert.Equal(t, 0, record.RankOf(lobbyPath, id))
	uassert.AbortsWithMessage(t, cur, "This run has ended.", func() {
		open(cur, a, id, 411)
	})
	uassert.AbortsWithMessage(t, cur, "This run has ended.", func() {
		bank(cur, a, id, 412)
	})
	uassert.True(t, strings.Contains(Render(strconv.FormatInt(id, 10)), "[!CAUTION] This run has ended"))
}

func TestBank_checksTheExactFloorDeadline(cur realm, t *testing.T) {
	allow(cur)
	a := testutils.TestAddress("deadline-a")
	b := testutils.TestAddress("deadline-b")
	k0, k1 := chain()
	id := create(cur, a, b, "standard", true, strings.Repeat("a", 64), 400)
	accept(cur, b, id, strings.Repeat("b", 64), k0, 401)
	raw, _ := hex.DecodeString(k1)
	answer := puzzle.GenerateCode(puzzle.Seed([]byte(signal.Salt), id, 1), raw, "standard", 1).Word
	testing.SetHeight(402)
	testing.SetRealm(testing.NewUserRealm(a))
	signal.Solve(cross(cur), id, 1, answer, k1)
	testing.SetRealm(testing.NewCodeRealm(switchPath))
	signal.NoteSequence(cross(cur), id, 1)
	outcome, _ := bank(cur, a, id, 521)
	uassert.Equal(t, "proposed", outcome)
	outcome, _ = bank(cur, b, id, 522)
	uassert.Equal(t, "ended", outcome)
	uassert.True(t, strings.Contains(record.Result(lobbyPath, id), `"failed":"budget"`))
}
