package run

import (
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

func TestSeat_swapsOnEvenFloors(t *testing.T) {
	uassert.Equal(t, SeatA, Seat(1, Code))
	uassert.Equal(t, SeatB, Seat(1, Sequence))
	uassert.Equal(t, SeatB, Seat(2, Code))
	uassert.Equal(t, SeatA, Seat(2, Sequence))
	uassert.Equal(t, Either, Seat(3, Door))
	uassert.Equal(t, "", Seat(0, Code))
	uassert.Equal(t, "", Seat(1, "guest"))
}

func TestMayAct_followsTheSeat(t *testing.T) {
	uassert.Equal(t, true, MayAct(1, Code, SeatA))
	uassert.Equal(t, false, MayAct(1, Code, SeatB))
	uassert.Equal(t, true, MayAct(2, Code, SeatB))
	uassert.Equal(t, true, MayAct(1, Door, SeatA))
	uassert.Equal(t, true, MayAct(1, Door, SeatB))
	uassert.Equal(t, false, MayAct(1, Door, "c"))
}

func TestMember_isEitherWallet(t *testing.T) {
	a := testutils.TestAddress("player-a")
	b := testutils.TestAddress("player-b")
	out := testutils.TestAddress("outsider")
	seat, ok := SeatOf(a, b, b)
	uassert.Equal(t, true, ok)
	uassert.Equal(t, SeatB, seat)
	uassert.Equal(t, true, Member(a, b, a))
	uassert.Equal(t, false, Member(a, b, out))
	uassert.Equal(t, false, Member(a, b, address("")))
}

func TestMiss_unlimitedNeverEnds(t *testing.T) {
	next, ended := Miss(4, 0)
	uassert.Equal(t, 5, next)
	uassert.Equal(t, false, ended)
}

func TestMiss_lastAttemptEndsTheRun(t *testing.T) {
	next, ended := Miss(2, 3)
	uassert.Equal(t, 3, next)
	uassert.Equal(t, true, ended)
	next, ended = Miss(1, 3)
	uassert.Equal(t, false, ended)
}

func TestHint_stopsAtTheTierMaximum(t *testing.T) {
	next, ok := Hint(1, 2)
	uassert.Equal(t, 2, next)
	uassert.Equal(t, true, ok)
	next, ok = Hint(2, 2)
	uassert.Equal(t, 2, next)
	uassert.Equal(t, false, ok)
}
