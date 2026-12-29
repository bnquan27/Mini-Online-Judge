import { useEffect, useRef } from 'react'
import { useBlocker } from 'react-router-dom'
import { confirmAction } from './dialogs'

export function useDirty(dirty: boolean) {
  const leaving = useRef(false)
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname,
  )
  useEffect(() => {
    if (!dirty) return
    const leave = (event: BeforeUnloadEvent) => {
      if (!leaving.current) event.preventDefault()
    }
    window.addEventListener('beforeunload', leave)
    return () => window.removeEventListener('beforeunload', leave)
  }, [dirty])
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    void confirmAction('Bỏ thay đổi chưa lưu?', 'Bỏ thay đổi').then((discard) => {
      if (discard) blocker.proceed()
      else blocker.reset()
    })
  }, [blocker])
  return () => { leaving.current = true }
}
