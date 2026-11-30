package names

import (
	"strconv"
	"strings"
	"testing"

	"chain/runtime"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/p/nt/urequire/v0"
)

func ensure(cur realm, from, addr address) string {
	testing.SetRealm(testing.NewUserRealm(from))
	return Ensure(cross(cur), addr)
}

func ensureFromLobby(cur realm, addr address) string {
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/lobby/v1"))
	return Ensure(cross(cur), addr)
}

// wellFormed checks "Adjective Noun 1000–9999" against the word lists.
func wellFormed(t *testing.T, name string) {
	parts := strings.Split(name, " ")
	urequire.Equal(t, 3, len(parts), name)
	found := false
	for _, w := range adjectives {
		found = found || w == parts[0]
	}
	uassert.True(t, found, "adjective "+parts[0])
	found = false
	for _, w := range nouns {
		found = found || w == parts[1]
	}
	uassert.True(t, found, "noun "+parts[1])
	n, err := strconv.Atoi(parts[2])
	uassert.NoError(t, err)
	uassert.True(t, n >= 1000 && n <= 9999, parts[2])
}

func TestEnsure_givesOneNameForLife(cur realm, t *testing.T) {
	alice := testutils.TestAddress("names-alice")
	first := ensure(cur, alice, alice)
	wellFormed(t, first)
	uassert.Equal(t, first, NameOf(alice))
	uassert.Equal(t, alice, AddressOf(first))
	uassert.Equal(t, alice, AddressOf(strings.ToUpper(first)))
	// Asking again, from anyone and in a later block, keeps the name.
	testing.SkipHeights(5)
	uassert.Equal(t, first, ensureFromLobby(cur, alice))
	uassert.Equal(t, first, ensure(cur, testutils.TestAddress("names-other"), alice))
}

func TestEnsure_namesAreUnique(cur realm, t *testing.T) {
	seen := map[string]bool{}
	start := Count()
	for i := 0; i < 300; i++ {
		addr := testutils.TestAddress("names-many-" + strconv.Itoa(i))
		name := ensureFromLobby(cur, addr)
		wellFormed(t, name)
		key := strings.ToLower(name)
		uassert.False(t, seen[key], "duplicate "+name)
		seen[key] = true
	}
	uassert.Equal(t, start+300, Count())
}

func TestEnsure_rerollsATakenName(cur realm, t *testing.T) {
	bob := testutils.TestAddress("names-bob")
	height := runtime.ChainHeight()
	taken := roll(bob, height, counter, 0)
	// Someone already holds the name Bob's first roll would give.
	byName.Set(strings.ToLower(taken), testutils.TestAddress("names-holder").String())
	got := ensure(cur, bob, bob)
	uassert.NotEqual(t, taken, got)
	uassert.Equal(t, roll(bob, height, counter-1, 1), got)
	uassert.Equal(t, testutils.TestAddress("names-holder"), AddressOf(taken))
}

func TestEnsure_refusesAnInvalidWallet(cur realm, t *testing.T) {
	uassert.AbortsWithMessage(t, cur, "Name a valid wallet.", func() { ensure(cur, testutils.TestAddress("names-x"), address("")) })
	uassert.AbortsWithMessage(t, cur, "Name a valid wallet.", func() { ensure(cur, testutils.TestAddress("names-x"), address("not-a-wallet")) })
}

func TestNamesOf_answersABoardInOneRead(cur realm, t *testing.T) {
	carol := testutils.TestAddress("names-carol")
	dave := testutils.TestAddress("names-dave")
	nobody := testutils.TestAddress("names-nobody")
	c := ensure(cur, carol, carol)
	d := ensure(cur, dave, dave)
	uassert.Equal(t, `{"`+carol.String()+`":"`+c+`","`+dave.String()+`":"`+d+`"}`,
		NamesOf(carol.String()+", "+nobody.String()+",junk,"+dave.String()))
	uassert.Equal(t, "{}", NamesOf(""))
	many := strings.Repeat(carol.String()+",", 100) + carol.String()
	uassert.PanicsWithMessage(t, cur, "Ask for at most 100 addresses at a time.", func() { NamesOf(many) })
}

func TestWordLists_areDistinctAndPlain(t *testing.T) {
	seen := map[string]bool{}
	for _, list := range [][128]string{adjectives, nouns} {
		for _, w := range list {
			uassert.False(t, seen[w], "repeated "+w)
			seen[w] = true
			uassert.True(t, len(w) >= 3 && len(w) <= 12, w)
			for i, r := range w {
				if i == 0 {
					uassert.True(t, r >= 'A' && r <= 'Z', w)
				} else {
					uassert.True(t, r >= 'a' && r <= 'z', w)
				}
			}
		}
	}
}

func TestRender_looksUpByNameOrAddress(cur realm, t *testing.T) {
	erin := testutils.TestAddress("names-erin")
	name := ensure(cur, erin, erin)
	uassert.True(t, strings.Contains(Render(""), "Names given"))
	uassert.True(t, strings.Contains(Render(erin.String()), name))
	uassert.True(t, strings.Contains(Render(strings.ToLower(name)), erin.String()))
	uassert.True(t, strings.Contains(Render("Nobody Here 1234"), "Nobody has this name."))
	uassert.True(t, strings.Contains(Render(testutils.TestAddress("names-fresh").String()), "No name yet."))
}
