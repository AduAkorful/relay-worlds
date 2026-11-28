package board

import (
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

func TestPairKey_ignoresSeatOrder(t *testing.T) {
	a := testutils.TestAddress("player-a")
	b := testutils.TestAddress("player-b")
	uassert.Equal(t, PairKey(a, b), PairKey(b, a))
	uassert.Equal(t, true, len(PairKey(a, b)) > len(a.String()))
}

func TestBetter_floorsThenScore(t *testing.T) {
	uassert.Equal(t, true, Better(3, 100, 2, 1))
	uassert.Equal(t, false, Better(2, 1, 3, 100))
	uassert.Equal(t, true, Better(3, 40, 3, 41))
	uassert.Equal(t, false, Better(3, 40, 3, 40))
}

func TestBlocks_addsPenalties(t *testing.T) {
	uassert.Equal(t, int64(0), Elapsed(10, 20, false))
	uassert.Equal(t, int64(1), Elapsed(10, 10, true))
	uassert.Equal(t, int64(8), Elapsed(10, 18, true))
	// 8 elapsed, 2 misses at 10, hint sum 45.
	uassert.Equal(t, int64(73), Blocks(8, 2, 10, 45))
}
