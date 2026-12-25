// @vitest-environment happy-dom

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type React from 'react'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useRadixBodyPointerEventsRecovery } from './useRadixBodyPointerEventsRecovery'

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  document.body.style.pointerEvents = ''
})

async function flushFrames(count = 3): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    await act(async () => {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve())
      })
    })
  }
}

function MenuFixture(): React.JSX.Element {
  useRadixBodyPointerEventsRecovery()
  return <MenuOnly />
}

function DialogFixture({ open }: { open: boolean }): React.JSX.Element {
  useRadixBodyPointerEventsRecovery()
  return (
    <Dialog open={open}>
      <DialogContent>
        <DialogTitle>Confirm</DialogTitle>
      </DialogContent>
    </Dialog>
  )
}

function MenuOnly(): React.JSX.Element {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>Open menu</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>Item</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

describe('useRadixBodyPointerEventsRecovery', () => {
  it('clears a stale body lock when no modal is open', async () => {
    document.body.style.pointerEvents = 'none'
    renderHook(() => useRadixBodyPointerEventsRecovery())
    await flushFrames()
    expect(document.body.style.pointerEvents).toBe('')
  })

  it('keeps the lock while a dialog is open and clears it after the dialog node is removed', async () => {
    const modal = document.createElement('div')
    modal.dataset.slot = 'dialog-content'
    modal.dataset.state = 'open'
    document.body.append(modal)
    document.body.style.pointerEvents = 'none'
    renderHook(() => useRadixBodyPointerEventsRecovery())
    await flushFrames()
    expect(document.body.style.pointerEvents).toBe('none')

    modal.remove()
    await act(async () => {
      await Promise.resolve()
    })
    await flushFrames()
    expect(document.body.style.pointerEvents).toBe('')
  })

  it('leaves the body unlocked after Radix closes a modal dropdown even without recovery', async () => {
    render(<MenuOnly />)
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Open menu' }), { button: 0 })
    const menu = await screen.findByRole('menu')
    expect(document.body.style.pointerEvents).toBe('none')

    fireEvent.keyDown(menu, { key: 'Escape' })
    await flushFrames(5)
    expect(document.body.style.pointerEvents).not.toBe('none')
  })

  it('releases the lock after a modal dropdown closes', async () => {
    render(<MenuFixture />)
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Open menu' }), { button: 0 })
    const menu = await screen.findByRole('menu')

    fireEvent.keyDown(menu, { key: 'Escape' })
    await flushFrames(5)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.body.style.pointerEvents).not.toBe('none')
  })

  it('leaves a closed dialog overlay mounted when its exit animation never ends', async () => {
    const original = window.getComputedStyle.bind(window)
    const spy = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      const style = original(element, pseudo)
      if (element instanceof HTMLElement && element.dataset.slot === 'dialog-overlay') {
        return new Proxy(style, {
          get(target, property, receiver) {
            if (property === 'animationName') {
              return element.dataset.state === 'closed' ? 'exit' : 'enter'
            }
            return Reflect.get(target, property, receiver)
          }
        })
      }
      return style
    })

    const view = render(<DialogFixture open />)
    expect(await screen.findByRole('dialog')).toBeTruthy()
    view.rerender(<DialogFixture open={false} />)
    await flushFrames(8)

    const overlay = document.querySelector('[data-slot="dialog-overlay"]')
    spy.mockRestore()
    expect(overlay).not.toBeNull()
    expect(overlay?.getAttribute('data-state')).toBe('closed')
    expect(document.body.style.pointerEvents).not.toBe('none')
    expect((overlay as HTMLElement).style.pointerEvents).toBe('auto')

    const css = readFileSync(resolve(import.meta.dirname, '../assets/main.css'), 'utf8')
    expect(css).toContain("[data-slot='dialog-overlay'][data-state='closed']")
    const style = document.createElement('style')
    style.textContent =
      "[data-slot='dialog-overlay'][data-state='closed']{pointer-events:none !important;}"
    document.head.append(style)
    expect(getComputedStyle(overlay as HTMLElement).pointerEvents).toBe('none')
    style.remove()
  })

  it('unlocks the body after a dialog closes', async () => {
    const view = render(<DialogFixture open />)
    expect(await screen.findByRole('dialog')).toBeTruthy()
    await flushFrames()
    expect(document.body.style.pointerEvents).toBe('none')

    view.rerender(<DialogFixture open={false} />)
    await flushFrames(8)
    expect(document.querySelector('[data-slot="dialog-overlay"]')).toBeNull()
    expect(document.body.style.pointerEvents).not.toBe('none')
  })

  it('clears a lock that Radix restores from a stale original value after a menu closes', async () => {
    render(<MenuFixture />)
    document.body.style.pointerEvents = 'none'
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Open menu' }), { button: 0 })
    const menu = await screen.findByRole('menu')
    await flushFrames()

    fireEvent.keyDown(menu, { key: 'Escape' })
    await flushFrames(5)
    expect(document.body.style.pointerEvents).not.toBe('none')
  })

  it('clears the lock when a still-mounted dialog leaves the open state', async () => {
    const modal = document.createElement('div')
    modal.dataset.slot = 'dialog-overlay'
    modal.dataset.state = 'open'
    document.body.append(modal)
    document.body.style.pointerEvents = 'none'
    renderHook(() => useRadixBodyPointerEventsRecovery())
    await flushFrames()
    expect(document.body.style.pointerEvents).toBe('none')

    modal.dataset.state = 'closed'
    await act(async () => {
      await Promise.resolve()
    })
    await flushFrames()
    expect(document.body.style.pointerEvents).toBe('')
  })
})
