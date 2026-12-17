import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from './button'
import { useText } from '../../locales'
export function Dialog({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const { t } = useText()
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog ref={ref} onCancel={close} aria-labelledby={id}>
      <div className="row justify-between mb-5">
        <h2 id={id}>{title}</h2>
        <Button size="icon" variant="ghost" aria-label={t('关闭', 'Close')} onClick={close}>
          <X />
        </Button>
      </div>
      {children}
    </dialog>
  )
}
