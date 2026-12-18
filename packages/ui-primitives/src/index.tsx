import type { ButtonHTMLAttributes, CSSProperties, InputHTMLAttributes, ReactNode } from 'react'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
}

export function Button({
  variant = 'primary',
  size = 'md',
  style,
  children,
  ...rest
}: ButtonProps) {
  const palette: Record<NonNullable<ButtonProps['variant']>, CSSProperties> = {
    primary: {
      background: 'var(--zj-accent)',
      color: '#fff',
      border: '1px solid transparent',
    },
    secondary: {
      background: 'var(--zj-surface)',
      color: 'var(--zj-text)',
      border: '1px solid var(--zj-border)',
    },
    ghost: {
      background: 'transparent',
      color: 'var(--zj-muted)',
      border: '1px solid transparent',
    },
    danger: {
      background: 'var(--zj-danger)',
      color: '#fff',
      border: '1px solid transparent',
    },
  }

  const padding = size === 'sm' ? '6px 12px' : '9px 16px'
  const fontSize = size === 'sm' ? '13px' : '14px'

  return (
    <button
      type="button"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '6px',
        padding,
        fontSize,
        fontWeight: 500,
        borderRadius: '10px',
        cursor: rest.disabled ? 'not-allowed' : 'pointer',
        opacity: rest.disabled ? 0.55 : 1,
        transition: 'opacity 160ms ease, background 160ms ease',
        ...palette[variant],
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  )
}

export function Card({
  title,
  subtitle,
  action,
  children,
  style,
}: {
  title?: string | undefined
  subtitle?: string | undefined
  action?: ReactNode | undefined
  children: ReactNode
  style?: CSSProperties | undefined
}) {
  return (
    <section
      style={{
        background: 'var(--zj-surface)',
        border: '1px solid var(--zj-border)',
        borderRadius: 'var(--zj-radius)',
        boxShadow: 'var(--zj-shadow)',
        padding: '18px 20px',
        ...style,
      }}
    >
      {(title || action) && (
        <header
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '12px',
          }}
        >
          <div>
            {title && (
              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: 'var(--zj-text)' }}>
                {title}
              </h3>
            )}
            {subtitle && (
              <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--zj-muted)' }}>
                {subtitle}
              </p>
            )}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

export function Input({ style, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      style={{
        width: '100%',
        padding: '9px 12px',
        fontSize: '14px',
        color: 'var(--zj-text)',
        background: 'var(--zj-surface)',
        border: '1px solid var(--zj-border)',
        borderRadius: '10px',
        outline: 'none',
        ...style,
      }}
      {...rest}
    />
  )
}

export function Badge({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'success' | 'warn' | 'danger'
  children: ReactNode
}) {
  const styles: Record<typeof tone, CSSProperties> = {
    neutral: { background: 'var(--zj-surface-subtle)', color: 'var(--zj-muted)' },
    success: { background: 'var(--zj-accent-soft)', color: 'var(--zj-success)' },
    warn: { background: '#f8efde', color: 'var(--zj-warn)' },
    danger: { background: '#f8e6e5', color: 'var(--zj-danger)' },
  }
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2px 8px',
        fontSize: '12px',
        fontWeight: 500,
        borderRadius: '999px',
        ...styles[tone],
      }}
    >
      {children}
    </span>
  )
}

export function Notice({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'success' | 'warn' | 'danger'
  children: ReactNode
}) {
  const borderColor =
    tone === 'success'
      ? 'var(--zj-success)'
      : tone === 'warn'
        ? 'var(--zj-warn)'
        : tone === 'danger'
          ? 'var(--zj-danger)'
          : 'var(--zj-border)'
  return (
    <div
      style={{
        padding: '10px 14px',
        fontSize: '13px',
        lineHeight: 1.5,
        background: 'var(--zj-surface-subtle)',
        borderLeft: `3px solid ${borderColor}`,
        borderRadius: '8px',
        color: 'var(--zj-text)',
      }}
    >
      {children}
    </div>
  )
}
