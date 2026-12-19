import { servers, type Language } from '../shared/languages'
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api'
import 'monaco-editor/esm/vs/editor/contrib/suggest/browser/suggestController'
import { api } from './ui'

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
  unavailable: (value: boolean) => void,
) {
  void api('completions/prepare', { language }).catch(() => {})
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
        unavailable(false)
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
        if (!stale()) unavailable(true)
      }
    },
  })
}
