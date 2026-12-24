import { backStackDepth, useBackClose } from '@present-day/back-stack'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'

type Go = (path: string) => void

/** A small client router: it pushes to navigate and follows Back from popstate. */
function useRouter() {
  const [path, setPath] = useState(window.location.pathname)
  const [pops, setPops] = useState(0)
  useEffect(() => {
    const onPop = () => {
      setPops((count) => count + 1)
      setPath(window.location.pathname)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const go: Go = (to) => {
    window.history.pushState(null, '', to)
    setPath(to)
  }
  return { path, pops, go }
}

function Sheet({
  name,
  open,
  onClose,
  dirty = false,
  onDiscard,
  suppressHistoryBackRef,
  children,
}: {
  name: string
  open: boolean
  onClose: () => void
  dirty?: boolean
  onDiscard?: () => void
  suppressHistoryBackRef?: React.MutableRefObject<boolean>
  children?: ReactNode
}) {
  const [asking, setAsking] = useState(false)
  useBackClose({
    open,
    onClose,
    isDirty: () => dirty,
    onDirtyBack: () => setAsking(true),
    suppressHistoryBackRef,
  })
  if (!open) return null
  return (
    <section role="dialog" aria-label={name}>
      <h2>{name}</h2>
      <button type="button" onClick={onClose}>
        Close {name}
      </button>
      {children}
      {asking && (
        <div role="alertdialog" aria-label="Discard changes?">
          <button type="button" onClick={() => setAsking(false)}>
            Keep editing
          </button>
          <button
            type="button"
            onClick={() => {
              setAsking(false)
              onDiscard?.()
            }}
          >
            Discard
          </button>
        </div>
      )}
    </section>
  )
}

function Home({ go }: { go: Go }) {
  const [sheet, setSheet] = useState(false)
  const [details, setDetails] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [filters, setFilters] = useState(false)
  const [sort, setSort] = useState(false)
  const [panel, setPanel] = useState<'A' | 'B' | null>(null)
  const leavingRef = useRef(false)
  return (
    <>
      <h1>Home</h1>
      <button type="button" onClick={() => setSheet(true)}>
        Open sheet
      </button>
      <button type="button" onClick={() => setSheet((open) => !open)}>
        Toggle sheet
      </button>
      <button type="button" onClick={() => setFilters(true)}>
        Open filters too
      </button>
      <button type="button" onClick={() => setSort(true)}>
        Open sort too
      </button>
      <button type="button" onClick={() => setSheet(false)}>
        Close the sheet under
      </button>
      <button type="button" onClick={() => setPanel('A')}>
        Open panel A
      </button>
      <button type="button" onClick={() => setPanel('B')}>
        Swap to panel B
      </button>
      {panel && (
        <Sheet
          key={panel}
          name={`Panel ${panel}`}
          open
          onClose={() => setPanel(null)}
        />
      )}
      <button
        type="button"
        onClick={() => {
          setSheet(false)
          setFilters(false)
          setSort(false)
        }}
      >
        Close everything
      </button>
      <Sheet name="Sort" open={sort} onClose={() => setSort(false)} />
      <Sheet
        name="Sheet"
        open={sheet}
        onClose={() => setSheet(false)}
        dirty={dirty}
        onDiscard={() => {
          setDirty(false)
          setSheet(false)
        }}
        suppressHistoryBackRef={leavingRef}
      >
        <label>
          <input
            type="checkbox"
            checked={dirty}
            onChange={(event) => setDirty(event.target.checked)}
          />
          Unsaved changes
        </label>
        <button type="button" onClick={() => setDetails(true)}>
          Open details
        </button>
        <button type="button" onClick={() => go('/other')}>
          Go to the other page
        </button>
        <button
          type="button"
          onClick={() => {
            leavingRef.current = true
            setSheet(false)
            go('/other')
          }}
        >
          Close and go to the other page
        </button>
        <button
          type="button"
          onClick={() => {
            setSheet(false)
            setFilters(true)
          }}
        >
          Switch to filters
        </button>
        <button
          type="button"
          onClick={() => {
            setSheet(false)
            setSort(true)
          }}
        >
          Switch to sort
        </button>
        <Sheet
          name="Details"
          open={details}
          onClose={() => setDetails(false)}
        />
      </Sheet>
      <Sheet name="Filters" open={filters} onClose={() => setFilters(false)} />
    </>
  )
}

function App() {
  const { path, pops, go } = useRouter()
  return (
    <>
      <p>
        Router saw <output aria-label="Router pops">{pops}</output> back or
        forward steps.
      </p>
      {path === '/' ? (
        <Home go={go} />
      ) : (
        <>
          <h1>{path === '/start' ? 'Start' : 'Other'}</h1>
          <button type="button" onClick={() => go('/')}>
            Go home
          </button>
        </>
      )}
    </>
  )
}

window.overlayDepth = () => backStackDepth(window.history.state)

const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)
