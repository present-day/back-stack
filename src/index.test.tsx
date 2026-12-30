import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { type MutableRefObject, StrictMode, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { onHistoryStep, useBackClose } from './index'

const settle = () => act(() => new Promise((r) => setTimeout(r, 20)))

// A sheet left open steps back as it unmounts; land that before the next test.
afterEach(async () => {
  cleanup()
  await settle()
  uninstallNavigation()
  uninstallNavigation = () => {}
})

function Sheet({
  name,
  open,
  onClose,
  suppressHistoryBackRef,
}: {
  name: string
  open: boolean
  onClose: () => void
  suppressHistoryBackRef?: MutableRefObject<boolean>
}) {
  useBackClose({ open, onClose, suppressHistoryBackRef })
  return open ? (
    <div>
      <span>{name} sheet</span>
      <button type="button" onClick={onClose}>
        close {name}
      </button>
    </div>
  ) : null
}

function SwapSheets({ secondFirst = false }: { secondFirst?: boolean }) {
  const [shown, setShown] = useState<'first' | 'second' | null>('first')
  const sheet = (name: 'first' | 'second') => (
    <Sheet
      key={name}
      name={name}
      open={shown === name}
      onClose={() => setShown(null)}
    />
  )
  return (
    <>
      {secondFirst
        ? [sheet('second'), sheet('first')]
        : [sheet('first'), sheet('second')]}
      <button type="button" onClick={() => setShown('second')}>
        swap
      </button>
    </>
  )
}

function MountSwap() {
  const [shown, setShown] = useState<'A' | 'B' | null>('A')
  return (
    <>
      {shown && (
        <Sheet key={shown} name={shown} open onClose={() => setShown(null)} />
      )}
      <button type="button" onClick={() => setShown('B')}>
        swap
      </button>
      <button type="button" onClick={() => setShown(null)}>
        close
      </button>
    </>
  )
}

function ThreeSheets() {
  const [open, setOpen] = useState(['1', '2', '3'])
  return (
    <>
      {['1', '2', '3'].map((name) => (
        <Sheet
          key={name}
          name={name}
          open={open.includes(name)}
          onClose={() => setOpen((names) => names.filter((n) => n !== name))}
        />
      ))}
      <button type="button" onClick={() => setOpen(['2'])}>
        close outer two
      </button>
    </>
  )
}

function NestedUnderTwo() {
  const [open, setOpen] = useState<string[]>([])
  const sheet = (name: string) => (
    <Sheet
      name={name}
      open={open.includes(name)}
      onClose={() => setOpen((names) => names.filter((n) => n !== name))}
    />
  )
  return (
    <>
      {sheet('kept')}
      {sheet('top')}
      {sheet('lower')}
      {open.includes('lower') && open.includes('nested') && (
        <Sheet name="nested" open onClose={() => {}} />
      )}
      {['lower', 'nested', 'kept', 'top'].map((name) => (
        <button
          key={name}
          type="button"
          onClick={() => setOpen((names) => [...names, name])}
        >
          open {name}
        </button>
      ))}
      <button type="button" onClick={() => setOpen(['kept'])}>
        close all but kept
      </button>
    </>
  )
}

function SheetWithDrawer() {
  const [open, setOpen] = useState(true)
  return (
    <>
      <Sheet name="lower" open={open} onClose={() => setOpen(false)} />
      {open && <Sheet name="drawer" open onClose={() => {}} />}
    </>
  )
}

function DirtyOverSheet({ onDirtyBack }: { onDirtyBack: () => void }) {
  const [lower, setLower] = useState(true)
  useBackClose({ open: lower, onClose: () => setLower(false) })
  useBackClose({
    open: true,
    onClose: () => {},
    isDirty: () => true,
    onDirtyBack,
  })
  return (
    <button type="button" onClick={() => setLower(false)}>
      close lower
    </button>
  )
}

function UnmountAndClose() {
  const [shown, setShown] = useState(true)
  return (
    <>
      {shown && <Sheet name="lower" open onClose={() => {}} />}
      <Sheet name="upper" open={shown} onClose={() => setShown(false)} />
      <button type="button" onClick={() => setShown(false)}>
        drop both
      </button>
    </>
  )
}

function TwoSheets({
  closeFirst,
  closeSecond,
}: {
  closeFirst: () => void
  closeSecond: () => void
}) {
  useBackClose({ open: true, onClose: closeFirst })
  useBackClose({ open: true, onClose: closeSecond })
  return null
}

/** jsdom has no Navigation API: one whose entries keep their key when rewritten. */
function installNavigation() {
  const { pushState, replaceState, back, go } = window.history
  const navigation = Object.assign(new EventTarget(), {
    currentEntry: { index: 0, key: 'start' },
  })
  const entries = [navigation.currentEntry]
  let index = 0
  let pushed = 0
  let step = 0
  const moveTo = (next: number) => {
    index = next
    navigation.currentEntry = entries[index] ?? { index, key: `before${index}` }
    navigation.dispatchEvent(new Event('currententrychange'))
  }
  const onPop = () => moveTo(index + step)
  const { history } = window
  history.pushState = (...args) => {
    pushState.apply(history, args)
    entries.splice(index + 1)
    entries.push({ index: index + 1, key: `pushed${++pushed}` })
    moveTo(index + 1)
  }
  history.replaceState = (...args) => {
    replaceState.apply(history, args)
    navigation.dispatchEvent(new Event('currententrychange'))
  }
  history.back = () => {
    step = -1
    back.call(history)
  }
  history.go = (delta = 0) => {
    step = delta
    go.call(history, delta)
  }
  Object.assign(window, { navigation })
  // A browser moves currentEntry before popstate, so go ahead of the package.
  const ours = (window as unknown as Record<symbol, EventListener>)[
    Symbol.for('present-day.back-stack')
  ] as EventListener
  window.removeEventListener('popstate', ours, true)
  window.addEventListener('popstate', onPop, true)
  window.addEventListener('popstate', ours, true)
  uninstallNavigation = () => {
    window.removeEventListener('popstate', onPop, true)
    for (const name of ['pushState', 'replaceState', 'back', 'go'])
      Reflect.deleteProperty(history, name)
    Reflect.deleteProperty(window, 'navigation')
  }
}
let uninstallNavigation = () => {}

function Harness() {
  const [outer, setOuter] = useState(false)
  const [inner, setInner] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOuter(true)}>
        open outer
      </button>
      <button type="button" onClick={() => setInner(true)}>
        open inner
      </button>
      <Sheet name="outer" open={outer} onClose={() => setOuter(false)} />
      <Sheet name="inner" open={inner} onClose={() => setInner(false)} />
    </>
  )
}

function StackedPair() {
  const [shown, setShown] = useState(true)
  return (
    <>
      <button type="button" onClick={() => setShown(false)}>
        unmount both
      </button>
      {shown && <Sheet name="outer" open onClose={() => {}} />}
      {shown && <Sheet name="inner" open onClose={() => {}} />}
    </>
  )
}

function LowerGoes() {
  const [lower, setLower] = useState(true)
  return (
    <>
      <button type="button" onClick={() => setLower(false)}>
        unmount lower
      </button>
      {lower && <Sheet name="outer" open onClose={() => {}} />}
      <Sheet name="inner" open onClose={() => {}} />
    </>
  )
}

describe('useBackClose', () => {
  it('back closes the sheet and stays on the page', async () => {
    window.history.replaceState(null, '', '/venue')
    render(<Harness />)
    fireEvent.click(screen.getByText('open outer'))
    expect(screen.getByText('outer sheet')).toBeTruthy()

    window.history.back()
    await settle()

    expect(screen.queryByText('outer sheet')).toBeNull()
    expect(window.location.pathname).toBe('/venue')
  })

  it('closing with the X drops its entry so the next back is not swallowed', async () => {
    window.history.replaceState(null, '', '/venue')
    render(<Harness />)
    fireEvent.click(screen.getByText('open outer'))
    fireEvent.click(screen.getByText('close outer'))
    await settle()

    expect(screen.queryByText('outer sheet')).toBeNull()
    expect(window.history.state?.__sheetBackClose).toBeUndefined()
    // The sentinel was popped: reopening and going back closes in one step.
    fireEvent.click(screen.getByText('open outer'))
    window.history.back()
    await settle()
    expect(screen.queryByText('outer sheet')).toBeNull()
    expect(window.history.state?.__sheetBackClose).toBeUndefined()
  })

  it('nested sheets close one at a time, top first', async () => {
    window.history.replaceState(null, '', '/venue')
    render(<Harness />)
    fireEvent.click(screen.getByText('open outer'))
    fireEvent.click(screen.getByText('open inner'))

    window.history.back()
    await settle()
    expect(screen.queryByText('inner sheet')).toBeNull()
    expect(screen.getByText('outer sheet')).toBeTruthy()

    window.history.back()
    await settle()
    expect(screen.queryByText('outer sheet')).toBeNull()
    expect(window.location.pathname).toBe('/venue')
  })
})

function OptionalSheet({
  suppressHistoryBackRef,
}: {
  suppressHistoryBackRef?: MutableRefObject<boolean>
}) {
  const [mounted, setMounted] = useState(true)
  return (
    <>
      <button type="button" onClick={() => setMounted(false)}>
        unmount
      </button>
      {mounted && (
        <Sheet
          name="optional"
          open
          onClose={() => {}}
          suppressHistoryBackRef={suppressHistoryBackRef}
        />
      )}
    </>
  )
}

describe('useBackClose and the page under the sheet', () => {
  // Stands in for the app router's own popstate listener: on a pop it
  // restores the entry it lands on, which cancels a navigation in flight.
  function watchRouterPops() {
    const pops: string[] = []
    const onPop = () => pops.push(window.location.pathname)
    window.addEventListener('popstate', onPop)
    return { pops, stop: () => window.removeEventListener('popstate', onPop) }
  }

  it('keeps its own entry pop from the router, so a tap that closes the sheet and navigates is not undone', async () => {
    window.history.replaceState(null, '', '/venue')
    const router = watchRouterPops()
    render(<Harness />)
    fireEvent.click(screen.getByText('open outer'))
    fireEvent.click(screen.getByText('close outer'))
    await settle()

    expect(window.history.state?.__sheetBackClose).toBeUndefined()
    expect(router.pops).toEqual([])
    router.stop()
  })

  it('still lets the router see a back that closes the sheet', async () => {
    window.history.replaceState(null, '', '/venue')
    const router = watchRouterPops()
    render(<Harness />)
    fireEvent.click(screen.getByText('open outer'))
    window.history.back()
    await settle()

    expect(screen.queryByText('outer sheet')).toBeNull()
    expect(router.pops).toEqual(['/venue'])
    router.stop()
  })

  it('drops its entry when the sheet unmounts while open, so the next back navigates', async () => {
    window.history.replaceState(null, '', '/venue')
    render(<OptionalSheet />)
    expect(window.history.state?.__sheetBackClose).toBe(true)

    fireEvent.click(screen.getByText('unmount'))
    await settle()

    expect(window.history.state?.__sheetBackClose).toBeUndefined()
  })

  it('steps off a single entry with history.back(), so code watching back() still sees it', async () => {
    window.history.replaceState(null, '', '/venue')
    render(<Harness />)
    fireEvent.click(screen.getByText('open outer'))
    const back = vi.spyOn(window.history, 'back')
    const go = vi.spyOn(window.history, 'go')
    fireEvent.click(screen.getByText('close outer'))
    await settle()

    expect(back).toHaveBeenCalledTimes(1)
    expect(go).not.toHaveBeenCalled()
    back.mockRestore()
    go.mockRestore()
  })

  it('drops every entry when stacked sheets unmount together, so the next back navigates', async () => {
    window.history.replaceState(null, '', '/venue')
    render(<StackedPair />)
    expect(window.history.state?.__sheetBackCloseDepth).toBe(2)

    fireEvent.click(screen.getByText('unmount both'))
    await settle()

    expect(window.history.state?.__sheetBackClose).toBeUndefined()
  })

  it('drops its entry when the app rewrote it before unmounting', async () => {
    installNavigation()
    window.history.replaceState(null, '', '/before')
    window.history.pushState(null, '', '/venue')
    const view = render(<Sheet name="outer" open onClose={() => {}} />)
    const back = vi.spyOn(window.history, 'back')
    // nuqs clearing a query param as the sheet closes.
    window.history.replaceState(null, '', '/venue')
    view.unmount()
    await settle()

    expect(back).toHaveBeenCalledTimes(1)
    back.mockRestore()
  })

  it('drops every entry when stacked sheets unmount after the top one was rewritten', async () => {
    installNavigation()
    window.history.replaceState(null, '', '/before')
    window.history.pushState(null, '', '/venue')
    const go = vi.spyOn(window.history, 'go')
    const view = render(
      <>
        <Sheet name="outer" open onClose={() => {}} />
        <Sheet name="inner" open onClose={() => {}} />
      </>,
    )
    window.history.replaceState(null, '', '/venue')
    view.unmount()
    await settle()

    expect(go).toHaveBeenCalledWith(-2)
    go.mockRestore()
  })

  it("carries a rewritten URL back to the page under it, out of the router's sight", async () => {
    installNavigation()
    window.history.replaceState({ page: 'venue' }, '', '/venue?sheet=claim')
    const router = watchRouterPops()
    const view = render(<Sheet name="outer" open onClose={() => {}} />)
    window.history.replaceState({ tree: 'new' }, '', '/venue')
    const back = vi.spyOn(window.history, 'back')
    view.unmount()
    await settle()

    expect(back).toHaveBeenCalledTimes(1)
    expect(window.location.search).toBe('')
    expect(window.history.state).toEqual({ page: 'venue', tree: 'new' })
    expect(router.pops).toEqual([])
    router.stop()
    back.mockRestore()
  })

  it('carries the last URL when the app rewrites it again before the step back lands', async () => {
    installNavigation()
    window.history.replaceState(null, '', '/venue')
    const view = render(<Sheet name="outer" open onClose={() => {}} />)
    window.history.replaceState(null, '', '/venue?step=0')
    const stepBack = window.history.back
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {
      stepBack()
      window.history.replaceState(null, '', '/venue')
    })
    view.unmount()
    await settle()

    expect(back).toHaveBeenCalledTimes(1)
    expect(window.location.search).toBe('')
    back.mockRestore()
  })

  it('carries state the app wrote without changing the URL', async () => {
    installNavigation()
    window.history.replaceState({ page: 'venue' }, '', '/venue')
    const view = render(<Sheet name="outer" open onClose={() => {}} />)
    window.history.replaceState({ tree: 'new' }, '', '/venue')
    view.unmount()
    await settle()

    expect(window.history.state).toEqual({ page: 'venue', tree: 'new' })
  })

  it.each(['closes', 'unmounts'])(
    'keeps a param cleared by the sheet above when the one below %s later',
    async (how) => {
      installNavigation()
      window.history.replaceState(null, '', '/venue?sheet=claim')
      const sheets = (outer: 'open' | 'closed' | 'gone', inner: boolean) => (
        <>
          {outer !== 'gone' && (
            <Sheet name="outer" open={outer === 'open'} onClose={() => {}} />
          )}
          {inner && <Sheet name="inner" open onClose={() => {}} />}
        </>
      )
      const { rerender } = render(sheets('open', true))
      window.history.replaceState(null, '', '/venue')
      rerender(sheets('open', false))
      await settle()
      expect(screen.getByText('outer sheet')).toBeTruthy()
      expect(window.history.state?.__sheetBackCloseDepth).toBe(1)

      rerender(sheets(how === 'closes' ? 'closed' : 'gone', false))
      await settle()
      expect(window.location.search).toBe('')
      expect(window.history.state?.__sheetBackCloseDepth).toBeUndefined()
    },
  )

  it('leaves a rewritten entry alone where the browser cannot tell it from another', async () => {
    window.history.replaceState(null, '', '/venue')
    const view = render(<Sheet name="outer" open onClose={() => {}} />)
    window.history.replaceState(null, '', '/venue?tab=feed')
    const back = vi.spyOn(window.history, 'back')
    view.unmount()
    await settle()

    expect(back).not.toHaveBeenCalled()
    back.mockRestore()
  })

  it('stays put when the app replaced the page but kept our state keys', async () => {
    window.history.replaceState(null, '', '/venue')
    const view = render(<Sheet name="outer" open onClose={() => {}} />)
    window.history.replaceState(window.history.state, '', '/profile')
    view.unmount()
    await settle()

    expect(window.location.pathname).toBe('/profile')
  })

  it('stays put when the app replaced the page with another before unmounting', async () => {
    installNavigation()
    window.history.replaceState(null, '', '/venue')
    const view = render(<Sheet name="outer" open onClose={() => {}} />)
    window.history.replaceState(null, '', '/profile')
    view.unmount()
    await settle()

    expect(window.location.pathname).toBe('/profile')
  })

  it('stays put when the app pushed a query param before unmounting', async () => {
    window.history.replaceState(null, '', '/venue')
    const back = vi.spyOn(window.history, 'back')
    const view = render(<Sheet name="outer" open onClose={() => {}} />)
    window.history.pushState(null, '', '/venue?tab=feed')
    view.unmount()
    await settle()

    expect(back).not.toHaveBeenCalled()
    expect(window.location.search).toBe('?tab=feed')
    back.mockRestore()
  })

  it('keeps one entry through the StrictMode remount', async () => {
    window.history.replaceState(null, '', '/venue')
    const back = vi.spyOn(window.history, 'back')
    const push = vi.spyOn(window.history, 'pushState')
    render(
      <StrictMode>
        <Sheet name="outer" open onClose={() => {}} />
      </StrictMode>,
    )
    await settle()

    expect(push).toHaveBeenCalledTimes(1)
    expect(back).not.toHaveBeenCalled()
    expect(window.history.state?.__sheetBackClose).toBe(true)
    push.mockRestore()
    back.mockRestore()
  })

  it('keeps the sheet above open, on one entry, when the sheet below it unmounts', async () => {
    window.history.replaceState(null, '', '/venue')
    render(<LowerGoes />)
    fireEvent.click(screen.getByText('unmount lower'))
    await settle()

    expect(screen.getByText('inner sheet')).toBeTruthy()
    expect(window.history.state?.__sheetBackCloseDepth).toBe(1)
    window.history.back()
    await settle()
    expect(window.history.state?.__sheetBackCloseDepth ?? 0).toBe(0)
  })

  it('keeps a sheet open that mounts as another unmounts, and leaves no entry when it closes', async () => {
    window.history.replaceState(null, '', '/home')
    window.history.pushState(null, '', '/venue')
    render(<MountSwap />)
    await settle()
    fireEvent.click(screen.getByText('swap'))
    await settle()
    expect(screen.getByText('B sheet')).toBeTruthy()
    expect(window.history.state?.__sheetBackCloseDepth).toBe(1)

    fireEvent.click(screen.getByText('close'))
    await settle()
    expect(window.history.state?.__sheetBackCloseDepth ?? 0).toBe(0)
    window.history.back()
    await settle()
    expect(window.location.pathname).toBe('/home')
  })

  it('leaves no entry when a sheet closes and the drawer over it unmounts with it', async () => {
    window.history.replaceState(null, '', '/home')
    window.history.pushState(null, '', '/venue')
    render(<SheetWithDrawer />)
    await settle()
    expect(window.history.state?.__sheetBackCloseDepth).toBe(2)

    fireEvent.click(screen.getByText('close lower'))
    await settle()
    await settle()
    expect(window.history.state?.__sheetBackCloseDepth ?? 0).toBe(0)
    window.history.back()
    await settle()
    expect(window.location.pathname).toBe('/home')
  })

  it('does not ask again when the sheet under one that refused Back closes', async () => {
    window.history.replaceState(null, '', '/venue')
    const onDirtyBack = vi.fn()
    render(<DirtyOverSheet onDirtyBack={onDirtyBack} />)
    await settle()
    window.history.back()
    await settle()
    expect(onDirtyBack).toHaveBeenCalledTimes(1)
    expect(window.history.state?.__sheetBackCloseDepth).toBe(2)

    fireEvent.click(screen.getByText('close lower'))
    await settle()
    await settle()
    expect(onDirtyBack).toHaveBeenCalledTimes(1)
    expect(window.history.state?.__sheetBackCloseDepth).toBe(1)
  })

  it('leaves no entry when one sheet unmounts as the one over it closes, however late the step back lands', async () => {
    window.history.replaceState(null, '', '/venue')
    render(<UnmountAndClose />)
    await settle()
    expect(window.history.state?.__sheetBackCloseDepth).toBe(2)
    const { back, go } = window.history
    const late =
      <Args extends unknown[]>(step: (...args: Args) => void) =>
      (...args: Args) =>
        void setTimeout(() => step.apply(window.history, args), 5)
    window.history.back = late(back)
    window.history.go = late(go)
    try {
      fireEvent.click(screen.getByText('drop both'))
      await settle()
      await settle()
      await settle()
    } finally {
      Object.assign(window.history, { back, go })
    }
    expect(window.history.state?.__sheetBackCloseDepth ?? 0).toBe(0)
  })

  it('lets onHistoryStep hear the step back a sheet takes itself, which the page does not hear', async () => {
    window.history.replaceState(null, '', '/venue')
    const heard = vi.fn()
    const app = vi.fn()
    const stopHearing = onHistoryStep(heard)
    window.addEventListener('popstate', app)
    try {
      render(<Harness />)
      fireEvent.click(screen.getByText('open outer'))
      fireEvent.click(screen.getByText('close outer'))
      await settle()
      expect(heard).toHaveBeenCalledTimes(1)
      expect(app).not.toHaveBeenCalled()

      stopHearing()
      fireEvent.click(screen.getByText('open outer'))
      fireEvent.click(screen.getByText('close outer'))
      await settle()
      expect(heard).toHaveBeenCalledTimes(1)
    } finally {
      stopHearing()
      window.removeEventListener('popstate', app)
    }
  })

  it('does not call an onHistoryStep listener that an earlier one removed during the step', async () => {
    window.history.replaceState(null, '', '/venue')
    window.history.pushState(null, '', '/next')
    const second = vi.fn()
    const stopFirst = onHistoryStep(() => stopSecond())
    const stopSecond = onHistoryStep(second)
    try {
      window.history.back()
      await settle()
      expect(second).not.toHaveBeenCalled()
    } finally {
      stopFirst()
      stopSecond()
    }
  })

  it('keeps a sheet open when one under it closes with a nested one that unmounts', async () => {
    window.history.replaceState(null, '', '/home')
    window.history.pushState(null, '', '/venue')
    render(<NestedUnderTwo />)
    for (const name of ['lower', 'nested', 'kept', 'top']) {
      fireEvent.click(screen.getByText(`open ${name}`))
      await settle()
    }
    expect(window.history.state?.__sheetBackCloseDepth).toBe(4)

    fireEvent.click(screen.getByText('close all but kept'))
    await settle()
    await settle()
    expect(screen.getByText('kept sheet')).toBeTruthy()
    expect(window.history.state?.__sheetBackCloseDepth).toBe(1)
    window.history.back()
    await settle()
    expect(screen.queryByText('kept sheet')).toBeNull()
    expect(window.location.pathname).toBe('/venue')
  })

  it('keeps the middle sheet of three open when the other two close together', async () => {
    window.history.replaceState(null, '', '/home')
    window.history.pushState(null, '', '/venue')
    render(<ThreeSheets />)
    await settle()
    expect(window.history.state?.__sheetBackCloseDepth).toBe(3)

    fireEvent.click(screen.getByText('close outer two'))
    await settle()
    expect(screen.getByText('2 sheet')).toBeTruthy()
    expect(window.history.state?.__sheetBackCloseDepth).toBe(1)
    window.history.back()
    await settle()
    expect(screen.queryByText('2 sheet')).toBeNull()
    expect(window.location.pathname).toBe('/venue')
  })

  it.each(['123', '132', '213', '231', '312', '321'])(
    'leaves no entry when three stacked sheets close in the order %s before a step back lands',
    async (order) => {
      window.history.replaceState(null, '', '/home')
      window.history.pushState(null, '', '/venue')
      render(<ThreeSheets />)
      await settle()
      for (const name of order)
        fireEvent.click(screen.getByText(`close ${name}`))
      await settle()
      await settle()

      expect(window.history.state?.__sheetBackClose).toBeUndefined()
      expect(window.location.pathname).toBe('/venue')
    },
  )

  it('asks for one step back at a time when stacked sheets close a task apart', async () => {
    window.history.replaceState(null, '', '/venue')
    render(<Harness />)
    fireEvent.click(screen.getByText('open outer'))
    fireEvent.click(screen.getByText('open inner'))
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {})
    fireEvent.click(screen.getByText('close inner'))
    await act(() => new Promise((r) => setTimeout(r)))
    fireEvent.click(screen.getByText('close outer'))
    const { length: steps } = back.mock.calls
    back.mockRestore()
    expect(steps).toBe(1)

    window.history.back()
    await settle()
    expect(window.history.state?.__sheetBackClose).toBeUndefined()
    expect(window.location.pathname).toBe('/venue')
  })

  it('does not undo a navigation that copied our state while a closed sheet waits to step back', async () => {
    window.history.replaceState(null, '', '/venue')
    render(<Harness />)
    fireEvent.click(screen.getByText('open outer'))
    fireEvent.click(screen.getByText('open inner'))
    fireEvent.click(screen.getByText('close inner'))
    fireEvent.click(screen.getByText('close outer'))
    window.history.pushState(window.history.state, '', '/venue?tab=photos')
    await act(() => new Promise((r) => setTimeout(r, 1100)))

    expect(window.location.search).toBe('?tab=photos')
  })

  describe.each(['with', 'without'])('%s the Navigation API', (api) => {
    it.each(['312', '321'])(
      'does not undo a navigation that copied our state as the first of %s steps back',
      async (order) => {
        window.history.replaceState(null, '', '/venue')
        if (api === 'with') installNavigation()
        let pushed = false
        const stopHearing = onHistoryStep(() => {
          if (pushed) return
          pushed = true
          window.history.pushState(
            window.history.state,
            '',
            '/venue?tab=photos',
          )
        })
        try {
          render(<ThreeSheets />)
          await settle()
          for (const name of order)
            fireEvent.click(screen.getByText(`close ${name}`))
          await settle()
          await settle()
          expect(pushed).toBe(true)
          expect(window.location.search).toBe('?tab=photos')
        } finally {
          stopHearing()
          uninstallNavigation()
        }
      },
    )
  })

  it.each(['/other', '/venue?tab=photos'])(
    'does not undo a navigation to %s made while a closed sheet waits to step back',
    async (to) => {
      window.history.replaceState(null, '', '/venue')
      render(<Harness />)
      fireEvent.click(screen.getByText('open outer'))
      fireEvent.click(screen.getByText('open inner'))
      fireEvent.click(screen.getByText('close inner'))
      fireEvent.click(screen.getByText('close outer'))
      window.history.pushState(null, '', to)
      // Past the wait for a step back that never lands.
      await act(() => new Promise((r) => setTimeout(r, 1100)))

      expect(window.location.pathname + window.location.search).toBe(to)
    },
  )

  it('leaves a newer sheet open when the entry of one that unmounted was replaced before its step back', async () => {
    window.history.replaceState(null, '', '/venue')
    const first = render(<OptionalSheet />)
    fireEvent.click(screen.getByText('unmount'))
    first.unmount()
    window.history.replaceState(null, '', '/venue')
    const onClose = vi.fn()
    render(<Sheet name="next" open onClose={onClose} />)
    await settle()

    expect(onClose).not.toHaveBeenCalled()
    expect(window.history.state?.__sheetBackCloseDepth).toBe(1)
  })

  it('leaves history alone when it unmounts because the page navigated away', async () => {
    window.history.replaceState(null, '', '/venue')
    render(<OptionalSheet />)
    window.history.pushState({ page: 'next' }, '', '/next')

    fireEvent.click(screen.getByText('unmount'))
    await settle()

    expect(window.location.pathname).toBe('/next')
  })

  it('keeps its entry when it unmounts while the navigation it started is still loading', async () => {
    window.history.replaceState(null, '', '/messages')
    const router = watchRouterPops()
    const navigating = { current: false }
    render(<OptionalSheet suppressHistoryBackRef={navigating} />)

    navigating.current = true
    fireEvent.click(screen.getByText('unmount'))
    await settle()

    expect(window.history.state?.__sheetBackClose).toBe(true)
    expect(router.pops).toEqual([])
    router.stop()
  })

  function leaveSheetsBehind(sheets: number) {
    window.history.replaceState(null, '', '/venue')
    const names = Array.from({ length: sheets }, (_, i) => `left ${i}`)
    const view = render(
      names.map((name) => (
        <Sheet key={name} name={name} open onClose={() => {}} />
      )),
    )
    window.history.pushState({ page: 'profile' }, '', '/profile')
    view.unmount()
    return settle()
  }

  it('skips the entry a drawer left when its link navigated, so one back returns to the page', async () => {
    await leaveSheetsBehind(1)
    const router = watchRouterPops()

    window.history.back()
    await settle()

    expect(window.location.pathname).toBe('/venue')
    expect(window.history.state?.__sheetBackClose).toBeUndefined()
    expect(router.pops).toEqual(['/venue'])
    router.stop()
  })

  it('skips every entry stacked drawers left, and stops at the page', async () => {
    await leaveSheetsBehind(2)
    const router = watchRouterPops()

    window.history.back()
    await settle()
    await settle()

    expect(window.location.pathname).toBe('/venue')
    expect(window.history.state?.__sheetBackClose).toBeUndefined()
    expect(router.pops).toEqual(['/venue'])
    router.stop()
  })

  it('skips a left entry going forward too, back to the page the link opened', async () => {
    await leaveSheetsBehind(1)
    window.history.back()
    await settle()
    expect(window.history.state?.__sheetBackClose).toBeUndefined()

    window.history.forward()
    await settle()

    expect(window.location.pathname).toBe('/profile')
  })

  it('steps back off an entry no sheet owns when the browser says nothing is ahead', async () => {
    window.history.replaceState(null, '', '/venue')
    render(<Harness />)
    fireEvent.click(screen.getByText('open outer'))
    window.history.back()
    await settle()
    Object.defineProperty(window, 'navigation', {
      configurable: true,
      value: { canGoForward: false },
    })

    window.history.forward()
    await settle()
    Reflect.deleteProperty(window, 'navigation')

    expect(window.location.pathname).toBe('/venue')
    expect(window.history.state?.__sheetBackClose).toBeUndefined()
  })

  it('stays on an entry no sheet owns when nothing is ahead and the browser cannot tell', async () => {
    window.history.replaceState(null, '', '/venue')
    render(<Harness />)
    fireEvent.click(screen.getByText('open outer'))
    window.history.back()
    await settle()
    const pops = watchRouterPops()

    window.history.forward()
    await settle()

    expect(window.history.state?.__sheetBackClose).toBe(true)
    expect(pops.pops).toEqual(['/venue'])
    pops.stop()
  })

  it('leaves an entry alone while the sheet that owns it is open', async () => {
    window.history.replaceState(null, '', '/venue')
    render(<Harness />)
    fireEvent.click(screen.getByText('open outer'))
    fireEvent.click(screen.getByText('open inner'))

    window.history.back()
    await settle()

    expect(screen.getByText('outer sheet')).toBeTruthy()
    expect(window.history.state?.__sheetBackCloseDepth).toBe(1)
  })
  it.each([
    ['after', false],
    ['before', true],
  ])(
    'keeps a sheet open that opens as another closes, rendered %s it',
    async (_, secondFirst) => {
      window.history.replaceState(null, '', '/home')
      window.history.pushState(null, '', '/venue')
      render(<SwapSheets secondFirst={secondFirst} />)
      await settle()

      fireEvent.click(screen.getByText('swap'))
      await settle()
      expect(screen.queryByText('first sheet')).toBeNull()
      expect(screen.getByText('second sheet')).toBeTruthy()

      window.history.back()
      await settle()
      await settle()
      expect(screen.queryByText('second sheet')).toBeNull()
      expect(window.location.pathname).toBe('/venue')
      expect(window.history.state?.__sheetBackCloseDepth ?? 0).toBe(0)
    },
  )

  it("still closes the other overlays when one overlay's onClose throws", async () => {
    const reported: unknown[] = []
    const onError = (event: ErrorEvent) => {
      reported.push(event.error)
      event.preventDefault()
    }
    window.addEventListener('error', onError)
    const closedSecond = vi.fn()
    const broken = new Error('first onClose failed')
    const closeFirst = () => {
      throw broken
    }
    render(<TwoSheets closeFirst={closeFirst} closeSecond={closedSecond} />)
    await settle()
    expect(window.history.state?.__sheetBackCloseDepth).toBe(2)

    window.history.go(-2)
    await settle()
    window.removeEventListener('error', onError)

    expect(closedSecond).toHaveBeenCalledTimes(1)
    expect(reported).toEqual([broken])
  })

  it.each([
    ['after', false],
    ['before', true],
  ])(
    'leaves no entry when that sheet, rendered %s the first, is closed by its button',
    async (_, secondFirst) => {
      window.history.replaceState(null, '', '/home')
      window.history.pushState(null, '', '/venue')
      render(<SwapSheets secondFirst={secondFirst} />)
      await settle()
      fireEvent.click(screen.getByText('swap'))
      await settle()
      expect(window.history.state?.__sheetBackCloseDepth).toBe(1)

      fireEvent.click(screen.getByText('close second'))
      await settle()
      expect(window.history.state?.__sheetBackCloseDepth ?? 0).toBe(0)
      window.history.back()
      await settle()
      expect(window.location.pathname).toBe('/home')
    },
  )

  // The tests from here on load a second copy of the module, which takes over
  // the popstate listener: keep them last.
  // A reload while a sheet is open lands the new document on that sheet's
  // entry, with no sheet open to own it.
  async function reloadOnLeftEntries(sheets: number) {
    window.history.replaceState(null, '', '/home')
    window.history.pushState(null, '', '/venue')
    for (let depth = 1; depth <= sheets; depth++) {
      window.history.pushState(
        { __sheetBackClose: true, __sheetBackCloseDepth: depth },
        '',
        '/venue',
      )
    }
    vi.resetModules()
    await import('./index')
  }

  it.each(['123', '132', '213', '231', '312', '321'])(
    'leaves no entry when three sheets opened before a hot reload close in the order %s',
    async (order) => {
      window.history.replaceState(null, '', '/venue')
      installNavigation()
      try {
        render(<ThreeSheets />)
        await settle()
        vi.resetModules()
        await import('./index')
        for (const name of order)
          fireEvent.click(screen.getByText(`close ${name}`))
        await settle()
        await settle()
        expect(window.history.state?.__sheetBackClose).toBeUndefined()
        expect(window.location.pathname).toBe('/venue')
      } finally {
        uninstallNavigation()
      }
    },
  )

  it('after a reload with a sheet open, one back leaves the page', async () => {
    await reloadOnLeftEntries(1)
    const router = watchRouterPops()

    window.history.back()
    await settle()
    await settle()

    expect(window.location.pathname).toBe('/home')
    expect(router.pops).toEqual(['/home'])
    router.stop()
  })

  it('after a reload with stacked sheets open, one back still leaves the page', async () => {
    await reloadOnLeftEntries(2)
    const router = watchRouterPops()

    window.history.back()
    for (let i = 0; i < 4; i++) await settle()

    expect(window.location.pathname).toBe('/home')
    expect(router.pops).toEqual(['/home'])
    router.stop()
  })
  it('after a reload, back still only closes a sheet opened since', async () => {
    await reloadOnLeftEntries(1)
    render(<Harness />)
    fireEvent.click(screen.getByText('open outer'))

    window.history.back()
    await settle()

    expect(screen.queryByText('outer sheet')).toBeNull()
    expect(window.location.pathname).toBe('/venue')
  })

  it('after a reload, back from an entry another overlay pushed stays on the page', async () => {
    await reloadOnLeftEntries(1)
    // As the age prompt does: its own entry, one above the sheets'.
    window.history.pushState({ __sheetBackCloseDepth: 2 }, '', '/venue')

    window.history.back()
    for (let i = 0; i < 4; i++) await settle()

    expect(window.location.pathname).toBe('/venue')
  })
})
