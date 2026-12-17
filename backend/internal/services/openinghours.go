package services

import (
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/Minatr/travel-larper/backend/internal/config"
)

// minutesPerDay is 24:00, the latest a range closes on its own day.
const minutesPerDay = 24 * 60

// OpeningHours is the week of a place, Monday first, in its local time: each day lists its ranges in order, none when
// closed. Stored as is in places.hours (jsonb), in the format of the API's PlaceHours.
type OpeningHours struct {
	Days [7][]TimeRange `json:"days"`
}

// TimeRange is an opening range, "HH:MM" to "HH:MM"; one closing at or before its opening ends the next day
// (22:00 to 02:00), and "24:00" is midnight.
type TimeRange struct {
	Opens  string `json:"opens"`
	Closes string `json:"closes"`
}

// minuteRange is a TimeRange in minutes since midnight: closes may be 1440 (24:00), or at most opens when it ends the
// next day.
type minuteRange struct{ opens, closes int }

var (
	// osmSpacesAroundSeparators are the spaces OpenStreetMap's contributors put around "-" and ",": "Mo - Fr".
	osmSpacesAroundSeparators = regexp.MustCompile(`\s*([-,])\s*`)
	osmDayItem                = regexp.MustCompile(`^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?$`)
	osmTimeItem               = regexp.MustCompile(`^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$`)
	osmWeekdays               = []string{"Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"}
	// clockPattern is a time as the API writes it, "09:30".
	clockPattern = regexp.MustCompile(`^(\d{2}):(\d{2})$`)
)

// osmPublicHolidays is OpenStreetMap's selector of the public holidays: their rules are skipped, the app knowing no
// holiday calendar ("PH off" is the usual one, and closed on a holiday is no surprise).
const osmPublicHolidays = "PH"

// ParseOSMHours reads the common forms of OpenStreetMap's opening_hours: "24/7", or rules separated by ";", each a
// set of days ("Mo-Fr,Su") and of ranges ("10:00-12:00,14:00-18:00") or "off", a later rule replacing an earlier one
// on its days. Days no rule names are closed. It answers false for anything else (months, weeks, sunrise, comments,
// more ranges a day than the app keeps): the app then says it could not read them, rather than guess.
func ParseOSMHours(text string) (OpeningHours, bool) {
	text = strings.TrimSpace(text)
	if text == "24/7" {
		return allWeek(minuteRange{opens: 0, closes: minutesPerDay}), true
	}
	text = osmSpacesAroundSeparators.ReplaceAllString(strings.ReplaceAll(text, "–", "-"), "$1")
	var week [7][]minuteRange
	anyRule := false
	for rule := range strings.SplitSeq(text, ";") {
		if strings.TrimSpace(rule) == "" {
			continue
		}
		if !applyOSMRule(&week, rule) {
			return OpeningHours{}, false
		}
		anyRule = true
	}
	if !anyRule {
		return OpeningHours{}, false
	}
	return toOpeningHours(week)
}

// applyOSMRule sets the days of one rule. A rule is a series of items separated by spaces or commas, read as groups:
// days, then ranges or "off". "Mo-Fr 10:00-18:00, Sa 10:00-12:00" holds two groups, a common way of writing two rules.
func applyOSMRule(week *[7][]minuteRange, rule string) bool {
	items := strings.FieldsFunc(rule, func(r rune) bool { return r == ',' || r == ' ' })
	for len(items) > 0 {
		days, holidaysOnly, rest := readOSMDays(items)
		if days == nil && !holidaysOnly {
			// No day named: every day, as in "10:00-18:00".
			days = slices.Repeat([]bool{true}, len(osmWeekdays))
		}
		ranges, closed, remaining, ok := readOSMRanges(rest)
		if !ok {
			return false
		}
		items = remaining
		if holidaysOnly {
			continue
		}
		for day, named := range days {
			if named {
				week[day] = ranges
				if closed {
					week[day] = nil
				}
			}
		}
	}
	return true
}

// readOSMDays reads the days at the head of items: nil when none is named. holidaysOnly is true when "PH" alone is.
func readOSMDays(items []string) (days []bool, holidaysOnly bool, rest []string) {
	holidays := false
	for len(items) > 0 {
		item := items[0]
		if item == osmPublicHolidays {
			holidays = true
		} else if match := osmDayItem.FindStringSubmatch(item); match != nil {
			if days == nil {
				days = make([]bool, len(osmWeekdays))
			}
			markOSMDays(days, match[1], match[2])
		} else {
			break
		}
		items = items[1:]
	}
	return days, holidays && days == nil, items
}

// markOSMDays marks first, or first to last, wrapping past Sunday ("Fr-Mo").
func markOSMDays(days []bool, first, last string) {
	day := slices.Index(osmWeekdays, first)
	end := day
	if last != "" {
		end = slices.Index(osmWeekdays, last)
	}
	for {
		days[day] = true
		if day == end {
			return
		}
		day = (day + 1) % len(osmWeekdays)
	}
}

// readOSMRanges reads the ranges, or "off", that follow the days. It stops at the next day, which starts a new group;
// anything it does not know, or no range at all, is not ok.
func readOSMRanges(items []string) (ranges []minuteRange, closed bool, rest []string, ok bool) {
	if len(items) > 0 && (items[0] == "off" || items[0] == "closed") {
		return nil, true, items[1:], true
	}
	for len(items) > 0 && !startsOSMDays(items[0]) {
		timeRange, ok := parseOSMRange(items[0])
		if !ok {
			return nil, false, nil, false
		}
		ranges = append(ranges, timeRange)
		items = items[1:]
	}
	return ranges, false, items, len(ranges) > 0
}

func startsOSMDays(item string) bool {
	return item == osmPublicHolidays || osmDayItem.MatchString(item)
}

// parseOSMRange reads "10:00-18:00". OpenStreetMap writes a range ending the next day either "22:00-02:00" or
// "22:00-26:00"; both become 22:00 to 02:00.
func parseOSMRange(item string) (minuteRange, bool) {
	match := osmTimeItem.FindStringSubmatch(item)
	if match == nil {
		return minuteRange{}, false
	}
	opens, opensOK := osmMinutes(match[1], match[2], minutesPerDay-1)
	closes, closesOK := osmMinutes(match[3], match[4], 2*minutesPerDay)
	if !opensOK || !closesOK || opens == closes {
		return minuteRange{}, false
	}
	if closes > minutesPerDay {
		closes -= minutesPerDay
		if closes > opens {
			// Longer than a day: not opening hours.
			return minuteRange{}, false
		}
	}
	return minuteRange{opens: opens, closes: closes}, true
}

func osmMinutes(hours, minutes string, maximum int) (int, bool) {
	hour, hourErr := strconv.Atoi(hours)
	minute, minuteErr := strconv.Atoi(minutes)
	total := hour*60 + minute
	return total, hourErr == nil && minuteErr == nil && minute < 60 && total <= maximum
}

// validHours checks hours set by hand, Monday first: seven days of at most PlaceHoursMaxRanges ranges each, in order
// and apart; only the last range of a day may end the next day.
func validHours(days [][]TimeRange) (OpeningHours, bool) {
	var week [7][]minuteRange
	if len(days) != len(week) {
		return OpeningHours{}, false
	}
	for day, ranges := range days {
		if len(ranges) > config.PlaceHoursMaxRanges {
			return OpeningHours{}, false
		}
		for index, timeRange := range ranges {
			parsed, ok := parseClockRange(timeRange)
			if !ok {
				return OpeningHours{}, false
			}
			if index > 0 {
				previous := week[day][index-1]
				if previous.closes <= previous.opens || parsed.opens < previous.closes {
					return OpeningHours{}, false
				}
			}
			week[day] = append(week[day], parsed)
		}
	}
	return formatWeek(week), true
}

// parseClockRange reads a range of hours set by hand: opening from 00:00 to 23:59, closing up to 24:00, apart.
func parseClockRange(timeRange TimeRange) (minuteRange, bool) {
	opens, opensOK := parseClock(timeRange.Opens, minutesPerDay-1)
	closes, closesOK := parseClock(timeRange.Closes, minutesPerDay)
	return minuteRange{opens: opens, closes: closes}, opensOK && closesOK && opens != closes
}

func parseClock(clock string, maximum int) (int, bool) {
	match := clockPattern.FindStringSubmatch(clock)
	if match == nil {
		return 0, false
	}
	return osmMinutes(match[1], match[2], maximum)
}

func allWeek(timeRange minuteRange) OpeningHours {
	var week [7][]minuteRange
	for day := range week {
		week[day] = []minuteRange{timeRange}
	}
	return formatWeek(week)
}

// toOpeningHours formats the week; more ranges a day than the app keeps is not ok.
func toOpeningHours(week [7][]minuteRange) (OpeningHours, bool) {
	for _, ranges := range week {
		if len(ranges) > config.PlaceHoursMaxRanges {
			return OpeningHours{}, false
		}
	}
	return formatWeek(week), true
}

// formatWeek sorts each day's ranges and writes them "HH:MM".
func formatWeek(week [7][]minuteRange) OpeningHours {
	var hours OpeningHours
	for day, ranges := range week {
		sorted := slices.SortedFunc(slices.Values(ranges), func(a, b minuteRange) int { return a.opens - b.opens })
		// Never nil: a closed day is stored and sent as [], not null.
		hours.Days[day] = make([]TimeRange, 0, len(sorted))
		for _, timeRange := range sorted {
			hours.Days[day] = append(hours.Days[day], TimeRange{
				Opens:  formatMinutes(timeRange.opens),
				Closes: formatMinutes(timeRange.closes),
			})
		}
	}
	return hours
}

func formatMinutes(minutes int) string {
	return fmt.Sprintf("%02d:%02d", minutes/60, minutes%60)
}
