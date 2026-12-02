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
	reCNHourMin = regexp.MustCompile(`(\d+)\s*小时\s*(\d+)\s*分钟?`)
	reCNHour    = regexp.MustCompile(`(\d+)\s*小时`)
	reCNMin     = regexp.MustCompile(`(\d+)\s*分钟?`)
	reENHourMin = regexp.MustCompile(`(?i)(\d+)\s*h(?:r|ours?)?\s*(\d+)\s*m(?:in(?:s|utes?)?)?`)
	reENHour    = regexp.MustCompile(`(?i)(\d+)\s*h(?:r|ours?)?\b`)
	reENMin     = regexp.MustCompile(`(?i)(\d+)\s*m(?:in(?:s|utes?)?)?\b`)
	reCNDate    = regexp.MustCompile(`(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日`)
	reISODate   = regexp.MustCompile(`(\d{4})-(\d{2})-(\d{2})`)
)

type lineDuration struct {
	lineIdx int
	raw     string
	sec     int64
	label   string
	pure    bool // true when the line is only a duration token (e.g. "2小时", "51分钟")
}

// ParseScreenTimeText parses OCR text extracted by iOS Shortcuts from the Screen Time page.
// It supports both "每天 (Day)" and "每周 (Week)" views, filters out daily-average ("日均")
// values and chart Y-axis 2k/k scale ticks (e.g. "2小时" + "1小时", "60分钟" + "30分钟").
func ParseScreenTimeText(raw string, now time.Time, loc *time.Location, dayDateOverride string) (ParseResult, error) {
	if loc == nil {
		loc = time.Local
	}
	localNow := now.In(loc)
	cleaned := strings.TrimSpace(raw)
	if cleaned == "" {
		return ParseResult{}, fmt.Errorf("empty screen time text")
	}

	dayDate := strings.TrimSpace(dayDateOverride)
	if dayDate == "" {
		dayDate = detectDate(cleaned, localNow)
	}

	rawLines := strings.Split(cleaned, "\n")
	lines := make([]string, 0, len(rawLines))
	for _, l := range rawLines {
		if t := strings.TrimSpace(l); t != "" {
			lines = append(lines, t)
		}
	}

	// 1. Collect all duration candidates per non-empty line
	var candidates []lineDuration
	for i, l := range lines {
		if isAverageHint(l) {
			continue
		}
		if sec, label, pure, ok := extractDuration(l); ok {
			// Skip the duration line immediately following a standalone "日均" / "每日平均" / "Daily Average" header
			if i > 0 && isAverageHint(lines[i-1]) {
				continue
			}
			candidates = append(candidates, lineDuration{
				lineIdx: i,
				raw:     l,
				sec:     sec,
				label:   label,
				pure:    pure,
			})
		}
	}

	// 2. Filter out iOS bar-chart Y-axis tick pairs: two consecutive pure-duration lines where d[k] == 2 * d[k+1]
	//    (e.g. "2小时" + "1小时", "4小时" + "2小时", "6小时" + "3小时", "60分钟" + "30分钟").
	skipIdx := make(map[int]bool)
	for i := 0; i+1 < len(candidates); i++ {
		a := candidates[i]
		b := candidates[i+1]
		if a.pure && b.pure && b.lineIdx == a.lineIdx+1 && a.sec == 2*b.sec {
			skipIdx[i] = true
			skipIdx[i+1] = true
			i++ // skip pair
		}
	}

	// 3. First pass: prefer a duration immediately after a "今天/昨天/Today/Yesterday/总屏幕使用时间" header
	var bestSec int64
	var bestLabel string
	for i, c := range candidates {
		if skipIdx[i] {
			continue
		}
		if c.lineIdx > 0 {
			prev := lines[c.lineIdx-1]
			prevLower := strings.ToLower(prev)
			if strings.Contains(prev, "总屏幕使用时间") ||
				prev == "今天" || prev == "昨天" ||
				strings.HasPrefix(prev, "今天,") || strings.HasPrefix(prev, "今天，") ||
				strings.HasPrefix(prev, "昨天,") || strings.HasPrefix(prev, "昨天，") ||
				prevLower == "today" || prevLower == "yesterday" {
				return ParseResult{DayDate: dayDate, ActiveSec: c.sec, ParsedLabel: c.label}, nil
			}
		}
		// Otherwise the real total screen time is always >= every individual category/app duration
		if c.sec > bestSec {
			bestSec = c.sec
			bestLabel = c.label
		}
	}

	if bestSec == 0 {
		if sec, label, _, ok := extractDuration(cleaned); ok {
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

func isAverageHint(line string) bool {
	lower := strings.ToLower(line)
	return strings.Contains(line, "日均") ||
		strings.Contains(line, "平均") ||
		strings.Contains(line, "比上") ||
		strings.Contains(lower, "average") ||
		strings.Contains(lower, "from last week")
}

func detectDate(text string, localNow time.Time) string {
	lower := strings.ToLower(text)
	if strings.Contains(text, "昨天") || strings.Contains(lower, "yesterday") {
		return localNow.AddDate(0, 0, -1).Format("2006-01-02")
	}
	if strings.Contains(text, "今天") || strings.Contains(lower, "today") {
		return localNow.Format("2006-01-02")
	}
	if m := reISODate.FindStringSubmatch(text); len(m) == 4 {
		return fmt.Sprintf("%s-%s-%s", m[1], m[2], m[3])
	}
	if m := reCNDate.FindStringSubmatch(text); len(m) == 4 {
		year := localNow.Year()
		if m[1] != "" {
			if y, err := strconv.Atoi(m[1]); err == nil {
				year = y
			}
		}
		month, _ := strconv.Atoi(m[2])
		day, _ := strconv.Atoi(m[3])
		if month >= 1 && month <= 12 && day >= 1 && day <= 31 {
			candidate := time.Date(year, time.Month(month), day, 0, 0, 0, 0, localNow.Location())
			if m[1] == "" && candidate.After(localNow.AddDate(0, 0, 1)) {
				candidate = candidate.AddDate(-1, 0, 0)
			}
			return candidate.Format("2006-01-02")
		}
	}
	return localNow.Format("2006-01-02")
}

func extractDuration(s string) (int64, string, bool, bool) {
	if m := reCNHourMin.FindStringSubmatch(s); len(m) == 3 {
		h, _ := strconv.ParseInt(m[1], 10, 64)
		min, _ := strconv.ParseInt(m[2], 10, 64)
		return h*3600 + min*60, fmt.Sprintf("%d小时%d分钟", h, min), strings.TrimSpace(s) == m[0], true
	}
	if m := reENHourMin.FindStringSubmatch(s); len(m) == 3 {
		h, _ := strconv.ParseInt(m[1], 10, 64)
		min, _ := strconv.ParseInt(m[2], 10, 64)
		return h*3600 + min*60, fmt.Sprintf("%dh %dm", h, min), strings.TrimSpace(s) == m[0], true
	}
	if m := reCNHour.FindStringSubmatch(s); len(m) == 2 {
		h, _ := strconv.ParseInt(m[1], 10, 64)
		if h > 0 && h <= 24 {
			return h * 3600, fmt.Sprintf("%d小时", h), strings.TrimSpace(s) == m[0], true
		}
	}
	if m := reCNMin.FindStringSubmatch(s); len(m) == 2 {
		min, _ := strconv.ParseInt(m[1], 10, 64)
		if min > 0 && min < 1440 {
			return min * 60, fmt.Sprintf("%d分钟", min), strings.TrimSpace(s) == m[0], true
		}
	}
	if m := reENHour.FindStringSubmatch(s); len(m) == 2 {
		h, _ := strconv.ParseInt(m[1], 10, 64)
		if h > 0 && h <= 24 {
			return h * 3600, fmt.Sprintf("%dh", h), strings.TrimSpace(s) == m[0], true
		}
	}
	if m := reENMin.FindStringSubmatch(s); len(m) == 2 {
		min, _ := strconv.ParseInt(m[1], 10, 64)
		if min > 0 && min < 1440 {
			return min * 60, fmt.Sprintf("%dm", min), strings.TrimSpace(s) == m[0], true
		}
	}
	return 0, "", false, false
}
