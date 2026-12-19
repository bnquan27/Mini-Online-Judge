import { useRef, useEffect } from 'react'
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
}: {
  value: string
  language: string
  change?: (s: string) => void
  font?: number
  tab?: number
  accessible?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null),
    instance = useRef<monaco.editor.IStandaloneCodeEditor>(null)
  const { dark } = useApp()
  useEffect(() => {
    const ed = monaco.editor.create(ref.current!, {
      value,
      language: language === 'py' ? 'python' : 'cpp',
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
      host.removeEventListener('keydown', navigate, true)
      sub.dispose()
      ed.dispose()
    }
  }, [language])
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
  return <div className="editor" ref={ref} title="Nhấn Escape để dùng Tab rời trình soạn thảo" />
}
