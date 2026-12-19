import { syntax, type Language } from '../shared/languages'
import 'monaco-editor/esm/vs/basic-languages/rust/rust.contribution'
import 'monaco-editor/esm/vs/basic-languages/go/go.contribution'
import 'monaco-editor/esm/vs/basic-languages/csharp/csharp.contribution'
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution'
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution'
import 'monaco-editor/esm/vs/basic-languages/java/java.contribution'
import 'monaco-editor/esm/vs/editor/contrib/linesOperations/browser/linesOperations'
import { useRef, useEffect, useState } from 'react'
import { initVimMode } from 'monaco-vim'
import { completions } from './completions'
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api'
import Worker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution'
import 'monaco-editor/esm/vs/basic-languages/python/python.contribution'
import { useApp } from './ui'
self.MonacoEnvironment = { getWorker: () => new Worker() }
const codeFont = '"JetBrains Mono", monospace'
void document.fonts.load('13px ' + codeFont).then(() => monaco.editor.remeasureFonts())
export default function Editor({
  value,
  language,
  change,
  font = 13,
  tab = 4,
  accessible = false,
  vim = false,
  lsp = false,
}: {
  value: string
  language: Language
  change?: (s: string) => void
  font?: number
  tab?: number
  accessible?: boolean
  vim?: boolean
  lsp?: boolean
}) {
  const status = useRef<HTMLDivElement>(null)
  const [unavailable, setUnavailable] = useState(false)
  const normal = useRef(false)
  const adapter = useRef<ReturnType<typeof initVimMode> | null>(null)
  const ref = useRef<HTMLDivElement>(null),
    instance = useRef<monaco.editor.IStandaloneCodeEditor>(null)
  const { dark } = useApp()
  useEffect(() => {
    const ed = monaco.editor.create(ref.current!, {
      value,
      language: syntax[language],
      readOnly: !change,
      automaticLayout: true,
      minimap: { enabled: false },
      fontFamily: codeFont,
      scrollBeyondLastLine: false,
      padding: { top: 14 },
      lineNumbersMinChars: 3,
      wordWrap: 'on',
      fixedOverflowWidgets: true,
    })
    instance.current = ed
    const sub = ed.onDidChangeModelContent(() => change?.(ed.getValue()))
    const host = ref.current!
    let leaving = false
    function navigate(event: KeyboardEvent) {
      if (leaving && event.key === 'Tab') event.stopPropagation()
      leaving = event.key === 'Escape'
    }
    host.addEventListener('keydown', navigate, true)
    return () => {
      adapter.current?.dispose()
      adapter.current = null
      host.removeEventListener('keydown', navigate, true)
      sub.dispose()
      ed.dispose()
    }
  }, [language])
  useEffect(() => {
    const ed = instance.current!
    normal.current = vim
    if (vim) {
      const bar = status.current!
      const mode = initVimMode(ed, bar)
      adapter.current = mode
      mode.on('vim-mode-change', ({ mode }: { mode: string }) => {
        normal.current = mode !== 'insert'
      })
      return () => {
        adapter.current?.dispose()
        adapter.current = null
        bar.replaceChildren()
      }
    }
  }, [language, vim])
  useEffect(() => {
    const ed = instance.current!
    setUnavailable(false)
    ed.updateOptions({
      quickSuggestions: lsp,
      quickSuggestionsDelay: 280,
      suggestOnTriggerCharacters: lsp,
      wordBasedSuggestions: 'off',
    })
    if (!lsp) return
    const provider = completions(ed, language, () => normal.current, setUnavailable)
    return () => provider.dispose()
  }, [language, lsp])
  useEffect(() => {
    const ed = instance.current!
    if (ed.getValue() !== value) ed.setValue(value)
    ed.updateOptions({
      fontSize: font,
      accessibilitySupport: accessible ? 'on' : 'auto',
      theme: dark ? 'vs-dark' : 'vs',
    })
    ed.getModel()?.updateOptions({ tabSize: tab })
  }, [font, tab, accessible, dark, value, language])
  return (
    <>
      <div className="editor" ref={ref} title="Nhấn Escape để dùng Tab rời trình soạn thảo" />
      {vim && <div className="vimStatus" ref={status} aria-label="Vim" />}
      {unavailable && <small role="status">LSP chưa sẵn sàng. Nhấn Ctrl + Space để thử lại.</small>}
    </>
  )
}
