import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import './styles.css'
import {
  Activity, BadgeIndianRupee, Boxes, Building2,
  Check, CircleDot, Clock3, Database, Download,
  Eye, GitBranch, Layers3, MapPin, Menu, Moon, Network, PackageSearch, Search, ShieldCheck, Sun,
  Sparkles, Target, Users, X, Zap,
} from 'lucide-react'
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  Background, BaseEdge, Controls, getBezierPath, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider,
  useReactFlow, useViewport, type Edge, type EdgeProps, type Node, type NodeChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
type Section = 'Overview' | 'Field account brief' | 'Customer intelligence' | 'Knowledge graph' | 'Territory intelligence' | 'Lead discovery' | 'Next-need prediction' | 'Data & resolution'
type Theme = 'light' | 'dark'
type Company = {
  id: number; name: string; industry: string; city: string; district: string; pincode: string
  annual_revenue: number; is_prospect: boolean; gstin: string | null; email: string | null
  phone: string | null; address: string; source: string; identity_group: string; dataset_label?: string
}
type ApiResult<T> = { data: T | null; loading: boolean; error: string | null; reload: () => void }
type DashboardData = {
  metrics: Record<string, number>
  segments: { name: string; value: number }[]
  revenue_trend: { month: string; revenue: number }[]
  recent_activity: { id: number; company: string; city: string; event: string; detail: string; date: string; source_record_id: string }[]
  synthetic_data: boolean
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers,
  })
  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const body = await response.json()
      message = body.detail || message
    } catch { /* Response may not include JSON. */ }
    throw new Error(message)
  }
  return response.json() as Promise<T>
}

function useApi<T>(path: string): ApiResult<T> {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    setError(null)
    setData(null)
    if (!path) {
      setData(null)
      setLoading(false)
      return () => { active = false }
    }
    setLoading(true)
    request<T>(path).then(value => {
      if (active) setData(value)
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : 'Unexpected API error')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [path, version])
  return { data, loading, error, reload: () => setVersion(value => value + 1) }
}

function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debouncedValue, setDebouncedValue] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedValue(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debouncedValue
}

const currentDate = () => new Date().toLocaleDateString('en-IN', {
  weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
})

const navigation: { name: Section; icon: typeof Activity; section?: string }[] = [
  { name: 'Overview', icon: Layers3, section: 'Workspace' },
  { name: 'Field account brief', icon: Target },
  { name: 'Customer intelligence', icon: Building2 },
  { name: 'Knowledge graph', icon: Network },
  { name: 'Territory intelligence', icon: MapPin, section: 'Growth' },
  { name: 'Lead discovery', icon: Target },
  { name: 'Next-need prediction', icon: Sparkles },
  { name: 'Data & resolution', icon: GitBranch, section: 'Data quality' },
]

function navigateTo(section: Section) {
  window.dispatchEvent(new CustomEvent('synapse-nav', { detail: section }))
}

function WorkspaceApp() {
  const requestedModule = new URLSearchParams(window.location.search).get('module')
  const initialModule = navigation.find(item => item.name.toLowerCase() === requestedModule?.toLowerCase())?.name ?? 'Overview'
  const [active, setActive] = useState<Section>(initialModule)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [theme, setTheme] = useState<Theme>(() => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
  const reduceMotion = useReducedMotion()
  const toggleTheme = () => {
    const nextTheme: Theme = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = nextTheme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', nextTheme === 'dark' ? '#111417' : '#f4f5f3')
    setTheme(nextTheme)
    try {
      localStorage.setItem('synapse-theme', nextTheme)
    } catch (error) {
      console.error('Unable to save the SYNAPSE theme preference.', error)
    }
  }
  useEffect(() => {
    const handleNavigation = (event: Event) => setActive((event as CustomEvent<Section>).detail)
    window.addEventListener('synapse-nav', handleNavigation)
    return () => window.removeEventListener('synapse-nav', handleNavigation)
  }, [])
  useEffect(() => {
    const handlePreviewSelection = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin || event.source !== window.parent) return
      if (typeof event.data !== 'object' || event.data === null) return
      const message = event.data as { type?: unknown; module?: unknown }
      if (message.type !== 'synapse:select-module' || typeof message.module !== 'string') return
      const nextModule = navigation.find(item => item.name === message.module)?.name
      if (nextModule) setActive(nextModule)
    }

    window.addEventListener('message', handlePreviewSelection)
    return () => window.removeEventListener('message', handlePreviewSelection)
  }, [])
  useEffect(() => {
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'synapse:module-active', module: active }, window.location.origin)
    }
  }, [active])
  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><Network size={20} strokeWidth={2.2} /></div>
          <span>SYNAPSE</span><span className="brand-beta">Preview</span>
          <button className="mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <div className="workspace-switch"><div className="workspace-avatar">S</div><div><b>SYNAPSE Demo</b><small>Local synthetic workspace</small></div></div>
        <nav className="navigation">
          {navigation.map((item, index) => <div key={item.name}>
            {item.section && <div className="nav-section">{item.section}</div>}
            <button type="button" className={`nav-item ${active === item.name ? 'active' : ''}`} onClick={() => { setActive(item.name); setSidebarOpen(false) }}>
              <item.icon size={17} strokeWidth={1.8} /><span>{item.name}</span>
              {active === item.name && <span className="nav-active-mark" />}
            </button>
          </div>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="data-status"><span className="status-live" /><span>Synthetic demo dataset</span><span className="info-dot">i</span></div>
          <div className="profile"><div className="profile-avatar">D</div><div><b>Demo operator</b><small>Local demo · no authentication</small></div></div>
        </div>
      </aside>
      {sidebarOpen && <button type="button" className="mobile-scrim" onClick={() => setSidebarOpen(false)} aria-label="Close navigation" />}
      <main className="main-area">
        <header className="topbar">
          <button type="button" className="mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Open menu"><Menu size={19} /></button>
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><b>{active}</b></div>
          <div className="topbar-right">
            <button type="button" className="theme-toggle" onClick={toggleTheme} title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <span className="topbar-date">{currentDate()}</span>
            <span className="synthetic-topbar-label">Demo dataset · synthetic</span>
          </div>
        </header>
        <div className="page-content">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={active}
              className="module-page"
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: reduceMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
              {active === 'Overview' && <Dashboard />}
              {active === 'Field account brief' && <FieldBrief />}
              {active === 'Customer intelligence' && <Customers />}
              {active === 'Knowledge graph' && <KnowledgeGraph />}
              {active === 'Territory intelligence' && <Territories />}
              {active === 'Lead discovery' && <LeadDiscovery />}
              {active === 'Next-need prediction' && <NextNeed />}
              {active === 'Data & resolution' && <Resolution />}
            </motion.div>
          </AnimatePresence>
          <footer className="page-footer"><span>SYNAPSE intelligence · private preview</span><span>All records shown are synthetic demo data</span></footer>
        </div>
      </main>
    </div>
  )
}

function PageTitle({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <div className="page-title-row"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>
}

function LoadState({ loading, error, children }: { loading: boolean; error: string | null; children: ReactNode }) {
  if (loading) return <div className="panel-state"><span className="spinner" />Connecting to SYNAPSE data services…</div>
  if (error) return <div className="error-state"><Database size={20} /><div><b>Couldn’t load live data</b><p>{error}</p><small>Check the API error above and backend logs; seed only if the database schema or demo data is missing.</small></div></div>
  return <>{children}</>
}

const money = (value: number) => `₹${(value / 1_000_000).toFixed(1)}M`
const comma = (value: number) => new Intl.NumberFormat('en-IN').format(value)

function Dashboard() {
  const { data, loading, error } = useApi<DashboardData>('/api/dashboard')
  const scenario = useApi<any>('/api/demo/scenario')
  const reduceMotion = useReducedMotion()
  const metrics = data?.metrics
  const revenuePeriod = data?.revenue_trend.length
    ? `${data.revenue_trend[0].month} – ${data.revenue_trend[data.revenue_trend.length - 1].month}`
    : 'No order months'
  const industryAccountCount = data?.segments.reduce((sum, item) => sum + item.value, 0) || 0
  const rankedSegments = [...(data?.segments || [])].sort((left, right) => right.value - left.value)
  const cards = [
    { label: 'Company records', value: metrics?.companies, note: 'Synthetic imported records', target: 'Customer intelligence' as Section },
    { label: 'Resolved identities', value: metrics?.resolved_identities, note: 'Distinct identity groups', target: 'Customer intelligence' as Section },
    { label: 'Potential duplicates', value: metrics?.potential_duplicates, note: 'Awaiting analyst review', target: 'Data & resolution' as Section },
    { label: 'Leads discovered', value: metrics?.leads_discovered, note: 'Synthetic prospect records', target: 'Lead discovery' as Section },
  ]
  return <>
    <PageTitle eyebrow={currentDate()} title="Business overview" description="A unified view of your customer universe, identity health, and growth signals."
      action={<a className="button secondary" href={`${API_URL}/api/dashboard/export`}><Download size={15} /> Export JSON</a>} />
    <LoadState loading={loading} error={error}>
      {data && <>
        <div className="metric-grid">{cards.map((card, index) => <motion.button
          type="button"
          className="metric-card"
          key={card.label}
          aria-label={`Open ${card.target}: ${card.label}`}
          onClick={() => navigateTo(card.target)}
          initial={reduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.28, delay: reduceMotion ? 0 : index * 0.045, ease: [0.22, 1, 0.36, 1] }}
          whileHover={reduceMotion ? undefined : { y: -2 }}
        >
          <div className="metric-top"><span>{card.label}</span></div>
          <div className="metric-value">{card.value?.toLocaleString('en-IN') ?? '—'}</div>
          <div className="metric-bottom"><span>{card.note}</span></div>
        </motion.button>)}</div>
        <section className="panel demo-journey">
          <div className="demo-journey-copy">
            <div className="demo-journey-heading">
              <span className="demo-dataset-badge"><Database size={12} /> Demo dataset</span>
              <h2>{scenario.data?.scenario || 'From fragmented data to sales action'}</h2>
            </div>
            <p>{scenario.loading ? 'Loading the seeded scenario…' : scenario.error || 'Fragmented records become a resolved business identity, connected customer intelligence and evidence-backed sales insight.'}</p>
            {scenario.data && <div className="demo-journey-metadata">
              <div className="demo-journey-metadata-item">
                <strong>{String(scenario.data.fragment_records.length).padStart(2, '0')} records</strong>
                <span>Fragmented records</span>
              </div>
              <div className="demo-journey-metadata-item">
                <strong>Similar but separate</strong>
                <span>{scenario.data.similar_but_distinct_company.name}</span>
              </div>
              <div className="demo-journey-metadata-item">
                <strong>Prospect</strong>
                <span>{scenario.data.prospect.name}</span>
              </div>
            </div>}
          </div>
          <div className="demo-journey-steps">
            <button type="button" onClick={() => navigateTo('Customer intelligence')}><b>01</b><span>Fragmented data</span></button>
            <button type="button" onClick={() => navigateTo('Data & resolution')}><b>02</b><span>Identity resolution</span></button>
            <button type="button" onClick={() => navigateTo('Knowledge graph')}><b>03</b><span>Unified intelligence</span></button>
            <button type="button" onClick={() => navigateTo('Lead discovery')}><b>04</b><span>Discovery & ranking</span></button>
            <button type="button" onClick={() => navigateTo('Next-need prediction')}><b>05</b><span>Sales insight</span></button>
          </div>
        </section>
        <div className="overview-grid">
          <section className="panel revenue-panel">
            <div className="panel-heading"><div><div className="eyebrow">Commercial signal</div><h2>Customer order value</h2></div><span className="chart-period">{revenuePeriod}</span></div>
            <div className="chart-legend"><span><i className="legend-dot blue-dot" /> Synthetic order value</span><span className="chart-annotation">Synthetic order ledger</span></div>
            <div className="revenue-chart">{data.revenue_trend.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={data.revenue_trend} margin={{ top: 12, right: 6, left: -15, bottom: 0 }}>
              <defs><linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--tangerine)" stopOpacity={0.30} /><stop offset="94%" stopColor="var(--tangerine)" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
              <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: 'var(--chart-axis)', fontSize: 12 }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--chart-axis)', fontSize: 12 }} tickFormatter={value => `₹${(value / 1_000_000).toFixed(0)}M`} />
              <Tooltip contentStyle={{ background: 'var(--chart-tooltip-bg)', border: '1px solid var(--chart-tooltip-border)', borderRadius: 8, color: 'var(--chart-tooltip-text)' }} labelStyle={{ color: 'var(--chart-tooltip-text)', fontWeight: 700 }} formatter={(value: number) => [`₹${comma(value)}`, 'Monthly order value']} />
              <Area type="monotone" dataKey="revenue" stroke="var(--tangerine)" strokeWidth={2.5} fill="url(#revenueFill)" activeDot={{ r: 5, fill: 'var(--tangerine)', stroke: 'var(--surface-card)', strokeWidth: 2 }} />
            </AreaChart></ResponsiveContainer> : <div className="chart-empty-state">No order-value records are available for this period.</div>}</div>
          </section>
          <section className="panel segments-panel">
            <div className="panel-heading"><div><div className="eyebrow">Customer universe</div><h2>Industry mix</h2></div><span className="small-tag">{data.segments.length} industries</span></div>
            {rankedSegments.length ? <div className="segment-ranking" aria-label="Industries ranked by company records">
              {rankedSegments.map((segment, index) => <div className="segment-rank-row" key={segment.name}>
                <span className="segment-rank">{String(index + 1).padStart(2, '0')}</span>
                <div className="segment-rank-content"><div><b>{segment.name}</b><span>{segment.value.toLocaleString('en-IN')} records</span></div><span className="segment-rank-track"><i style={{ width: `${industryAccountCount ? segment.value / rankedSegments[0].value * 100 : 0}%` }} /></span></div>
              </div>)}
            </div> : <div className="chart-empty-state">No industry distribution is available.</div>}
          </section>
        </div>
        <section className="panel activity-panel">
          <div className="panel-heading"><div><div className="eyebrow">Signals across your universe</div><h2>Recent activity</h2></div><span className="small-tag">{data.recent_activity.length} latest events</span></div>
          {data.recent_activity.length ? <div className="activity-list">{data.recent_activity.map((item, index) => {
            const ActivityIcon = [Eye, PackageSearch, Sparkles, Activity][index % 4]
            return <div className="activity-row" key={item.id}>
              <div className={`activity-glyph glyph-${index % 4}`}><ActivityIcon size={15} /></div>
              <div className="activity-company"><b>{item.company}</b><span>{item.detail}</span><small>{item.source_record_id}</small></div>
              <div className="activity-type">{item.event}</div><div className="activity-city"><MapPin size={13} />{item.city}</div>
              <div className="activity-time"><Clock3 size={13} />{new Date(item.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</div>
            </div>
          })}</div> : <div className="chart-empty-state">No recent customer activity is available.</div>}
        </section>
      </>}
    </LoadState>
  </>
}

function Customers() {
  const [search, setSearch] = useState('Apex Robotics')
  const [city, setCity] = useState('')
  const [industry, setIndustry] = useState('')
  const [offset, setOffset] = useState(0)
  const debouncedSearch = useDebouncedValue(search)
  const scenario = useApi<any>('/api/demo/scenario')
  const params = new URLSearchParams({
    q: debouncedSearch, city, industry, limit: '30', offset: String(offset),
  })
  const results = useApi<{ items: Company[]; count: number; total: number; limit: number; offset: number }>(`/api/companies?${params}`)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  useEffect(() => {
    if (!selectedId && scenario.data?.customer?.id) setSelectedId(scenario.data.customer.id)
  }, [selectedId, scenario.data])
  const detail = useApi<any>(selectedId ? `/api/companies/${selectedId}` : '')
  const updateFilter = (setter: (value: string) => void, value: string) => {
    setter(value)
    setOffset(0)
  }
  const clearFilters = () => {
    setSearch('')
    setCity('')
    setIndustry('')
    setOffset(0)
  }
  return <>
    <PageTitle eyebrow="Identity resolution · customer 360" title="Customer intelligence" description="Search across names, GSTINs, email, and phone to explore unified business profiles." />
    <div className="scenario-banner"><span className="demo-dataset-badge"><Database size={12} /> Synthetic demo data</span><span>Start with Apex Robotics. Compare its two source records with a similarly named but distinct company.</span></div>
    <div className="search-bar"><Search size={17} /><input value={search} onChange={event => updateFilter(setSearch, event.target.value)} placeholder="Search company, GSTIN, email or phone…" /></div>
    <div className="filter-toolbar customer-filters">
      <label><span>City</span><input value={city} onChange={event => updateFilter(setCity, event.target.value)} placeholder="Filter city…" /></label>
      <label><span>Industry</span><input value={industry} onChange={event => updateFilter(setIndustry, event.target.value)} placeholder="Filter industry…" /></label>
      <button className="button secondary" onClick={clearFilters}>Clear filters</button>
    </div>
    <LoadState loading={results.loading} error={results.error}>{results.data && <div className="customer-layout">
      <section className="panel company-list"><div className="table-heading"><div><h2>Business records</h2><p>Showing {results.data.count} of {results.data.total} matching synthetic records</p></div><span className="small-tag">{results.data.total} RECORDS</span></div>
        {results.data.items.map(company => <button key={company.id} className={`company-list-row ${selectedId === company.id ? 'selected' : ''}`} onClick={() => setSelectedId(company.id)}>
          <div className="company-logo">{company.name.slice(0, 1)}</div><div className="company-primary"><b>{company.name}</b><span>{company.industry} · {company.city}</span></div>
          <span className={`record-status ${company.is_prospect ? 'prospect' : 'verified'}`}>{company.is_prospect ? 'PROSPECT' : company.dataset_label === 'Demo Dataset' ? 'DEMO' : 'COMPANY'}</span>
        </button>)}
        {!results.data.items.length && <div className="empty-state">No company records match this search.</div>}
        {results.data.total > 30 && <div className="list-pagination">
          <button className="button secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 30))}>Previous</button>
          <span>{offset + 1}–{Math.min(offset + results.data.count, results.data.total)} of {results.data.total}</span>
          <button className="button secondary" disabled={offset + results.data.count >= results.data.total} onClick={() => setOffset(offset + 30)}>Next</button>
        </div>}
      </section>
      <section className="panel profile-panel">
        {!selectedId && <div className="empty-profile"><Building2 size={26} /><b>Select a business record</b><span>Unified profile details, evidence, and buying signals appear here.</span></div>}
        {selectedId && <LoadState loading={detail.loading} error={detail.error}>{detail.data && <CompanyProfile detail={detail.data} />}</LoadState>}
      </section>
    </div>}</LoadState>
  </>
}

type FieldBriefDetail = {
  company: Company
  identity_summary: { record_count: number; locations: string[]; resolved: boolean }
  identity_records: Company[]
  identity_conflicts: {
    status: string
    confidence: number
    left_company: Company | null
    right_company: Company | null
    contradictions: string[]
  }[]
  people: {
    id: number; name: string; title: string; email: string | null; phone: string | null
    source: string; source_record_id: string; confidence: number
  }[]
  orders: {
    id: number; product: string; category: string; quantity: number; total: number
    ordered_at: string; source_record_id: string
  }[]
  activity: { event_type: string; detail: string; occurred_at: string; source_record_id: string }[]
  recommendations: { product: string; category: string; reason: string; evidence: string[]; score: number }[]
  evidence: {
    type: string; value: string; source: string; source_record_id: string; confidence: number
    observed_at: string; updated_at: string; classification: string; contradictions: string[]
  }[]
}

function FieldBrief() {
  const [search, setSearch] = useState('Apex Robotics')
  const debouncedSearch = useDebouncedValue(search)
  const params = new URLSearchParams({ q: debouncedSearch, limit: '30', offset: '0' })
  const results = useApi<{ items: Company[]; total: number }>(`/api/companies?${params}`)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  useEffect(() => {
    if (!selectedId && !results.loading && search === 'Apex Robotics' && results.data) {
      const demoCustomer = results.data.items.find(company => company.name === 'Apex Robotics Pvt Ltd')
      if (demoCustomer) setSelectedId(demoCustomer.id)
    }
  }, [selectedId, search, results.loading, results.data])
  const detail = useApi<FieldBriefDetail>(selectedId ? `/api/companies/${selectedId}` : '')

  return <>
    <PageTitle eyebrow="Field sales · meeting preparation" title="Field account brief" description="A single, evidence-backed account view for preparing before a customer meeting." />
    <div className="field-brief-controls panel">
      <label htmlFor="field-brief-search">Search by name, GSTIN, email or phone</label>
      <div className="field-brief-search"><Search size={17} /><input id="field-brief-search" value={search} onChange={event => { setSearch(event.target.value); setSelectedId(null) }} placeholder="Search a company or identifier…" /></div>
      <label htmlFor="field-brief-account">Select account · {results.data?.total ?? '…'} matches</label>
      <select id="field-brief-account" className="select-control" value={selectedId ?? ''} disabled={results.loading} onChange={event => setSelectedId(event.target.value ? Number(event.target.value) : null)}>
        <option value="">Choose an account</option>
        {results.data?.items.map(company => <option value={company.id} key={company.id}>{company.name} · {company.city} · {company.is_prospect ? 'Prospect' : 'Customer'}</option>)}
      </select>
      {results.data && !results.data.items.length && <span className="field-brief-unknown">No account matches this search.</span>}
    </div>
    <LoadState loading={results.loading} error={results.error}>
      {!results.data?.items.length && <div className="panel empty-state">Search for a company to prepare its account brief.</div>}
    </LoadState>
    {selectedId && <LoadState loading={detail.loading} error={detail.error}>{detail.data && <FieldBriefCard detail={detail.data} />}</LoadState>}
  </>
}

function FieldBriefCard({ detail }: { detail: FieldBriefDetail }) {
  const { company, identity_summary: identity } = detail
  const reduceMotion = useReducedMotion()
  const identityRecordIds = new Set(detail.identity_records.map(record => record.id))
  const approvedMatch = detail.identity_conflicts.find(review =>
    review.status === 'approved'
    && review.left_company !== null
    && review.right_company !== null
    && identityRecordIds.has(review.left_company.id)
    && identityRecordIds.has(review.right_company.id),
  )
  const recommendation = detail.recommendations[0]
  const suggestedAction = recommendation
    ? `Ask whether ${recommendation.product} is part of the account’s upcoming plans. This is a predicted signal, not confirmed demand.`
    : 'Unknown — there is not enough purchase or interaction evidence for a supported next action.'

  return <motion.section
    className="field-brief panel"
    aria-label={`Field account brief for ${company.name}`}
    initial={reduceMotion ? false : { opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: reduceMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
  >
    <header className="field-brief-heading">
      <div className="company-logo large">{company.name.slice(0, 1)}</div>
      <div>
        <span className="demo-dataset-badge">Synthetic demo dataset</span>
        <h2>{company.name}</h2>
        <p>{company.industry || 'Industry unknown'} · {company.city || 'Location unknown'}, India · {company.is_prospect ? 'Prospect' : 'Customer'}</p>
        <p className="field-brief-gstin">GSTIN · {company.gstin || 'Unknown'}</p>
      </div>
    </header>
    <div className="field-brief-identity">
      <div><span>Identity</span><b>{identity.resolved ? 'Resolved source group' : 'Single source record'}</b><small>{identity.record_count} preserved source record{identity.record_count === 1 ? '' : 's'} · {company.identity_group}</small></div>
      <div><span>Resolution confidence</span><b>{approvedMatch ? `${Math.round(approvedMatch.confidence * 100)}% rule score` : 'Unknown'}</b><small>{approvedMatch ? 'Human-approved; original score is heuristic, not a probability.' : 'No linked approved match score is available.'}</small></div>
    </div>
    <div className="field-brief-grid">
      <section className="field-brief-card">
        <h3><Users size={15} /> Important contacts</h3>
        {detail.people.length ? detail.people.slice(0, 3).map(person => <div className="field-brief-row" key={person.id}><b>{person.name} · {person.title || 'Role unknown'}</b><div className="field-brief-contact-actions">{person.phone ? <a href={`tel:${person.phone.replace(/[^\d+]/g, '')}`}>Call {person.phone}</a> : <span>Phone unknown</span>}{person.email ? <a href={`mailto:${person.email}`}>Email</a> : <span>Email unknown</span>}</div><small>{person.source} · {person.source_record_id} · source confidence {Math.round(person.confidence * 100)}%</small></div>) : <p className="field-brief-unknown">Unknown — no contact records are linked to this account.</p>}
      </section>
      <section className="field-brief-card">
        <h3><MapPin size={15} /> Locations</h3>
        {identity.locations.length ? identity.locations.map(location => <div className="field-brief-row" key={location}><b>{location}</b><span>{detail.identity_records.find(record => `${record.city}, ${record.pincode}` === location)?.address || 'Street address unknown'}</span></div>) : <p className="field-brief-unknown">Unknown — no location evidence is linked.</p>}
      </section>
      <section className="field-brief-card">
        <h3><Boxes size={15} /> Recent purchases</h3>
        {detail.orders.length ? detail.orders.slice(0, 3).map(order => <div className="field-brief-row" key={order.id}><b>{order.product} · {order.quantity} units</b><span>{order.category} · {new Date(order.ordered_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span><small>Observed synthetic order · {order.source_record_id}</small></div>) : <p className="field-brief-unknown">Unknown — no purchase history is linked.</p>}
      </section>
      <section className="field-brief-card">
        <h3><Activity size={15} /> Recent interactions</h3>
        {detail.activity.length ? detail.activity.slice(0, 3).map((item, index) => <div className="field-brief-row" key={`${item.source_record_id}-${index}`}><b>{item.event_type}</b><span>{item.detail}</span><small>Observed synthetic interaction · {item.source_record_id}</small></div>) : <p className="field-brief-unknown">Unknown — no interaction history is linked.</p>}
      </section>
      <section className="field-brief-card">
        <h3><Sparkles size={15} /> Product interests</h3>
        {detail.recommendations.length ? detail.recommendations.slice(0, 3).map(item => <div className="field-brief-row" key={item.product}><b>{item.product} · {Math.round(item.score * 100)}% heuristic rank</b><span>{item.reason}</span><small>Predicted, not confirmed · {item.evidence.join(' · ') || 'Supporting source unknown'}</small></div>) : <p className="field-brief-unknown">Unknown — insufficient evidence for a product-interest signal.</p>}
      </section>
      <section className="field-brief-card field-brief-action">
        <h3><Target size={15} /> Suggested next action</h3>
        <p>{suggestedAction}</p>
        {recommendation && <small>Why: {recommendation.reason} · Evidence: {recommendation.evidence.join(' · ') || 'Unknown'}</small>}
      </section>
    </div>
    <details className="field-brief-evidence">
      <summary><ShieldCheck size={16} /> Supporting evidence and provenance · {detail.evidence.length} records</summary>
      {detail.evidence.length ? detail.evidence.map((item, index) => <div className="field-brief-row" key={`${item.source_record_id}-${index}`}>
        <b>{item.type.replace(/_/g, ' ')} · {item.classification}</b><span>{item.value || 'Unknown'} · {item.source} · {item.source_record_id}</span>
        <small>Observed {new Date(item.observed_at).toLocaleString('en-IN')} · updated {new Date(item.updated_at).toLocaleString('en-IN')} · source confidence {Math.round(item.confidence * 100)}%{item.contradictions.length ? ` · Contradictions: ${item.contradictions.join(', ')}` : ''}</small>
      </div>) : <p className="field-brief-unknown">Unknown — no claim evidence is linked to this account.</p>}
    </details>
  </motion.section>
}

function CompanyProfile({ detail }: { detail: any }) {
  const company: Company = detail.company
  const registryEvidence = detail.evidence.find((item: any) => item.type === 'registry_identifier' && item.company_id === company.id)
  const locationEvidence = detail.evidence.find((item: any) => item.type === 'location' && item.company_id === company.id)
  const rawSourceRecord = `SYN-RAW-${String(company.id).padStart(4, '0')}`
  return <div className="profile-content">
    <div className="profile-head"><div className="company-logo large">{company.name.slice(0, 1)}</div><div className="profile-title">    <span className="eyebrow">{company.dataset_label || 'Synthetic company record'}</span><h2>{company.name}</h2><span>{company.industry} · {company.city}, India</span></div><span className="verified-pill">{company.is_prospect ? 'Prospect' : 'Customer'}</span></div>
    <div className="identity-summary">
      <b>{detail.identity_summary.record_count} source record{detail.identity_summary.record_count === 1 ? '' : 's'} in this identity</b>
      <span>{detail.identity_summary.resolved ? 'Human-reviewed identity grouping' : 'Not yet consolidated · candidate review is required'}</span>
      <small>Combined synthetic annual-revenue fields: {money(detail.identity_summary.annual_revenue_fields_total)} · {detail.identity_summary.locations.join(' / ')}</small>
    </div>
    <div className="identity-key-row"><span>Internal identity group</span><code>{company.identity_group}</code><small>Grouping key only; not external verification.</small></div>
    {detail.identity_records.length > 1 && <>
      <div className="section-divider"><h3>Preserved source records</h3><span>{detail.identity_records.length} records · not deleted</span></div>
      {detail.identity_records.map((record: Company) => <div className="evidence-row" key={record.id}><Database size={14} /><div><b>{record.name}</b><span>{record.source} · SYN-RAW-{String(record.id).padStart(4, '0')} · GSTIN {record.gstin || 'unknown'} · {record.phone || 'phone unknown'}</span><small>{record.address}, {record.pincode} · identity group {record.identity_group}</small></div></div>)}
    </>}
    <div className="section-divider"><h3>Identity identifiers</h3><span>Company record fields</span></div>
    <div className="profile-facts">
      <Fact label="GSTIN" value={company.gstin || 'Unknown'} source={registryEvidence ? `${registryEvidence.source} · ${registryEvidence.source_record_id}` : company.source} confidence={registryEvidence?.confidence} />
      <Fact label="Registered location" value={`${company.address}, ${company.pincode}`} source={locationEvidence ? `${locationEvidence.source} · ${locationEvidence.source_record_id}` : company.source} confidence={locationEvidence?.confidence} />
      <Fact label="Business email" value={company.email || 'Unknown'} source={`${company.source} · ${rawSourceRecord}`} />
      <Fact label="Phone" value={company.phone || 'Unknown'} source={`${company.source} · ${rawSourceRecord}`} />
      <Fact label="Annual revenue field" value={money(company.annual_revenue)} source={`${company.source} · ${rawSourceRecord}`} />
    </div>
    <div className="section-divider"><h3>Next-need signals</h3><span>Predicted · heuristic</span></div>
    {detail.recommendations.length ? detail.recommendations.map((item: any) => <div className="recommendation-row" key={item.product}><div className="rec-icon"><Zap size={15} /></div><div><b>{item.product}</b><span>{item.reason}</span><small>{item.evidence.join(' · ')}</small></div><span className="score-pill">{Math.round(item.score * 100)}% rank</span></div>) : <div className="empty-state">No next-need signal is available for this profile yet.</div>}
    <div className="section-divider"><h3>Recent orders</h3><span>{detail.orders.length} records</span></div>
    {detail.orders.slice(0, 5).map((order: any) => <div className="order-row" key={order.id}><div><b>{order.product}</b><span>{order.category} · {order.source_record_id} · {order.company_name}</span></div><span>{order.quantity} units</span><strong>{money(order.total)}</strong></div>)}
    <div className="section-divider"><h3>Related people</h3><span>{detail.people.length} synthetic contacts</span></div>
    {detail.people.map((person: any) => <div className="evidence-row" key={person.source_record_id}><Users size={14} /><div><b>{person.name} · {person.title}</b><span>{person.company_name} · {person.email} · {person.phone} · {person.source} · {person.source_record_id}</span><small>Observed {new Date(person.observed_at).toLocaleDateString('en-IN')} · source confidence {Math.round(person.confidence * 100)}%</small></div></div>)}
    <div className="section-divider"><h3>Source evidence</h3><span>Observed · updated · confidence</span></div>
    {detail.evidence.map((item: any) => <div className="evidence-row" key={item.source_record_id}><ShieldCheck size={14} /><div><b>{item.type.replace(/_/g, ' ')} · {item.classification}</b><span>{item.company_name} · {item.value} · {item.source} · {item.source_record_id}</span><small>Observed {new Date(item.observed_at).toLocaleDateString('en-IN')} · updated {new Date(item.updated_at).toLocaleDateString('en-IN')} · source confidence {Math.round(item.confidence * 100)}%</small>{item.contradictions.length > 0 && <small className="conflict-copy">Contradictions: {item.contradictions.join(', ')}</small>}</div></div>)}
    {detail.identity_conflicts.length > 0 && <>
      <div className="section-divider"><h3>Identity review evidence</h3><span>Conflicts · decisions</span></div>
      {detail.identity_conflicts.map((item: any) => <div className="evidence-row" key={item.review_id}><GitBranch size={14} /><div><b>Candidate #{item.review_id} · {item.status} · {Math.round(item.confidence * 100)} rule-based score</b><span>Compared records: {item.left_company?.name || 'missing'} ↔ {item.right_company?.name || 'missing'}</span><small>{item.contradictions.length ? item.contradictions.join(' · ') : 'No direct contradictions recorded'}</small>{item.decisions.map((decision: any, index: number) => <small key={`${decision.created_at}-${index}`}>{decision.decision} by {decision.reviewer} · {new Date(decision.created_at).toLocaleString('en-IN')}{decision.reason ? ` · ${decision.reason}` : ''}</small>)}</div></div>)}
    </>}
    <div className="section-divider"><h3>Identity & customer timeline</h3><span>Observations · changes</span></div>
    <div className="timeline">{detail.timeline.map((item: any) => <div className="timeline-row" key={`${item.source_record_id}-${item.kind}`}><i /><div><b>{item.kind}</b><span>{item.detail}</span><small>{item.source} · {item.source_record_id}{item.updated_at && ` · updated ${new Date(item.updated_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`}</small></div><time>{new Date(item.occurred_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' })}</time><em className={`timeline-${item.classification.toLowerCase().replace(/[^a-z]+/g, '-')}`}>{item.classification}</em></div>)}</div>
  </div>
}

function Fact({ label, value, source, confidence }: { label: string; value: string; source: string; confidence?: number }) {
  return <div className="fact"><span>{label}<i> · synthetic source</i></span><b>{value}</b><small>{source}{confidence !== undefined ? ` · source confidence ${Math.round(confidence * 100)}%` : ''}</small></div>
}

type GraphNodeData = {
  label: string
  description: string
  source: string
  source_record_id: string | null
  confidence: number | null
  kind: string
  details: Record<string, unknown>
}
type GraphEdgeData = {
  evidence: string
  confidence: number | null
  confidence_type?: string | null
  source_record_id: string | null
  labelOffsetX?: number
  labelOffsetY?: number
  compactLabelLayout?: boolean
  labelSameRow?: boolean
  labelNodeHeight?: number
}
function IntelligenceNode({ data }: { data: GraphNodeData }) {
  return <div className={`graph-node node-${data.kind}`}><Handle type="target" position={Position.Left} /><div className="node-kind">{data.kind}</div><b>{data.label}</b><span>{data.description}</span><Handle type="source" position={Position.Right} /></div>
}
function IntelligenceEdge(props: EdgeProps<Edge<GraphEdgeData>>) {
  const [path, labelX, baseLabelY] = getBezierPath(props)
  const nodeHeight = props.data?.labelNodeHeight || 86
  const labelY = props.data?.compactLabelLayout
    ? props.data.labelSameRow
      ? props.sourceY - nodeHeight / 2 - 23
      : Math.min(props.sourceY, props.targetY) + nodeHeight / 2 + 16
    : baseLabelY + (props.data?.labelOffsetY || 0)
  return <BaseEdge
    id={props.id}
    path={path}
    label={props.label}
    labelX={labelX + (props.data?.labelOffsetX || 0)}
    labelY={labelY}
    labelStyle={props.labelStyle}
    labelBgStyle={props.labelBgStyle}
    labelBgPadding={props.labelBgPadding}
    labelBgBorderRadius={props.labelBgBorderRadius}
    interactionWidth={props.interactionWidth}
    markerStart={props.markerStart}
    markerEnd={props.markerEnd}
    style={props.style}
  />
}
const nodeTypes = { intel: IntelligenceNode }
const edgeTypes = { intelligence: IntelligenceEdge }
const graphTypes = ['company', 'person', 'location', 'order', 'product'] as const
function KnowledgeGraph() {
  return <ReactFlowProvider><KnowledgeGraphWorkspace /></ReactFlowProvider>
}

function KnowledgeGraphWorkspace() {
  const companies = useApi<{ items: Company[] }>('/api/companies?prospects=false&limit=100')
  const scenario = useApi<any>('/api/demo/scenario')
  const [companyId, setCompanyId] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [layoutMode, setLayoutMode] = useState<'default' | 'radial'>('default')
  const [expandedNodeId, setExpandedNodeId] = useState<string | null>(null)
  const [nodeMeasurements, setNodeMeasurements] = useState<Record<string, { width: number; height: number }>>({})
  const [graphCanvasWidth, setGraphCanvasWidth] = useState(0)
  const reduceMotion = useReducedMotion()
  const { fitView, setCenter } = useReactFlow()
  const { zoom } = useViewport()
  const graphCanvasRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!companyId && scenario.data?.customer?.id) setCompanyId(scenario.data.customer.id)
  }, [companyId, scenario.data])
  const graph = useApi<any>(companyId ? `/api/graph?company_id=${companyId}` : '')
  const [selectedNode, setSelectedNode] = useState<any>(null)
  const [selectedEdge, setSelectedEdge] = useState<any>(null)
  const [visibleTypes, setVisibleTypes] = useState<string[]>([...graphTypes])
  const handleNodesChange = useCallback((changes: NodeChange[]) => {
    setNodeMeasurements(current => {
      let next = current
      for (const change of changes) {
        if (change.type !== 'dimensions' || !change.dimensions) continue
        const { width, height } = change.dimensions
        const previous = next[change.id]
        if (previous?.width === width && previous.height === height) continue
        if (next === current) next = { ...current }
        next[change.id] = { width, height }
      }
      return next
    })
  }, [])
  useEffect(() => {
    setSelectedNode(null)
    setSelectedEdge(null)
    setExpandedNodeId(null)
    setNodeMeasurements({})
  }, [companyId])

  const searchMatches = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase()
    if (!needle) return []
    return (graph.data?.nodes || []).filter((node: any) => {
      const searchable = [
        node.label,
        node.description,
        node.source_record_id,
        node.source,
        ...Object.values(node.details || {}).map(value => String(value)),
      ].join(' ').toLocaleLowerCase()
      return searchable.includes(needle)
    }).slice(0, 8)
  }, [graph.data, search])

  const baseNodes: Node<GraphNodeData>[] = useMemo(() => {
    const graphNodes = graph.data?.nodes || []
    const nodeSize = (node: any) => nodeMeasurements[node.id] || { width: 200, height: 86 }
    const positions = new Map<string, { x: number; y: number }>()

    if (layoutMode === 'radial') {
      const companyNodes = graphNodes.filter((item: any) => item.type === 'company')
      const centerId = selectedNode?.id || companyNodes[0]?.id || graphNodes[0]?.id
      const radialNodes = graphNodes.filter((item: any) => item.id !== centerId)
      const maxWidth = Math.max(200, ...radialNodes.map((node: any) => nodeSize(node).width))
      const maxHeight = Math.max(86, ...radialNodes.map((node: any) => nodeSize(node).height))
      const narrowRadialLayout = graphCanvasWidth > 0 && graphCanvasWidth < 430
      const radiusX = narrowRadialLayout
        ? Math.max(120, (graphCanvasWidth - maxWidth) / (2 * Math.cos(Math.PI / 6)))
        : Math.max(360, ((maxWidth + 48) * radialNodes.length) / (2 * Math.PI))
      const radiusY = narrowRadialLayout
        ? 500
        : Math.max(300, ((maxHeight + 40) * radialNodes.length) / (2 * Math.PI))
      const centerSize = nodeSize(graphNodes.find((node: any) => node.id === centerId) || {})

      for (const node of graphNodes) {
        const size = nodeSize(node)
        if (node.id === centerId) {
          positions.set(node.id, { x: 520 - centerSize.width / 2, y: 390 - centerSize.height / 2 })
          continue
        }
        const radialIndex = radialNodes.findIndex((item: any) => item.id === node.id)
        const angle = (2 * Math.PI * radialIndex) / Math.max(radialNodes.length, 1) - Math.PI / 2
        positions.set(node.id, {
          x: 520 + Math.cos(angle) * radiusX - size.width / 2,
          y: 390 + Math.sin(angle) * radiusY - size.height / 2,
        })
      }
    } else if (graphCanvasWidth > 0 && graphCanvasWidth < 600) {
      let rowY = 35
      for (const node of graphNodes) {
        const size = nodeSize(node)
        positions.set(node.id, { x: 15, y: rowY })
        rowY += size.height + 36
      }
    } else if (graphCanvasWidth > 0 && graphCanvasWidth < 900) {
      const anchor = graphNodes.find((node: any) => node.type === 'company')
      const anchorId = anchor?.id
      const relatedNodes = graphNodes
        .filter((node: any) => node.id !== anchorId && node.type !== 'product')
        .sort((first: any, second: any) => {
          const order: Record<string, number> = { location: 0, person: 1, company: 2, order: 3 }
          return (order[first.type] ?? 4) - (order[second.type] ?? 4)
        })
      const products = graphNodes.filter((node: any) => node.type === 'product')
      const maxNodeWidth = Math.max(200, ...graphNodes.map((node: any) => nodeSize(node).width))
      const maxNodeHeight = Math.max(86, ...graphNodes.map((node: any) => nodeSize(node).height))
      const columnGap = Math.max(72, (graphCanvasWidth - 30 - maxNodeWidth * 3) / 2)
      const relatedX = 15 + maxNodeWidth + columnGap
      const productX = relatedX + maxNodeWidth + columnGap
      const rowStep = maxNodeHeight + 50
      const firstRowY = 35
      const relatedYById = new Map<string, number>()

      relatedNodes.forEach((node: any, index: number) => {
        const y = firstRowY + index * rowStep
        relatedYById.set(node.id, y)
        positions.set(node.id, { x: relatedX, y })
      })

      if (anchor) {
        const anchorSize = nodeSize(anchor)
        const centerY = relatedNodes.length
          ? firstRowY + ((relatedNodes.length - 1) * rowStep) / 2
          : firstRowY
        positions.set(anchor.id, { x: 15, y: centerY - (anchorSize.height - maxNodeHeight) / 2 })
      }

      const graphEdges = graph.data?.edges || []
      products.forEach((product: any, index: number) => {
        const orderEdge = graphEdges.find((edge: any) =>
          edge.target === product.id && relatedYById.has(edge.source),
        )
        const orderY = orderEdge ? relatedYById.get(orderEdge.source) : undefined
        const y = orderY ?? firstRowY + index * rowStep
        positions.set(product.id, { x: productX, y })
      })
    } else {
      const columns = {
        person: { x: 15, y: 35 },
        company: { x: 360, y: 180 },
        related: { x: 705, y: 180 },
        product: { x: 1050, y: 35 },
      }
      for (const node of graphNodes) {
        const column = node.type === 'person'
          ? columns.person
          : node.type === 'company'
            ? columns.company
            : node.type === 'product'
              ? columns.product
              : columns.related
        const size = nodeSize(node)
        positions.set(node.id, { x: column.x, y: column.y })
        column.y += size.height + 32
      }
    }

    return graphNodes.map((node: any) => {
      const size = nodeSize(node)
      return {
        id: node.id,
        type: 'intel',
        position: positions.get(node.id) || { x: 15, y: 35 },
        width: size.width,
        height: size.height,
        measured: nodeMeasurements[node.id],
        className: selectedNode?.id === node.id ? 'graph-node-selected' : '',
        data: {
          label: node.label,
          description: node.description,
          source: node.source,
          source_record_id: node.source_record_id,
          confidence: node.confidence,
          kind: node.type,
          details: node.details || {},
        },
      }
    })
  }, [graph.data, graphCanvasWidth, layoutMode, selectedNode, nodeMeasurements])

  const expandedNodeIds = useMemo(() => {
    if (!expandedNodeId) return null
    const neighbors = new Set<string>([expandedNodeId])
    for (const edge of graph.data?.edges || []) {
      if (edge.source === expandedNodeId) neighbors.add(edge.target)
      if (edge.target === expandedNodeId) neighbors.add(edge.source)
    }
    return neighbors
  }, [expandedNodeId, graph.data])

  const nodes: Node<GraphNodeData>[] = useMemo(() => baseNodes.filter((node: Node<GraphNodeData>) => {
    if (!visibleTypes.includes(node.data.kind)) return false
    if (expandedNodeIds) return expandedNodeIds.has(node.id)
    return true
  }), [baseNodes, visibleTypes, expandedNodeIds])
  const nodesMeasured = nodes.length > 0 && nodes.every(node => nodeMeasurements[node.id]?.width && nodeMeasurements[node.id]?.height)
  const measurementKey = nodes.map(node => {
    const dimensions = nodeMeasurements[node.id]
    return `${node.id}:${dimensions?.width || 0}x${dimensions?.height || 0}`
  }).join('|')
  const layoutKey = nodes.map(node => `${node.id}:${node.position.x}:${node.position.y}`).join('|')
  useEffect(() => {
    const canvas = graphCanvasRef.current
    if (!canvas) return
    const updateWidth = () => {
      setGraphCanvasWidth(current => current === canvas.clientWidth ? current : canvas.clientWidth)
    }
    const observer = new ResizeObserver(updateWidth)
    observer.observe(canvas)
    updateWidth()
    return () => observer.disconnect()
  }, [graph.data, nodes.length, nodesMeasured])
  useEffect(() => {
    if (!nodesMeasured) return
    let fitFrame = 0
    const frame = window.requestAnimationFrame(() => {
      fitFrame = window.requestAnimationFrame(() => {
        fitView({ padding: 0.18, minZoom: 0.15, duration: reduceMotion ? 0 : 280 })
      })
    })
    return () => {
      window.cancelAnimationFrame(frame)
      window.cancelAnimationFrame(fitFrame)
    }
  }, [companyId, fitView, graphCanvasWidth, layoutMode, layoutKey, measurementKey, nodesMeasured, reduceMotion])
  const visibleNodeIds = useMemo(() => new Set(nodes.map(node => node.id)), [nodes])
  const edges: Edge<GraphEdgeData>[] = useMemo(() => {
    const nodeKinds = new Map<string, string>((graph.data?.nodes || []).map((node: any) => [node.id, node.type]))
    const narrowLayout = layoutMode === 'default' && graphCanvasWidth > 0 && graphCanvasWidth < 600
    const narrowRadialLayout = layoutMode === 'radial' && graphCanvasWidth > 0 && graphCanvasWidth < 430
    const layeredLayout = layoutMode === 'default' && graphCanvasWidth >= 600 && graphCanvasWidth < 900
    const nodesById = new Map(baseNodes.map(node => [node.id, node]))
    const graphEdges = (graph.data?.edges || []).filter(
      (edge: any) => visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target),
    )
    return graphEdges.map((edge: any, index: number) => {
      const sourceKind = nodeKinds.get(edge.source)
      const targetKind = nodeKinds.get(edge.target)
      const sourceNode = nodesById.get(edge.source)
      const targetNode = nodesById.get(edge.target)
      let labelOffsetX = narrowRadialLayout
        ? -24
        : narrowLayout
          ? index % 2 === 0 ? -145 : 145
          : 0
      let labelOffsetY = (index % 2 === 0 ? -1 : 1) * (8 + (index % 3) * 4)
      if (layeredLayout && sourceKind === 'company' && targetKind === 'location') {
        labelOffsetX = -28
      }
      if (narrowRadialLayout && sourceKind === 'company' && targetKind === 'location') {
        labelOffsetY = -90
      } else if (
        narrowRadialLayout &&
        sourceKind === 'order' &&
        targetKind === 'product' &&
        sourceNode &&
        targetNode &&
        targetNode.position.y < sourceNode.position.y
      ) {
        labelOffsetY = -80
      }
      return {
        id: edge.id,
        type: 'intelligence',
        source: edge.source,
        target: edge.target,
        label: edge.label,
        selected: selectedEdge?.id === edge.id,
        selectable: true,
        focusable: true,
        interactionWidth: 28,
        zIndex: selectedEdge?.id === edge.id ? 20 : 5,
        className: selectedEdge?.id === edge.id ? 'graph-edge graph-edge-selected' : 'graph-edge',
        data: {
          evidence: edge.evidence,
          confidence: edge.confidence,
          confidence_type: edge.confidence_type,
          source_record_id: edge.source_record_id,
          labelOffsetX,
          labelOffsetY,
          compactLabelLayout: layeredLayout && sourceNode?.position.y === targetNode?.position.y,
          labelSameRow: sourceNode?.position.y === targetNode?.position.y,
          labelNodeHeight: sourceNode?.height || 86,
        },
        animated: selectedEdge?.id === edge.id,
        style: {
          stroke: selectedEdge?.id === edge.id
            ? 'var(--tangerine)'
            : selectedNode && edge.source !== selectedNode.id && edge.target !== selectedNode.id
              ? 'var(--graph-muted-edge)'
              : 'var(--graph-edge)',
          strokeWidth: selectedEdge?.id === edge.id || (selectedNode && (edge.source === selectedNode.id || edge.target === selectedNode.id)) ? 2.4 : 1.2,
          opacity: selectedNode && edge.source !== selectedNode.id && edge.target !== selectedNode.id ? 0.28 : 0.82,
        },
        labelStyle: {
          fill: selectedEdge?.id === edge.id ? 'var(--tangerine)' : 'var(--graph-label)',
          fontSize: Math.min(graphCanvasWidth > 0 && graphCanvasWidth < 520 ? 18 : 15, 11 / Math.max(zoom, 0.45)),
          fontWeight: 600,
        },
        labelBgStyle: { fill: 'var(--graph-label-bg)', fillOpacity: 0.98 },
        labelBgPadding: [4, 8],
        labelBgBorderRadius: 4,
      }
    })
  }, [baseNodes, graph.data, visibleNodeIds, selectedNode, selectedEdge, graphCanvasWidth, layoutMode, zoom])

  useEffect(() => {
    if (selectedNode) {
      const nodePosition = baseNodes.find(node => node.id === selectedNode.id)?.position
      const size = nodeMeasurements[selectedNode.id] || { width: 200, height: 86 }
      if (nodePosition) setCenter(nodePosition.x + size.width / 2, nodePosition.y + size.height / 2, { zoom: 1.08, duration: reduceMotion ? 0 : 280 })
    }
  }, [selectedNode, baseNodes, nodeMeasurements, setCenter, reduceMotion])

  const toggleType = (type: string) => setVisibleTypes(current => current.includes(type)
    ? current.filter(item => item !== type)
    : [...current, type])

  const resetGraph = () => {
    setSelectedNode(null)
    setSelectedEdge(null)
    setExpandedNodeId(null)
    setVisibleTypes([...graphTypes])
    setSearch('')
    setSearchOpen(false)
    fitView({ padding: 0.18, minZoom: 0.15, duration: reduceMotion ? 0 : 280 })
  }

  const selectSearchNode = (node: any) => {
    setSearch(node.label)
    setSearchOpen(false)
    setSelectedEdge(null)
    setSelectedNode({
      id: node.id,
      data: {
        label: node.label,
        description: node.description,
        source: node.source,
        source_record_id: node.source_record_id,
        confidence: node.confidence,
        kind: node.type,
        details: node.details || {},
      },
    })
  }

  const expandSelected = () => {
    if (!selectedNode) return
    setExpandedNodeId(selectedNode.id)
    setVisibleTypes([...graphTypes])
    setTimeout(() => fitView({ padding: 0.18, minZoom: 0.15, duration: reduceMotion ? 0 : 280 }), 80)
  }

  const sourceTargetForEdge = (edge: Edge<any>) => {
    const nodeMap = new Map<string, any>(
      ((graph.data?.nodes || []) as any[]).map((node: any) => [node.id, node]),
    )
    return {
      source: nodeMap.get(edge.source)?.label || edge.source,
      target: nodeMap.get(edge.target)?.label || edge.target,
    }
  }

  return <>
    <PageTitle eyebrow="Connected customer knowledge" title="Knowledge graph" description="Explore company, people, location, order, and product relationships from synthetic backend records."
      action={<select className="select-control graph-select" value={companyId ?? ''} onChange={event => setCompanyId(Number(event.target.value))}>{companies.data?.items.map(company => <option value={company.id} key={company.id}>{company.name}</option>)}</select>} />
    <div className="graph-toolbar">
      <div className="graph-search">
        <Search size={16} />
        <input
          value={search}
          onChange={event => { setSearch(event.target.value); setSearchOpen(true) }}
          onFocus={() => setSearchOpen(true)}
          onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              setSearchOpen(false)
              setSearch('')
            }
            if (event.key === 'Enter' && searchMatches.length) selectSearchNode(searchMatches[0])
          }}
          placeholder="Search this graph by name, GSTIN, order or source…"
          aria-label="Search current graph"
        />
        {searchOpen && search.trim() && <motion.div
          className="graph-search-results"
          initial={reduceMotion ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.18 }}
        >
          {searchMatches.length ? searchMatches.map((node: any) => <button type="button" key={node.id} onClick={() => selectSearchNode(node)}>
            <span>{node.type}</span><b>{node.label}</b><small>{node.description}</small>
          </button>) : <div className="graph-search-empty">No entities match this graph search.</div>}
        </motion.div>}
      </div>
      <div className="graph-layout-controls">
        <label htmlFor="graph-layout">Layout</label>
        <select id="graph-layout" className="select-control" value={layoutMode} onChange={event => setLayoutMode(event.target.value as 'default' | 'radial')}>
          <option value="default">Default hierarchy</option>
          <option value="radial">Radial focus</option>
        </select>
        <button type="button" className="button secondary" onClick={resetGraph}>Reset view</button>
      </div>
    </div>
    <div className="graph-filter-row">
      <div className="graph-type-filters" aria-label="Filter graph node types">{graphTypes.map(type => <button type="button" key={type} className={visibleTypes.includes(type) ? 'active' : ''} aria-pressed={visibleTypes.includes(type)} onClick={() => toggleType(type)}>{type}</button>)}</div>
      <div className="graph-action-row">
        <button type="button" className="button secondary" disabled={!selectedNode} onClick={expandSelected}>Expand selected</button>
        <button type="button" className="button secondary" disabled={!selectedNode && !selectedEdge && !expandedNodeId} onClick={() => { setSelectedNode(null); setSelectedEdge(null); setExpandedNodeId(null) }}>Clear selection</button>
      </div>
    </div>
    <LoadState loading={companies.loading || scenario.loading || graph.loading} error={companies.error || scenario.error || graph.error}>{graph.data && <div className="graph-workspace">
      <div className="graph-canvas" data-layout={layoutMode} ref={graphCanvasRef}><ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} minZoom={0.15} fitView fitViewOptions={{ padding: 0.18, minZoom: 0.15 }} onNodesChange={handleNodesChange} onNodeClick={(_, node) => { setSelectedEdge(null); setSelectedNode(node) }} onEdgeClick={(_, edge) => { setSelectedNode(null); setSelectedEdge(edge) }} onPaneClick={() => { setSelectedNode(null); setSelectedEdge(null) }}>
        <Background color="var(--graph-grid)" gap={24} size={1} /><Controls showInteractive={false} /><MiniMap style={{ width: 176, height: 132 }} pannable zoomable nodeStrokeColor="var(--graph-minimap-node-stroke)" nodeStrokeWidth={2} nodeColor={node => {
          const kind = (node.data as GraphNodeData).kind
          const colors: Record<string, string> = {
            company: 'var(--graph-node-company)',
            person: 'var(--graph-node-person)',
            location: 'var(--graph-node-location)',
            order: 'var(--graph-node-order)',
            product: 'var(--graph-node-product)',
          }
          return colors[kind] || 'var(--graph-node-default)'
        }} maskColor="var(--graph-minimap-mask)" />
      </ReactFlow></div>
      <motion.aside
        className="graph-inspector"
        key={selectedEdge?.id || selectedNode?.id || 'empty'}
        initial={reduceMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduceMotion ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="eyebrow">Graph inspector</div>
        <h2>{selectedEdge?.label || selectedNode?.data.label || 'Select a node or link'}</h2>
        {selectedEdge ? <>
          <section className="graph-inspector-section">
            <h3 className="graph-inspector-section-title">Relationship evidence</h3>
            {(() => { const endpoints = sourceTargetForEdge(selectedEdge); return <div className="inspector-fact"><span>Direction</span><b>{endpoints.source} → {endpoints.target}</b></div> })()}
            <div className="inspector-fact"><span>Edge evidence</span><b>{selectedEdge.data.evidence}</b></div>
          </section>
          <section className="graph-inspector-section">
            <h3 className="graph-inspector-section-title">Source & confidence</h3>
            <div className="inspector-fact"><span>Source record</span><b>{selectedEdge.data.source_record_id || 'Unknown'}</b></div>
            <div className="inspector-fact"><span>{selectedEdge.data.confidence_type === 'rule_based_heuristic' ? 'Match score · not probability' : 'Source confidence'}</span><b>{selectedEdge.data.confidence == null ? 'Unknown' : `${Math.round(selectedEdge.data.confidence * 100)}%`}</b></div>
          </section>
          <button type="button" className="button secondary graph-expand-action" onClick={() => setSelectedEdge(null)}>Back to node inspection</button>
        </> : selectedNode ? <>
          <section className="graph-inspector-section">
            <h3 className="graph-inspector-section-title">Entity record</h3>
            <div className="inspector-fact"><span>Node type</span><b>{selectedNode.data.kind}</b></div>
            <div className="inspector-fact"><span>Description</span><b>{selectedNode.data.description}</b></div>
          </section>
          {selectedNode.data.kind === 'company' && <button type="button" className="button primary graph-expand-action" onClick={expandSelected}>Explore connected records</button>}
          {selectedNode.data.kind === 'person' && <button type="button" className="button secondary graph-expand-action" onClick={expandSelected}>Explore person connections</button>}
          {selectedNode.data.kind === 'order' && <button type="button" className="button secondary graph-expand-action" onClick={expandSelected}>Show company and product</button>}
          {selectedNode.data.kind === 'product' && <button type="button" className="button secondary graph-expand-action" onClick={expandSelected}>Show related orders</button>}
          <section className="graph-inspector-section">
            <h3 className="graph-inspector-section-title">Source & confidence</h3>
            <div className="inspector-fact"><span>Data source</span><b>{selectedNode.data.source}</b></div>
            <div className="inspector-fact"><span>Source record</span><b>{selectedNode.data.source_record_id || 'Unknown'}</b></div>
            <div className="inspector-fact"><span>Source confidence</span><b>{selectedNode.data.confidence == null ? 'Unknown' : `${Math.round(selectedNode.data.confidence * 100)}%`}</b></div>
          </section>
          {Object.entries(selectedNode.data.details).length > 0 && <section className="graph-inspector-section">
            <h3 className="graph-inspector-section-title">Entity attributes</h3>
            {Object.entries(selectedNode.data.details).map(([key, value]) => <div className="inspector-fact" key={key}><span>{key.replace(/_/g, ' ')}</span><b>{String(value)}</b></div>)}
          </section>}
        </> : <p className="muted-copy">Select a node for record details, or a link for its evidence and source confidence.</p>}
        {expandedNodeId && <div className="graph-expanded-note">Expanded to directly connected entities only.</div>}
        <div className="synthetic-note"><i /> Graph is generated from synthetic backend records; confidence is source metadata, not a calibrated probability.</div>
      </motion.aside>
    </div>}</LoadState>
  </>
}

function Territories() {
  const [filters, setFilters] = useState({ city: '', district: '', pincode: '', industry: '' })
  const debouncedFilters = useDebouncedValue(filters, 250)
  const query = new URLSearchParams(Object.entries(debouncedFilters).filter(([, value]) => value)).toString()
  const { data, loading, error } = useApi<{ items: any[]; count: number; total: number; potential_formula: string }>(`/api/territories?limit=100&${query}`)
  const update = (key: keyof typeof filters, value: string) => setFilters(current => ({ ...current, [key]: value }))
  const totalCustomers = data?.items.reduce((sum, item) => sum + item.customers, 0) || 0
  const totalPotential = data?.items.reduce((sum, item) => sum + item.potential, 0) || 0
  return <>
    <PageTitle eyebrow="Market coverage · India" title="Territory intelligence" description="Find customer concentrations and prioritize territories by account activity and revenue potential." />
    <div className="filter-toolbar">{(['city', 'district', 'pincode', 'industry'] as const).map(key => <label key={key}><span>{key.toUpperCase()}</span><input value={filters[key]} onChange={event => update(key, event.target.value)} placeholder={`Filter ${key}…`} /></label>)}<button className="button secondary" onClick={() => setFilters({ city: '', district: '', pincode: '', industry: '' })}>Clear filters</button></div>
    <LoadState loading={loading} error={error}>{data && <>
      <div className="metric-grid compact-grid">
        <MiniMetric label="Customer accounts in view" value={comma(totalCustomers)} icon={Users} />
        <MiniMetric label="Territory clusters" value={comma(data.total)} icon={MapPin} />
        <MiniMetric label="Estimated addressable value" value={money(totalPotential)} icon={BadgeIndianRupee} />
        <MiniMetric label="Active customer signals" value={comma(data.items.reduce((sum, item) => sum + item.activity, 0))} icon={Activity} />
      </div>
      <section className="panel table-panel"><div className="table-heading"><div><h2>Territory ranking</h2><p>Ranked by observed activity, then account coverage</p></div><span className="small-tag">India · synthetic coverage</span></div>
        <div className="table-wrap"><table><thead><tr><th>Rank</th><th>Territory</th><th>Industry</th><th>Accounts</th><th>Activity</th><th>Est. potential</th></tr></thead><tbody>
          {data.items.map((row, index) => <tr key={`${row.pincode}-${row.industry}`}><td><span className="rank-number">{String(index + 1).padStart(2, '0')}</span></td><td><b>{row.city}</b><span className="table-sub">{row.district} · {row.pincode}</span></td><td><span className="industry-tag">{row.industry}</span></td><td>{row.customers}</td><td><span className="activity-indicator"><i style={{ width: `${Math.min(100, row.activity * 13 + 18)}%` }} />{row.activity}</span></td><td className="potential-value">{money(row.potential)}</td></tr>)}
        </tbody></table></div>
        {!data.items.length && <div className="empty-state">No territories match the selected filters.</div>}
      </section>
      <p className="disclaimer"><CircleDot size={13} /> Potential is an indicative estimate: {data.potential_formula}; it is not a verified market-size figure.</p>
    </>}</LoadState>
  </>
}

function MiniMetric({ label, value, icon: Icon }: { label: string; value: string; icon: typeof Activity }) {
  return <div className="metric-card mini-metric"><div className="metric-top"><span>{label}</span><div className="metric-icon blue"><Icon size={16} /></div></div><div className="metric-value">{value}</div><div className="metric-bottom"><span>Computed from current filters</span></div></div>
}

function LeadDiscovery() {
  const companies = useApi<{ items: Company[] }>('/api/companies?prospects=false&limit=100')
  const scenario = useApi<any>('/api/demo/scenario')
  const [referenceId, setReferenceId] = useState<number | null>(null)
  useEffect(() => {
    if (!referenceId && scenario.data?.customer?.id) setReferenceId(scenario.data.customer.id)
  }, [referenceId, scenario.data])
  const leadPath = `/api/leads?limit=100${referenceId ? `&reference_company_id=${referenceId}` : ''}`
  const { data, loading, error } = useApi<{ items: any[]; count: number; total: number; score_explanation: string }>(leadPath)
  const [selected, setSelected] = useState<number | null>(null)
  const selectedLead = data?.items.find((lead: any) => lead.id === selected) || data?.items[0]
  return <>
    <PageTitle eyebrow="Prospecting · similarity ranked" title="Lead discovery" description="Surface prospects that resemble your strongest customer accounts—and see the evidence behind every score."
      action={<label className="reference-account-select"><span>Compare with customer</span><select className="select-control" value={referenceId ?? ''} onChange={event => setReferenceId(Number(event.target.value))}>{companies.data?.items.map(company => <option value={company.id} key={company.id}>{company.name}</option>)}</select></label>} />
    <div className="lead-intro"><div className="lead-intro-icon"><Target size={19} /></div><div><b>Explainable account matching · {data?.total ?? '—'} prospects</b><span>{data?.score_explanation || 'Ranking is based on synthetic account attributes; it is not verified intent.'}</span></div><div className="score-key"><i />Ranking score</div></div>
    <LoadState loading={companies.loading || scenario.loading || loading} error={companies.error || scenario.error || error}>{data && <div className="lead-workspace">
      <section className="panel lead-ranked-list" aria-label="Ranked prospects">
        <div className="table-heading"><div><h2>Prospect ranking</h2><p>{data.items.length} synthetic prospects · select one to inspect its evidence</p></div>        <span className="small-tag">Ranked</span></div>
        <div className="lead-column-head" aria-hidden="true"><span>Rank</span><span className="lead-column-details"><span>Company</span><span>Industry</span><span>Location</span></span><span>Score</span></div>
        <div className="lead-ranked-rows">{data.items.map((lead, index) => <button
          type="button"
          className={`lead-rank-row ${selectedLead?.id === lead.id ? 'active' : ''}`}
          key={lead.id}
          aria-pressed={selectedLead?.id === lead.id}
          onClick={() => setSelected(lead.id)}
        >
          <span className="lead-rank-number">{String(index + 1).padStart(2, '0')}</span>
          <span className="lead-rank-details"><b>{lead.name}</b><span className="lead-rank-industry"><i>Industry</i>{lead.industry}</span><span className="lead-rank-location"><i>Location</i>{lead.city} · {lead.pincode}</span></span>
          <span className="lead-rank-score"><b>{Math.round(lead.score * 100)}%</b><i><em style={{ width: `${lead.score * 100}%` }} /></i></span>
        </button>)}
        {!data.items.length && <div className="empty-state">No prospects are available for this comparison.</div>}
        </div>
      </section>
      {selectedLead && <section className="panel lead-inspector" aria-label={`Ranking evidence for ${selectedLead.name}`}>
        <div className="lead-inspector-heading"><div><span className="eyebrow">RANKED PROSPECT · #{String(data.items.findIndex((lead: any) => lead.id === selectedLead.id) + 1).padStart(2, '0')}</span><h2>{selectedLead.name}</h2><p>{selectedLead.industry} · {selectedLead.city}, {selectedLead.pincode}</p></div><div className="lead-inspector-score"><b>{Math.round(selectedLead.score * 100)}%</b><span>heuristic ranking score</span></div></div>
        <div className="lead-inspector-reference"><span>Compared with</span><b>{selectedLead.reference_company || 'No reference account'}</b><small>Prospect record {selectedLead.source_record_id || 'unknown'} · reference record {selectedLead.reference_source_record_id || 'unknown'}</small></div>
        <div className="lead-evidence">
          <h3>Why this prospect ranked here</h3>
          {selectedLead.evidence.map((item: string) => <p key={item}><Check size={14} />{item}</p>)}
          {selectedLead.score_breakdown && <div className="lead-score-breakdown">
            <b>Score breakdown</b>
            <span><i>Profile similarity × 85%</i><strong>{Math.round(selectedLead.score_breakdown.profile_similarity_contribution * 100)} pts</strong></span>
            <span><i>Positive revenue adjustment</i><strong>+{Math.round(selectedLead.score_breakdown.positive_adjustments * 100)} pts</strong></span>
            <span><i>Negative adjustments</i><strong>{Math.round(selectedLead.score_breakdown.negative_adjustments * 100)} pts</strong></span>
            <span className="lead-score-final"><i>Final bounded score</i><strong>{Math.round(selectedLead.score * 100)}%</strong></span>
          </div>}
          {selectedLead.limiting_factors?.length > 0 && <div className="lead-limitations">
            <h3>Factors limiting the score</h3>
            {selectedLead.limiting_factors.map((factor: any) => <p key={`${factor.type}-${factor.label}`}><span className="limitation-marker" /><b>{factor.label}</b><small>{factor.detail}</small></p>)}
          </div>}
        </div>
        <div className="inferred-label">Inferred from synthetic reference data · ranking score, not probability or verified intent</div>
      </section>}
    </div>}</LoadState>
  </>
}

function NextNeed() {
  const companies = useApi<{ items: Company[] }>('/api/companies?prospects=false&limit=100')
  const scenario = useApi<any>('/api/demo/scenario')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  useEffect(() => {
    if (!selectedId && scenario.data?.customer?.id) setSelectedId(scenario.data.customer.id)
  }, [selectedId, scenario.data])
  const prediction = useApi<any>(selectedId ? `/api/predictions/${selectedId}` : '')
  return <>
    <PageTitle eyebrow="Purchase affinity · predictive signals" title="Next-need prediction" description="Discover product categories an account may need next, based on peer purchasing patterns." />
    <div className="prediction-controls"><label>Select customer account</label><select className="select-control" value={selectedId ?? ''} onChange={event => setSelectedId(Number(event.target.value))}>{companies.data?.items.map(company => <option key={company.id} value={company.id}>{company.name} · {company.industry}</option>)}</select><span className="prediction-label"><Sparkles size={14} /> Predicted, not confirmed</span></div>
    <LoadState loading={companies.loading || scenario.loading || prediction.loading} error={companies.error || scenario.error || prediction.error}>{prediction.data && <>
      <div className="prediction-banner"><div className="prediction-icon"><Sparkles size={18} /></div><div><b>Purchase affinity signals for {prediction.data.company}</b><span>{prediction.data.notice}</span></div><span className="prediction-chip">Heuristic affinity</span></div>
      <div className="prediction-grid">{prediction.data.items.map((item: any, index: number) => <div className="prediction-card" key={item.product}>
        <div className="prediction-card-head"><span className={`prediction-art art-${index % 3}`}><Boxes size={20} /></span><span className="pred-rank">NEXT NEED · 0{index + 1}</span></div>
        <span className="product-category">{item.category}</span><h2>{item.product}</h2><p>{item.reason}</p>
        <div className="prediction-fit"><span>Rule-based ranking</span><b>{Math.round(item.score * 100)}%</b></div><div className="score-bar"><i style={{ width: `${item.score * 100}%` }} /></div>
        <div className="prediction-evidence"><CircleDot size={14} /><span>{item.score_label}</span></div>
        <div className="prediction-evidence-list">{item.evidence.map((evidence: string) => <p key={evidence}>{evidence}</p>)}</div>
        <div className="predicted-stamp">Predicted · synthetic signals · not a confirmed requirement</div>
      </div>)}</div>
      {!prediction.data.items.length && <div className="panel empty-state">No recommendations are available for this account yet.</div>}
    </>}</LoadState>
  </>
}

function Resolution() {
  const [tab, setTab] = useState<'pending' | 'records' | 'audit'>('pending')
  const [offset, setOffset] = useState(0)
  const [recordSearch, setRecordSearch] = useState('')
  const [candidateSearch, setCandidateSearch] = useState('')
  const debouncedRecordSearch = useDebouncedValue(recordSearch)
  const debouncedCandidateSearch = useDebouncedValue(candidateSearch)
  const params = new URLSearchParams({ limit: '50', offset: String(offset), q: debouncedRecordSearch })
  const reviews = useApi<{ items: any[]; count: number; total: number }>(tab === 'pending' ? '/api/resolutions?status=pending&limit=100' : '')
  const pendingCount = useApi<{ total: number }>('/api/resolutions?status=pending&limit=1')
  const records = useApi<{ items: any[]; count: number; total: number; limit: number; offset: number }>(tab === 'records' ? `/api/records?${params}` : '')
  const audit = useApi<{ items: any[]; count: number; total: number }>(tab === 'audit' ? '/api/review-audit?limit=100' : '')
  const [pendingId, setPendingId] = useState<number | null>(null)
  const [reviewReasons, setReviewReasons] = useState<Record<number, string>>({})
  const [actionError, setActionError] = useState<string | null>(null)
  const [decisionMessage, setDecisionMessage] = useState<string | null>(null)
  const [scanMessage, setScanMessage] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const current = tab === 'pending' ? reviews : tab === 'records' ? records : audit
  const visibleReviews = reviews.data?.items.filter((item: any) => (
    `${item.left.name} ${item.right.name} ${item.left.source} ${item.right.source}`
      .toLocaleLowerCase()
      .includes(debouncedCandidateSearch.trim().toLocaleLowerCase())
  )) || []
  async function decide(item: any, status: 'approved' | 'rejected') {
    const hasConflicts = item.contradictions.length > 0
    const reason = reviewReasons[item.id]?.trim() || undefined
    if (status === 'approved' && hasConflicts && !window.confirm(
      `This candidate has contradictory evidence: ${item.contradictions.join(', ')}. Confirm that you reviewed these conflicts and still want to merge the records?`,
    )) return
    if (status === 'rejected' && !window.confirm(
      `Keep ${item.left.name} and ${item.right.name} as separate records?`,
    )) return
    setPendingId(item.id); setActionError(null); setDecisionMessage(null)
    try {
      await request(`/api/resolutions/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          acknowledge_conflicts: status === 'approved' && hasConflicts,
          reason: reason || (hasConflicts && status === 'approved' ? 'Contradictory evidence explicitly acknowledged in review' : undefined),
        }),
      })
      setDecisionMessage(status === 'approved'
        ? 'Match approved. Original source records are preserved in one identity group.'
        : 'Match rejected. The source records remain separate.')
      reviews.reload()
      pendingCount.reload()
      records.reload()
      audit.reload()
    } catch (reason) { setActionError(reason instanceof Error ? reason.message : 'Could not save review decision') }
    finally { setPendingId(null) }
  }
  async function runScan() {
    setScanning(true)
    setActionError(null)
    setDecisionMessage(null)
    setScanMessage(null)
    try {
      const result = await request<{ created: number; candidates_evaluated: number; pending: number }>('/api/resolutions/scan', { method: 'POST' })
      setScanMessage(`Scan complete: ${result.candidates_evaluated} candidate pair(s) assessed, ${result.created} new review(s), and ${result.pending} awaiting human review. No records were merged automatically.`)
      reviews.reload()
      pendingCount.reload()
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Could not run the resolution scan')
    } finally {
      setScanning(false)
    }
  }
  return <>
    <PageTitle eyebrow="Data quality · human-in-the-loop" title="Data & resolution centre" description="Inspect imported source records, review identity candidates, and retain every decision."
      action={<div className="resolution-actions"><span className="review-count"><GitBranch size={14} />{pendingCount.data?.total ?? '—'} awaiting review</span><button className="button secondary" onClick={runScan} disabled={scanning}><GitBranch size={14} />{scanning ? 'Scanning…' : 'Run resolution scan'}</button></div>} />
    <div className="resolution-notice"><ShieldCheck size={17} /><div><b>Weak signals never merge records automatically</b><span>Shared addresses and generic email domains are not treated as sufficient identity evidence. Conflicts are called out for analyst review.</span></div></div>
    <div className="resolution-tabs" role="tablist" aria-label="Resolution centre views">
      {([['pending', 'Pending matches'], ['records', 'Imported records'], ['audit', 'Review audit']] as const).map(([key, label]) => <button
        key={key}
        type="button"
        role="tab"
        tabIndex={tab === key ? 0 : -1}
        aria-selected={tab === key}
        className={tab === key ? 'active' : ''}
        onClick={() => { setTab(key); setOffset(0) }}
        onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
          event.preventDefault()
          const tabs = ['pending', 'records', 'audit'] as const
          const currentIndex = tabs.indexOf(tab)
          const nextIndex = event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabs.length - 1
              : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
          setTab(tabs[nextIndex])
          setOffset(0)
          window.requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`button[role="tab"][aria-selected="true"]`)?.focus())
        }}
      >{label}</button>)}
    </div>
    {actionError && <div className="inline-error" role="alert">{actionError}</div>}
    {decisionMessage && <div className="scan-success" role="status" aria-live="polite">{decisionMessage}</div>}
    {scanMessage && <div className="scan-success" role="status" aria-live="polite">{scanMessage}</div>}
    {tab === 'pending' && <div className="resolution-filter"><Search size={15} /><input value={candidateSearch} onChange={event => setCandidateSearch(event.target.value)} placeholder="Find a candidate by company or source…" /></div>}
    <LoadState loading={current.loading} error={current.error}>{tab === 'pending' && reviews.data && <section className="resolution-list">
      {!visibleReviews.length && <div className="panel empty-state">{reviews.data.items.length ? 'No pending candidates match this search.' : 'No potential matches are waiting for review. Run a resolution scan to generate candidates from available signals.'}</div>}
      {visibleReviews.map(item => <article className="panel resolution-card" key={item.id}>
        <div className="resolution-head"><div><span className="eyebrow">Match candidate · #{String(item.id).padStart(4, '0')}</span><h2>Potential duplicate identity</h2><small className="resolution-created">Candidate created {new Date(item.created_at).toLocaleString('en-IN')}</small></div><div className="resolution-head-status"><div className="resolution-score"><span>Rule-based score · not probability</span><strong>{Math.round(item.confidence * 100)}%</strong><i><em style={{ width: `${item.confidence * 100}%` }} /></i></div><span className="review-pill">Manual review · pending</span></div></div>
        <div className="match-pair">
          {[item.left, item.right].map((company: Company & { source_record_id?: string }, index: number) => <div className="match-company" key={company.id}><span className="match-source">Source record 0{index + 1}</span><h3>{company.name}</h3><span>{company.city} · {company.pincode} · {company.industry}</span><small>{company.gstin || 'GSTIN not provided'} · {company.source}</small><small>Source ID: {company.source_record_id || 'Unknown'}</small></div>)}
        </div>
        <div className="resolution-evidence"><div className="resolution-signals"><b>Matching signals</b>{item.contradictions.includes('GSTIN values differ') && <p className="signal-note">Signal contributions are shown before the 30% GSTIN-conflict cap; the final score is not a probability.</p>}{item.signals.length ? <div className="signal-chip-list">{item.signals.map((signal: any) => <span className={`signal-chip ${signal.matched ? '' : 'signal-weak'}`} key={`${signal.name}-${signal.detail}`}>{signal.matched ? <Check size={12} /> : <X size={12} />}{signal.name}<small>{signal.detail}{signal.contribution !== undefined ? ` · +${Math.round(signal.contribution * 100)} points` : ''}</small></span>)}</div> : <p className="muted-copy">No supporting signals found.</p>}</div>
          <div className="resolution-conflicts"><b>Contradictions</b>{item.contradictions.length ? <div className="contradiction-list">{item.contradictions.map((value: string) => <span className="contradiction" key={value}><X size={13} />{value}</span>)}</div> : <span className="no-contradiction">No direct conflicts detected</span>}</div>
        </div>
        <div className="resolution-review-reason">
          <label htmlFor={`resolution-reason-${item.id}`}>Decision reason <span>optional</span></label>
          <input
            id={`resolution-reason-${item.id}`}
            value={reviewReasons[item.id] || ''}
            maxLength={500}
            onChange={event => setReviewReasons(current => ({ ...current, [item.id]: event.target.value }))}
            placeholder="Record why this decision was made…"
          />
        </div>
        <div className="resolution-footer"><span><Clock3 size={13} />Synthetic source data · original records are preserved</span><div><button className="button reject" disabled={pendingId === item.id} onClick={() => decide(item, 'rejected')}>Keep separate</button><button className="button approve" disabled={pendingId === item.id} onClick={() => decide(item, 'approved')}><Check size={14} />Confirm match</button></div></div>
      </article>)}
    </section>}
    {tab === 'records' && records.data && <section className="panel table-panel">
      <div className="record-search"><Search size={15} /><input value={recordSearch} onChange={event => { setRecordSearch(event.target.value); setOffset(0) }} placeholder="Search imported companies or source record IDs…" /><span>{records.data.total} source records</span></div>
      <div className="table-wrap"><table><thead><tr><th>Source record</th><th>Business</th><th>Source</th><th>Industry</th><th>Location</th><th>Resolution state</th><th>Imported</th></tr></thead><tbody>
        {records.data.items.map((row: any) => <tr key={row.id}><td>{row.source_record_id}</td><td><b>{row.company_name}</b><span className="table-sub">{row.payload.gstin || 'GSTIN unknown'} · {row.payload.email || 'Email unknown'}</span></td><td>{row.source}</td><td>{row.payload.industry}</td><td>{row.payload.city} · {row.payload.pincode}</td><td><span className={`record-status ${row.resolution_status === 'pending_review' ? 'prospect' : 'verified'}`}>{row.resolution_status.replace(/_/g, ' ')}</span></td><td>{new Date(row.imported_at).toLocaleDateString('en-IN')}</td></tr>)}
      </tbody></table></div>
      {!records.data.items.length && <div className="empty-state">No imported source records match this search.</div>}
      {records.data.total > 50 && <div className="list-pagination"><button className="button secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>Previous</button><span>{offset + 1}–{Math.min(offset + records.data.count, records.data.total)} of {records.data.total}</span><button className="button secondary" disabled={offset + records.data.count >= records.data.total} onClick={() => setOffset(offset + 50)}>Next</button></div>}
    </section>}
    {tab === 'audit' && audit.data && <section className="resolution-list">
      {!audit.data.items.length && <div className="panel empty-state">No review decisions have been recorded yet.</div>}
      {audit.data.items.map(item => <article className="panel audit-card" key={item.id}><div><span className="eyebrow">REVIEW #{item.review_id} · {item.decision.toUpperCase()}</span><h2>{item.companies.map((company: Company) => company.name).join(' ↔ ')}</h2><p>{item.reason || 'No optional reason supplied.'}</p></div><div className="audit-meta"><span>{item.reviewer}</span><time>{new Date(item.created_at).toLocaleString('en-IN')}</time><small>Identity group {item.previous_identity_group || 'unknown'} → {item.resulting_identity_group || 'unchanged'}</small></div></article>)}
    </section>}</LoadState>
  </>
}

export default WorkspaceApp
