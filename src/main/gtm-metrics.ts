// GTM Dashboard fetch bridge (gtm-web-022).
//
// Reads BURNISH_API_KEY + BURNISH_API_BASE from `.env` (gitignored), and
// proxies fetches to the Burnish app's `/api/internal/gtm-funnel-metrics`
// JSON endpoint. Lives in the main process so the API key is never exposed
// to the renderer (the public-facing React UI).
//
// Renderer calls `window.api.gtm.fetchMetrics()` via IPC; this module
// handles the HTTPS call, bearer-token auth, error normalization, and
// returns either the parsed metrics or a structured error.
//
// .env is read directly via `parseEnvFile` (same pattern as
// `src/main/config.ts`) because Electron does not auto-populate
// `process.env` from `.env`.

import { readFileSync } from 'fs'
import { join, resolve } from 'path'

const COMMAND_CENTER_ROOT = resolve(__dirname, '../..')

function parseEnvFile(): Record<string, string> {
  const envPath = join(COMMAND_CENTER_ROOT, '.env')
  const values: Record<string, string> = {}
  try {
    const envContent = readFileSync(envPath, 'utf-8')
    for (const line of envContent.split('\n')) {
      const trimmed = line.trim()
      if (trimmed.startsWith('#') || !trimmed) continue
      const match = trimmed.match(/^([A-Z0-9_]+)\s*=\s*(.+)$/)
      if (match) values[match[1]] = match[2].trim()
    }
  } catch {
    // .env not found — keys remain undefined
  }
  return values
}

function readEnv(key: string): string | undefined {
  const fromProcess = process.env[key]?.trim()
  if (fromProcess) return fromProcess
  return parseEnvFile()[key]?.trim()
}

export interface GtmFunnelMetrics {
  funnel: {
    scanStarts: number
    scansComplete: number
    qualified: number
    rates: {
      scanStartToComplete: number
      completeToQualified: number
      overall: number
    }
    windowLabel: string
  }
  spend: {
    amountUsd: number
    source: string // 'awaiting_meta_ads_integration' | 'meta_ads'
  }
  cohort: {
    reserved: number
    total: number
    reservedDollars: number
    refundedDollars: number
    averageReservationAmountDollars: number
  }
  heroVariants: Array<{
    variant: string
    scanStarts: number
    qualified: number
    qualifiedRate: number
  }>
  sources: Array<{
    channel: string
    visits: number
    qualified: number
    qualifiedRate: number
  }>
  gmvBands: Array<{
    band: string
    count: number
    pct: number
  }>
  generatedAt: string
}

export type FetchGtmMetricsResult =
  | { ok: true; metrics: GtmFunnelMetrics }
  | { ok: false; error: string; hint?: string }

const DEFAULT_BASE = 'https://app.useburnish.com'

export async function fetchGtmMetrics(): Promise<FetchGtmMetricsResult> {
  const key = readEnv('BURNISH_API_KEY')
  if (!key) {
    return {
      ok: false,
      error: 'BURNISH_API_KEY is not set',
      hint: 'Add BURNISH_API_KEY to your .env (see .env.example for the format).',
    }
  }
  const base = readEnv('BURNISH_API_BASE') || DEFAULT_BASE

  let response: Response
  try {
    response = await fetch(`${base}/api/internal/gtm-funnel-metrics?cb=${Date.now()}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
    })
  } catch (e) {
    return {
      ok: false,
      error: 'Network error fetching Burnish funnel metrics',
      hint: e instanceof Error ? e.message : String(e),
    }
  }

  if (response.status === 401) {
    return {
      ok: false,
      error: 'Authentication failed (401)',
      hint: 'Your BURNISH_API_KEY does not match the value configured on Railway. Rotate or copy the latest value.',
    }
  }
  if (!response.ok) {
    return {
      ok: false,
      error: `Burnish API returned ${response.status}`,
      hint: await response.text().catch(() => undefined),
    }
  }

  let body: unknown
  try {
    body = await response.json()
  } catch (e) {
    return {
      ok: false,
      error: 'Burnish API returned non-JSON body',
      hint: e instanceof Error ? e.message : String(e),
    }
  }

  return { ok: true, metrics: body as GtmFunnelMetrics }
}
