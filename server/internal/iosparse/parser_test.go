package iosparse

import (
	"testing"
	"time"
)

func TestParseScreenTimeText(t *testing.T) {
	loc := time.FixedZone("CST", 8*3600)
	now := time.Date(2026, 12, 3, 9, 0, 0, 0, loc)

	cases := []struct {
		name     string
		text     string
		wantDate string
		wantSec  int64
	}{
		{
			name:     "Chinese today screenshot",
			text:     "屏幕使用时间\n今天, 12月3日\n4小时32分钟\n微信 1小时20分钟\n哔哩哔哩 55分钟",
			wantDate: "2026-12-03",
			wantSec:  4*3600 + 32*60,
		},
		{
			name:     "Chinese yesterday backfill",
			text:     "所有设备\n昨天\n5小时10分\n抖音 2小时",
			wantDate: "2026-12-02",
			wantSec:  5*3600 + 10*60,
		},
		{
			name:     "English screenshot",
			text:     "Screen Time\nToday\n3h 45m\nYouTube 1h 10m",
			wantDate: "2026-12-03",
			wantSec:  3*3600 + 45*60,
		},
		{
			name:     "Minutes only",
			text:     "今天\n48分钟",
			wantDate: "2026-12-03",
			wantSec:  48 * 60,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			res, err := ParseScreenTimeText(tc.text, now, loc, "")
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if res.DayDate != tc.wantDate || res.ActiveSec != tc.wantSec {
				t.Fatalf("got (%s, %d), want (%s, %d)", res.DayDate, res.ActiveSec, tc.wantDate, tc.wantSec)
			}
		})
	}
}
