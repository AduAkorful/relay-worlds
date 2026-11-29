package duel

import (
	"crypto/sha256"
	"encoding/hex"
	"sort"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
)

// fromFEN reads the board, side, castling and en passant fields.
func fromFEN(t *testing.T, fen string) Pos {
	parts := strings.Split(fen, " ")
	var p Pos
	r, f := 7, 0
	for i := 0; i < len(parts[0]); i++ {
		c := parts[0][i]
		switch {
		case c == '/':
			r--
			f = 0
		case c >= '1' && c <= '8':
			for n := 0; n < int(c-'0'); n++ {
				p.B[r*8+f] = Empty
				f++
			}
		default:
			p.B[r*8+f] = c
			f++
		}
	}
	p.Turn = parts[1][0]
	p.Castle = parts[2]
	if p.Castle == "-" {
		p.Castle = ""
	}
	p.EP = -1
	if parts[3] != "-" {
		sq, ok := Square(parts[3])
		if !ok {
			t.Fatalf("bad square %s", parts[3])
		}
		p.EP = sq
	}
	p.Full = 1
	return p
}

func perft(p Pos, depth int) int {
	moves := Legal(p)
	if depth == 1 {
		return len(moves)
	}
	n := 0
	for _, m := range moves {
		n += perft(Apply(p, m), depth-1)
	}
	return n
}

// The node counts are the published perft results for these positions.
func TestPerft_start(t *testing.T) {
	uassert.Equal(t, 20, perft(Start(), 1))
	uassert.Equal(t, 400, perft(Start(), 2))
}

func TestPerft_castlingEnPassantPromotion(t *testing.T) {
	kiwipete := fromFEN(t, "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -")
	uassert.Equal(t, 48, perft(kiwipete, 1))
	uassert.Equal(t, 2039, perft(kiwipete, 2))
	endgame := fromFEN(t, "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -")
	uassert.Equal(t, 14, perft(endgame, 1))
	uassert.Equal(t, 191, perft(endgame, 2))
	uassert.Equal(t, 2812, perft(endgame, 3))
	promotions := fromFEN(t, "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -")
	uassert.Equal(t, 6, perft(promotions, 1))
	uassert.Equal(t, 264, perft(promotions, 2))
	checks := fromFEN(t, "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ -")
	uassert.Equal(t, 44, perft(checks, 1))
	uassert.Equal(t, 1486, perft(checks, 2))
}

// play applies moves given as "e2e4" or "e7e8q" and returns the position and the SAN of each.
func play(t *testing.T, p Pos, moves ...string) (Pos, []string) {
	var sans []string
	for _, text := range moves {
		from, _ := Square(text[:2])
		to, _ := Square(text[2:4])
		var promo byte
		if len(text) == 5 {
			promo = text[4]
		}
		legal := Legal(p)
		m, ok := Find(legal, from, to, promo)
		if !ok {
			t.Fatalf("%s is not legal in %s", text, FEN(p))
		}
		next := Apply(p, m)
		sans = append(sans, SAN(p, m, legal, next, Legal(next)))
		p = next
	}
	return p, sans
}

func TestSAN_mateCastlingAndCaptures(t *testing.T) {
	p, sans := play(t, Start(), "e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6", "h5f7")
	uassert.Equal(t, "e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#", strings.Join(sans, " "))
	uassert.Equal(t, 0, len(Legal(p)))
	uassert.True(t, InCheck(p))

	_, sans = play(t, Start(), "g1f3", "g8f6", "g2g3", "g7g6", "f1g2", "f8g7", "e1g1", "e8g8")
	uassert.Equal(t, "O-O", sans[6])
	uassert.Equal(t, "O-O", sans[7])
}

func TestSAN_disambiguationAndPromotion(t *testing.T) {
	knights := fromFEN(t, "4k3/8/8/8/8/8/8/1N2KN2 w - -")
	_, sans := play(t, knights, "b1d2")
	uassert.Equal(t, "Nbd2", sans[0])
	promo := fromFEN(t, "8/4P3/8/8/8/8/k7/4K3 w - -")
	legal := Legal(promo)
	from, _ := Square("e7")
	to, _ := Square("e8")
	uassert.True(t, NeedsPromotion(legal, from, to))
	_, ok := Find(legal, from, to, 0)
	uassert.False(t, ok)
	p, sans := play(t, promo, "e7e8q")
	uassert.Equal(t, "e8=Q", sans[0])
	uassert.Equal(t, byte('Q'), p.B[to])
}

func TestEnPassant_andTheRepetitionKey(t *testing.T) {
	p, sans := play(t, Start(), "e2e4", "a7a6", "e4e5", "d7d5")
	ep, _ := Square("d6")
	uassert.Equal(t, ep, p.EP)
	uassert.True(t, strings.HasSuffix(Key(p, Legal(p)), "d6"))
	p, sans = play(t, p, "e5d6")
	uassert.Equal(t, "exd6", sans[0])
	d5, _ := Square("d5")
	uassert.Equal(t, Empty, p.B[d5])
	// After a quiet double step with no pawn beside it, the key has no en passant square.
	q, _ := play(t, Start(), "e2e4")
	uassert.True(t, strings.HasSuffix(Key(q, Legal(q)), "-"))
}

func TestCastlingRights_fallAway(t *testing.T) {
	p, _ := play(t, Start(), "g1f3", "a7a6", "h1g1", "a6a5", "g1h1")
	uassert.Equal(t, "Qkq", p.Castle)
	// A king in check cannot castle, and neither can one passing through an attacked square.
	through := fromFEN(t, "4k3/8/8/8/8/8/5r2/4K2R w K -")
	for _, m := range Legal(through) {
		uassert.True(t, m.Castle == 0)
	}
}

func TestStalemateAndMaterial(t *testing.T) {
	stale := fromFEN(t, "7k/5Q2/6K1/8/8/8/8/8 b - -")
	uassert.Equal(t, 0, len(Legal(stale)))
	uassert.False(t, InCheck(stale))
	uassert.True(t, Insufficient(fromFEN(t, "8/8/8/4k3/8/8/8/4K3 w - -")))
	uassert.True(t, Insufficient(fromFEN(t, "8/8/8/4k3/8/8/8/4KN2 w - -")))
	// d5 and f1 are both light squares; c5 is dark.
	uassert.True(t, Insufficient(fromFEN(t, "8/8/8/3bk3/8/8/8/4KB2 w - -")))
	uassert.False(t, Insufficient(fromFEN(t, "8/8/8/2b1k3/8/8/8/4KB2 w - -")))
	uassert.False(t, Insufficient(fromFEN(t, "8/8/8/4k3/8/8/8/4KR2 w - -")))
}

func TestFEN_andClock(t *testing.T) {
	uassert.Equal(t, "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", FEN(Start()))
	p, _ := play(t, Start(), "g1f3")
	uassert.Equal(t, "rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1", FEN(p))
	move, grace := Clock("standard")
	uassert.Equal(t, int64(60), move)
	uassert.Equal(t, int64(10), grace)
	uassert.True(t, strings.Contains(Tiers(), `"moveSeconds":30`))
	uassert.True(t, IsDraw(HowRepetition) && !IsDraw(HowMate) && KnownHow(HowTime) && !KnownHow("x"))
	defer func() {
		uassert.Equal(t, "Unknown tier.", recover())
	}()
	Clock("blitz")
}

// fixturePositions are the positions the player app's TypeScript port is checked against.
// Change one, run realms/lib/duel/write-fixtures, and update fixtureDigest.
var fixturePositions = []string{
	"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -",
	"r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -",
	"8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -",
	"r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -",
	"rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ -",
	"r3k2r/8/8/8/8/8/8/R3K2R b KQkq -",
	"rnbqkbnr/1pp1pppp/p7/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6",
	"rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq -",
	"7k/5Q2/6K1/8/8/8/8/8 b - -",
	"4k3/8/8/8/8/8/5r2/4K2R w K -",
	"4k3/8/8/8/8/8/8/1N2KN2 w - -",
	"R6R/8/8/8/8/8/k7/4K2R w - -",
	"Q1Q5/8/Q7/8/8/8/8/4K2k w - -",
	"8/4P3/8/8/8/8/k7/4K3 w - -",
	"8/8/8/3bk3/8/8/8/4KB2 w - -",
	"4k3/8/8/8/8/8/1p6/R3K3 b Q -",
}

// fixtureDigest is the SHA-256 of fixtureText. The app's tests check fixtures.txt against it.
const fixtureDigest = "132768217c0a256be51f84ea741292df975f866b4c21d07e30239eb5e2578be0"

// fixtureText lists, for each position: its FEN, check, too little material, perft to depth 2,
// and every legal move as "uci san", sorted by uci.
func fixtureText(t *testing.T) string {
	var lines []string
	for _, fen := range fixturePositions {
		p := fromFEN(t, fen)
		legal := Legal(p)
		var moves []string
		for _, m := range legal {
			next := Apply(p, m)
			uci := Name(m.From) + Name(m.To)
			if m.Promo != 0 {
				uci += string(m.Promo)
			}
			moves = append(moves, uci+" "+SAN(p, m, legal, next, Legal(next)))
		}
		sort.Strings(moves)
		lines = append(lines, "fen|"+FEN(p)+"|check="+strconv.FormatBool(InCheck(p))+
			"|insufficient="+strconv.FormatBool(Insufficient(p))+"|perft2="+strconv.Itoa(perft(p, 2))+
			"|moves="+strings.Join(moves, ","))
	}
	return strings.Join(lines, "\n") + "\n"
}

func TestFixtures_matchTheDigest(t *testing.T) {
	text := fixtureText(t)
	t.Log("\n" + text)
	sum := sha256.Sum256([]byte(text))
	uassert.Equal(t, fixtureDigest, hex.EncodeToString(sum[:]))
}
