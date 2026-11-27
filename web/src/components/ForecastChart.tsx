import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDate, formatMoney } from '@/lib/format'
import type { Forecast } from '@/lib/types'

const POSITIVE = '#6366f1'
const NEGATIVE = '#e11d48'
const AXIS = '#94a3b8'

/**
 * Eixo Y acompanhando a faixa dos dados (com folga), em vez de começar no zero:
 * variações pequenas sobre um saldo alto continuam visíveis.
 */
function domainFor(values: number[]) {
  const max = Math.max(...values)
  const min = Math.min(...values)
  const pad = Math.max((max - min) * 0.15, Math.abs(max) * 0.02, 1000)
  return [min - pad, max + pad] as const
}

function ChartTooltip({ active, payload }: { active?: boolean; payload?: { payload: Forecast['daily'][number] }[] }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="card px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold">{formatDate(d.date, { weekday: 'short', day: '2-digit', month: 'short' })}</p>
      <p>
        Saldo: <span className={d.balance < 0 ? 'font-semibold text-rose-600' : 'font-semibold'}>{formatMoney(d.balance)}</span>
      </p>
      {d.inflow > 0 && <p className="text-emerald-600">Entradas: {formatMoney(d.inflow)}</p>}
      {d.outflow > 0 && <p className="text-rose-600">Saídas: {formatMoney(d.outflow)}</p>}
    </div>
  )
}

export function ForecastChart({ daily, compact = false, id = 'fc' }: { daily: Forecast['daily']; compact?: boolean; id?: string }) {
  const values = daily.map((d) => d.balance)
  const max = Math.max(...values)
  const min = Math.min(...values)
  const hasNegative = min < 0
  const crossesZero = hasNegative && max > 0
  const [lo, hi] = domainFor(values)
  const solid = hasNegative ? NEGATIVE : POSITIVE
  // Gradiente só quando a linha cruza o zero (com a linha toda de um lado, a cor é sólida).
  // A caixa do traço vai do máximo ao mínimo dos dados; a do preenchimento, do máximo até a base do eixo.
  const strokeOffset = crossesZero ? max / (max - min) : 0
  const fillOffset = crossesZero ? max / (max - lo) : 0
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={daily} margin={compact ? { top: 4, right: 0, left: 0, bottom: 0 } : { left: 0, right: 8 }}>
        <defs>
          <linearGradient id={`${id}-stroke`} x1="0" y1="0" x2="0" y2="1">
            <stop offset={strokeOffset} stopColor={POSITIVE} />
            <stop offset={strokeOffset} stopColor={NEGATIVE} />
          </linearGradient>
          <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
            {crossesZero ? (
              <>
                <stop offset={0} stopColor={POSITIVE} stopOpacity={0.25} />
                <stop offset={fillOffset} stopColor={POSITIVE} stopOpacity={0.05} />
                <stop offset={fillOffset} stopColor={NEGATIVE} stopOpacity={0.1} />
                <stop offset={1} stopColor={NEGATIVE} stopOpacity={0.35} />
              </>
            ) : (
              <>
                <stop offset={0} stopColor={solid} stopOpacity={0.25} />
                <stop offset={1} stopColor={solid} stopOpacity={0.02} />
              </>
            )}
          </linearGradient>
        </defs>
        {!compact && <CartesianGrid strokeDasharray="3 3" stroke={AXIS} strokeOpacity={0.2} vertical={false} />}
        <XAxis
          dataKey="date"
          hide={compact}
          tick={{ fill: AXIS, fontSize: 12 }}
          axisLine={false}
          tickLine={false}
          minTickGap={24}
          tickFormatter={(d: string) => formatDate(d, { day: '2-digit', month: '2-digit' })}
        />
        <YAxis
          hide={compact}
          domain={[lo, hi]}
          allowDataOverflow
          tick={{ fill: AXIS, fontSize: 12 }}
          axisLine={false}
          tickLine={false}
          width={60}
          tickFormatter={(v: number) => (Math.abs(v) >= 100000 ? `${Math.round(v / 100000)}k` : String(Math.round(v / 100)))}
        />
        {lo <= 0 && hi >= 0 && <ReferenceLine y={0} stroke={NEGATIVE} strokeDasharray="4 4" strokeOpacity={0.6} />}
        {!compact && <Tooltip content={<ChartTooltip />} />}
        <Area
          type="stepAfter"
          dataKey="balance"
          name="Saldo previsto"
          stroke={crossesZero ? `url(#${id}-stroke)` : solid}
          dot={false}
          activeDot={compact ? false : { r: 4 }}
          strokeWidth={2}
          fill={`url(#${id}-fill)`}
          isAnimationActive={!compact}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}
