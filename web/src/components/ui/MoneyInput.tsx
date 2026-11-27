import { forwardRef } from 'react'
import { cn } from '@/lib/cn'
import { inputClass } from './Field'

interface Props {
  value: number
  onChange: (cents: number) => void
  id?: string
  allowNegative?: boolean
  className?: string
  invalid?: boolean
  autoFocus?: boolean
}

const fmt = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Campo monetário com máscara: digitar "12345" resulta em R$ 123,45. Valor sempre em centavos. */
export const MoneyInput = forwardRef<HTMLInputElement, Props>(
  ({ value, onChange, id, allowNegative, className, invalid, autoFocus }, ref) => {
    const negative = value < 0
    return (
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-slate-500">
          {negative ? '−R$' : 'R$'}
        </span>
        <input
          ref={ref}
          id={id}
          inputMode="numeric"
          autoFocus={autoFocus}
          aria-invalid={invalid || undefined}
          className={cn(inputClass, 'h-10 pl-11 text-right tabular', className)}
          value={fmt.format(Math.abs(value) / 100)}
          onKeyDown={(e) => {
            if (allowNegative && e.key === '-') {
              e.preventDefault()
              onChange(-value)
            }
          }}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 13)
            const cents = Number(digits || '0')
            onChange(negative ? -cents : cents)
          }}
        />
      </div>
    )
  },
)
MoneyInput.displayName = 'MoneyInput'
