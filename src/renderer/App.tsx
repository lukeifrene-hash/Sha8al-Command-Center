import { useEffect } from 'react'
import { useStore, initStore } from './store'
import { SideNav } from './components/SideNav'
import { StatusBar } from './components/StatusBar'
import { ProjectSwitcher } from './components/ProjectSwitcher'
import { SwimLaneView } from './views/SwimLaneView'
import { TaskBoard } from './views/TaskBoard'
import { AgentHubPlaceholder } from './views/AgentHubPlaceholder'
import { CalendarView } from './views/CalendarView'
import { QAView } from './views/QAView'
import { OnboardingView } from './views/OnboardingView'
import { PhaseBoardView } from './views/PhaseBoardView'
import { DecisionsView } from './views/DecisionsView'
import { PipelineView } from './views/PipelineView'
import { CohortView } from './views/CohortView'
import { MetricsView } from './views/MetricsView'
import { GtmDashboardView } from './views/GtmDashboardView'

export default function App() {
  const { loading, activeTab, tracker, theme, activeProjectId } = useStore()

  useEffect(() => {
    initStore().catch(err => console.error('Failed to initialize store:', err))
  }, [])

  // Apply theme to root element
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  if (loading) {
    return (
      <div className="h-screen bg-dark flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="mt-4 text-sm text-muted font-mono">Loading tracker...</p>
        </div>
      </div>
    )
  }

  if (!tracker) {
    return <OnboardingView />
  }

  const isGtm = activeProjectId === 'luqdex-gtm'

  return (
    <div className="h-screen bg-dark flex flex-col">
      {/* Draggable title bar — thin chrome row holding the project switcher
          (left) and live status (right). Tabs moved to the left sidebar so the
          top bar exists primarily as a window-drag handle on macOS. The bar is
          intentionally taller than the button row so there's always ≥10px of
          drag region above and below the controls. */}
      <div
        className="h-14 flex-shrink-0 flex items-center"
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      >
        <div
          className="flex items-center gap-3 w-full px-4"
          style={{ paddingLeft: '80px', WebkitAppRegion: 'drag' } as React.CSSProperties}
        >
          <ProjectSwitcher />
          <div
            className="flex-1 h-full"
            style={{ WebkitAppRegion: 'drag', minWidth: '60px' } as React.CSSProperties}
          />
          <StatusBar />
        </div>
      </div>

      {/* Body — left sidebar nav + main view area. The sidebar swaps tab sets
          based on the active project (engineering vs GTM); Calendar is shared
          across both projects. */}
      <div className="flex-1 flex overflow-hidden">
        <SideNav />

        <main className="flex-1 overflow-hidden">
          {!isGtm && (
            <>
              {activeTab === 'swim-lane' && <SwimLaneView />}
              {activeTab === 'task-board' && <TaskBoard />}
              {activeTab === 'agent-hub' && <AgentHubPlaceholder />}
              {activeTab === 'qa' && <QAView />}
            </>
          )}
          {isGtm && (
            <>
              {activeTab === 'phase-board' && <PhaseBoardView />}
              {activeTab === 'decisions' && <DecisionsView />}
              {activeTab === 'pipeline' && <PipelineView />}
              {activeTab === 'cohort' && <CohortView />}
              {activeTab === 'metrics' && <MetricsView />}
              {activeTab === 'gtm-dashboard' && <GtmDashboardView />}
            </>
          )}
          {/* Calendar is shared across both projects */}
          {activeTab === 'calendar' && <CalendarView />}
        </main>
      </div>
    </div>
  )
}
