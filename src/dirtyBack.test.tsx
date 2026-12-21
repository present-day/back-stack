import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useBackClose } from './index'

const settle = () => act(() => new Promise((r) => setTimeout(r, 20)))

// jsdom has no Navigation API. This stands in for the part the hook reads: the
// current entry's index, which pushState moves, and the navigate event.
let index = 0
const navigation = new EventTarget()
Object.defineProperty(navigation, 'currentEntry', { get: () => ({ index }) })
const pushState = window.history.pushState.bind(window.history)

function navigate({
  to,
  type = 'traverse',
  userInitiated = true,
  cancelable = true,
}: {
  to: number
  type?: string
  userInitiated?: boolean
  cancelable?: boolean
}) {
  const event = new Event('navigate', { cancelable })
  Object.defineProperties(event, {
    navigationType: { value: type },
    userInitiated: { value: userInitiated },
    destination: { value: { index: to } },
  })
  navigation.dispatchEvent(event)
  return event
}

function Form({
  dirty,
  onDirtyBack,
}: {
  dirty: boolean
  onDirtyBack: () => void
}) {
  const [open, setOpen] = useState(false)
  useBackClose({
    open,
    onClose: () => setOpen(false),
    isDirty: () => dirty,
    onDirtyBack,
  })
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        open
      </button>
      {open ? <span>form sheet</span> : null}
    </>
  )
}

beforeEach(() => {
  window.history.replaceState(null, '', '/venue')
  index = 0
  vi.spyOn(window.history, 'pushState').mockImplementation((...args) => {
    index += 1
    pushState(...args)
  })
  Object.defineProperty(window, 'navigation', {
    value: navigation,
    configurable: true,
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(window, 'navigation')
})

describe('useBackClose with unsaved changes', () => {
  it('cancels a back the user starts, before the browser leaves the sheet, and asks instead', async () => {
    const onDirtyBack = vi.fn()
    render(<Form dirty onDirtyBack={onDirtyBack} />)
    fireEvent.click(screen.getByText('open'))
    const pushes = vi.mocked(window.history.pushState).mock.calls.length

    const event = navigate({ to: index - 1 })
    await settle()

    expect(event.defaultPrevented).toBe(true)
    expect(onDirtyBack).toHaveBeenCalledTimes(1)
    expect(screen.getByText('form sheet')).toBeTruthy()
    expect(window.history.pushState).toHaveBeenCalledTimes(pushes)
  })

  it('lets the back through when nothing is unsaved', () => {
    const onDirtyBack = vi.fn()
    render(<Form dirty={false} onDirtyBack={onDirtyBack} />)
    fireEvent.click(screen.getByText('open'))

    const event = navigate({ to: index - 1 })

    expect(event.defaultPrevented).toBe(false)
    expect(onDirtyBack).not.toHaveBeenCalled()
  })

  it("lets the app's own step back through, so closing after discard still drops the entry", () => {
    const onDirtyBack = vi.fn()
    render(<Form dirty onDirtyBack={onDirtyBack} />)
    fireEvent.click(screen.getByText('open'))

    const event = navigate({ to: index - 1, userInitiated: false })

    expect(event.defaultPrevented).toBe(false)
    expect(onDirtyBack).not.toHaveBeenCalled()
  })

  it('leaves a back the browser will not let it cancel to the popstate guard', () => {
    const onDirtyBack = vi.fn()
    render(<Form dirty onDirtyBack={onDirtyBack} />)
    fireEvent.click(screen.getByText('open'))

    const event = navigate({ to: index - 1, cancelable: false })

    expect(event.defaultPrevented).toBe(false)
    expect(onDirtyBack).not.toHaveBeenCalled()
  })

  it('lets a back through that only closes an overlay stacked above the sheet', () => {
    const onDirtyBack = vi.fn()
    render(<Form dirty onDirtyBack={onDirtyBack} />)
    fireEvent.click(screen.getByText('open'))
    const own = index
    pushState({}, '')
    index += 1

    const event = navigate({ to: own })

    expect(event.defaultPrevented).toBe(false)
    expect(onDirtyBack).not.toHaveBeenCalled()
  })

  it('lets a link the user taps navigate, unsaved changes or not', () => {
    const onDirtyBack = vi.fn()
    render(<Form dirty onDirtyBack={onDirtyBack} />)
    fireEvent.click(screen.getByText('open'))

    const event = navigate({ to: -1, type: 'push' })

    expect(event.defaultPrevented).toBe(false)
    expect(onDirtyBack).not.toHaveBeenCalled()
  })

  it('stays quiet when something else has already canceled the back', () => {
    const onDirtyBack = vi.fn()
    const cancel = (event: Event) => event.preventDefault()
    navigation.addEventListener('navigate', cancel)
    render(<Form dirty onDirtyBack={onDirtyBack} />)
    fireEvent.click(screen.getByText('open'))

    navigate({ to: index - 1 })
    navigation.removeEventListener('navigate', cancel)

    expect(onDirtyBack).not.toHaveBeenCalled()
  })

  it('still asks through popstate where there is no Navigation API', async () => {
    Reflect.deleteProperty(window, 'navigation')
    const onDirtyBack = vi.fn()
    render(<Form dirty onDirtyBack={onDirtyBack} />)
    fireEvent.click(screen.getByText('open'))

    window.history.back()
    await settle()

    expect(onDirtyBack).toHaveBeenCalledTimes(1)
    expect(screen.getByText('form sheet')).toBeTruthy()
  })
})
