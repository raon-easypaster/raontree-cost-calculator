import { useEffect, useId, useRef, type ReactNode } from 'react'

export function Field({
  label,
  error,
  hint,
  children,
  required,
}: {
  label: string
  error?: string | null
  hint?: ReactNode
  children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode
  required?: boolean
}) {
  const id = useId()
  const errId = `${id}-err`
  const hintId = `${id}-hint`
  const describedBy = [error ? errId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>
        {label}
        {required && <span className="req" aria-hidden="true"> *</span>}
      </label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': describedBy })}
      {hint && !error && (
        <div className="hint" id={hintId}>
          {hint}
        </div>
      )}
      {error && (
        <div className="error-text" id={errId} role="alert">
          ⚠ {error}
        </div>
      )}
    </div>
  )
}

export function TextInput({
  label,
  value,
  onChange,
  error,
  hint,
  required,
  inputMode,
  suffix,
  placeholder,
  type = 'text',
}: {
  label: string
  value: string
  onChange: (v: string) => void
  error?: string | null
  hint?: ReactNode
  required?: boolean
  inputMode?: 'decimal' | 'numeric' | 'text'
  suffix?: string
  placeholder?: string
  type?: 'text' | 'date'
}) {
  return (
    <Field label={label} error={error} hint={hint} required={required}>
      {(p) => (
        <div className="input-wrap">
          <input {...p} type={type} value={value} inputMode={inputMode} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
          {suffix && <span className="suffix">{suffix}</span>}
        </div>
      )}
    </Field>
  )
}

export function SelectInput<T extends string>({
  label,
  value,
  onChange,
  options,
  error,
  hint,
}: {
  label: string
  value: T
  onChange: (v: T) => void
  options: readonly { value: T; label: string }[] | readonly T[]
  error?: string | null
  hint?: ReactNode
}) {
  const opts = (options as readonly (T | { value: T; label: string })[]).map((o) => (typeof o === 'string' ? { value: o, label: o } : o))
  return (
    <Field label={label} error={error} hint={hint}>
      {(p) => (
        <select {...p} value={value} onChange={(e) => onChange(e.target.value as T)}>
          {opts.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  )
}

export function Badge({ tone, children }: { tone: 'ok' | 'warn' | 'bad' | 'info' | 'muted'; children: ReactNode }) {
  const icon = { ok: '✓', warn: '!', bad: '✕', info: 'i', muted: '·' }[tone]
  return (
    <span className={`badge badge-${tone}`}>
      <span aria-hidden="true">{icon}</span> {children}
    </span>
  )
}

export function SampleBadge({ label = '가상 예시' }: { label?: string }) {
  return <span className="badge badge-sample">{label}</span>
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function Modal({ open, title, onClose, children, footer }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} className="modal" onClose={onClose} onCancel={onClose} aria-label={title}>
      <div className="modal-head">
        <h2>{title}</h2>
        <button type="button" className="btn-ghost" onClick={onClose} aria-label="닫기">
          ✕
        </button>
      </div>
      <div className="modal-body">{open && children}</div>
      {footer && <div className="modal-foot">{footer}</div>}
    </dialog>
  )
}

export function Confirm({
  open,
  title,
  message,
  confirmLabel,
  danger,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  message: ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onCancel}
      footer={
        <>
          <button type="button" className="btn" onClick={onCancel}>
            취소
          </button>
          <button type="button" className={danger ? 'btn btn-danger' : 'btn btn-primary'} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </>
      }
    >
      <div>{message}</div>
    </Modal>
  )
}

export function BasisNote() {
  return <span className="basis-note">결제금액 기준</span>
}
