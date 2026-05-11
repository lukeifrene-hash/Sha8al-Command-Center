// GTM Dashboard view (gtm-web-022).
//
// Renders the Phase 1 funnel pulse, cohort fill, hero variant performance,
// source × qualification rates, and GMV-band mix. Data comes from the
// Burnish app's /api/internal/gtm-funnel-metrics endpoint via the
// main-process bridge (window.api.gtm.fetchMetrics) — see
// src/main/gtm-metrics.ts. No API keys, no URLs, no secrets live in this
// file or the renderer bundle.

import { useEffect, useState } from 'react'
import type { FetchGtmMetricsResult, GtmFunnelMetrics } from '../../main/gtm-metrics'

const VARIANT_SAMPLE_THRESHOLD = 30
const SOURCE_SAMPLE_THRESHOLD = 25
const COHORT_TARGET_BAND = '50k_250k'

const CHANNEL_LABELS: Record<string, string> = {
  paid_search: 'Paid search',
  paid_social: 'Paid social',
  paid_other: 'Paid other',
  organic_search: 'Organic search',
  social: 'Social',
  referral: 'Referral',
  email: 'Email',
  direct: 'Direct',
  other: 'Other',
}

const GMV_LABELS: Record<string, string> = {
  lt_10k: 'Under $10k/mo',
  '10k_50k': '$10k – $50k/mo',
  '50k_250k': '$50k – $250k/mo',
  '250k_1m': '$250k – $1M/mo',
  '1m_plus': '$1M+/mo',
}

function formatPct(n: number): string {
  if (!Number.isFinite(n)) return '—'
  return `${(n * 100).toFixed(1)}%`
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(n))
}

function formatUsd(n: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(n)
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; metrics: GtmFunnelMetrics; fetchedAt: number }
  | { kind: 'error'; error: string; hint?: string }

export function GtmDashboardView() {
  const [state, setState] = useState<LoadState>({ kind: 'loading' })

  const load = async () => {
    setState({ kind: 'loading' })
    const result: FetchGtmMetricsResult = await window.api.gtm.fetchMetrics()
    if (result.ok) {
      setState({ kind: 'ready', metrics: result.metrics, fetchedAt: Date.now() })
    } else {
      setState({ kind: 'error', error: result.error, hint: result.hint })
    }
  }

  useEffect(() => {
    void load()
  }, [])

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="flex-shrink-0 flex items-center justify-between px-6 py-4 border-b border-border/40">
        <div>
          <h1 className="text-base font-semibold text-white">GTM Dashboard</h1>
          <p className="text-xs text-muted mt-0.5">
            Phase 1 funnel pulse · cohort fill · hero variants · source × qualification · GMV mix
          </p>
        </div>
        <button
          onClick={() => void load()}
          disabled={state.kind === 'loading'}
          className="px-3 py-1.5 text-[11px] font-mono tracking-wider uppercase rounded-md
                     bg-accent/15 text-accent-light hover:bg-accent/25 transition
                     disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {state.kind === 'loading' ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
        {state.kind === 'loading' && <LoadingState />}
        {state.kind === 'error' && <ErrorState error={state.error} hint={state.hint} />}
        {state.kind === 'ready' && (
          <ReadyState metrics={state.metrics} fetchedAt={state.fetchedAt} />
        )}
      </div>
    </div>
  )
}

function LoadingState() {
  return (
    <div className="flex items-center justify-center h-full">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="mt-4 text-sm text-muted font-mono">Fetching funnel metrics…</p>
      </div>
    </div>
  )
}

function ErrorState({ error, hint }: { error: string; hint?: string }) {
  return (
    <div className="max-w-2xl mx-auto mt-8 p-5 rounded-lg border border-behind/30 bg-behind/5">
      <h2 className="text-sm font-semibold text-behind-light">Couldn't load metrics</h2>
      <p className="mt-2 text-sm text-white/80">{error}</p>
      {hint && (
        <p className="mt-2 text-xs text-muted font-mono whitespace-pre-wrap">{hint}</p>
      )}
    </div>
  )
}

function ReadyState({ metrics, fetchedAt }: { metrics: GtmFunnelMetrics; fetchedAt: number }) {
  const { funnel, spend, cohort, heroVariants, sources, gmvBands } = metrics

  const cohortPct = cohort.total > 0 ? cohort.reserved / cohort.total : 0

  const heroLeader = [...heroVariants]
    .filter((v) => v.scanStarts >= VARIANT_SAMPLE_THRESHOLD)
    .sort((a, b) => b.qualifiedRate - a.qualifiedRate)[0]

  const orderedSources = [...sources].sort((a, b) => {
    if (a.channel === 'other' && b.channel !== 'other') return 1
    if (b.channel === 'other' && a.channel !== 'other') return -1
    return b.visits - a.visits
  })
  const sourceLeader = [...orderedSources]
    .filter((s) => s.visits >= SOURCE_SAMPLE_THRESHOLD)
    .sort((a, b) => b.qualifiedRate - a.qualifiedRate)[0]

  const maxGmvPct = gmvBands.reduce((m, b) => (b.pct > m ? b.pct : m), 0)

  return (
    <>
      {/* 1. Funnel pulse */}
      <Section
        title={`Funnel pulse · ${funnel.windowLabel}`}
        aside={`end-to-end ${formatPct(funnel.rates.overall)}`}
      >
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            {
              label: 'Spend',
              value: formatUsd(spend.amountUsd),
              hint:
                spend.source === 'awaiting_meta_ads_integration'
                  ? 'Meta ads · awaiting integration'
                  : 'Meta ads',
            },
            { label: 'Scan starts', value: formatNumber(funnel.scanStarts), hint: 'all time' },
            { label: 'Scans complete', value: formatNumber(funnel.scansComplete), hint: formatPct(funnel.rates.scanStartToComplete) },
            { label: 'Qualified', value: formatNumber(funnel.qualified), hint: formatPct(funnel.rates.completeToQualified) },
          ].map((step) => (
            <div key={step.label} className="p-3 rounded-md bg-surface/40 border border-border/30">
              <div className="text-[10px] font-mono uppercase tracking-wider text-muted">{step.label}</div>
              <div className="text-2xl font-semibold text-white mt-1 tabular-nums">{step.value}</div>
              <div className="text-[11px] font-mono text-muted/70 mt-1">{step.hint}</div>
            </div>
          ))}
        </div>
      </Section>

      {/* 2. Founding cohort */}
      <Section title="Founding cohort">
        <div className="flex items-start justify-between gap-6 mb-3">
          <div>
            <div className="text-2xl font-semibold text-white tabular-nums">
              {cohort.reserved}
              <span className="text-muted text-base font-normal"> / {cohort.total}</span>
            </div>
            <div className="text-[11px] font-mono text-muted mt-1">
              reservations · {formatPct(cohortPct)} full
            </div>
          </div>
          <div className="text-right">
            <div className="text-lg font-semibold text-accent-light tabular-nums">
              {formatUsd(cohort.reservedDollars)}
            </div>
            <div className="text-[11px] font-mono text-muted mt-1">
              captured{cohort.refundedDollars > 0 ? ` · ${formatUsd(cohort.refundedDollars)} refunded` : ''}
            </div>
          </div>
        </div>
        <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-accent to-accent-light transition-all"
            style={{ width: `${Math.min(100, cohortPct * 100)}%` }}
          />
        </div>
        {cohort.averageReservationAmountDollars > 0 && (
          <div className="text-[11px] font-mono text-muted mt-2">
            avg reservation: {formatUsd(cohort.averageReservationAmountDollars)}
          </div>
        )}
      </Section>

      {/* 3. Hero variant performance */}
      <Section
        title="Hero variant performance"
        aside={`★ leader at n ≥ ${VARIANT_SAMPLE_THRESHOLD}`}
      >
        {heroVariants.length === 0 ? (
          <p className="text-sm text-muted">
            No variant-tagged leads yet. Hero variant tags land on GtmLead rows when a visitor submits
            the homepage scan form.
          </p>
        ) : (
          <DataTable
            headers={['Variant', 'Scan starts', 'Qualified', 'Rate']}
            rows={heroVariants.map((v) => {
              const isLeader = heroLeader && heroLeader.variant === v.variant
              return [
                <span className="font-mono font-semibold tracking-wider">
                  {v.variant.toUpperCase()}{isLeader && <span className="text-bronze ml-1">★</span>}
                </span>,
                formatNumber(v.scanStarts),
                formatNumber(v.qualified),
                formatPct(v.qualifiedRate),
              ]
            })}
          />
        )}
      </Section>

      {/* 4. Source × qualification rate */}
      <Section
        title="Source × qualification rate"
        aside={`★ best-converting at n ≥ ${SOURCE_SAMPLE_THRESHOLD}`}
      >
        <DataTable
          headers={['Channel', 'Visits', 'Qualified', 'Rate']}
          rows={orderedSources.map((s) => {
            const isLeader = sourceLeader && sourceLeader.channel === s.channel
            const label = CHANNEL_LABELS[s.channel] ?? s.channel
            return [
              <span>{label}{isLeader && <span className="text-bronze ml-1">★</span>}</span>,
              formatNumber(s.visits),
              formatNumber(s.qualified),
              formatPct(s.qualifiedRate),
            ]
          })}
        />
      </Section>

      {/* 5. GMV band mix */}
      <Section title="GMV band mix" aside="★ cohort target ($50k–$250k DTC)">
        {gmvBands.length === 0 ? (
          <p className="text-sm text-muted">No qualified leads yet.</p>
        ) : (
          <div className="space-y-2">
            {gmvBands.map((b) => {
              const isTarget = b.band === COHORT_TARGET_BAND
              const widthPct = maxGmvPct > 0 ? (b.pct / maxGmvPct) * 100 : 0
              return (
                <div key={b.band} className="grid grid-cols-[12rem_1fr_auto] gap-3 items-center text-sm">
                  <span className="font-mono">
                    {GMV_LABELS[b.band] ?? b.band}{isTarget && <span className="text-bronze ml-1">★</span>}
                  </span>
                  <div className="h-2 bg-white/5 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${isTarget ? 'bg-bronze/70' : 'bg-accent/70'} transition-all`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="font-mono text-[11px] text-muted tabular-nums text-right">
                    {formatNumber(b.count)} · {formatPct(b.pct)}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </Section>

      <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-muted/60 pt-2">
        <span>generated {new Date(metrics.generatedAt).toLocaleString()}</span>
        <span>fetched {new Date(fetchedAt).toLocaleTimeString()}</span>
      </div>
    </>
  )
}

// ─── helpers ────────────────────────────────────────────────────────────────

function Section({
  title,
  aside,
  children,
}: {
  title: string
  aside?: string
  children: React.ReactNode
}) {
  return (
    <section>
      <header className="flex items-baseline justify-between mb-2">
        <h2 className="text-sm font-semibold text-white">{title}</h2>
        {aside && (
          <span className="text-[11px] font-mono text-muted/70 tracking-wider">{aside}</span>
        )}
      </header>
      <div className="p-4 rounded-lg bg-surface/30 border border-border/40">{children}</div>
    </section>
  )
}

function DataTable({
  headers,
  rows,
}: {
  headers: string[]
  rows: React.ReactNode[][]
}) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-border/30">
          {headers.map((h, i) => (
            <th
              key={h}
              className={`pb-2 text-[10px] font-mono uppercase tracking-wider text-muted/70 font-medium ${i === 0 ? 'text-left' : 'text-right'}`}
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, ri) => (
          <tr key={ri} className="border-b border-border/15 last:border-b-0">
            {row.map((cell, ci) => (
              <td
                key={ci}
                className={`py-2 tabular-nums ${ci === 0 ? 'text-left text-white' : 'text-right text-white/80'}`}
              >
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
