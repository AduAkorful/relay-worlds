package puzzle

import (
	"encoding/hex"
	"testing"

	"gno.land/p/nt/uassert/v0"
)

func TestSHA256_matchesTheKnownVector(t *testing.T) {
	uassert.Equal(t, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", hex.EncodeToString(digest([]byte("abc"))))
}

func TestWords_areCurated(t *testing.T) {
	seen := map[string]bool{}
	total := 0
	for length := 4; length <= 8; length++ {
		count := WordCount(length)
		uassert.Equal(t, true, count >= 6)
		for i := 0; i < count; i++ {
			word := WordAt(length, i)
			uassert.Equal(t, length, len(word))
			uassert.Equal(t, false, seen[word])
			seen[word] = true
			distinctCount := 0
			var have []byte
			for j := 0; j < len(word); j++ {
				c := word[j]
				uassert.Equal(t, true, c >= 'A' && c <= 'Z')
				if indexByte(have, c) < 0 {
					have = append(have, c)
					distinctCount++
				}
			}
			uassert.Equal(t, true, distinctCount <= PaletteSize())
			total++
		}
	}
	uassert.Equal(t, true, total >= 300)
	for _, banned := range []string{"SHIT", "FUCK", "DAMN", "HELL"} {
		uassert.Equal(t, false, seen[banned])
	}
}

func TestChain_linksOnlyThePreviousKey(t *testing.T) {
	key := digest([]byte("floor-key"))
	uassert.Equal(t, true, Linked(Next(key), key))
	uassert.Equal(t, false, Linked(key, key))
	uassert.Equal(t, false, Linked(nil, key))
}

func TestSeed_changesWithTheFloor(t *testing.T) {
	salt := []byte("lantern-v1")
	uassert.Equal(t, false, hex.EncodeToString(Seed(salt, 12, 1)) == hex.EncodeToString(Seed(salt, 12, 2)))
	uassert.Equal(t, hex.EncodeToString(Seed(salt, 12, 1)), hex.EncodeToString(Seed(salt, 12, 1)))
}

func TestGenerateOrder_isAPermutation(t *testing.T) {
	order := GenerateOrder(Seed([]byte("lantern-v1"), 12, 1), "GLOW", 4)
	uassert.Equal(t, 4, len(order))
	seen := map[int]bool{}
	for _, n := range order {
		uassert.Equal(t, true, n >= 1 && n <= 4)
		uassert.Equal(t, false, seen[n])
		seen[n] = true
	}
}

func TestGenerateCode_usesTheTierLength(t *testing.T) {
	seed := Seed([]byte("lantern-v1"), 12, 1)
	code := GenerateCode(seed, OpenKey(), "gentle", 1)
	uassert.Equal(t, 4, len(code.Word))
	uassert.Equal(t, len(code.Word), len(code.Sequence))
	uassert.Equal(t, len(code.Letters), len(code.Colors))
	hard := GenerateCode(Seed([]byte("lantern-v1"), 3, 7), OpenKey(), "hard", 7)
	uassert.Equal(t, 8, len(hard.Word))
}

func TestPuzzleVersion_isStable(t *testing.T) {
	uassert.Equal(t, "5a885a924ba3bff28d7c6ec3db30fc32142c92cc27e02827793ef7784d26e5d5", PuzzleVersion())
}

// These strings are the contract in fixtures.json. The TypeScript port must produce them too.
func TestGenerate_matchesTheSharedFixtures(t *testing.T) {
	salt := []byte("lantern-v1")
	check := func(tierID string, runID int64, floor int, code, order string) {
		seed := Seed(salt, runID, floor)
		got := GenerateCode(seed, OpenKey(), tierID, floor)
		uassert.Equal(t, code, DescribeCode(got))
		uassert.Equal(t, order, DescribeOrder(GenerateOrderFor(seed, got.Word, tierID, floor)))
	}
	check("gentle", 12, 1, "YARD|ivory,white,indigo,violet|Y:ivory,A:white,R:indigo,D:violet", "3 2 1 4")
	check("standard", 12, 2, "REEF|teal,ivory,ivory,violet|R:teal,E:ivory,F:violet", "2 3 1 4")
	check("hard", 3, 7, "KEYHOLES|slate,teal,rose,sage,violet,indigo,teal,coral|K:slate,E:teal,Y:rose,H:sage,O:violet,L:indigo,S:coral", "3 1 2 4 6 5")
}
