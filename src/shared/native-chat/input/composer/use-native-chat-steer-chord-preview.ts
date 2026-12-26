import type * as React from 'react'
import type { NativeChatFollowUpBehavior } from './native-chat-follow-up-behavior'

/** What Cmd/Ctrl+Enter would do now: the typed draft the other way, or the head queued card in. */
export type NativeChatSteerChordPreview = NativeChatFollowUpBehavior | 'steer-queued'

/** Hold lifetime shared by the preview and both Enter handlers: one hold queues at most one draft. */
export type NativeChatSteerChordHold = {
  spent: () => boolean
  spend: () => void
}

export type NativeChatSteerChordPreviewResult = {
  preview: NativeChatSteerChordPreview | null
  runPreview: () => void
  hold: NativeChatSteerChordHold
}

// Long enough that Cmd+C, Cmd+V and other quick chords never flash the button.
export const NATIVE_CHAT_STEER_CHORD_HOLD_MS = 150

const PROMPT_EDITOR_ATTR = 'data-native-chat-prompt-editor'
const COMPOSITION_RESET_ATTR = 'data-native-chat-composition-reset'

function isPromptEditor(target: EventTarget | null): target is Element {
  return target instanceof Element && target.hasAttribute(PROMPT_EDITOR_ATTR)
}

/** Built with the caller's own React: desktop and the phone bundle each resolve a different copy. */
export function createNativeChatSteerChordPreviewHook({
  useEffect,
  useRef,
  useState
}: Pick<typeof React, 'useEffect' | 'useRef' | 'useState'>) {
  return useNativeChatSteerChordPreview

  /** While the chord's modifier is held alone in this composer's text box, Send shows what Cmd/Ctrl+Enter would do. */
  function useNativeChatSteerChordPreview(
    /** A stable composer DOM element; anything else (a native view) previews nothing. */
    root: React.RefObject<unknown>,
    /** The send's own resolver: `alternateSend` is undefined where the chord sends no differently. */
    {
      alternateSend,
      hasDraft,
      chordSteersHead,
      modEnterSends = false
    }: {
      alternateSend?: NativeChatFollowUpBehavior
      hasDraft: boolean
      /** On an empty composer the chord sends the head card now (the keydown's own flag). */
      chordSteersHead: boolean
      /** Cmd/Ctrl+Enter sends the draft, so holding the modifier previews Send rather than the alternate. */
      modEnterSends?: boolean
    },
    /** Present only while there is a head card to steer. */
    steerHead: (() => unknown) | undefined,
    sendAlternate: () => void,
    /** An open picker takes Enter, so the chord previews nothing then. */
    pickerOpen: boolean,
    /** The chord's own modifier: Meta where Cmd+Enter sends, Control where Ctrl+Enter does. */
    chordKey: 'Meta' | 'Control'
  ): NativeChatSteerChordPreviewResult {
    // 'down' while the modifier is pressed alone and the delay runs; 'held' once it has passed.
    const [chord, setChord] = useState<'up' | 'down' | 'held'>('up')
    const [shiftHeld, setShiftHeld] = useState(false)
    const phaseRef = useRef<'up' | 'down' | 'held'>('up')
    const spentRef = useRef(false)
    const shiftHeldRef = useRef(false)
    const [{ hold, release, setShift }] = useState(() => {
      const setShift = (next: boolean): void => {
        if (shiftHeldRef.current !== next) {
          shiftHeldRef.current = next
          setShiftHeld(next)
        }
      }
      const release = (): void => {
        setShift(false)
        if (phaseRef.current !== 'up') {
          phaseRef.current = 'up'
          setChord('up')
        }
      }
      // A spent hold previews nothing until the modifier is pressed again.
      const hold: NativeChatSteerChordHold = {
        spent: () => spentRef.current,
        spend: () => {
          spentRef.current = true
          release()
        }
      }
      return { hold, release, setShift }
    })
    const held = chord === 'held'
    const steersHead = chordSteersHead && steerHead !== undefined
    const enabled = modEnterSends
      ? (steersHead && !hasDraft) || (hasDraft && alternateSend !== undefined)
      : alternateSend !== undefined || steersHead
    const enabledRef = useRef(enabled)
    useEffect(() => {
      enabledRef.current = enabled
      if (!enabled) {
        release()
      }
    }, [enabled, release])
    useEffect(() => {
      const element = root.current
      if (!(element instanceof HTMLElement)) {
        return
      }
      const mac = chordKey === 'Meta'
      const resetHold = (): void => {
        spentRef.current = false
        release()
      }
      const armHold = (resetSpent: boolean): void => {
        if (resetSpent) {
          spentRef.current = false
        }
        if (enabledRef.current && phaseRef.current === 'up') {
          phaseRef.current = 'down'
          setChord('down')
        }
      }
      const onKeyDown = (event: KeyboardEvent): void => {
        // Cmd/Ctrl+Enter send moves the alternate onto Shift; that hold still previews it.
        if (
          modEnterSends &&
          event.key === 'Shift' &&
          isPromptEditor(event.target) &&
          (mac ? event.metaKey : event.ctrlKey) &&
          !event.altKey
        ) {
          setShift(true)
          if (!event.repeat) {
            armHold(false)
          }
          return
        }
        // Any other key means a chord is under way (Enter included): it runs, the preview goes, hold stays.
        if (event.key !== chordKey) {
          release()
          return
        }
        // Only the text box runs Cmd/Ctrl+Enter; events from toolbar controls never arm a preview.
        if (!isPromptEditor(event.target)) {
          release()
          return
        }
        // During IME composition the IME owns Enter; Alt already down makes it another chord.
        const otherModifier =
          event.altKey ||
          (mac ? event.ctrlKey : event.metaKey) ||
          (event.shiftKey && !modEnterSends)
        if (event.isComposing || otherModifier) {
          release()
        } else if (!event.repeat) {
          setShift(event.shiftKey)
          armHold(true)
        }
      }
      const onKeyUp = (event: KeyboardEvent): void => {
        if (event.key === 'Shift' && isPromptEditor(event.target)) {
          setShift(false)
        }
        if (event.key === chordKey && isPromptEditor(event.target)) {
          resetHold()
        }
      }
      const onFocusOut = (event: FocusEvent): void => {
        const { target } = event
        if (isPromptEditor(target)) {
          if (target.hasAttribute(COMPOSITION_RESET_ATTR)) {
            return
          }
          spentRef.current = false
        }
        release()
      }
      // macOS drops the Cmd key-up after Cmd+Tab, so leaving the window or tab ends the hold too.
      const onHidden = (): void => {
        if (document.hidden) {
          resetHold()
        }
      }
      element.addEventListener('keydown', onKeyDown)
      element.addEventListener('keyup', onKeyUp)
      element.addEventListener('focusout', onFocusOut)
      element.addEventListener('compositionstart', release)
      window.addEventListener('blur', resetHold)
      document.addEventListener('visibilitychange', onHidden)
      return () => {
        element.removeEventListener('keydown', onKeyDown)
        element.removeEventListener('keyup', onKeyUp)
        element.removeEventListener('focusout', onFocusOut)
        element.removeEventListener('compositionstart', release)
        window.removeEventListener('blur', resetHold)
        document.removeEventListener('visibilitychange', onHidden)
        resetHold()
      }
    }, [root, chordKey, modEnterSends, release, setShift])

    useEffect(() => {
      if (chord !== 'down') {
        return
      }
      const timer = setTimeout(() => {
        // Cmd+Tab inside the delay leaves the window before the preview would show.
        const next = document.hasFocus() ? 'held' : 'up'
        phaseRef.current = next
        setChord(next)
      }, NATIVE_CHAT_STEER_CHORD_HOLD_MS)
      return () => clearTimeout(timer)
    }, [chord])

    const preview: NativeChatSteerChordPreview | null =
      !held || pickerOpen
        ? null
        : hasDraft
          ? modEnterSends
            ? shiftHeld
              ? (alternateSend ?? null)
              : null
            : (alternateSend ?? null)
          : steersHead
            ? 'steer-queued'
            : null

    const runPreview = (): void => {
      if (preview === 'steer-queued') {
        steerHead?.()
      } else if (preview) {
        // Clicking Queue spends the hold, so Enter on the emptied draft must not steer what was just queued.
        if (preview === 'queue') {
          hold.spend()
        }
        sendAlternate()
      }
    }
    return { preview, runPreview, hold }
  }
}
