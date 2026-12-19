package services

import (
	"encoding/json"
	"reflect"
	"testing"
)

// week builds the expected hours from one "HH:MM-HH:MM" list per day, Monday first; "" is closed.
func week(t *testing.T, days ...[]string) OpeningHours {
	t.Helper()
	if len(days) != 7 {
		t.Fatalf("week() got %d days, want 7", len(days))
	}
	var days7 Week
	for day, ranges := range days {
		days7[day] = []TimeRange{}
		for _, text := range ranges {
			days7[day] = append(days7[day], TimeRange{Opens: text[:5], Closes: text[6:]})
		}
	}
	return OpeningHours{Days: &days7}
}

// season builds an expected season from its months and its week, as week() writes it.
func season(fromMonth, toMonth int, hours OpeningHours) Season {
	return Season{FromMonth: fromMonth, ToMonth: toMonth, Days: *hours.Days}
}

type osmHoursTest struct {
	name string
	text string
	want OpeningHours
}

// seasonalTests are hours that change with the months: a week per season.
func seasonalTests(t *testing.T) []osmHoursTest {
	t.Helper()
	afternoons := []string{"14:00-18:00"}
	weekend := []string{"10:00-12:00", "14:00-18:00"}
	closed := []string(nil)
	winter := week(t, closed, afternoons, afternoons, afternoons, afternoons, afternoons, afternoons)
	summer := week(t, closed, afternoons, afternoons, afternoons, afternoons, weekend, weekend)
	nineToFive := []string{"09:00-17:00"}
	return []osmHoursTest{
		{
			"a season past December, rules sharing their months (Musée Bertrand)",
			"Oct-May Tu-Su 14:00-18:00; Jun-Sep Tu-Fr 14:00-18:00; Jun-Sep Sa-Su 10:00-12:00,14:00-18:00",
			OpeningHours{Seasons: []Season{season(10, 5, winter), season(6, 9, summer)}},
		},
		{
			"months of their own, the rest closed",
			"Jan-Mar Mo-Fr 09:00-17:00",
			OpeningHours{Seasons: []Season{
				season(1, 3, week(t, nineToFive, nineToFive, nineToFive, nineToFive, nineToFive, closed, closed)),
				season(4, 12, week(t, closed, closed, closed, closed, closed, closed, closed)),
			}},
		},
		{
			"a rule for all year, then for some months: the rest of the year one season",
			"Mo-Fr 09:00-17:00; Jul-Aug Sa 10:00-12:00",
			OpeningHours{Seasons: []Season{
				season(9, 6, week(t, nineToFive, nineToFive, nineToFive, nineToFive, nineToFive, closed, closed)),
				season(7, 8, week(t, nineToFive, nineToFive, nineToFive, nineToFive, nineToFive,
					[]string{"10:00-12:00"}, closed)),
			}},
		},
		{
			"months that change nothing: one week",
			"Mo 09:00-17:00; Jan-Dec Mo 09:00-17:00",
			week(t, nineToFive, closed, closed, closed, closed, closed, closed),
		},
	}
}

func TestParseOSMHours(t *testing.T) {
	nineToSix := []string{"09:00-18:00"}
	closed := []string(nil)
	lunchAndDinner := []string{"12:00-14:30", "19:00-23:00"}
	tests := []osmHoursTest{
		{"every day, all day", "24/7", week(t,
			[]string{"00:00-24:00"}, []string{"00:00-24:00"}, []string{"00:00-24:00"}, []string{"00:00-24:00"},
			[]string{"00:00-24:00"}, []string{"00:00-24:00"}, []string{"00:00-24:00"})},
		{"days unnamed: every day", "09:00-18:00", week(t,
			nineToSix, nineToSix, nineToSix, nineToSix, nineToSix, nineToSix, nineToSix)},
		{"days unnamed are closed", "Mo-Fr 09:00-18:00", week(t,
			nineToSix, nineToSix, nineToSix, nineToSix, nineToSix, closed, closed)},
		{"two ranges", "Mo-Sa 12:00-14:30,19:00-23:00; Su off", week(t,
			lunchAndDinner, lunchAndDinner, lunchAndDinner, lunchAndDinner, lunchAndDinner, lunchAndDinner, closed)},
		{"a later rule replaces an earlier one", "Mo-Su 09:00-18:00; Tu off; We 09:00-21:00", week(t,
			nineToSix, closed, []string{"09:00-21:00"}, nineToSix, nineToSix, nineToSix, nineToSix)},
		{"days listed and wrapping past Sunday", "Mo,We 09:00-18:00; Fr-Mo 10:00-12:00", week(t,
			[]string{"10:00-12:00"}, closed, nineToSix, closed, []string{"10:00-12:00"}, []string{"10:00-12:00"},
			[]string{"10:00-12:00"})},
		{"two rules separated by a comma", "Mo-Fr 09:00-18:00, Sa 10:00-12:00", week(t,
			nineToSix, nineToSix, nineToSix, nineToSix, nineToSix, []string{"10:00-12:00"}, closed)},
		{"spaces, en dash and one-digit hours", "Mo – Fr 9:00 - 18:00 ; Sa closed", week(t,
			nineToSix, nineToSix, nineToSix, nineToSix, nineToSix, closed, closed)},
		{"until the next day", "Th-Sa 23:00-06:00", week(t,
			closed, closed, closed, []string{"23:00-06:00"}, []string{"23:00-06:00"}, []string{"23:00-06:00"}, closed)},
		{"until the next day, past 24:00", "Fr 22:00-26:00", week(t,
			closed, closed, closed, closed, []string{"22:00-02:00"}, closed, closed)},
		{"public holidays skipped", "Mo-Fr 09:00-18:00; PH off", week(t,
			nineToSix, nineToSix, nineToSix, nineToSix, nineToSix, closed, closed)},
		{"public holidays with a day: the day kept", "Mo-Fr 09:00-18:00; Su,PH off", week(t,
			nineToSix, nineToSix, nineToSix, nineToSix, nineToSix, closed, closed)},
		{"ranges sorted", "Mo 14:00-18:00,09:00-12:00", week(t,
			[]string{"09:00-12:00", "14:00-18:00"}, closed, closed, closed, closed, closed, closed)},
	}
	for _, test := range append(tests, seasonalTests(t)...) {
		t.Run(test.name, func(t *testing.T) {
			got, ok := ParseOSMHours(test.text)
			if !ok {
				t.Fatalf("ParseOSMHours(%q) not ok, want %+v", test.text, test.want)
			}
			if !reflect.DeepEqual(got, test.want) {
				t.Fatalf("ParseOSMHours(%q) = %+v, want %+v", test.text, got, test.want)
			}
		})
	}
}

func TestParseOSMHoursUnreadable(t *testing.T) {
	for _, text := range []string{
		"",
		";",
		"Mo-Fr",
		"Jun-Sep",
		"Mo-Fr 09:00-18:00; Dec 24 off",
		"Mo-Fr sunrise-sunset",
		"Mo-Fr 09:00-18:00+",
		`Mo-Fr 09:00-18:00 "by appointment"`,
		"Mo-Fr 09:00-18:00 || PH off",
		"Mo[1] 09:00-18:00",
		"Mo 08:00-10:00,12:00-14:00,18:00-20:00",
		"Mo 25:00-26:00",
		"Mo 09:60-18:00",
		"Mo 09:00-09:00",
		"Mo 09:00-34:00",
		"PH 10:00-12:00 Mo",
	} {
		t.Run(text, func(t *testing.T) {
			if got, ok := ParseOSMHours(text); ok {
				t.Fatalf("ParseOSMHours(%q) = %+v, want not ok", text, got)
			}
		})
	}
}

func TestOpeningHoursJSONHasNoNullDay(t *testing.T) {
	hours, ok := ParseOSMHours("Mo 09:00-18:00")
	if !ok {
		t.Fatal("ParseOSMHours() not ok")
	}
	encoded, err := json.Marshal(hours)
	if err != nil {
		t.Fatalf("json.Marshal() error = %v", err)
	}
	want := `{"days":[[{"opens":"09:00","closes":"18:00"}],[],[],[],[],[],[]]}`
	if string(encoded) != want {
		t.Fatalf("json = %s, want %s", encoded, want)
	}
}
