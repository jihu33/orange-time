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

// ParseScreenTimeText parses OCR text extracted by iOS Shortcuts from the Screen Time page.
// It supports Chinese & English formats, detects "今天/昨天/M月D日", and prefers the primary daily total
// over secondary lines (e.g. "每日平均").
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

	// Filter lines to prefer the main daily screen time figure (skip average/comparison lines if possible)
	lines := strings.Split(cleaned, "\n")
	var bestSec int64
	var bestLabel string

	for i, line := range lines {
		l := strings.TrimSpace(line)
		if l == "" {
			continue
		}
		lower := strings.ToLower(l)
		// Skip comparison/average hints like "比上周减少" or "每日平均"
		if strings.Contains(l, "平均") || strings.Contains(l, "比上") || strings.Contains(lower, "average") || strings.Contains(lower, "from last week") {
			continue
		}
		if sec, label, ok := extractDuration(l); ok {
			// If previous line mentions "屏幕使用时间" or "今天" or "昨天" or "Today", prioritize immediately
			if i > 0 {
				prev := strings.TrimSpace(lines[i-1])
				if strings.Contains(prev, "今天") || strings.Contains(prev, "昨天") || strings.Contains(prev, "屏幕使用时间") ||
					strings.Contains(strings.ToLower(prev), "today") || strings.Contains(strings.ToLower(prev), "yesterday") {
					return ParseResult{DayDate: dayDate, ActiveSec: sec, ParsedLabel: label}, nil
				}
			}
			// Otherwise take the largest duration found (the daily total is always >= any individual app)
			if sec > bestSec {
				bestSec = sec
				bestLabel = label
			}
		}
	}

	if bestSec == 0 {
		// Fallback: scan full text
		if sec, label, ok := extractDuration(cleaned); ok {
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
			// If no explicit year and candidate is in the future (e.g. Dec 31 parsed on Jan 1), roll back 1 year
			if m[1] == "" && candidate.After(localNow.AddDate(0, 0, 1)) {
				candidate = candidate.AddDate(-1, 0, 0)
			}
			return candidate.Format("2006-01-02")
		}
	}
	return localNow.Format("2006-01-02")
}

func extractDuration(s string) (int64, string, bool) {
	if m := reCNHourMin.FindStringSubmatch(s); len(m) == 3 {
		h, _ := strconv.ParseInt(m[1], 10, 64)
		min, _ := strconv.ParseInt(m[2], 10, 64)
		return h*3600 + min*60, fmt.Sprintf("%d小时%d分钟", h, min), true
	}
	if m := reENHourMin.FindStringSubmatch(s); len(m) == 3 {
		h, _ := strconv.ParseInt(m[1], 10, 64)
		min, _ := strconv.ParseInt(m[2], 10, 64)
		return h*3600 + min*60, fmt.Sprintf("%dh %dm", h, min), true
	}
	if m := reCNHour.FindStringSubmatch(s); len(m) == 2 {
		h, _ := strconv.ParseInt(m[1], 10, 64)
		if h > 0 && h <= 24 {
			return h * 3600, fmt.Sprintf("%d小时", h), true
		}
	}
	if m := reCNMin.FindStringSubmatch(s); len(m) == 2 {
		min, _ := strconv.ParseInt(m[1], 10, 64)
		if min > 0 && min < 1440 {
			return min * 60, fmt.Sprintf("%d分钟", min), true
		}
	}
	if m := reENHour.FindStringSubmatch(s); len(m) == 2 {
		h, _ := strconv.ParseInt(m[1], 10, 64)
		if h > 0 && h <= 24 {
			return h * 3600, fmt.Sprintf("%dh", h), true
		}
	}
	if m := reENMin.FindStringSubmatch(s); len(m) == 2 {
		min, _ := strconv.ParseInt(m[1], 10, 64)
		if min > 0 && min < 1440 {
			return min * 60, fmt.Sprintf("%dm", min), true
		}
	}
	return 0, "", false
}
