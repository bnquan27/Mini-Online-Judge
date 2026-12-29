import { servers, type Language } from '../shared/languages'
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api'
import 'monaco-editor/esm/vs/editor/contrib/suggest/browser/suggestController'
import { api } from './ui'
import { z } from 'zod'

export type LspAvailability = 'initializing' | 'ready' | 'empty' | 'timeout' | 'unavailable'
const preparation = z.discriminatedUnion('ready', [
  z.object({ ready: z.literal(true), readyBy: z.enum(['initialize', 'serverStatus', 'ServiceReady', 'diagnostics']) }),
  z.object({ ready: z.literal(false), readyBy: z.enum(['timeout', 'closed']) }),
])

type Item = {
  start?: { line: number; character: number }
  label: string
  text: string
  detail?: string
  kind: number
}
export function completions(
  ed: monaco.editor.IStandaloneCodeEditor,
  language: Language,
  normal: () => boolean,
  report: (value: LspAvailability) => void,
) {
  let completed = false
  report('initializing')
  void api('completions/prepare', { language }).then(value => {
    if (completed) return
    const response = preparation.parse(value)
    report(response.ready ? 'ready' : response.readyBy === 'timeout' ? 'timeout' : 'unavailable')
  }).catch(() => { if (!completed) report('unavailable') })
  const model = ed.getModel()!
  const kinds = monaco.languages.CompletionItemKind
  return monaco.languages.registerCompletionItemProvider(model.getLanguageId(), {
    triggerCharacters: ['cpp', 'c', 'rs'].includes(language) ? ['.', ':', '>'] : ['.'],
    async provideCompletionItems(doc, pos, _context, token) {
      if (doc !== model || normal()) return
      const word = doc.getWordUntilPosition(pos)
      const range = new monaco.Range(pos.lineNumber, word.startColumn, pos.lineNumber, pos.column)
      const stale = () => token.isCancellationRequested || doc.isDisposed() || normal()
      if (stale()) return
      try {
        const items = await api<Item[]>('completions', {
          source: doc.getValue(),
          line: pos.lineNumber - 1,
          character: pos.column - 1,
          language,
        })
        if (stale()) return
        completed = true
        report(items.length ? 'ready' : 'empty')
        return {
          suggestions: items.map((item) => ({
            label: { label: item.label, description: servers[language] },
            insertText: item.text,
            detail: item.detail,
            range:
              item.start?.line === pos.lineNumber - 1 && item.start.character < word.startColumn - 1
                ? new monaco.Range(pos.lineNumber, item.start.character + 1, pos.lineNumber, pos.column)
                : range,
            kind:
              item.kind === 2
                ? kinds.Method
                : item.kind === 3
                  ? kinds.Function
                  : item.kind === 7
                    ? kinds.Class
                    : kinds.Variable,
          })),
        }
      } catch {
        if (!stale()) {
          completed = true
          report('unavailable')
        }
      }
    },
  })
}
