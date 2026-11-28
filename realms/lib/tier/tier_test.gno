package tier

import (
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
)

func TestTable_matchesTheDecidedDials(t *testing.T) {
	uassert.Equal(t, 3, Floors(Gentle))
	uassert.Equal(t, 5, Floors(Standard))
	uassert.Equal(t, 7, Floors(Hard))
	uassert.Equal(t, 4, Letters(Gentle, 1))
	uassert.Equal(t, 5, Letters(Gentle, 3))
	uassert.Equal(t, 8, Letters(Hard, 7))
	uassert.Equal(t, 4, Switches(Standard, 3))
	uassert.Equal(t, 5, Switches(Standard, 5))
	uassert.Equal(t, 6, Switches(Hard, 7))
	uassert.Equal(t, 0, Attempts(Gentle))
	uassert.Equal(t, 5, Attempts(Standard))
	uassert.Equal(t, 3, Attempts(Hard))
	uassert.Equal(t, 0, Budget(Gentle))
	uassert.Equal(t, 120, Budget(Standard))
	uassert.Equal(t, 80, Budget(Hard))
	uassert.Equal(t, false, SplitLocked(Gentle))
	uassert.Equal(t, true, SplitLocked(Standard))
	uassert.Equal(t, 10, MissPenalty(Gentle))
	uassert.Equal(t, 15, HintSum(Gentle, 1))
	uassert.Equal(t, 45, HintSum(Gentle, 2))
	uassert.Equal(t, 105, HintSum(Gentle, 3))
	uassert.Equal(t, 15, HintSum(Hard, 1))
	uassert.Equal(t, 15, HintSum(Hard, 4))
}

func TestTiers_isStableJSON(t *testing.T) {
	got := Tiers()
	uassert.Equal(t, true, strings.HasPrefix(got, `[{"id":"gentle","floors":3,"letters":[4,4,5]`))
	uassert.Equal(t, true, strings.Contains(got, `"id":"standard"`))
	uassert.Equal(t, true, strings.HasSuffix(got, `"hintPenalties":[15]}]`))
	uassert.Equal(t, got, Tiers())
}

func TestUnknownTier_panics(t *testing.T) {
	defer func() {
		uassert.Equal(t, "Unknown tier.", recover())
	}()
	Floors("easy")
	t.Error("unknown tier returned")
}

func TestFloorOutsideTier_panics(t *testing.T) {
	defer func() {
		uassert.Equal(t, "That floor is outside this tier.", recover())
	}()
	Letters(Gentle, 4)
	t.Error("floor outside the tier returned")
}
