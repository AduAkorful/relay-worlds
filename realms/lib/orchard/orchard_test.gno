package orchard

import (
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
)

// The same seed must always draw the same hillside, or a run's ground would move under it.
func TestGenerate_matchesTheFixtures(t *testing.T) {
	want := map[string]string{
		"gentle":   "5x4|21111|0,1w,2w,3w,4w,5w,6w,7w,9w,10w,11,12,13,14,15,16,18,19|fair,flood:1:5:6:9,fair,fair,fair,fair,fair,frost:3:4:8:12:13|hphcccppcaaapacahhpahc",
		"standard": "6x4|321121|0,1,2w,5w,6,7w,8w,9w,11w,12w,14,15,16w,17,18w,19,20,21,22,23|fair,flood:3:7:8:12,flood:2:6:7:12,fair,frost:6:7:10:11:12:16:17:18,fair,frost:3:8:12:13,drought:2:5:6:9:14|acachphaacpphpacpahchc",
		"hard":     "6x4|333323|1,2,3,5,6,7,8,9,10w,11,12w,13w,15w,16w,17w,18w,20w,21w,22,23w|fair,frost:4:5:10:11:15,flood:10:11:15:16,frost:1:2:6:7:8,frost:8:9:13:14:18:19,drought:8:12:13:16:17,drought:10:11:15,flood:8:13:14:19|pchccpphapaaapcchhhaca",
	}
	for _, id := range []string{"gentle", "standard", "hard"} {
		uassert.Equal(t, want[id], Describe(Generate([]byte("fixture-"+id), id)))
	}
}

func TestGenerate_everyHillsideIsPlayable(t *testing.T) {
	for _, id := range []string{"gentle", "standard", "hard"} {
		spec := boundsOf(id)
		for n := 0; n < 40; n++ {
			h := Generate([]byte(id+"-"+strconv.Itoa(n)), id)
			uassert.Equal(t, spec.cols*spec.rows-spec.holes, len(h.Slots))
			uassert.True(t, len(h.Slots) >= Plantings)
			uassert.Equal(t, Seasons, len(h.Weather))
			uassert.Equal(t, Fair, h.Weather[0].Kind)
			uassert.Equal(t, Plantings+2*Hand, len(h.Deck))
			wet := 0
			for i := range h.Slots {
				uassert.True(t, len(h.Adj[i]) > 0)
				if h.Wet[i] {
					wet++
				}
			}
			uassert.True(t, wet >= 4)
			struck := map[int]map[int]bool{Frost: {}, Flood: {}, Drought: {}}
			for _, w := range h.Weather {
				if w.Kind == Fair {
					continue
				}
				uassert.True(t, w.Place != "")
				// No weather repeats where its kind already struck, or floods a dried stretch.
				fresh := 0
				for _, i := range w.Hits {
					if !struck[w.Kind][i] && (w.Kind == Frost || !struck[Drought][i]) {
						fresh++
					}
				}
				uassert.True(t, fresh >= 2)
				uassert.True(t, fresh*2 >= len(w.Hits))
				for _, i := range w.Hits {
					struck[w.Kind][i] = true
				}
			}
		}
	}
}

// A small hillside by hand: one row of four mounds, the first two by the stream.
//
//	0 - 1 - 2 - 3
func line() Hillside {
	return Hillside{
		Cols: 4, Rows: 1,
		Slots: []int{0, 1, 2, 3}, Nudge: []int{0, 0, 0, 0},
		Adj:     [][]int{{1}, {0, 2}, {1, 3}, {2}},
		Wet:     []bool{true, true, false, false},
		Stream:  []int{1, 1, 1, 1},
		Weather: []Weather{{Kind: Fair}, {Kind: Frost, Place: "Cold Hollow", Hits: []int{1, 2}}, {Kind: Flood, Place: "Mill Bend", Hits: []int{0, 1}}, {Kind: Drought, Place: "Stony Bend", Hits: []int{0, 1}}},
	}
}

func TestGrown_eachTreeFollowsItsRule(t *testing.T) {
	h := line()
	g := NewGarden(h)
	g.Planted[0] = Apple
	uassert.Equal(t, 3, Grown(h, g)[0])
	g.Planted[3] = Pine
	uassert.Equal(t, 4, Grown(h, g)[3])
	g.Planted[2] = Cherry
	grown := Grown(h, g)
	uassert.Equal(t, 1, grown[3]) // the pine lost its space
	uassert.Equal(t, 1, grown[2]) // one planted neighbour
	g.Planted[1] = Hive
	grown = Grown(h, g)
	uassert.Equal(t, 6, grown[0]) // 3 by the stream, doubled by the bees
	uassert.Equal(t, 4, grown[2]) // two neighbours, doubled
	uassert.Equal(t, 0, grown[1])
	uassert.Equal(t, -1, Grown(h, NewGarden(h))[0])
	uassert.Equal(t, 6+0+4+1, Total(h, g))
}

func TestStrike_frostBitesUnshelteredCherries(t *testing.T) {
	h := line()
	g := NewGarden(h)
	g.Planted[1] = Cherry
	g.Planted[2] = Cherry
	g.Planted[3] = Pine
	report := Strike(h, &g, 2)
	uassert.True(t, g.Frostbit[1])
	uassert.False(t, g.Frostbit[2]) // the pine at 3 shelters it
	uassert.Equal(t, "Frost settled on Cold Hollow. 1 cherry lost half its cherries. 1 cherry was sheltered by a pine.", report)
	uassert.Equal(t, 0, Grown(h, g)[1]) // one neighbour, halved down to nothing
}

func TestStrike_floodTakesHivesByRunningWater(t *testing.T) {
	h := line()
	g := NewGarden(h)
	g.Planted[0] = Hive
	g.Planted[2] = Hive
	report := Strike(h, &g, 3)
	uassert.Equal(t, Empty, g.Planted[0])
	uassert.Equal(t, Hive, g.Planted[2]) // outside the flood
	uassert.Equal(t, "The stream flooded at Mill Bend. 1 hive was washed away.", report)
}

func TestStrike_droughtDriesTheStreamForGood(t *testing.T) {
	h := line()
	g := NewGarden(h)
	g.Planted[0] = Apple
	uassert.Equal(t, "Drought dried the stream at Stony Bend. 2 mounds are no longer by the stream.", Strike(h, &g, 4))
	uassert.Equal(t, 1, Grown(h, g)[0])
	// A second drought on the same stretch dries nothing new.
	uassert.Equal(t, "Drought dried the stream at Stony Bend. 0 mounds are no longer by the stream.", Strike(h, &g, 4))
	// A hive on a dried mound is safe from a later flood.
	g.Planted[1] = Hive
	uassert.True(t, strings.Contains(Strike(h, &g, 3), "No hives were in its way."))
	uassert.Equal(t, "Fair weather. The hillside rested.", Strike(h, &g, 1))
}

func TestSeatFor_alternatesTheFirstPlanter(t *testing.T) {
	got := ""
	for turn := 0; turn < Plantings; turn++ {
		got += SeatFor(turn)
	}
	uassert.Equal(t, "abbaabbaabbaabba", got)
}

func TestTiers_isOpenAndOneFloor(t *testing.T) {
	got := Tiers()
	uassert.True(t, strings.Contains(got, `"id":"standard","floors":1`))
	uassert.True(t, strings.Contains(got, `"splitLocked":false`))
	uassert.True(t, strings.Contains(got, `"weather":{"frost":3,"flood":2,"drought":2}`))
	uassert.Equal(t, 240, Budget("standard"))
	uassert.Equal(t, 64, len(Version()))
}

// fixturePlays are the games the player app's TypeScript port is checked against. Each
// plays a whole hillside drawn from a tier fixture seed with a fixed planting rule.
// Change one, run realms/lib/orchard/write-fixtures, and update fixtureDigest.
var fixturePlays = []struct {
	name, tier            string
	stride, shift, a, b int
}{
	{"gentle-1", "gentle", 5, 3, 7, 1},
	{"gentle-2", "gentle", 3, 1, 3, 2},
	{"standard-1", "standard", 7, 2, 5, 0},
	{"standard-2", "standard", 3, 0, 1, 3},
	{"standard-3", "standard", 1, 4, 3, 1},
	{"hard-1", "hard", 5, 1, 7, 3},
	{"hard-2", "hard", 7, 5, 1, 2},
	{"hard-3", "hard", 1, 2, 5, 3},
}

// fixtureDigest is the SHA-256 of fixtureText. The app's tests check fixtures.txt against it.
const fixtureDigest = "87c93cf2da5900345e5cf8e838f9b576d40bec6ef7718d4097b0999df5c44c16"

// fixtureText writes, for each play, the hillside (its mounds by the stream, footpaths and
// almanac), then after every planting each mound's yield, and after every season the
// weather's report and the garden it left.
func fixtureText() string {
	var b strings.Builder
	for _, play := range fixturePlays {
		h := Generate([]byte("fixture-"+play.tier), play.tier)
		n := len(h.Slots)
		wet, adj, almanac := "", []string{}, []string{}
		for i := 0; i < n; i++ {
			wet += bit(h.Wet[i])
			adj = append(adj, joinInts(h.Adj[i], "."))
		}
		for _, w := range h.Weather {
			almanac = append(almanac, WeatherName(w.Kind)+":"+w.Place+":"+joinInts(w.Hits, "."))
		}
		b.WriteString("hill|" + play.name + "|" + wet + "|" + strings.Join(adj, ";") + "|" + strings.Join(almanac, ";") + "\n")
		g := NewGarden(h)
		for turn := 0; turn < Plantings; turn++ {
			kind := 1 + (turn*play.a+play.b)%4
			m := (turn*play.stride + play.shift) % n
			for g.Planted[m] != Empty {
				m = (m + 1) % n
			}
			g.Planted[m] = kind
			b.WriteString("plant|" + play.name + "|" + strconv.Itoa(turn) + "|" + strconv.Itoa(m) + "|" + TreeName(kind) + "|" +
				joinInts(Grown(h, g), ",") + "|" + strconv.Itoa(Total(h, g)) + "\n")
			if turn%2 == 1 {
				season := turn/2 + 1
				report := Strike(h, &g, season)
				planted, dried, frost := "", "", ""
				for i := 0; i < n; i++ {
					planted += strconv.Itoa(g.Planted[i])
					dried += bit(g.Dried[i])
					frost += bit(g.Frostbit[i])
				}
				b.WriteString("strike|" + play.name + "|" + strconv.Itoa(season) + "|" + report + "|" + planted + "|" + dried + "|" + frost + "|" +
					joinInts(Grown(h, g), ",") + "|" + strconv.Itoa(Total(h, g)) + "\n")
			}
		}
	}
	return b.String()
}

func bit(v bool) string {
	if v {
		return "1"
	}
	return "0"
}

func joinInts(values []int, sep string) string {
	out := make([]string, len(values))
	for i, v := range values {
		out[i] = strconv.Itoa(v)
	}
	return strings.Join(out, sep)
}

// The plays must reach every rule the port has to match, or the fixtures prove little.
func TestFixtures_coverEveryRule(t *testing.T) {
	text := fixtureText()
	for _, want := range []string{"lost half", "sheltered by a pine", "washed away", "no longer by the stream", "No hives were in its way.", "No cherries were there to harm.", "Fair weather."} {
		uassert.True(t, strings.Contains(text, want), want)
	}
}

func TestFixtures_matchTheDigest(t *testing.T) {
	text := fixtureText()
	t.Log("\n" + text)
	sum := sha256.Sum256([]byte(text))
	uassert.Equal(t, fixtureDigest, hex.EncodeToString(sum[:]))
}
