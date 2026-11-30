package page

import (
	"testing"

	"gno.land/p/nt/uassert/v0"
)

func TestText_escapesMarkdownAndTags(t *testing.T) {
	uassert.Equal(t, `\<gno-button href="x" /\> \[a\]\(b\) \| \*hi\*`, Text(`<gno-button href="x" /> [a](b) | *hi*`))
	uassert.Equal(t, "one two", Text("one\ntwo"))
}

func TestHelp_fillsArguments(t *testing.T) {
	uassert.Equal(t, "/r/a/b$help&func=Enter&lobby=gno.land/r/a/lobby/v1&runID=12",
		Help("gno.land/r/a/b", "Enter", "lobby", "gno.land/r/a/lobby/v1", "runID", "12"))
	uassert.Equal(t, "/r/a$help&func=F&x=a%20b%26c", Help("gno.land/r/a", "F", "x", "a b&c"))
}

func TestButton_escapesAttributes(t *testing.T) {
	uassert.Equal(t, `<gno-button href="/r/a$help&amp;func=F" label="Say &quot;hi&quot;" variant="outline" />`,
		Button("/r/a$help&func=F", `Say "hi"`, "outline"))
	uassert.Equal(t, `<gno-button href="/r/a" label="Go" />`, Button("/r/a", "Go", ""))
}

func TestAlert_quotesEveryLine(t *testing.T) {
	uassert.Equal(t, "> [!TIP] Ready\n> one\n>\n> two\n\n", Alert(Tip, "Ready", "one\n\ntwo\n"))
	uassert.Equal(t, "> [!NOTE] Empty\n\n", Alert(Note, "Empty", ""))
}

func TestTable_andFacts(t *testing.T) {
	uassert.Equal(t, "| A | B |\n| --- | --- |\n| 1 | 2 |\n\n", Table([]string{"A", "B"}, [][]string{{"1", "2"}}))
	uassert.Equal(t, "- **Tier** · Gentle\n\n", Facts("Tier", "Gentle"))
}

func TestTrail_andAddr(t *testing.T) {
	uassert.Equal(t, "[Home](/r/a) / Run 3\n\n", Trail("Home", "/r/a", "Run 3"))
	uassert.Equal(t, "[g1jg8mtu…sqf5](/u/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5)", Addr(address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")))
	uassert.Equal(t, "2 floors", Count(2, "floor"))
	uassert.Equal(t, "1 floor", Count(1, "floor"))
}

func TestPlayer_nameOrShortAddress(t *testing.T) {
	a := address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
	uassert.Equal(t, "[Amber Heron 4271](/u/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5)", Player("Amber Heron 4271", a))
	uassert.Equal(t, Addr(a), Player("", a))
	uassert.Equal(t, "—", Player("Amber Heron 4271", address("")))
}
