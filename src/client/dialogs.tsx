import { useEffect, useState } from 'react'
import { Modal } from './ui'

type Confirmation = { message: string; accept: string; resolve: (ok: boolean) => void }
let pending: Confirmation | undefined
const events = new EventTarget()

export function confirmAction(message: string, accept = 'Xác nhận') {
  if (pending) return Promise.resolve(false)
  return new Promise<boolean>((resolve) => {
    pending = { message, accept, resolve }
    events.dispatchEvent(new Event('confirm'))
  })
}

export function notify(message: string) {
  events.dispatchEvent(new CustomEvent('notify', { detail: message }))
}

export function Dialogs() {
  const [question, setQuestion] = useState<Confirmation>()
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let timer: number
    const show = () => setQuestion(pending)
    const toast = (event: Event) => {
      window.clearTimeout(timer)
      setNotice((event as CustomEvent<string>).detail)
      timer = window.setTimeout(() => setNotice(''), 4000)
    }
    events.addEventListener('confirm', show)
    events.addEventListener('notify', toast)
    return () => {
      events.removeEventListener('confirm', show)
      events.removeEventListener('notify', toast)
      window.clearTimeout(timer)
    }
  }, [])
  function accept(event: React.MouseEvent) {
    const { clientX, clientY, detail } = event
    if (detail > 0) {
      document.addEventListener(
        'click',
        (next) => {
          if (
            next.detail > 0 &&
            Math.abs(next.clientX - clientX) <= 4 &&
            Math.abs(next.clientY - clientY) <= 4
          ) {
            next.preventDefault()
            next.stopPropagation()
          }
        },
        { capture: true, once: true, signal: AbortSignal.timeout(500) },
      )
    }
    answer(true)
  }
  function answer(ok: boolean) {
    pending = undefined
    setQuestion(undefined)
    question?.resolve(ok)
  }
  return (
    <>
      {notice && (
        <div className="appToast panel" role="status">
          {notice}
        </div>
      )}
      {question && (
        <Modal title="Xác nhận" close={() => answer(false)}>
          <p className="whitespace-pre-line wrap-anywhere">{question.message}</p>
          <div className="row">
            <button onClick={() => answer(false)}>Hủy</button>
            <button className="primary" onClick={accept}>
              {question.accept}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
