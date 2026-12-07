import { useEffect, useState } from 'react'
import { AlertTriangle, Bell, X } from 'lucide-react'
import { AuthGateCard } from './components/AuthGateCard'
import { DeviceFleetCard } from './components/DeviceFleetCard'
import { DualTrackOverview } from './components/DualTrackOverview'
import { EventLedgerList } from './components/EventLedgerList'
import { IPhoneSyncModal } from './components/IPhoneSyncModal'
import { LedgerHeader } from './components/LedgerHeader'
import { LiveSessionBanner } from './components/LiveSessionBanner'
import { LogicalDayTimeline } from './components/LogicalDayTimeline'
import { MiniComplianceCalendar } from './components/MiniComplianceCalendar'
import { PeriodAnalyticsView } from './components/PeriodAnalyticsView'
import { SettingsModal } from './components/SettingsModal'
import { useLedgerData } from './hooks/useLedgerData'
import { useLiveEventClock } from './hooks/useLiveEventClock'
import { useTheme } from './hooks/useTheme'
import type { AppSettings, DashboardTab } from './types'
import { shiftLogicalDate } from './utils/ledger'

const DEFAULT_SETTINGS: AppSettings = {
  cutoff_hour: 4,
  cutoff_minute: 0,
  idle_timeout_minutes: 15,
}

export default function App() {
  const { theme, toggleTheme } = useTheme()
  const {
    connection,
    snapshot,
    serverOffsetMs,
    selectedDate,
    todayDate,
    dailyReport,
    calendarDays,
    loadingDay,
    errorMessage,
    cutoffNotice,
    selectDate,
    refreshAll,
    applyTokenAndReload,
    dismissCutoffNotice,
  } = useLedgerData()

  const [tab, setTab] = useState<DashboardTab>('daily')
  const [showIPhoneModal, setShowIPhoneModal] = useState(false)
  const [showSettingsModal, setShowSettingsModal] = useState(false)
  const [manualRefreshing, setManualRefreshing] = useState(false)

  const settings = dailyReport?.settings ?? snapshot?.settings ?? DEFAULT_SETTINGS
  const activeEvent = snapshot?.active_event ?? null
  const activeSegment = snapshot?.active_segment ?? null

  const liveClock = useLiveEventClock(activeEvent, activeSegment, serverOffsetMs)
  const isViewingToday = Boolean(selectedDate && todayDate && selectedDate === todayDate)

  // Keyboard shortcuts (← / →) for quick day-by-day ledger flipping when no modal/input is focused
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showIPhoneModal || showSettingsModal) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (!selectedDate) return

      if (e.key === 'ArrowLeft') {
        selectDate(shiftLogicalDate(selectedDate, -1))
      } else if (e.key === 'ArrowRight' && todayDate && selectedDate < todayDate) {
        selectDate(shiftLogicalDate(selectedDate, 1))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedDate, todayDate, selectDate, showIPhoneModal, showSettingsModal])

  async function handleManualRefresh() {
    setManualRefreshing(true)
    try {
      await refreshAll()
    } finally {
      window.setTimeout(() => setManualRefreshing(false), 350)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-base text-ink ot-ledger-backdrop">
      <LedgerHeader
        connection={connection}
        tab={tab}
        selectedDate={selectedDate}
        todayDate={todayDate}
        isDaySettled={dailyReport?.day.is_settled}
        settings={settings}
        syncedNowMs={liveClock.syncedNowMs}
        theme={theme}
        refreshing={manualRefreshing}
        onChangeTab={setTab}
        onSelectDate={(d) => {
          selectDate(d)
          if (tab !== 'daily') setTab('daily')
        }}
        onOpenIPhoneSync={() => setShowIPhoneModal(true)}
        onOpenSettings={() => setShowSettingsModal(true)}
        onRefresh={handleManualRefresh}
        onToggleTheme={toggleTheme}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Strict Cutoff Real-Time Rollover Toast */}
        {cutoffNotice && (
          <div className="ot-slide-down rounded-2xl bg-brand-soft border border-brand-border px-4 py-3 flex items-center justify-between gap-3 text-xs text-brand-text shadow-xs">
            <div className="flex items-center gap-2 font-medium">
              <Bell className="w-4 h-4 shrink-0" />
              <span>{cutoffNotice}</span>
            </div>
            <button
              type="button"
              onClick={dismissCutoffNotice}
              className="hover:opacity-75 p-1"
              aria-label="关闭通知"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Network / Server Error Banner */}
        {errorMessage && connection !== 'unauthorized' && (
          <div className="rounded-2xl bg-danger-soft border border-danger-border px-4 py-3 flex items-center justify-between gap-3 text-xs text-danger-text">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={handleManualRefresh}
              className="ot-btn-secondary px-2.5 py-1 rounded-lg text-[11px]"
            >
              重试
            </button>
          </div>
        )}

        {connection === 'unauthorized' ? (
          <AuthGateCard onSubmitToken={applyTokenAndReload} />
        ) : (
          <>
            {/* Live Cross-Device Coordination Banner (always visible at top) */}
            <LiveSessionBanner
              activeEvent={activeEvent}
              activeSegment={activeSegment}
              activeDeviceID={snapshot?.active_device_id ?? ''}
              devices={snapshot?.devices ?? []}
              liveClock={liveClock}
              settings={settings}
            />

            {tab === 'analytics' ? (
              <PeriodAnalyticsView
                calendarDays={calendarDays}
                selectedDate={selectedDate}
                todayDate={todayDate}
                onJumpToDay={(dayDate) => {
                  selectDate(dayDate)
                  setTab('daily')
                }}
              />
            ) : !dailyReport ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-pulse">
                <div className="lg:col-span-7 h-52 rounded-2xl bg-subtle border border-line" />
                <div className="lg:col-span-5 h-52 rounded-2xl bg-subtle border border-line" />
                <div className="lg:col-span-12 h-32 rounded-2xl bg-subtle border border-line" />
              </div>
            ) : (
              <div
                className={`space-y-5 ot-view-enter transition-opacity duration-150 ${
                  loadingDay ? 'opacity-80' : 'opacity-100'
                }`}
              >
                {/* Dual-Track Hero: Track B (1:1 Study-Game Hedging) & Track A (All-Device Screen Time) */}
                <DualTrackOverview
                  report={dailyReport}
                  isViewingToday={isViewingToday}
                  activeEvent={activeEvent}
                  liveClock={liveClock}
                  onOpenIPhoneSync={() => setShowIPhoneModal(true)}
                />

                {/* 24-Hour Logical Day Chronological Rhythm Strip (04:00 -> next 04:00) */}
                <LogicalDayTimeline
                  day={dailyReport.day}
                  events={dailyReport.events}
                  settings={settings}
                  isViewingToday={isViewingToday}
                  activeSegment={activeSegment}
                  liveClock={liveClock}
                />

                {/* Lower Asymmetric Workspace: 8-col Event Contracts + 4-col Device Matrix & Calendar */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div className="lg:col-span-8">
                    <EventLedgerList
                      events={dailyReport.events}
                      isViewingToday={isViewingToday}
                      activeEvent={activeEvent}
                      activeSegment={activeSegment}
                      liveClock={liveClock}
                    />
                  </div>

                  <aside className="lg:col-span-4 space-y-5">
                    <DeviceFleetCard
                      usages={dailyReport.usages}
                      devices={snapshot?.devices ?? []}
                      syncedNowMs={liveClock.syncedNowMs}
                      onOpenIPhoneSync={() => setShowIPhoneModal(true)}
                    />

                    <MiniComplianceCalendar
                      calendarDays={calendarDays}
                      selectedDate={selectedDate}
                      todayDate={todayDate}
                      onSelectDate={selectDate}
                      onOpenFullAnalytics={() => setTab('analytics')}
                    />
                  </aside>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      <footer className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 border-t border-line/60 text-[11px] text-ink-muted flex flex-wrap items-center justify-between gap-2">
        <span>Orange-Time · 跨设备 1:1 学习-游戏对冲账本与全设备活跃镜像</span>
        <span className="font-mono">
          快捷键：← 前一日 / → 后一日 · 作息分界{' '}
          {String(settings.cutoff_hour).padStart(2, '0')}:
          {String(settings.cutoff_minute).padStart(2, '0')}
        </span>
      </footer>

      <IPhoneSyncModal
        open={showIPhoneModal}
        defaultDate={selectedDate || todayDate}
        onClose={() => setShowIPhoneModal(false)}
        onSynced={(syncedDate) => {
          if (syncedDate && syncedDate !== selectedDate) {
            selectDate(syncedDate)
          }
          void refreshAll()
        }}
      />

      <SettingsModal
        open={showSettingsModal}
        initialSettings={settings}
        onClose={() => setShowSettingsModal(false)}
        onSavedSettings={() => void refreshAll()}
        onUpdateToken={applyTokenAndReload}
      />
    </div>
  )
}
