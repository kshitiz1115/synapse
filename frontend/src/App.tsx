import { lazy, Suspense, useEffect, useState } from 'react'
import LandingPage from './landing/LandingPage'

const WorkspaceApp = lazy(() => import('./WorkspaceApp'))
const currentPath = () => window.location.pathname.replace(/\/+$/, '') || '/'

export default function App() {
  const [path, setPath] = useState(currentPath)

  useEffect(() => {
    const handlePopState = () => setPath(currentPath())
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  if (path !== '/app') return <LandingPage />

  return (
    <Suspense fallback={<div className="landing-load-state" role="status">Opening the SYNAPSE workspace…</div>}>
      <WorkspaceApp />
    </Suspense>
  )
}
