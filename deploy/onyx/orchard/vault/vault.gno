// Package vault is a world's door.
// Bank is a two-step agreement between floors. The partner's confirmation
// seals the run in the Signal Room, so the next floor cannot start.
// OpenVault writes one result to the record, after that seal or after the
// last floor. The first member call on a failed run writes the failure and
// returns, so the record commits.
package vault

import (
	"strconv"
	"strings"

	chainpkg "chain"
	"chain/runtime"

	"gno.land/p/nt/avl/v0"

	"gno.land/p/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/tier/v1"
	"gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/orchard/lobby/v1"
	"gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/orchard/record/v1"
	floorRoom "gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/orchard/hillside/v1" // world:floor
)

const (
	packagePath = "gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/orchard/vault/v1"
	worldName   = "Orchard" // world:name
)

// lobbyPath is the Lobby beside this Vault. The record stores this Vault's results under it.
var lobbyPath = strings.TrimSuffix(packagePath, "vault/v1") + "lobby/v1"

type proposal struct {
	by      address
	atFloor int
}

type keeping struct {
	floors int
	at     int64
}

type closedRun struct {
	outcome string
}

var (
	proposals avl.Tree
	keepingOf avl.Tree
	closed    avl.Tree
)

// Bank proposes a bank, or confirms the partner's proposal.
// outcome is "proposed", "banked", or "ended".
func Bank(cur realm, runID int64) (outcome, reason string) {
	defer func() {
		chainpkg.Emit("RunMove", "runID", strconv.FormatInt(runID, 10), "action", "Bank", "outcome", outcome, "reason", reason)
	}()
	caller := requireUser(cur)
	playerA, playerB, _ := ready(runID)
	if caller != playerA && caller != playerB {
		panic("Only a member of this run can bank.")
	}
	if _, _, yes := floorRoom.Ended(runID); yes {
		return recordEnd(cur, runID)
	}
	if _, yes := loadKept(runID); yes {
		panic("The floors are clear.")
	}
	if _, room := floorRoom.Stage(runID); room == "finale" {
		panic("The floors are clear.")
	}
	cleared, open := between(runID)
	if !open {
		panic("Banking is only possible between floors.")
	}
	if floorRoom.SettleBankDeadline(cross(cur), runID) {
		return recordEnd(cur, runID)
	}
	offer, live := liveProposal(runID, cleared)
	if live && offer.by == caller {
		panic("Your partner must confirm the bank.")
	}
	if !live {
		proposals.Set(key(runID), proposal{by: caller, atFloor: cleared})
		return "proposed", ""
	}
	floorRoom.Seal(cross(cur), runID, offer.atFloor)
	if proposals.Has(key(runID)) {
		proposals.Remove(key(runID))
	}
	keepingOf.Set(key(runID), keeping{floors: offer.atFloor, at: runtime.ChainHeight()})
	return "banked", ""
}

// OpenVault writes the run's one result. Either member may call it
// once the pair has banked or cleared the last floor.
// outcome is "opened" or "ended". A second open of a win returns without writing again.
func OpenVault(cur realm, runID int64) (outcome, reason string) {
	defer func() {
		chainpkg.Emit("RunMove", "runID", strconv.FormatInt(runID, 10), "action", "OpenVault", "outcome", outcome, "reason", reason)
	}()
	caller := requireUser(cur)
	playerA, playerB, tierID := ready(runID)
	if caller != playerA && caller != playerB {
		panic("Only a member of this run can open the Vault.")
	}
	if _, _, yes := floorRoom.Ended(runID); yes {
		return recordEnd(cur, runID)
	}
	if end, yes := loadClosed(runID); yes {
		if end.outcome == "failed" {
			panic("This run has ended.")
		}
		return "opened", ""
	}
	if held, yes := loadKept(runID); yes {
		save(cur, runID, draft(runID, held.floors, held.floors, "banked", "", held.at))
		return "opened", ""
	}
	floors := floorRoom.Floors(tierID)
	if _, room := floorRoom.Stage(runID); room != "finale" || floorRoom.Cleared(runID) != floors {
		panic("Play the floors in order.")
	}
	save(cur, runID, draft(runID, floors, floors, "finished", "", runtime.ChainHeight()))
	return "opened", ""
}

// HasWon reports whether this vault has recorded a finish or a bank.
// An unknown run is false.
func HasWon(runID int64) bool {
	return record.HasWon(lobbyPath, runID)
}

// IsMember reports whether the wallet is a seat on the accepted run.
// An unknown run is false.
func IsMember(runID int64, wallet address) bool {
	playerA, playerB, _, _, accepted, _, exists := lobby.GetRun(runID)
	return exists && accepted && (wallet == playerA || wallet == playerB)
}

// BankOf is the live proposal, or "" when there is none.
// A proposal dies once the next floor has a code miss or a solved code.
func BankOf(runID int64) string {
	_, _, _, _, accepted, isReady, exists := lobby.GetRun(runID)
	if !exists || !accepted || !isReady {
		return ""
	}
	if _, _, yes := floorRoom.Ended(runID); yes {
		return ""
	}
	cleared, open := between(runID)
	if !open {
		return ""
	}
	if floorRoom.BudgetExpired(runID, cleared+1) {
		return ""
	}
	offer, live := liveProposal(runID, cleared)
	if !live {
		return ""
	}
	return `{"floors":` + strconv.Itoa(offer.atFloor) + `,"by":"` + offer.by.String() + `"}`
}

// Kept reports a confirmed bank that is not yet the vault's written result.
func Kept(runID int64) (floors int, at int64, yes bool) {
	held, yes := loadKept(runID)
	if !yes {
		return 0, 0, false
	}
	return held.floors, held.at, true
}

// Render shows whether the run can bank or open.
func Render(path string) string {
	page := "# " + worldName + " Vault\n\n"
	if path == "" {
		return page + "Open a run from the " + worldName + " Lobby, then add a colon and its number to this page.\n"
	}
	id, err := strconv.ParseInt(path, 10, 64)
	if err != nil || id < 1 || strconv.FormatInt(id, 10) != path {
		return page + "Run does not exist.\n"
	}
	if _, _, _, _, _, _, exists := lobby.GetRun(id); !exists {
		return page + "Run does not exist.\n"
	}
	if end, yes := loadClosed(id); yes {
		if end.outcome == "failed" {
			return page + "## Run " + path + "\n\nThis run has ended.\n"
		}
		return page + "## Run " + path + "\n\n**Vault open.**\n"
	}
	if held, yes := loadKept(id); yes {
		return page + "## Run " + path + "\n\n**Banked.** " + strconv.Itoa(held.floors) + " floors kept. Either player can open the vault.\n"
	}
	if _, _, yes := floorRoom.Ended(id); yes {
		return page + "## Run " + path + "\n\nThis run has ended.\n"
	}
	floor, room := floorRoom.Stage(id)
	if room == "finale" {
		return page + "## Run " + path + "\n\n**Ready to open.** The floors are clear.\n"
	}
	if BankOf(id) != "" {
		return page + "## Run " + path + "\n\nA bank is proposed.\n"
	}
	if cleared, yes := floorRoom.BankOpen(id); yes {
		return page + "## Run " + path + "\n\nBetween floors. " + strconv.Itoa(cleared) + " cleared.\n"
	}
	return page + "## Run " + path + "\n\nFloor " + strconv.Itoa(floor) + " is open.\n"
}

func recordEnd(cur realm, runID int64) (string, string) {
	if end, yes := loadClosed(runID); yes {
		if end.outcome == "failed" {
			panic("This run has ended.")
		}
		panic("The floors are clear.")
	}
	why, floor, yes := floorRoom.Ended(runID)
	if !yes {
		panic("This run has not ended.")
	}
	save(cur, runID, draft(runID, 0, floor, "failed", why, runtime.ChainHeight()))
	return "ended", "This run has ended."
}

func save(cur realm, runID int64, draft record.ResultDraft) {
	record.WriteResult(cross(cur), runID, draft)
	closed.Set(key(runID), closedRun{outcome: draft.Outcome})
}

func draft(runID int64, banked, reached int, outcome, failed string, endedAt int64) record.ResultDraft {
	playerA, playerB, tierID, split, _, _, exists := lobby.GetRun(runID)
	if !exists {
		panic("Run does not exist.")
	}
	_, acceptedAt, ok := lobby.Heights(runID)
	if !ok || acceptedAt < 1 {
		panic("This run is not ready.")
	}
	misses, hints, hintSum := totals(runID, tierID)
	winner, how := floorRoom.Winner(runID)
	return record.MakeDraft(
		playerA, playerB, tierID, split, banked, reached, outcome, failed,
		acceptedAt, endedAt, misses, hints, hintSum,
		floorRoom.Floors(tierID), floorRoom.Points(runID), winner, how,
	)
}

func totals(runID int64, tierID string) (misses, hints, hintSum int) {
	for floor := 1; floor <= floorRoom.Floors(tierID); floor++ {
		missCode, missSequence, hintCode, hintSequence := floorRoom.Tally(runID, floor)
		misses += missCode + missSequence
		hints += hintCode + hintSequence
		hintSum += tier.HintSum(tierID, hintCode) + tier.HintSum(tierID, hintSequence)
	}
	return
}

func between(runID int64) (int, bool) {
	return floorRoom.BankOpen(runID)
}

func untouched(runID int64, floor int) bool {
	return floorRoom.Untouched(runID, floor)
}

func liveProposal(runID int64, cleared int) (proposal, bool) {
	offer, ok := loadProposal(runID)
	if !ok || offer.atFloor != cleared || !untouched(runID, offer.atFloor+1) {
		return proposal{}, false
	}
	return offer, true
}

func ready(runID int64) (playerA, playerB address, tierID string) {
	var split, accepted, isReady, exists bool
	playerA, playerB, tierID, split, accepted, isReady, exists = lobby.GetRun(runID)
	if !exists {
		panic("Run does not exist.")
	}
	if !isReady {
		panic("This run is not ready.")
	}
	_ = split
	_ = accepted
	return playerA, playerB, tierID
}

func requireUser(cur realm) address {
	if !cur.IsCurrent() || !cur.Previous().IsUserCall() {
		panic("Connect a wallet and call the Vault directly.")
	}
	return cur.Previous().Address()
}

func loadProposal(runID int64) (proposal, bool) {
	offer, ok := proposals.Get(key(runID)).(proposal)
	return offer, ok
}

func loadKept(runID int64) (keeping, bool) {
	held, ok := keepingOf.Get(key(runID)).(keeping)
	return held, ok
}

func loadClosed(runID int64) (closedRun, bool) {
	end, ok := closed.Get(key(runID)).(closedRun)
	return end, ok
}

func key(runID int64) string {
	return strconv.FormatInt(runID, 10)
}
