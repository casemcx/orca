// @vitest-environment happy-dom

import { act, cleanup, render, screen } from '@testing-library/react'
import { useRef, useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import { isMacPlatform } from '../../pane/routing/native-chat-shortcut'
import { useNativeChatSteerChordPreview } from '../controls/use-native-chat-steer-chord-preview'
import type { NativeChatComposerSendIntent } from '../submit/native-chat-composer-send-intent'
import { useNativeChatComposerKeyDown } from './use-native-chat-composer-keydown'

afterEach(() => {
  cleanup()
  useAppStore.setState(useAppStore.getInitialState(), true)
})

function Composer({
  initialDraft = 'hello',
  onSend,
  steerHead,
  chordSteersHead = false,
  alternateSend
}: {
  initialDraft?: string
  onSend: (intent?: NativeChatComposerSendIntent) => void
  steerHead?: () => boolean
  chordSteersHead?: boolean
  alternateSend?: 'queue' | 'steer'
}) {
  const [draft, setDraft] = useState(initialDraft)
  const root = useRef<HTMLDivElement>(null)
  const send = (intent?: NativeChatComposerSendIntent) => {
    if (intent) {
      onSend(intent)
    } else {
      onSend()
    }
    setDraft('')
  }
  const steerChord = useNativeChatSteerChordPreview(
    root,
    { alternateSend, hasDraft: draft.trim() !== '', chordSteersHead },
    steerHead,
    send,
    false
  )
  const onKeyDown = useNativeChatComposerKeyDown({
    autocomplete: { mode: 'none' },
    mentionFiles: { files: [], loading: false, failed: false },
    completeMention: () => {},
    activeSuggestion: 0,
    draft,
    isComposing: () => false,
    completePickerItem: () => {},
    dispatchPickerCommand: () => {},
    dismissPicker: () => {},
    interrupt: undefined,
    send,
    steerHead,
    chordSteersHead,
    alternateSend,
    chordHold: steerChord.hold,
    setActiveSuggestion: () => {},
    setDraft,
    setCaret: () => {}
  })
  return (
    <div ref={root}>
      <textarea
        data-native-chat-prompt-editor="true"
        aria-label="Message"
        value={draft}
        onChange={() => {}}
        onKeyDown={onKeyDown}
      />
    </div>
  )
}

function press(init: KeyboardEventInit) {
  const composer = screen.getByRole('textbox', { name: 'Message' })
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  act(() => {
    composer.dispatchEvent(event)
  })
  return event
}

function modEnter(extra: KeyboardEventInit = {}): KeyboardEventInit {
  return isMacPlatform()
    ? { key: 'Enter', metaKey: true, ...extra }
    : { key: 'Enter', ctrlKey: true, ...extra }
}

it('sends on Enter while Cmd+Enter send is off', () => {
  const onSend = vi.fn()
  render(<Composer onSend={onSend} />)
  press({ key: 'Enter' })
  expect(onSend).toHaveBeenCalledTimes(1)
  expect(onSend).toHaveBeenCalledWith()
})

it('leaves Enter as a newline and sends on Cmd/Ctrl+Enter when the setting is on', () => {
  useAppStore.setState({ settings: { nativeChatSendWithModEnter: true } as never })
  const onSend = vi.fn()
  render(<Composer onSend={onSend} />)
  const enter = press({ key: 'Enter' })
  expect(enter.defaultPrevented).toBe(false)
  expect(onSend).not.toHaveBeenCalled()
  press(modEnter())
  expect(onSend).toHaveBeenCalledTimes(1)
  expect(onSend).toHaveBeenCalledWith()
})

it('uses Cmd/Ctrl+Shift+Enter for the alternate send when Cmd+Enter send is on', () => {
  useAppStore.setState({ settings: { nativeChatSendWithModEnter: true } as never })
  const onSend = vi.fn()
  const steerHead = vi.fn(() => true)
  render(<Composer onSend={onSend} steerHead={steerHead} chordSteersHead alternateSend="queue" />)
  press(modEnter({ shiftKey: true }))
  expect(onSend).toHaveBeenCalledWith({ alternate: true })
  expect(steerHead).not.toHaveBeenCalled()
})

it('still steers the head card on an empty Cmd/Ctrl+Enter when the setting is on', () => {
  useAppStore.setState({ settings: { nativeChatSendWithModEnter: true } as never })
  const onSend = vi.fn()
  const steerHead = vi.fn(() => true)
  render(
    <Composer
      initialDraft=""
      onSend={onSend}
      steerHead={steerHead}
      chordSteersHead
      alternateSend="queue"
    />
  )
  press(modEnter())
  expect(onSend).not.toHaveBeenCalled()
  expect(steerHead).toHaveBeenCalledTimes(1)
})

it('does not steer the just-queued card while the same Cmd/Ctrl hold continues', () => {
  useAppStore.setState({ settings: { nativeChatSendWithModEnter: true } as never })
  const onSend = vi.fn()
  const steerHead = vi.fn(() => true)
  render(<Composer onSend={onSend} steerHead={steerHead} chordSteersHead alternateSend="steer" />)
  const mac = isMacPlatform()
  press(mac ? { key: 'Meta', metaKey: true } : { key: 'Control', ctrlKey: true })
  press(modEnter())
  press(modEnter())
  expect(onSend).toHaveBeenCalledTimes(1)
  expect(onSend).toHaveBeenCalledWith()
  expect(steerHead).not.toHaveBeenCalled()
})

it('sends an empty launch prompt on Enter and Cmd/Ctrl+Enter when the setting is on', () => {
  useAppStore.setState({ settings: { nativeChatSendWithModEnter: true } as never })
  const onSend = vi.fn()
  render(<Composer initialDraft="" onSend={onSend} />)
  press({ key: 'Enter' })
  press(modEnter())
  expect(onSend).toHaveBeenCalledTimes(2)
})
