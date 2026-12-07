package iosparse

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type ParseResult struct {
	DayDate     string
	ActiveSec   int64
	ParsedLabel string
}

var (
	reCNHourMin   = regexp.MustCompile(`(\d+)\s*小时\s*(\d+)\s*分钟?`)
	reCNHour      = regexp.MustCompile(`(\d+)\s*小时`)
	reCNMin       = regexp.MustCompile(`(\d+)\s*分钟?`)
	reENHourMin   = regexp.MustCompile(`(?i)(\d+)\s*h(?:r|ours?)?\s*(\d+)\s*m(?:in(?:s|utes?)?)?`)
	reENHour      = regexp.MustCompile(`(?i)(\d+)\s*h(?:r|ours?)?\b`)
	reENMin       = regexp.MustCompile(`(?i)(\d+)\s*m(?:in(?:s|utes?)?)?\b`)
	reCNDate      = regexp.MustCompile(`(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*日`)
	reCNDateRange = regexp.MustCompile(`\d{1,2}\s*月\s*\d{1,2}\s*日\s*[-–—~至]\s*(?:\d{1,2}\s*月\s*)?\d{1,2}\s*日`)
	reISODate     = regexp.MustCompile(`(\d{4})-(\d{2})-(\d{2})`)
	reENMonthDay  = regexp.MustCompile(`(?i)\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})\b`)
	reShowToday   = regexp.MustCompile(`(?i)显示今天|show\s+today`)
)

const axisTrimChars = " \t-—–一·•・:：=+;._|~"

type lineDuration struct {
	lineIdx        int
	raw            string
	sec            int64
	label          string
	pureSingleUnit bool
	isMinuteOnly   bool
}

// ParseScreenTimeText parses OCR text extracted from iOS Screen Time screenshots (via iOS Shortcuts or desktop OCR).
// It accurately handles Today ("12月7日 今天"), Yesterday ("12月6日 昨天"), and earlier dates ("12月5日 星期六"),
// strips false-positive UI chrome ("显示今天", "更新于：今天 15:10"), and filters out chart Y-axis ticks
// (such as "10小时" above "平均/0", "10小时"+"5小时" pairs, and "60分钟"+"30分钟" hourly chart ticks).
func ParseScreenTimeText(raw string, now time.Time, loc *time.Location, dayDateOverride string) (ParseResult, error) {
	if loc == nil {
		loc = time.Local
	}
	localNow := now.In(loc)
	cleaned := strings.TrimSpace(raw)
	if cleaned == "" {
		return ParseResult{}, fmt.Errorf("empty screen time text")
	}

	lines := preprocessLines(cleaned)
	if len(lines) == 0 {
		return ParseResult{}, fmt.Errorf("empty screen time text after filtering")
	}

	dayDate := strings.TrimSpace(dayDateOverride)
	if dayDate == "" {
		dayDate = detectDate(lines, localNow)
	}

	// 1. Extract all candidate durations per sanitized line
	candidatesByLine := make(map[int]int) // lineIdx -> index in candidates slice
	var candidates []lineDuration

	for i, l := range lines {
		if isAverageSummary(l) {
			continue
		}
		// Skip duration line immediately following a standalone "日均" / "每日平均" / "Daily Average" header
		if i > 0 && isAverageSummary(lines[i-1]) {
			if _, _, _, _, hasDurOnPrev := extractDuration(lines[i-1]); !hasDurOnPrev {
				continue
			}
		}

		if sec, label, pureSingle, minOnly, ok := extractDuration(l); ok {
			candidatesByLine[i] = len(candidates)
			candidates = append(candidates, lineDuration{
				lineIdx:        i,
				raw:            l,
				sec:            sec,
				label:          label,
				pureSingleUnit: pureSingle,
				isMinuteOnly:   minOnly,
			})
		}
	}

	// 2. Flag chart Y-axis scale ticks so they can never masquerade as usage totals
	skipIdx := markChartAxisTicks(lines, candidates)

	// 3. Pass 1: Anchor to the Card Date Header (e.g. "12月7日 今天", "12月6日 昨天", "12月5日 星期六")
	//    Notice that in both Apple Vision OCR and Windows OCR, the Hero Duration is the VERY FIRST
	//    non-axis duration appearing on or right after the Card Date Header (before the bar chart & app list).
	for i, l := range lines {
		if isCardDateHeader(l) {
			if cIdx, ok := candidatesByLine[i]; ok && !skipIdx[cIdx] {
				c := candidates[cIdx]
				return ParseResult{DayDate: dayDate, ActiveSec: c.sec, ParsedLabel: c.label}, nil
			}
			maxLookahead := i + 6
			if maxLookahead >= len(lines) {
				maxLookahead = len(lines) - 1
			}
			for j := i + 1; j <= maxLookahead; j++ {
				if isMostUsedSectionBoundary(lines[j]) {
					break
				}
				if cIdx, ok := candidatesByLine[j]; ok && !skipIdx[cIdx] {
					c := candidates[cIdx]
					return ParseResult{DayDate: dayDate, ActiveSec: c.sec, ParsedLabel: c.label}, nil
				}
			}
		}
	}

	// 4. Pass 2: Fallback to the largest non-axis duration (daily/weekly total is always >= every category & app)
	var bestSec int64
	var bestLabel string
	for idx, c := range candidates {
		if skipIdx[idx] {
			continue
		}
		if c.sec > bestSec {
			bestSec = c.sec
			bestLabel = c.label
		}
	}

	if bestSec == 0 {
		if sec, label, _, _, ok := extractDuration(cleaned); ok {
			bestSec = sec
			bestLabel = label
		}
	}

	if bestSec == 0 {
		return ParseResult{}, fmt.Errorf("could not extract duration from text: %q", cleaned)
	}

	return ParseResult{
		DayDate:     dayDate,
		ActiveSec:   bestSec,
		ParsedLabel: bestLabel,
	}, nil
}

// preprocessLines strips navigation buttons ("显示今天"), drops sync timestamp footers ("更新于：今天 15:10"),
// and removes pure dashed grid-line noise so adjacent chart elements remain contiguous.
func preprocessLines(raw string) []string {
	rawLines := strings.Split(strings.ReplaceAll(raw, "\r\n", "\n"), "\n")
	out := make([]string, 0, len(rawLines))
	for _, line := range rawLines {
		l := strings.TrimSpace(line)
		if l == "" {
			continue
		}
		if isUpdateTimestampLine(l) {
			continue
		}
		l = strings.TrimSpace(reShowToday.ReplaceAllString(l, ""))
		if l == "" {
			continue
		}
		if cleanAxisToken(l) == "" {
			continue
		}
		out = append(out, l)
	}
	return out
}

func cleanAxisToken(line string) string {
	return strings.Trim(line, axisTrimChars)
}

func isUpdateTimestampLine(line string) bool {
	lower := strings.ToLower(line)
	return strings.Contains(line, "更新于") || strings.HasPrefix(lower, "updated ")
}

func isAverageSummary(line string) bool {
	if isChartAvgMarker(line) {
		return true
	}
	lower := strings.ToLower(line)
	return strings.Contains(line, "日均") ||
		strings.Contains(line, "每日平均") ||
		strings.Contains(line, "比上") ||
		strings.Contains(lower, "daily average") ||
		strings.Contains(lower, "from last week")
}

func isChartAvgMarker(line string) bool {
	tok := strings.ToLower(cleanAxisToken(line))
	return tok == "平均" || tok == "avg" || tok == "average"
}

func isZeroAxisMarker(line string) bool {
	return cleanAxisToken(line) == "0"
}

func isMostUsedSectionBoundary(line string) bool {
	lower := strings.ToLower(line)
	return strings.Contains(line, "最常使用") ||
		strings.Contains(line, "显示类别") ||
		strings.Contains(lower, "most used") ||
		strings.Contains(lower, "show categories")
}

func isCardDateHeader(line string) bool {
	if reCNDateRange.MatchString(line) {
		return false
	}
	if reCNDate.MatchString(line) || reISODate.MatchString(line) || reENMonthDay.MatchString(line) {
		return true
	}
	lower := strings.ToLower(strings.TrimSpace(line))
	if strings.Contains(line, "今天") || strings.Contains(line, "昨天") || strings.Contains(line, "前天") {
		return true
	}
	return lower == "today" ||
		lower == "yesterday" ||
		strings.HasPrefix(lower, "today,") ||
		strings.HasPrefix(lower, "yesterday,")
}

func markChartAxisTicks(lines []string, candidates []lineDuration) map[int]bool {
	skip := make(map[int]bool)

	// Rule A: Consecutive 2k -> k pure single-unit scale ticks (e.g. "10小时"+"一5小时", "2小时"+"1小时", "60分钟"+"30分钟")
	for i := 0; i+1 < len(candidates); i++ {
		a := candidates[i]
		b := candidates[i+1]
		if a.pureSingleUnit && b.pureSingleUnit && b.lineIdx == a.lineIdx+1 && a.sec == 2*b.sec {
			skip[i] = true
			skip[i+1] = true
		}
	}

	for i, c := range candidates {
		if !c.pureSingleUnit {
			continue
		}
		// Rule B: iOS formats 1 hour of real usage as "1小时", whereas the hourly bar chart top Y-axis is always "60分钟" / "60m"
		if c.isMinuteOnly && c.sec == 3600 {
			skip[i] = true
			if i+1 < len(candidates) {
				next := candidates[i+1]
				if next.pureSingleUnit && next.isMinuteOnly && next.sec == 1800 && next.lineIdx <= c.lineIdx+2 {
					skip[i+1] = true
				}
			}
			continue
		}

		// Rule C: Pure single-unit Y-axis tick directly followed by chart "平均" dotted line or "0" baseline
		// (e.g. "10小时" -> "一平均" -> "：0" when the 5小时 midpoint label is omitted by iOS)
		nextLineIdx := c.lineIdx + 1
		if nextLineIdx < len(lines) {
			nextLine := lines[nextLineIdx]
			if isChartAvgMarker(nextLine) || isZeroAxisMarker(nextLine) {
				skip[i] = true
			}
		}
	}

	return skip
}

func detectDate(lines []string, localNow time.Time) string {
	joined := strings.Join(lines, "\n")

	// 1. Explicit ISO YYYY-MM-DD
	if m := reISODate.FindStringSubmatch(joined); len(m) == 4 {
		return fmt.Sprintf("%s-%s-%s", m[1], m[2], m[3])
	}

	// 2. Explicit Chinese date (e.g. "12月7日 今天", "12月6日 昨天", "12月5日 星期六")
	for _, l := range lines {
		if reCNDateRange.MatchString(l) {
			continue
		}
		if m := reCNDate.FindStringSubmatch(l); len(m) == 4 {
			year := localNow.Year()
			if m[1] != "" {
				if y, err := strconv.Atoi(m[1]); err == nil {
					year = y
				}
			}
			month, _ := strconv.Atoi(m[2])
			day, _ := strconv.Atoi(m[3])
			if resolved, ok := resolveCalendarDate(year, month, day, m[1] != "", localNow); ok {
				return resolved
			}
		}
	}

	// 3. Explicit English date (e.g. "Today, Dec 7", "Saturday, Dec 5")
	for _, l := range lines {
		if m := reENMonthDay.FindStringSubmatch(l); len(m) == 3 {
			month := parseEnglishMonth(m[1])
			day, _ := strconv.Atoi(m[2])
			if month >= 1 && month <= 12 {
				if resolved, ok := resolveCalendarDate(localNow.Year(), month, day, false, localNow); ok {
					return resolved
				}
			}
		}
	}

	// 4. Relative day keywords (safe now that "显示今天" and "更新于：今天" have been stripped)
	lower := strings.ToLower(joined)
	if strings.Contains(joined, "前天") {
		return localNow.AddDate(0, 0, -2).Format("2006-01-02")
	}
	if strings.Contains(joined, "昨天") || strings.Contains(lower, "yesterday") {
		return localNow.AddDate(0, 0, -1).Format("2006-01-02")
	}
	if strings.Contains(joined, "今天") || strings.Contains(lower, "today") {
		return localNow.Format("2006-01-02")
	}

	return localNow.Format("2006-01-02")
}

func resolveCalendarDate(year, month, day int, hasExplicitYear bool, localNow time.Time) (string, bool) {
	if month < 1 || month > 12 || day < 1 || day > 31 {
		return "", false
	}
	candidate := time.Date(year, time.Month(month), day, 0, 0, 0, 0, localNow.Location())
	if int(candidate.Month()) != month || candidate.Day() != day {
		return "", false
	}
	if !hasExplicitYear && candidate.After(localNow.AddDate(0, 0, 1)) {
		candidate = candidate.AddDate(-1, 0, 0)
	}
	return candidate.Format("2006-01-02"), true
}

func parseEnglishMonth(raw string) int {
	switch strings.ToLower(raw[:3]) {
	case "jan":
		return 1
	case "feb":
		return 2
	case "mar":
		return 3
	case "apr":
		return 4
	case "may":
		return 5
	case "jun":
		return 6
	case "jul":
		return 7
	case "aug":
		return 8
	case "sep":
		return 9
	case "oct":
		return 10
	case "nov":
		return 11
	case "dec":
		return 12
	default:
		return 0
	}
}

func extractDuration(s string) (sec int64, label string, pureSingleUnit bool, isMinuteOnly bool, ok bool) {
	cleanedTok := cleanAxisToken(s)

	if m := reCNHourMin.FindStringSubmatch(s); len(m) == 3 {
		h, _ := strconv.ParseInt(m[1], 10, 64)
		min, _ := strconv.ParseInt(m[2], 10, 64)
		if h >= 0 && h <= 24 && min >= 0 && min < 60 && (h > 0 || min > 0) {
			return h*3600 + min*60, fmt.Sprintf("%d小时%d分钟", h, min), false, false, true
		}
	}
	if m := reENHourMin.FindStringSubmatch(s); len(m) == 3 {
		h, _ := strconv.ParseInt(m[1], 10, 64)
		min, _ := strconv.ParseInt(m[2], 10, 64)
		if h >= 0 && h <= 24 && min >= 0 && min < 60 && (h > 0 || min > 0) {
			return h*3600 + min*60, fmt.Sprintf("%dh %dm", h, min), false, false, true
		}
	}
	if m := reCNHour.FindStringSubmatch(s); len(m) == 2 {
		h, _ := strconv.ParseInt(m[1], 10, 64)
		if h > 0 && h <= 24 {
			pure := cleanedTok == strings.TrimSpace(m[0])
			return h * 3600, fmt.Sprintf("%d小时", h), pure, false, true
		}
	}
	if m := reCNMin.FindStringSubmatch(s); len(m) == 2 {
		min, _ := strconv.ParseInt(m[1], 10, 64)
		if min > 0 && min < 1440 {
			pure := cleanedTok == strings.TrimSpace(m[0])
			return min * 60, fmt.Sprintf("%d分钟", min), pure, true, true
		}
	}
	if m := reENHour.FindStringSubmatch(s); len(m) == 2 {
		h, _ := strconv.ParseInt(m[1], 10, 64)
		if h > 0 && h <= 24 {
			pure := strings.EqualFold(cleanedTok, strings.TrimSpace(m[0]))
			return h * 3600, fmt.Sprintf("%dh", h), pure, false, true
		}
	}
	if m := reENMin.FindStringSubmatch(s); len(m) == 2 {
		min, _ := strconv.ParseInt(m[1], 10, 64)
		if min > 0 && min < 1440 {
			pure := strings.EqualFold(cleanedTok, strings.TrimSpace(m[0]))
			return min * 60, fmt.Sprintf("%dm", min), pure, true, true
		}
	}
	return 0, "", false, false, false
}
