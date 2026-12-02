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
		{
			name: "Real iOS weekly screenshot with Y-axis 2h/1h ticks and 51m total",
			text: "03:22 =\n＜ 屏幕使用时间\n•ll 5G (\niPhoneCC\n每周\n每天\n屏幕使用时间\n日均\n10分钟\n2小时\n1小时\n-====+====+=====-====;-\n-・--・・・・・・-・・-・平均\n三\n五\n六\n四\n社交\n4分钟\n口\n效率与财务\n39分钟\n总屏幕使用时间\n更新于：今天 03:21\n最常使用\n快捷指令\n创意\n2分钟\n51分钟\n显示类别\n29分钟\n中国建设银行\n8分钟\n♪\n微信\n- 4分钟\n抖音\n2分钟\n豆包\n1分钟\n>",
			wantDate: "2026-12-03",
			wantSec:  51 * 60,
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
