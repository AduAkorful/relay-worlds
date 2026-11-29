// Package hillside is Orchard's one floor room. A run is one hillside of eight seasons.
// Each season both players plant one tree from their own pouch, and the season's
// weather then strikes. Nothing is hidden: the hillside, both pouches and the whole
// almanac are public, so every run is open. The final harvest is the run's points.
package hillside

import (
	"strconv"
	"strings"

	chainpkg "chain"
	"chain/runtime"

	"gno.land/p/nt/avl/v0"

	"gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/orchard/v1"
	"gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/puzzle/v1"
	"gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/run/v1"
	"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/orchard/lobby/v1"
)

const (
	// Salt is mixed into every hillside seed of this world.
	Salt        = "orchard-v1" // world:salt
	worldName   = "Orchard"    // world:name
	packagePath = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/orchard/hillside/v1"
)

// plot is one run's garden. The hillside itself is drawn again from the seed on
// every call: it costs little, and nothing about it changes during a run.
type plot struct {
	planted  []int
	dried    []bool
	frostbit []bool
	handA    []int
	handB    []int
	drawn    int // packets taken from the bag, the two opening hands included
	turn     int // plantings so far
	reports  []string
	harvest  int64 // the block of the last planting, 0 until then
}

type ending struct {
	reason string
	floor  int
}

var (
	plots   avl.Tree
	endings avl.Tree
)

// Plant puts the packet at index packet of the planting seat's pouch on mound.
// outcome is "planted", "harvested" after the sixteenth planting, or "ended" when the budget has passed.
// gain is the harvest the planting added before the season's weather.
// weather is the season's report when this planting ended a season.
func Plant(cur realm, runID int64, packet, mound int) (outcome string, gain int, weather, reason string) {
	defer func() {
		chainpkg.Emit("RunMove", "runID", strconv.FormatInt(runID, 10), "action", "Plant", "outcome", outcome, "reason", reason)
	}()
	caller := requireUser(cur, "Connect a wallet and call the hillside directly.")
	playerA, playerB, tierID, _ := readyRun(runID)
	if _, yes := ended(runID); yes {
		panic("This run has ended.")
	}
	seat, ok := run.SeatOf(playerA, playerB, caller)
	if !ok {
		panic("Only a member of this run can plant.")
	}
	h := hillsideOf(runID, tierID)
	p := loadPlot(runID, h)
	if p.turn >= orchard.Plantings {
		panic("The harvest is in.")
	}
	if want := orchard.SeatFor(p.turn); seat != want {
		panic(turnRefusal(want))
	}
	if tripBudget(runID, tierID) {
		return "ended", 0, "", "This run has ended."
	}
	hand := p.handA
	if seat == run.SeatB {
		hand = p.handB
	}
	if packet < 0 || packet >= len(hand) {
		panic("Choose a seed packet from your pouch.")
	}
	if mound < 0 || mound >= len(h.Slots) {
		panic("There is no such mound.")
	}
	if p.planted[mound] != orchard.Empty {
		panic("That mound is already planted.")
	}
	g := gardenOf(p)
	before := orchard.Total(h, g)
	g.Planted[mound] = hand[packet]
	gain = orchard.Total(h, g) - before
	hand = append(append([]int{}, hand[:packet]...), hand[packet+1:]...)
	if p.drawn < len(h.Deck) {
		hand = append(hand, h.Deck[p.drawn])
		p.drawn++
	}
	if seat == run.SeatA {
		p.handA = hand
	} else {
		p.handB = hand
	}
	p.turn++
	if p.turn%2 == 0 {
		weather = orchard.Strike(h, &g, p.turn/2)
		p.reports = append(append([]string{}, p.reports...), weather)
	}
	p.planted, p.dried, p.frostbit = g.Planted, g.Dried, g.Frostbit
	outcome = "planted"
	if p.turn == orchard.Plantings {
		p.harvest = runtime.ChainHeight()
		outcome = "harvested"
	}
	savePlot(runID, p)
	return outcome, gain, weather, ""
}

// Settle records a passed budget. Orchard runs are open, so they never end for lost keys.
func Settle(cur realm, runID int64, reason string) {
	requireUser(cur, "Connect a wallet and call the hillside directly.")
	_, _, tierID, _ := readyRun(runID)
	if _, yes := ended(runID); yes {
		return
	}
	if _, room := Stage(runID); room == "finale" {
		panic("This run has not ended.")
	}
	if tripBudget(runID, tierID) {
		chainpkg.Emit("RunMove", "runID", strconv.FormatInt(runID, 10), "action", "Settle", "outcome", "ended", "reason", "The block budget has passed.")
		return
	}
	if reason == "keys" {
		panic("Only split runs can end for lost keys.")
	}
	if reason != "" {
		panic("Name why the run failed.")
	}
	panic("This run has not ended.")
}

// Hillside is the whole run for the player app: the ground, the garden, both pouches,
// the almanac, and what each season's weather did.
func Hillside(runID int64) string {
	_, _, tierID, _ := readyRun(runID)
	h := hillsideOf(runID, tierID)
	p := loadPlot(runID, h)
	g := gardenOf(p)
	grown := orchard.Grown(h, g)
	var b strings.Builder
	b.WriteString(`{"cols":` + strconv.Itoa(h.Cols) + `,"rows":` + strconv.Itoa(h.Rows))
	b.WriteString(`,"turn":` + strconv.Itoa(p.turn) + `,"season":` + strconv.Itoa(season(p.turn)))
	seat := ""
	if p.turn < orchard.Plantings {
		seat = orchard.SeatFor(p.turn)
	}
	b.WriteString(`,"seat":"` + seat + `","stream":` + ints(h.Stream) + `,"mounds":[`)
	for i, s := range h.Slots {
		if i > 0 {
			b.WriteByte(',')
		}
		b.WriteString(`{"slot":` + strconv.Itoa(s) + `,"nudge":` + strconv.Itoa(h.Nudge[i]) +
			`,"wet":` + flag(h.Wet[i]) + `,"dried":` + flag(g.Dried[i]) + `,"frostbit":` + flag(g.Frostbit[i]) +
			`,"tree":"` + orchard.TreeName(g.Planted[i]) + `","grown":` + strconv.Itoa(max0(grown[i])) + `,"paths":` + ints(h.Adj[i]) + `}`)
	}
	b.WriteString(`],"hands":{"a":` + names(p.handA) + `,"b":` + names(p.handB) + `}`)
	b.WriteString(`,"bag":` + strconv.Itoa(len(h.Deck)-p.drawn) + `,"almanac":[`)
	for i, w := range h.Weather {
		if i > 0 {
			b.WriteByte(',')
		}
		b.WriteString(`{"weather":"` + orchard.WeatherName(w.Kind) + `","place":"` + w.Place + `","hits":` + ints(w.Hits) + `}`)
	}
	b.WriteString(`],"reports":[`)
	for i, r := range p.reports {
		if i > 0 {
			b.WriteByte(',')
		}
		b.WriteString(`"` + r + `"`)
	}
	b.WriteString(`],"harvest":` + strconv.Itoa(orchard.Total(h, g)) + `,"harvestedAt":` + strconv.FormatInt(p.harvest, 10) + `}`)
	return b.String()
}

// View is the floor contract's shared record. Orchard has no misses and no hints,
// and its detail is the whole hillside.
func View(runID int64, floor int) (missA, missB, hintA, hintB int, atA, atB int64, key, detail string) {
	_, _, tierID, _ := readyRun(runID)
	inFloor(floor)
	p := loadPlot(runID, hillsideOf(runID, tierID))
	return 0, 0, 0, 0, p.harvest, p.harvest, "", Hillside(runID)
}

// Tally is the floor's misses and hints. An orchard has neither.
func Tally(runID int64, floor int) (missA, missB, hintA, hintB int) {
	inFloor(floor)
	return 0, 0, 0, 0
}

// FloorDetail is the hillside read, as the floor contract names it.
func FloorDetail(runID int64, floor int) string {
	inFloor(floor)
	return Hillside(runID)
}

// Replay is the hub's sentence for the hillside so far.
func Replay(runID int64, floor int) string {
	_, _, tierID, _, _, ready, exists := lobby.GetRun(runID)
	if !exists {
		return "Run does not exist.\n"
	}
	if floor != 1 {
		return "That floor is outside this tier.\n"
	}
	if !ready {
		return "This run is not ready.\n"
	}
	h := hillsideOf(runID, tierID)
	p := loadPlot(runID, h)
	text := "Season " + strconv.Itoa(season(p.turn)) + " of " + strconv.Itoa(orchard.Seasons) +
		" · " + strconv.Itoa(p.turn) + " trees planted · harvest " + strconv.Itoa(orchard.Total(h, gardenOf(p))) + "\n"
	for i, r := range p.reports {
		text += "\nSeason " + strconv.Itoa(i+1) + ": " + r + "\n"
	}
	return text
}

// RoomLine is the hub's sentence for the open hillside.
func RoomLine(runID int64) string {
	_, room := Stage(runID)
	if room != "orchard" {
		return ""
	}
	_, _, tierID, _ := readyRun(runID)
	p := loadPlot(runID, hillsideOf(runID, tierID))
	actor := "Player A"
	if orchard.SeatFor(p.turn) == run.SeatB {
		actor = "Player B"
	}
	id := strconv.FormatInt(runID, 10)
	return "**Season " + strconv.Itoa(season(p.turn)) + " of " + strconv.Itoa(orchard.Seasons) + ".** " + actor + " plants.\n\n" +
		"[Plant](" + web(packagePath) + "$help&func=Plant&runID=" + id + ")\n"
}

// Stage reports the open room: orchard while trees are still to plant, then finale, or ended.
func Stage(runID int64) (floor int, room string) {
	_, _, tierID, _ := readyRun(runID)
	if _, yes := ended(runID); yes {
		return 1, "ended"
	}
	if loadPlot(runID, hillsideOf(runID, tierID)).turn >= orchard.Plantings {
		return 1, "finale"
	}
	return 1, "orchard"
}

// Ended reports a failure.
func Ended(runID int64) (reason string, floor int, yes bool) {
	if _, _, _, _, _, _, exists := lobby.GetRun(runID); !exists {
		panic("Run does not exist.")
	}
	end, yes := ended(runID)
	return end.reason, end.floor, yes
}

// Cleared is 1 once the sixteenth tree is planted.
func Cleared(runID int64) int {
	if _, room := Stage(runID); room == "finale" {
		return 1
	}
	return 0
}

// Seal refuses: a hillside is one floor, harvested whole, so there is nothing to bank.
func Seal(cur realm, runID int64, floors int) {
	requireDoor(cur)
	panic("An orchard is harvested whole. There is nothing to bank.")
}

// Kept is never set. A hillside cannot be banked.
func Kept(runID int64) (floors int, yes bool) { return 0, false }

// RefuseKept has nothing to refuse. A hillside cannot be banked.
func RefuseKept(runID int64) {}

// Untouched reports a hillside nobody has planted yet.
func Untouched(runID int64, floor int) bool {
	_, _, tierID, _ := readyRun(runID)
	inFloor(floor)
	return loadPlot(runID, hillsideOf(runID, tierID)).turn == 0
}

// BankOpen is never true. There is no second floor to stop before.
func BankOpen(runID int64) (cleared int, yes bool) { return 0, false }

// BudgetExpired reports the same deadline Plant and Settle use.
func BudgetExpired(runID int64, floor int) bool {
	_, _, tierID, _ := readyRun(runID)
	inFloor(floor)
	return budgetExpired(runID, tierID)
}

// SettleBankDeadline is never true, because there is no bank to settle.
func SettleBankDeadline(cur realm, runID int64) bool {
	requireDoor(cur)
	return false
}

// Points is the harvest. The door sends it to the record, which ranks by it.
func Points(runID int64) int64 {
	_, _, tierID, _ := readyRun(runID)
	h := hillsideOf(runID, tierID)
	return int64(orchard.Total(h, gardenOf(loadPlot(runID, h))))
}

// Winner is always empty. Orchard's two players share one hillside.
func Winner(runID int64) (winner, how string) { return "", "" }

// Floors is 1 in every tier. A run is one hillside.
func Floors(tierID string) int { return 1 }

// Budget is the hillside's block budget. Zero is no limit.
func Budget(tierID string) int { return orchard.Budget(tierID) }

// PuzzleVersion is the hillside generator fingerprint.
func PuzzleVersion() string { return orchard.Version() }

// Tiers is this kind's difficulty table.
func Tiers() string { return orchard.Tiers() }

// Render shows one run's hillside.
func Render(path string) string {
	page := "# " + worldName + "\n\n"
	if path == "" {
		return page + "Open a run from the " + worldName + " Lobby, then add a colon and its number to this page.\n"
	}
	id, err := strconv.ParseInt(path, 10, 64)
	if err != nil || id < 1 || strconv.FormatInt(id, 10) != path {
		return page + "Run does not exist.\n"
	}
	_, _, _, _, _, ready, exists := lobby.GetRun(id)
	if !exists {
		return page + "Run does not exist.\n"
	}
	if !ready {
		return page + "## Run " + path + "\n\nThis run is not ready.\n"
	}
	return page + "## Run " + path + "\n\n" + Replay(id, 1) + "\n" + RoomLine(id)
}

func hillsideOf(runID int64, tierID string) orchard.Hillside {
	return orchard.Generate(puzzle.Seed([]byte(Salt), runID, 1), tierID)
}

func loadPlot(runID int64, h orchard.Hillside) plot {
	if p, ok := plots.Get(strconv.FormatInt(runID, 10)).(plot); ok {
		return p
	}
	n := len(h.Slots)
	return plot{
		planted: make([]int, n), dried: make([]bool, n), frostbit: make([]bool, n),
		handA: []int{h.Deck[0], h.Deck[2], h.Deck[4]},
		handB: []int{h.Deck[1], h.Deck[3], h.Deck[5]},
		drawn: 2 * orchard.Hand,
	}
}

func savePlot(runID int64, p plot) {
	plots.Set(strconv.FormatInt(runID, 10), p)
}

func gardenOf(p plot) orchard.Garden {
	return orchard.Garden{
		Planted:  append([]int{}, p.planted...),
		Dried:    append([]bool{}, p.dried...),
		Frostbit: append([]bool{}, p.frostbit...),
	}
}

func season(turn int) int {
	s := turn/2 + 1
	if s > orchard.Seasons {
		return orchard.Seasons
	}
	return s
}

func tripBudget(runID int64, tierID string) bool {
	if _, yes := ended(runID); yes {
		return false
	}
	if !budgetExpired(runID, tierID) {
		return false
	}
	endings.Set(strconv.FormatInt(runID, 10), ending{reason: "budget", floor: 1})
	return true
}

func budgetExpired(runID int64, tierID string) bool {
	budget := orchard.Budget(tierID)
	if budget == 0 {
		return false
	}
	_, acceptedAt, ok := lobby.Heights(runID)
	if !ok || acceptedAt < 1 {
		return false
	}
	return runtime.ChainHeight() >= acceptedAt+int64(budget)
}

func readyRun(runID int64) (playerA, playerB address, tierID string, split bool) {
	var ready, exists bool
	playerA, playerB, tierID, split, _, ready, exists = lobby.GetRun(runID)
	if !exists {
		panic("Run does not exist.")
	}
	if !ready {
		panic("This run is not ready.")
	}
	return
}

func inFloor(floor int) {
	if floor != 1 {
		panic("That floor is outside this tier.")
	}
}

func turnRefusal(seat string) string {
	if seat == run.SeatB {
		return "Player B plants now."
	}
	return "Player A plants now."
}

func ended(runID int64) (ending, bool) {
	end, ok := endings.Get(strconv.FormatInt(runID, 10)).(ending)
	return end, ok
}

func requireUser(cur realm, msg string) address {
	if !cur.IsCurrent() || !cur.Previous().IsUserCall() {
		panic(msg)
	}
	return cur.Previous().Address()
}

func requireDoor(cur realm) {
	if !cur.IsCurrent() {
		panic("The Vault seals a banked run.")
	}
	prev := cur.Previous()
	if !prev.IsCode() || prev.IsEphemeral() || prev.PkgPath() != strings.TrimSuffix(packagePath, "hillside/v1")+"vault/v1" {
		panic("The Vault seals a banked run.")
	}
}

func ints(values []int) string {
	out := "["
	for i, n := range values {
		if i > 0 {
			out += ","
		}
		out += strconv.Itoa(n)
	}
	return out + "]"
}

func names(kinds []int) string {
	out := "["
	for i, k := range kinds {
		if i > 0 {
			out += ","
		}
		out += `"` + orchard.TreeName(k) + `"`
	}
	return out + "]"
}

func flag(v bool) string {
	if v {
		return "true"
	}
	return "false"
}

func max0(n int) int {
	if n < 0 {
		return 0
	}
	return n
}

func web(path string) string {
	return strings.TrimPrefix(path, "gno.land")
}
