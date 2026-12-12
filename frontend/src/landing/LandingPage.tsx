import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown, ArrowRight, ArrowUpRight, Check, ChevronRight, CircleDot,
  Database, GitBranch, Menu, Network, ShieldCheck, Sparkles, X,
} from 'lucide-react'
import {
  motion, useReducedMotion, useScroll, useTransform,
} from 'framer-motion'
import IdentityShader from './IdentityShader'
import './landing.css'

const navigationLinks = [
  { label: 'Platform', href: '#platform' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Product', href: '#product' },
  { label: 'About', href: '#about' },
]

const modules = [
  {
    name: 'Overview',
    description: 'Identity health, customer activity, industry distribution and commercial signals in one view.',
  },
  {
    name: 'Field account brief',
    description: 'A focused account view of business identity, contacts, locations, purchases and evidence.',
  },
  {
    name: 'Customer intelligence',
    description: 'Search business records and inspect unified profiles, related entities and source provenance.',
  },
  {
    name: 'Knowledge graph',
    description: 'Explore company, people, location, product and order relationships with edge evidence.',
  },
  {
    name: 'Territory intelligence',
    description: 'Filter by city, district, PIN code and industry; compare observed activity and indicative potential.',
  },
  {
    name: 'Lead discovery',
    description: 'Rank synthetic prospects against a reference account and inspect the evidence behind each score.',
  },
  {
    name: 'Next-need prediction',
    description: 'Review product-affinity signals grounded in peer purchasing and observed interactions.',
  },
  {
    name: 'Data & resolution',
    description: 'Review candidate records, matching signals, contradictions and human decisions.',
  },
] as const

type StoryVariant = 'fragments' | 'converge' | 'identity' | 'network' | 'signals'

function LandingHeader() {
  const [menuOpen, setMenuOpen] = useState(false)

  const closeMenu = () => setMenuOpen(false)

  return (
    <header className="landing-header">
      <a className="landing-brand" href="/" aria-label="SYNAPSE home">
        <span className="landing-brand-mark"><Network size={20} strokeWidth={1.7} /></span>
        <span>SYNAPSE</span>
      </a>
      <nav className="landing-nav" aria-label="Main navigation">
        {navigationLinks.map(link => <a href={link.href} key={link.href}>{link.label}</a>)}
      </nav>
      <a className="landing-header-cta" href="/app">Enter workspace <ArrowUpRight size={15} /></a>
      <button
        className="landing-menu-button"
        type="button"
        aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen(open => !open)}
      >
        {menuOpen ? <X size={20} /> : <Menu size={20} />}
      </button>
      {menuOpen && <nav className="landing-mobile-nav" aria-label="Mobile navigation">
        {navigationLinks.map(link => <a href={link.href} key={link.href} onClick={closeMenu}>{link.label}</a>)}
        <a href="/app" onClick={closeMenu}>Enter workspace <ArrowUpRight size={15} /></a>
      </nav>}
    </header>
  )
}

function StoryVisual({ variant }: { variant: StoryVariant }) {
  const visualRef = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({
    target: visualRef,
    offset: ['start end', 'end start'],
  })
  const y = useTransform(scrollYProgress, [0, 1], [20, -20])

  return (
    <motion.div ref={visualRef} className={`landing-visual landing-visual-${variant}`} style={{ y }} aria-hidden="true">
      {variant === 'fragments' && <div className="fragment-field">
        <div className="fragment-record fragment-record-a"><span>Source record</span><b>Company name</b><i /></div>
        <div className="fragment-record fragment-record-b"><span>Source record</span><b>GSTIN</b><i /></div>
        <div className="fragment-record fragment-record-c"><span>Source record</span><b>Location</b><i /></div>
        <svg viewBox="0 0 640 390" preserveAspectRatio="none">
          <path d="M92 98 C185 98 180 190 288 190" />
          <path d="M487 103 C410 103 400 190 288 190" />
          <path d="M120 293 C205 293 204 190 288 190" />
        </svg>
        <div className="visual-caption"><CircleDot size={13} /> Separate sources. Partial context.</div>
      </div>}
      {variant === 'converge' && <div className="convergence-field">
        <div className="convergence-lines"><i /><i /><i /><i /></div>
        <div className="convergence-source source-one"><span>Record A</span><b>Name</b></div>
        <div className="convergence-source source-two"><span>Record B</span><b>Registry ID</b></div>
        <div className="convergence-source source-three"><span>Record C</span><b>Address</b></div>
        <div className="identity-core"><Network size={25} /><span>Resolved identity</span></div>
        <div className="visual-caption"><ShieldCheck size={13} /> Evidence stays attached to the match.</div>
      </div>}
      {variant === 'identity' && <div className="identity-field">
        <div className="identity-orbit orbit-one" />
        <div className="identity-orbit orbit-two" />
        <div className="identity-record"><span>Identity group</span><Network size={28} /><b>One business identity</b></div>
        <div className="identity-source identity-source-one"><Database size={15} /><span>Source record</span></div>
        <div className="identity-source identity-source-two"><Database size={15} /><span>Source record</span></div>
        <div className="visual-caption"><GitBranch size={13} /> Review uncertainty before a decision.</div>
      </div>}
      {variant === 'network' && <div className="network-field">
        <svg viewBox="0 0 640 390" preserveAspectRatio="none">
          <path d="M122 196 L260 102 L390 142 L510 76 M122 196 L260 288 L390 244 L510 76 M260 102 L390 244" />
          <path d="M260 102 L510 76 M122 196 L390 142" className="network-path-accent" />
        </svg>
        <div className="graph-node graph-company"><Network size={18} /><span>Company</span></div>
        <div className="graph-node graph-person"><span>Person</span></div>
        <div className="graph-node graph-location"><span>Location</span></div>
        <div className="graph-node graph-product"><span>Product</span></div>
        <div className="graph-node graph-order"><span>Order</span></div>
        <div className="visual-caption"><GitBranch size={13} /> Relationships carry source evidence.</div>
      </div>}
      {variant === 'signals' && <div className="signals-field">
        <div className="signal-rail"><span>Observed records</span><i /><i /><i /></div>
        <div className="signal-rail signal-rail-strong"><span>Connected identity</span><i /><i /></div>
        <div className="signal-output"><Sparkles size={18} /><div><span>Explainable signal</span><b>Heuristic, not probability</b></div></div>
        <div className="visual-caption"><Check size={13} /> Recommendations remain distinct from facts.</div>
      </div>}
    </motion.div>
  )
}

function StoryBeat({
  number, eyebrow, title, copy, variant, reverse = false,
}: {
  number: string
  eyebrow: string
  title: string
  copy: string
  variant: StoryVariant
  reverse?: boolean
}) {
  const reducedMotion = useReducedMotion()

  return (
    <article className={`landing-story-beat ${reverse ? 'landing-story-reverse' : ''}`}>
      <motion.div
        className="landing-story-copy"
        initial={reducedMotion ? false : { opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.35 }}
        transition={{ duration: reducedMotion ? 0 : 0.7, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className="landing-step-number">{number}</span>
        <p className="landing-eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
        <p className="landing-body-copy">{copy}</p>
      </motion.div>
      <StoryVisual variant={variant} />
    </article>
  )
}

function ProductShowcase() {
  const [activeIndex, setActiveIndex] = useState(0)
  const [previewReady, setPreviewReady] = useState(false)
  const previewRef = useRef<HTMLIFrameElement>(null)
  const activeModule = modules[activeIndex]

  useEffect(() => {
    const handleActiveModule = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin || event.source !== previewRef.current?.contentWindow) return
      if (typeof event.data !== 'object' || event.data === null) return
      const message = event.data as { type?: unknown; module?: unknown }
      if (message.type !== 'synapse:module-active' || typeof message.module !== 'string') return
      const nextIndex = modules.findIndex(module => module.name === message.module)
      if (nextIndex >= 0) setActiveIndex(nextIndex)
    }

    window.addEventListener('message', handleActiveModule)
    return () => window.removeEventListener('message', handleActiveModule)
  }, [])

  const selectModule = (index: number) => {
    if (index === activeIndex) return
    setActiveIndex(index)
    previewRef.current?.contentWindow?.postMessage(
      { type: 'synapse:select-module', module: modules[index].name },
      window.location.origin,
    )
  }

  return (
    <section className="landing-product-section" id="product">
      <div className="landing-section-intro">
        <p className="landing-eyebrow">The SYNAPSE workspace</p>
        <h2>One identity layer.<br /><span>Eight connected views.</span></h2>
        <p className="landing-body-copy">Move from customer-wide signals to source-level evidence without leaving the same intelligence workspace.</p>
      </div>
      <div className="landing-product-layout">
        <div className="landing-module-selector" role="group" aria-label="Choose a workspace module">
          {modules.map((module, index) => <button
            type="button"
            className={`landing-module-option ${index === activeIndex ? 'is-active' : ''}`}
            aria-pressed={index === activeIndex}
            key={module.name}
            onClick={() => selectModule(index)}
          >
            <span className="landing-module-index">{String(index + 1).padStart(2, '0')}</span>
            <span className="landing-module-name">{module.name}</span>
            {index === activeIndex && <ChevronRight className="landing-module-arrow" size={16} />}
          </button>)}
        </div>
        <div className="landing-product-preview">
          <div className="landing-preview-heading">
            <div><span className="landing-preview-live" /> Live module preview</div>
            <span><Database size={13} /> Synthetic dataset</span>
          </div>
          <div className="landing-preview-frame">
            {!previewReady && <div className="landing-preview-loading" aria-hidden="true">
              <span className="landing-preview-loader" />
              <span>Opening {activeModule.name}</span>
            </div>}
            <iframe
              ref={previewRef}
              title={`${activeModule.name} live workspace preview`}
              src="/app?module=Overview"
              loading="lazy"
              onLoad={() => {
                setPreviewReady(true)
                previewRef.current?.contentWindow?.postMessage(
                  { type: 'synapse:select-module', module: activeModule.name },
                  window.location.origin,
                )
              }}
            />
          </div>
          <div className="landing-preview-caption">
            <div><span className="landing-eyebrow">{activeModule.name}</span><p>{activeModule.description}</p></div>
            <a href="/app" aria-label={`Enter the SYNAPSE workspace from ${activeModule.name}`}>Open workspace <ArrowUpRight size={15} /></a>
          </div>
        </div>
      </div>
    </section>
  )
}

export default function LandingPage() {
  const { scrollYProgress } = useScroll()
  const reducedMotion = useReducedMotion()

  return (
    <div className="landing-page">
      <IdentityShader scrollProgress={scrollYProgress} />
      <motion.div className="landing-scroll-progress" style={{ scaleX: scrollYProgress }} aria-hidden="true" />
      <LandingHeader />
      <main className="landing-main">
        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-hero-content">
            <motion.div
              className="landing-hero-copy"
              initial={reducedMotion ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reducedMotion ? 0 : 0.9, delay: reducedMotion ? 0 : 0.12, ease: [0.22, 1, 0.36, 1] }}
            >
              <p className="landing-eyebrow"><span /> Business identity &amp; intelligence</p>
              <h1 id="landing-title">Your business data.<br /><em>Connected.</em></h1>
              <p className="landing-hero-description">Unify fragmented identities. Reveal hidden relationships. Turn disconnected business records into explainable intelligence.</p>
              <div className="landing-hero-actions">
                <a className="landing-primary-cta" href="/app">Explore SYNAPSE <ArrowUpRight size={17} /></a>
                <a className="landing-secondary-cta" href="#platform">Discover the platform <ArrowDown size={15} /></a>
              </div>
              <div className="landing-hero-note"><Database size={14} /> A synthetic-data product preview</div>
            </motion.div>
            <motion.div
              className="landing-hero-side-note"
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: reducedMotion ? 0 : 1, delay: reducedMotion ? 0 : 0.7 }}
            >
              <span>IDENTITY</span><i /><span>RELATIONSHIPS</span><i /><span>INTELLIGENCE</span>
            </motion.div>
          </div>
          <a className="landing-scroll-cue" href="#platform"><span>Scroll to explore</span><ArrowDown size={15} /></a>
          <div className="landing-hero-edge" aria-hidden="true"><span>01</span><i /><span>05</span></div>
        </section>

        <section className="landing-platform-section" id="platform">
          <div className="landing-section-intro">
            <p className="landing-eyebrow">From scattered evidence to connected context</p>
            <h2>Identity is the beginning.<br /><span>Intelligence is what follows.</span></h2>
          </div>
          <div className="landing-story-list" id="how-it-works">
            <StoryBeat
              number="01"
              eyebrow="The problem"
              title="Your business data is everywhere."
              copy="Names, registry identifiers, contacts and locations arrive as separate observations. Without their sources, a match can be difficult to trust."
              variant="fragments"
            />
            <StoryBeat
              number="02"
              eyebrow="The transformation"
              title="Until everything connects."
              copy="SYNAPSE brings candidate records together while keeping provenance and contradictory evidence visible."
              variant="converge"
              reverse
            />
            <StoryBeat
              number="03"
              eyebrow="Identity resolution"
              title="One identity. Multiple records."
              copy="A resolved business profile links its source records; uncertain candidates stay in a human-review workflow."
              variant="identity"
            />
            <StoryBeat
              number="04"
              eyebrow="Relationship intelligence"
              title="Every connection tells a story."
              copy="Explore how companies relate to people, locations, products and orders—and inspect the evidence behind each relationship."
              variant="network"
              reverse
            />
            <StoryBeat
              number="05"
              eyebrow="Actionable intelligence"
              title="From raw records to meaningful signals."
              copy="Compare prospects and surface product affinity with supporting evidence. Heuristic rankings are not probabilities or confirmed intent."
              variant="signals"
            />
          </div>
        </section>

        <ProductShowcase />

        <section className="landing-about-section" id="about">
          <div className="landing-about-mark"><Network size={26} strokeWidth={1.5} /></div>
          <div className="landing-about-copy">
            <p className="landing-eyebrow">Built around evidence</p>
            <h2>See the bigger picture.</h2>
            <p className="landing-body-copy">Identity links remain traceable. Contradictions stay visible. Predictions stay predictions. This preview uses synthetic records and does not imply a connection to external business registries.</p>
          </div>
          <a className="landing-primary-cta" href="/app">Enter SYNAPSE <ArrowRight size={17} /></a>
        </section>
      </main>
      <footer className="landing-footer">
        <a className="landing-brand" href="/" aria-label="SYNAPSE home"><span className="landing-brand-mark"><Network size={17} /></span><span>SYNAPSE</span></a>
        <span>Business identity &amp; intelligence · synthetic-data preview</span>
        <a href="/app">Open workspace <ArrowUpRight size={14} /></a>
      </footer>
    </div>
  )
}
