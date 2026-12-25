import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import RichTextEditor from '../rich-text-editor'

/**
 * A lazy page, as in the router. React holds back a page that loads soon after its fallback was shown, so
 * the 1 ms timer of Tiptap destroys the first editor between the render and the effects.
 */
const lazyEditor = () => lazy(() => new Promise<{ default: typeof RichTextEditor }>((resolve) => {
  setTimeout(() => resolve({ default: RichTextEditor }), 20)
}))

const actGlobal = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
const errors: unknown[] = []
let host: HTMLDivElement
let root: ReturnType<typeof createRoot>
let LazyEditor: ReturnType<typeof lazyEditor>

// act() runs the effects at once and hides the timing of a browser, so these tests render without it.
beforeEach(() => {
  actGlobal.IS_REACT_ACT_ENVIRONMENT = false
  errors.length = 0
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host, { onUncaughtError: (error) => errors.push(error) })
  LazyEditor = lazyEditor()
})

afterEach(() => {
  root.unmount()
  host.remove()
  actGlobal.IS_REACT_ACT_ENVIRONMENT = true
  vi.restoreAllMocks()
})

const show = (value: string, onChange = vi.fn()) => {
  root.render(
    <StrictMode>
      <Suspense fallback="Loading">
        <LazyEditor value={value} onChange={onChange} />
      </Suspense>
    </StrictMode>,
  )
  return onChange
}
const content = () => host.querySelector('.ProseMirror')

it('mounts empty in a lazy page, as on the new post page', async () => {
  show('')
  await vi.waitFor(() => expect(content()).not.toBeNull())
  expect(host.querySelector('[title="Bold"]')).not.toBeNull()
  expect(errors).toEqual([])
})

it('shows the saved content and a later value, as on the edit page', async () => {
  show('<p>Saved post</p>')
  await vi.waitFor(() => expect(content()).toHaveTextContent('Saved post'))
  expect(errors).toEqual([])

  const onChange = show('<p>Loaded post</p>')
  await vi.waitFor(() => expect(content()).toHaveTextContent('Loaded post'))
  expect(onChange).not.toHaveBeenCalled()
})

it('registers the link extension once', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  show('<p><a href="https://example.com">Link</a></p>')
  await vi.waitFor(() => expect(content()?.querySelector('a')).toHaveAttribute('href', 'https://example.com'))
  expect(warn.mock.calls.flat().join(' ')).not.toContain('Duplicate extension names')
})
