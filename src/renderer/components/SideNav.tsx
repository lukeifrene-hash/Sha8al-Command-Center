import { useMemo } from 'react'
import { useStore } from '../store'
import type { TabId } from '../store'

type TabDef = { id: TabId; icon: string; label: string }

const ENGINEERING_TABS: TabDef[] = [
  { id: 'swim-lane', icon: '⬡', label: 'Swim Lane' },
  { id: 'task-board', icon: '⊞', label: 'Task Board' },
  { id: 'qa', icon: '◎', label: 'QA' },
  { id: 'agent-hub', icon: '⚡', label: 'Agent Hub' },
  { id: 'calendar', icon: '▦', label: 'Calendar' },
]

const GTM_TABS: TabDef[] = [
  { id: 'phase-board', icon: '◈', label: 'Phase Board' },
  { id: 'decisions', icon: '⊙', label: 'Decisions' },
  { id: 'pipeline', icon: '⇶', label: 'Pipeline' },
  { id: 'cohort', icon: '◐', label: 'Cohort' },
  { id: 'metrics', icon: '∿', label: 'Metrics' },
  { id: 'gtm-dashboard', icon: '◇', label: 'Dashboard' },
  { id: 'calendar', icon: '▦', label: 'Calendar' },
]

export function SideNav() {
  const { activeTab, setActiveTab } = useStore()
  const tracker = useStore((s) => s.tracker)
  const activeProjectId = useStore((s) => s.activeProjectId)

  const isGtm = activeProjectId === 'luqdex-gtm'
  const tabs = isGtm ? GTM_TABS : ENGINEERING_TABS
  const sectionLabel = isGtm ? 'GTM' : 'ENGINEERING'

  const hasRecentActivity = useMemo(() => {
    const thirtyMinAgo = Date.now() - 30 * 60 * 1000
    return (tracker?.agent_log ?? []).some(
      (entry) => new Date(entry.timestamp).getTime() > thirtyMinAgo
    )
  }, [tracker?.agent_log])

  const hasQAFailure = useMemo(() => {
    const qaFail = (tracker?.qa?.groups ?? []).some((g: any) =>
      g.use_cases.some((uc: any) => uc.agent_status === 'fail' || uc.operator_status === 'fail')
    )
    const fixPending = (tracker?.review_sessions ?? []).some((s: any) =>
      (s.fixes ?? []).some((f: any) => !f.task_id)
    )
    return qaFail || fixPending
  }, [tracker?.qa, tracker?.review_sessions])

  return (
    <nav
      className="w-[208px] flex-shrink-0 h-full bg-surface/30 border-r border-border/50 flex flex-col"
      aria-label="Primary navigation"
    >
      <div className="px-4 pt-4 pb-2">
        <div className="text-[9px] font-bold tracking-[0.22em] text-muted/70">
          {sectionLabel}
        </div>
      </div>

      <ul className="flex-1 px-2 space-y-0.5 overflow-y-auto">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id
          const showActivityDot = tab.id === 'agent-hub' && hasRecentActivity
          const showFailureDot = tab.id === 'qa' && hasQAFailure
          return (
            <li key={tab.id}>
              <button
                onClick={() => setActiveTab(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`
                  relative group w-full flex items-center gap-3 px-3 py-2 rounded-md
                  text-[13px] font-medium transition-all duration-150
                  ${isActive
                    ? 'bg-accent/15 text-accent-light'
                    : 'text-muted hover:text-white hover:bg-white/5'
                  }
                `}
              >
                {/* Active indicator: 2px accent bar on the left edge of the row */}
                {isActive && (
                  <span
                    aria-hidden
                    className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r bg-accent"
                  />
                )}
                <span className="text-base flex-shrink-0 w-5 text-center">{tab.icon}</span>
                <span className="flex-1 text-left">{tab.label}</span>
                {showActivityDot && (
                  <span
                    aria-label="Recent activity"
                    className="w-1.5 h-1.5 rounded-full bg-accent flex-shrink-0"
                  />
                )}
                {showFailureDot && (
                  <span
                    aria-label="QA failure"
                    className="w-1.5 h-1.5 rounded-full bg-behind flex-shrink-0"
                  />
                )}
              </button>
            </li>
          )
        })}
      </ul>

      <div className="px-4 py-3 border-t border-border/40">
        <div className="text-[9px] font-mono text-muted/50 tracking-wider">
          {tabs.length} tab{tabs.length === 1 ? '' : 's'}
        </div>
      </div>
    </nav>
  )
}
