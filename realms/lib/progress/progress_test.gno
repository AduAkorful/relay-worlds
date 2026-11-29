package progress

import (
	"testing"

	"gno.land/p/nt/uassert/v0"
)

func TestEncode_floorSnapshot(t *testing.T) {
	got := Encode(Snapshot{
		World:          "lantern",
		RunID:          12,
		Tier:           "gentle",
		Split:          true,
		Stage:          StageCode,
		Floor:          1,
		SeatA:          "g1a",
		SeatB:          "g1b",
		TriesUnlimited: true,
		Floors:         []Floor{{}},
	})
	want := `{"format":3,"world":"lantern","runID":12,"tier":"gentle","split":true,"stage":"code","floor":1,"seats":{"a":"g1a","b":"g1b"},"triesLeft":null,"hintLevel":0,"budget":{"start":0,"length":0},"bank":{"seat":"","floor":0},"banked":0,"failed":"","rank":0,"keys":{"pubA":"","pubB":"","anchor":"","rekeySeat":"","rekeyPub":"","rekeySealed":""},"guests":[],"floors":[{"missCode":0,"missSequence":0,"hintCode":0,"hintSequence":0,"codeHeight":0,"sequenceHeight":0,"key":"","detail":{}}]}`
	uassert.Equal(t, want, got)
}

func TestEncode_quotesAKey(t *testing.T) {
	got := Encode(Snapshot{World: `say "hi"`, Floors: []Floor{{Key: `ab\cd`}}})
	uassert.Equal(t, true, len(got) > 0)
	uassert.Equal(t, true, contains(got, `"world":"say \"hi\""`))
	uassert.Equal(t, true, contains(got, `"key":"ab\\cd"`))
}

func contains(s, part string) bool {
	return len(s) >= len(part) && (s == part || indexOf(s, part) >= 0)
}

func indexOf(s, part string) int {
	for i := 0; i+len(part) <= len(s); i++ {
		if s[i:i+len(part)] == part {
			return i
		}
	}
	return -1
}
