import { useEffect, useRef, useState } from 'react'
import type { Problem } from '../shared/model'
import { Modal, Button } from './ui'
import { readStatement } from './imports'
import { Statement } from './markdown'
import './problem-form.css'

const sections = ['Thông tin', 'Nội dung', 'Test case', 'Mã mẫu']

export function ProblemNav() {
  const [active, select] = useState(0)
  const requested = useRef<number | null>(null)
  const rail = useRef<HTMLElement>(null)
  useEffect(() => {
    const panels = sections.map((_, i) => document.getElementById('s' + i)!)
    const measure = () => {
      const bottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
      const edge = rail.current!.getBoundingClientRect().bottom + 12
      let current = 0
      panels.forEach((panel, i) => {
        if (panel.getBoundingClientRect().top <= edge) current = i
      })
      const target = requested.current
      if (target !== null) {
        const rect = panels[target].getBoundingClientRect()
        const anchor = parseFloat(getComputedStyle(panels[target]).scrollMarginTop)
        if (rect.bottom <= edge || (!bottom && rect.top > Math.max(edge, anchor + 2)) || window.scrollY === 0)
          requested.current = null
      }
      select(requested.current ?? (bottom && window.scrollY > 0 ? panels.length - 1 : current))
    }
    const resize = () => {
      if (requested.current !== null) panels[requested.current].scrollIntoView()
      measure()
    }
    const observer = new ResizeObserver(measure)
    panels.forEach((panel) => observer.observe(panel))
    window.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', resize)
    measure()
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', measure)
      window.removeEventListener('resize', resize)
    }
  }, [])
  return (
    <nav className="problemNav stickyNav" ref={rail} aria-label="Các phần của đề">
      {sections.map((name, i) => (
        <a
          key={name}
          href={'#s' + i}
          aria-current={active === i ? 'location' : undefined}
          onClick={(event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
            requested.current = i
            select(i)
          }}
        >
          {name}
        </a>
      ))}
    </nav>
  )
}

export function StatementImport({ problem, apply }: { problem: Problem; apply: (text: string) => void }) {
  const [draft, preview] = useState<Awaited<ReturnType<typeof readStatement>>>()
  const [error, fail] = useState('')
  const [busy, loading] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  async function load(files: File[]) {
    if (busy || !files.length) return
    fail('')
    loading(true)
    try {
      if (files.length !== 1) throw Error('Chỉ nhập một tệp đề mỗi lần.')
      preview(await readStatement(files[0]))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      loading(false)
    }
  }
  return (
    <div
      className="statementDrop"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        load(Array.from(e.dataTransfer.files))
      }}
    >
      <input
        ref={picker}
        hidden
        type="file"
        aria-label="Nhập tệp đề"
        accept=".md,.markdown,.txt,.docx"
        onChange={(e) => {
          load(Array.from(e.target.files || []))
          e.target.value = ''
        }}
      />
      <button disabled={busy} onClick={() => picker.current?.click()}>
        {busy ? 'Đang đọc…' : 'Chọn tệp đề'}
      </button>
      <small>hoặc kéo thả .md, .markdown, .txt, .docx vào đây</small>
      <div className="statementTemplates">
        <span>Tải mẫu đề</span>
        <a href="/templates/mau-de-bai.docx" download aria-label="Tải mẫu Word">Word</a>
        <a href="/templates/mau-de-bai.md" download aria-label="Tải mẫu Markdown">Markdown</a>
        <a href="/templates/mau-de-bai.txt" download aria-label="Tải mẫu TXT">TXT</a>
      </div>
      {error && <p role="alert">{error}</p>}
      {draft && (
        <Modal title="Xem trước nội dung nhập" close={() => preview(undefined)}>
          {draft.warnings.map((warning, i) => (
            <p key={i} className="notice">
              {warning}
            </p>
          ))}
          <Statement p={{ ...problem, statement: draft.markdown, tests: [] }} />
          {problem.statement && <p>Nội dung đề hiện tại sẽ bị thay thế.</p>}
          <div className="row">
            <button onClick={() => preview(undefined)}>Hủy</button>
            <Button
              onClick={() => {
                apply(draft.markdown)
                preview(undefined)
              }}
            >
              {problem.statement ? 'Ghi đè nội dung' : 'Áp dụng nội dung'}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
