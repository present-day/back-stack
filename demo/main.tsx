import { useBackClose } from '@present-day/back-stack'
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { createRoot } from 'react-dom/client'

function Sheet({
  open,
  title,
  onBack,
  onDismiss,
  isDirty,
  onDirtyBack,
  children,
}: {
  open: boolean
  title: string
  /** Back closed it. */
  onBack: () => void
  /** Escape or a tap outside closed it. */
  onDismiss: () => void
  isDirty?: () => boolean
  onDirtyBack?: () => void
  children: ReactNode
}) {
  useBackClose({ open, onClose: onBack, isDirty, onDirtyBack })

  const titleId = useId()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  const dismiss = () => {
    if (isDirty?.()) onDirtyBack?.()
    else onDismiss()
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape is handled by the dialog's cancel event
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        dismiss()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss()
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  )
}

function App() {
  const [details, setDetails] = useState(false)
  const [filters, setFilters] = useState(false)
  const [form, setForm] = useState(false)
  const [prompt, setPrompt] = useState(false)
  const [name, setName] = useState('')
  const [log, setLog] = useState<string[]>([])

  const note = useCallback((line: string) => {
    setLog((lines) => [line, ...lines].slice(0, 6))
  }, [])

  const openCount = [details, filters, form, prompt].filter(Boolean).length
  const backWill =
    openCount === 0
      ? 'Leave this page'
      : form && !prompt && name !== ''
        ? 'Ask before closing the form'
        : openCount === 1
          ? 'Close it'
          : 'Close the top one'

  const closeForm = () => {
    setPrompt(false)
    setForm(false)
    setName('')
  }

  return (
    <main>
      <p className="eyebrow">@present-day/back-stack</p>
      <h1>Back closes the top overlay instead of leaving the page.</h1>
      <p className="lede">
        Open something below, then press your browser's Back button. On a phone,
        use the back gesture or Android's back button.
      </p>
      <code className="install">npm i @present-day/back-stack</code>
      <p className="links">
        <a href="https://github.com/present-day/back-stack">GitHub</a>
        <a href="https://www.npmjs.com/package/@present-day/back-stack">npm</a>
        <a href="https://present.day">Made by Present Day</a>
      </p>

      <div className="cards">
        <section className="card">
          <h2>One sheet</h2>
          <p>
            Back closes it. Close it with its button instead, and the next Back
            is not swallowed.
          </p>
          <button
            type="button"
            className="primary"
            onClick={() => {
              setDetails(true)
              note('Opened the sheet')
            }}
          >
            Open a sheet
          </button>
        </section>

        <section className="card">
          <h2>Unsaved changes</h2>
          <p>Type something, then go back. The form asks before it closes.</p>
          <button
            type="button"
            className="primary"
            onClick={() => {
              setForm(true)
              note('Opened the form')
            }}
          >
            Open a form
          </button>
        </section>
      </div>

      <section className="history" aria-labelledby="history-title">
        <h2 id="history-title">What Back does now</h2>
        <dl>
          <div>
            <dt>Overlays open</dt>
            <dd>{openCount}</dd>
          </div>
          <div>
            <dt>Back will</dt>
            <dd className="words">{backWill}</dd>
          </div>
        </dl>
        <ol className="log" aria-label="What just happened">
          {log.length === 0 ? (
            <li className="empty">Nothing yet. Open a sheet.</li>
          ) : (
            log.map((line, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: lines repeat, and the list only ever shifts down
              <li key={index}>{line}</li>
            ))
          )}
        </ol>
      </section>

      <footer>
        Each open overlay adds one history entry, a copy of the current URL.
        Back removes it and closes the overlay. Closing it any other way removes
        the entry too.
      </footer>

      <Sheet
        open={details}
        title="A sheet"
        onBack={() => {
          setFilters(false)
          setDetails(false)
          note('Back closed the sheet')
        }}
        onDismiss={() => {
          setDetails(false)
          note('Closed the sheet without Back')
        }}
      >
        <p>
          Press Back and this closes. You stay on the page, with no entry left
          behind.
        </p>
        <div className="actions">
          <button
            type="button"
            className="primary"
            onClick={() => {
              setFilters(true)
              note('Opened a second sheet on top')
            }}
          >
            Open another on top
          </button>
          <button
            type="button"
            onClick={() => {
              setDetails(false)
              note('Closed the sheet with its button')
            }}
          >
            Close
          </button>
        </div>
      </Sheet>

      <Sheet
        open={filters}
        title="A second sheet"
        onBack={() => {
          setFilters(false)
          note('Back closed the top sheet only')
        }}
        onDismiss={() => {
          setFilters(false)
          note('Closed the top sheet without Back')
        }}
      >
        <p>
          Two overlays, two entries. Back closes this one and leaves the first
          open.
        </p>
        <div className="actions">
          <button
            type="button"
            className="primary"
            onClick={() => {
              setFilters(false)
              setDetails(false)
              note('Closed both sheets at once')
            }}
          >
            Close both
          </button>
          <button
            type="button"
            onClick={() => {
              setFilters(false)
              note('Closed the top sheet with its button')
            }}
          >
            Close this one
          </button>
        </div>
      </Sheet>

      <Sheet
        open={form}
        title="A form"
        isDirty={() => name !== ''}
        onDirtyBack={() => {
          setPrompt(true)
          note('Asked before closing: the form has changes')
        }}
        onBack={() => {
          closeForm()
          note('Back closed the form')
        }}
        onDismiss={() => {
          closeForm()
          note('Closed the form without Back')
        }}
      >
        <p>
          With nothing typed, Back closes this. With changes, it asks first.
        </p>
        <label>
          Your name
          <input
            value={name}
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="actions">
          <button
            type="button"
            className="primary"
            onClick={() => {
              closeForm()
              note('Saved and closed the form')
            }}
          >
            Save
          </button>
        </div>
      </Sheet>

      <Sheet
        open={prompt}
        title="Discard changes?"
        onBack={() => {
          setPrompt(false)
          note('Back closed the prompt and kept the form')
        }}
        onDismiss={() => setPrompt(false)}
      >
        <p>You typed a name and haven't saved it.</p>
        <div className="actions">
          <button
            type="button"
            className="danger"
            onClick={() => {
              closeForm()
              note('Discarded the changes')
            }}
          >
            Discard
          </button>
          <button type="button" onClick={() => setPrompt(false)}>
            Keep editing
          </button>
        </div>
      </Sheet>
    </main>
  )
}

const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)
