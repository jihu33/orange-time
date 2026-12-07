package iosparse

import (
	"testing"
	"time"
)

func TestParseScreenTimeText_RealUserScreenshots(t *testing.T) {
	loc := time.FixedZone("CST", 8*3600)
	// Matches the exact capture time on the three screenshots in desktop/assets/ios-screen-time (Dec 7, 15:11)
	now := time.Date(2026, 12, 7, 15, 11, 0, 0, loc)

	cases := []struct {
		name      string
		text      string
		wantDate  string
		wantSec   int64
		wantLabel string
	}{
		{
			name: "today-3-23.PNG (WinRT OCR column-interleaved output with 10h Y-axis tick)",
			text: `15：11
<屏幕使用时间
屏幕使用时间
12月7日今天
0
iPhoneCC
每天
3小时23分钟
创意
2小时37分钟
更新于：今天15：10
最常使用
12时
社交
33分钟
10小时
一平均
：0
60分钟
30分钟
0
18时
效率与财务
3分钟
显示类别
2小时22分钟
0
醒图
一13分钟`,
			wantDate:  "2026-12-07",
			wantSec:   3*3600 + 23*60,
			wantLabel: "3小时23分钟",
		},
		{
			name: "today-3-23.PNG (iOS Shortcuts Live Text OCR output with spaces)",
			text: `15:11
< 屏幕使用时间
iPhoneCC
每周
每天
屏幕使用时间
12月7日 今天
3 小时 23 分钟
10小时
平均
0
日 一 二 三 四 五 六
60分钟
30分钟
0
0时 6时 12时 18时
创意
2小时37分钟
社交
33分钟
效率与财务
3分钟
更新于：今天 15:10
最常使用
显示类别
抖音
2小时22分钟
X
21分钟
醒图
13分钟
WhatsApp`,
			wantDate:  "2026-12-07",
			wantSec:   3*3600 + 23*60,
			wantLabel: "3小时23分钟",
		},
		{
			name: "12-6-8-15.PNG yesterday (WinRT OCR output with 10h Y-axis tick & 更新于今天)",
			text: `15：11
<屏幕使用时间
屏幕使用时间
12月6日昨天
iPhoneCC
8小时15分钟
每天
18时
0
创意
3小时23分钟
更新于：今天15：10
最常使用
lnstagram
哔哩哔哩
12时
社交
2小时13分钟
0
小天
10小时
一平均
：0
60分钟
0
娱乐
47分钟
显示类别
3小时23分钟`,
			wantDate:  "2026-12-06",
			wantSec:   8*3600 + 15*60,
			wantLabel: "8小时15分钟",
		},
		{
			name: "12-6-8-15.PNG yesterday (iOS Shortcuts Live Text OCR with 显示今天 button)",
			text: `15:11
< 屏幕使用时间
iPhoneCC
每周
每天
屏幕使用时间 显示今天
12月6日 昨天
8 小时 15 分钟
10小时
平均
0
日 一 二 三 四 五 六
60分钟
30分钟
0
0时 6时 12时 18时
创意
3小时23分钟
社交
2小时13分钟
娱乐
47分钟
更新于：今天 15:10
最常使用
显示类别
抖音
3小时23分钟
Instagram
1小时5分钟
哔哩哔哩
47分钟`,
			wantDate:  "2026-12-06",
			wantSec:   8*3600 + 15*60,
			wantLabel: "8小时15分钟",
		},
		{
			name: "12-5-6-55.PNG day-before-yesterday (WinRT OCR with 12月5日星期六, 更新于今天 & 10h/5h ticks)",
			text: `15：11
<屏幕使用时间
屏幕使用时间
iPhoneCC
12月5日星期六
6小时55分钟
每天
18时
创意
2小时24分钟
更新于：今天15：10
最常使用
12时
其他
54分钟
0
小天
10小时
一5小时
：0
60分钟
30分钟
0
0
社交
48分钟
显示类别
2小时10分钟
美团
0
美团
微信`,
			wantDate:  "2026-12-05",
			wantSec:   6*3600 + 55*60,
			wantLabel: "6小时55分钟",
		},
		{
			name: "12-5-6-55.PNG day-before-yesterday (iOS Shortcuts Live Text OCR with 显示今天 & 更新于：今天)",
			text: `15:11
< 屏幕使用时间
iPhoneCC
每周
每天
屏幕使用时间
显示今天
12月 5日 星期六
6 小时 55 分钟
10小时
5小时
平均
0
日 一 二 三 四 五 六
60分钟
30分钟
0
0时 6时 12时 18时
创意
2小时24分钟
其他
54分钟
社交
48分钟
更新于：今天 15:10
最常使用
显示类别
抖音
2小时10分钟
美团
52分钟
微信
38分钟`,
			wantDate:  "2026-12-05",
			wantSec:   6*3600 + 55*60,
			wantLabel: "6小时55分钟",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			res, err := ParseScreenTimeText(tc.text, now, loc, "")
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if res.DayDate != tc.wantDate || res.ActiveSec != tc.wantSec {
				t.Fatalf("got (date=%s, sec=%d, label=%s), want (date=%s, sec=%d, label=%s)",
					res.DayDate, res.ActiveSec, res.ParsedLabel, tc.wantDate, tc.wantSec, tc.wantLabel)
			}
		})
	}
}

func TestParseScreenTimeText_EdgeCases(t *testing.T) {
	loc := time.FixedZone("CST", 8*3600)
	now := time.Date(2026, 12, 3, 9, 0, 0, 0, loc)

	cases := []struct {
		name     string
		text     string
		wantDate string
		wantSec  int64
	}{
		{
			name:     "Morning low-usage screenshot (< 30m) with 10h and 60m/30m axis ticks",
			text:     "屏幕使用时间\n12月3日 今天\n18分钟\n10小时\n平均\n0\n60分钟\n30分钟\n0\n微信 12分钟",
			wantDate: "2026-12-03",
			wantSec:  18 * 60,
		},
		{
			name:     "Exact whole-hour total followed by 10h Y-axis tick",
			text:     "屏幕使用时间\n12月3日 今天\n5小时\n10小时\n平均\n0\n抖音 3小时",
			wantDate: "2026-12-03",
			wantSec:  5 * 3600,
		},
		{
			name:     "Chinese yesterday backfill without explicit M月D日",
			text:     "所有设备\n显示今天\n昨天\n5小时10分\n更新于：今天 09:00\n抖音 2小时",
			wantDate: "2026-12-02",
			wantSec:  5*3600 + 10*60,
		},
		{
			name:     "English earlier day screenshot with Show Today and Updated Today",
			text:     "Screen Time\nShow Today\nTuesday, Dec 1\n4h 12m\n10h\navg\n0\n60m\n30m\n0\nUpdated Today at 9:00 AM\nYouTube 1h 10m",
			wantDate: "2026-12-01",
			wantSec:  4*3600 + 12*60,
		},
		{
			name:     "Real iOS weekly screenshot with Y-axis 2h/1h ticks and 51m total",
			text:     "03:22 =\n＜ 屏幕使用时间\n•ll 5G (\niPhoneCC\n每周\n每天\n屏幕使用时间\n日均\n10分钟\n2小时\n1小时\n-====+====+=====-====;-\n-・--・・・・・・-・・-・平均\n三\n五\n六\n四\n社交\n4分钟\n口\n效率与财务\n39分钟\n总屏幕使用时间\n更新于：今天 03:21\n最常使用\n快捷指令\n创意\n2分钟\n51分钟\n显示类别\n29分钟\n中国建设银行\n8分钟\n♪\n微信\n- 4分钟\n抖音\n2分钟\n豆包\n1分钟\n>",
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
