import { useState } from 'react'
import { Link } from 'react-router'
import { AlertTriangle, Building2, CheckCircle2, CreditCard, Landmark, Lock, PiggyBank, RefreshCw, ShieldCheck, Unplug, Zap } from 'lucide-react'
import { toast } from 'sonner'
import {
  getBankConnectToken, useAccounts, useBankConnections, useDisconnectBank, useLinkBankAccount, useRegisterBank, useSyncBank,
} from '@/hooks/queries'
import { getErrorMessage } from '@/lib/api'
import { formatMoney } from '@/lib/format'
import { openPluggyConnect } from '@/lib/pluggyConnect'
import type { BankAccountLink, BankConnection } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Field'
import { Badge, EmptyState, PageHeader, Skeleton } from '@/components/ui/misc'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'

const STATUS: Record<string, { label: string; className: string }> = {
  UPDATED: { label: 'Atualizado', className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' },
  UPDATING: { label: 'Atualizando…', className: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300' },
  MERGING: { label: 'Atualizando…', className: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300' },
  LOGIN_ERROR: { label: 'Reconexão necessária', className: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300' },
  OUTDATED: { label: 'Desatualizado', className: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' },
  WAITING_USER_INPUT: { label: 'Aguardando você', className: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' },
  WAITING_USER_ACTION: { label: 'Aguardando você', className: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' },
}
const NEEDS_RECONNECT = new Set(['LOGIN_ERROR', 'OUTDATED', 'WAITING_USER_INPUT', 'WAITING_USER_ACTION'])

/** Data/hora no fuso do navegador (formatDate da lib usa UTC, pensado para datas de lançamento). */
const syncedAt = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))

const SUBTYPE: Record<BankAccountLink['subtype'], { label: string; icon: typeof Landmark }> = {
  CHECKING_ACCOUNT: { label: 'Conta corrente', icon: Landmark },
  SAVINGS_ACCOUNT: { label: 'Poupança', icon: PiggyBank },
  CREDIT_CARD: { label: 'Cartão de crédito', icon: CreditCard },
}

/** Abre o widget, registra a conexão criada e já importa os lançamentos. */
function useConnectFlow() {
  const register = useRegisterBank()
  const [opening, setOpening] = useState(false)

  const open = async (connectionId?: string) => {
    setOpening(true)
    try {
      const { accessToken, includeSandbox, updateItem } = await getBankConnectToken(connectionId)
      await openPluggyConnect({
        connectToken: accessToken,
        includeSandbox,
        updateItem: updateItem ?? undefined,
        onSuccess: ({ item }) => register.mutate(item.id),
        onError: (err) => toast.error(err.message || 'Não foi possível conectar ao banco'),
      })
    } catch (err) {
      toast.error(getErrorMessage(err, 'Não foi possível abrir a conexão com o banco'))
    } finally {
      setOpening(false)
    }
  }
  return { open, busy: opening || register.isPending }
}

function AccountRow({ link }: { link: BankAccountLink }) {
  const { data: accounts = [] } = useAccounts()
  const linkAccount = useLinkBankAccount()
  const { label, icon: Icon } = SUBTYPE[link.subtype] ?? SUBTYPE.CHECKING_ACCOUNT
  const isCard = link.subtype === 'CREDIT_CARD'
  const options = accounts.filter((a) => (isCard ? a.type === 'CREDIT_CARD' : a.type !== 'CREDIT_CARD'))

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3" data-testid="bank-account">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{link.name}</p>
        <p className="text-xs text-slate-500">
          {label}
          {link.number && ` · ${link.number}`}
          {link.bankBalance !== null && (
            <>
              {' · '}
              {isCard ? 'fatura atual ' : 'saldo no banco '}
              <span className="font-medium text-slate-700 dark:text-slate-300">{formatMoney(Math.abs(link.bankBalance))}</span>
            </>
          )}
        </p>
      </div>
      <label className="flex items-center gap-2 text-xs whitespace-nowrap text-slate-500">
        Lançar em
        <Select
          aria-label={`Conta do FinTrack para ${link.name}`}
          className="h-8 w-56 py-0 text-sm"
          value={link.accountId ?? ''}
          disabled={linkAccount.isPending}
          onChange={(e) => linkAccount.mutate({ id: link.id, accountId: e.target.value || null })}
        >
          <option value="">Ignorar esta conta</option>
          {options.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
      </label>
    </li>
  )
}

function ConnectionCard({ c, onReconnect, reconnecting }: { c: BankConnection; onReconnect: () => void; reconnecting: boolean }) {
  const syncBank = useSyncBank()
  const disconnect = useDisconnectBank()
  const [confirm, setConfirm] = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)
  const status = STATUS[c.status] ?? { label: c.status, className: 'bg-slate-100 text-slate-600 dark:bg-slate-800' }

  return (
    <section className="card overflow-hidden" data-testid="bank-connection">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        {c.institutionLogo && !logoFailed ? (
          <img src={c.institutionLogo} alt="" onError={() => setLogoFailed(true)} className="h-10 w-10 rounded-lg bg-white object-contain p-1 ring-1 ring-slate-200 dark:ring-slate-700" />
        ) : (
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-500/15">
            <Building2 className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">{c.institutionName}</h2>
            <Badge className={status.className}>{status.label}</Badge>
          </div>
          <p className="text-xs text-slate-500">
            {c.lastSyncAt
              ? `Última sincronização em ${syncedAt(c.lastSyncAt)}`
              : 'Ainda não sincronizado'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(NEEDS_RECONNECT.has(c.status) || c.lastError) && (
            <Button size="sm" loading={reconnecting} onClick={onReconnect}>
              Reconectar
            </Button>
          )}
          <Button size="sm" variant="secondary" loading={syncBank.isPending} onClick={() => syncBank.mutate({ id: c.id, refresh: true })}>
            <RefreshCw className="h-4 w-4" /> Sincronizar agora
          </Button>
          <Button size="sm" variant="ghost" aria-label={`Desconectar ${c.institutionName}`} onClick={() => setConfirm(true)}>
            <Unplug className="h-4 w-4 text-rose-500" />
          </Button>
        </div>
      </div>
      {c.lastError && (
        <p className="flex items-center gap-2 border-b border-rose-100 bg-rose-50 px-5 py-2 text-sm text-rose-700 dark:border-rose-900/40 dark:bg-rose-500/10 dark:text-rose-300" role="alert">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {c.lastError}
        </p>
      )}
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {c.accounts.map((a) => (
          <AccountRow key={a.id} link={a} />
        ))}
      </ul>
      <ConfirmDialog
        open={confirm}
        title={`Desconectar ${c.institutionName}`}
        message="O FinTrack deixa de receber os lançamentos deste banco e o acesso é revogado no agregador. Os lançamentos já importados continuam aqui."
        confirmLabel="Desconectar"
        loading={disconnect.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={() => disconnect.mutate(c.id, { onSuccess: () => setConfirm(false) })}
      />
    </section>
  )
}

export default function BanksPage() {
  const { data, isLoading } = useBankConnections()
  const { open, busy } = useConnectFlow()

  return (
    <>
      <PageHeader
        title="Bancos conectados"
        description="Lançamentos chegam sozinhos pelo Open Finance — sem digitar nem importar extrato."
        actions={
          data?.enabled && (
            <Button loading={busy} onClick={() => open()}>
              <Zap className="h-4 w-4" /> Conectar banco
            </Button>
          )
        }
      />

      {isLoading || !data ? (
        <Skeleton className="h-48" />
      ) : !data.enabled ? (
        <div className="card">
          <EmptyState
            icon={<Lock className="h-5 w-5" />}
            title="Conexão bancária indisponível neste servidor"
            description="O administrador precisa configurar as credenciais da Pluggy (PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET). Enquanto isso, importe o extrato em OFX ou CSV."
            action={
              <Link to="/import">
                <Button size="sm" variant="secondary">
                  Importar extrato
                </Button>
              </Link>
            }
          />
        </div>
      ) : (
        <div className="space-y-6">
          {data.includeSandbox && (
            <p className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800 dark:border-sky-900/50 dark:bg-sky-500/10 dark:text-sky-300">
              <strong>Demo:</strong> escolha um banco de teste (ex.: “Pluggy Bank”) no widget para ver a sincronização sem usar dados reais.
            </p>
          )}

          {data.connections.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<Building2 className="h-5 w-5" />}
                title="Nenhum banco conectado"
                description="Conecte sua conta e cartão: compras e transferências aparecem aqui sozinhas, já categorizadas pelas suas regras."
                action={
                  <Button loading={busy} onClick={() => open()}>
                    <Zap className="h-4 w-4" /> Conectar banco
                  </Button>
                }
              />
            </div>
          ) : (
            data.connections.map((c) => <ConnectionCard key={c.id} c={c} reconnecting={busy} onReconnect={() => open(c.id)} />)
          )}

          <section className="grid gap-4 md:grid-cols-3">
            {[
              [ShieldCheck, 'Sua senha nunca passa pelo FinTrack', 'A autorização é feita no app do próprio banco (Open Finance), via Pluggy, agregador autorizado.'],
              [CheckCircle2, 'Sem duplicados', 'Cada transação tem um identificador do banco; pendentes viram efetivadas e pagamentos de fatura viram transferência para o cartão.'],
              [RefreshCw, 'Atualização automática', 'O banco avisa quando há novidades e o FinTrack também confere periodicamente. Você pode revogar o acesso a qualquer momento.'],
            ].map(([Icon, title, text]) => {
              const I = Icon as typeof ShieldCheck
              return (
                <div key={title as string} className="card p-4 text-sm">
                  <I className="mb-2 h-5 w-5 text-brand-600" />
                  <p className="font-medium">{title as string}</p>
                  <p className="mt-1 text-slate-500">{text as string}</p>
                </div>
              )
            })}
          </section>
        </div>
      )}
    </>
  )
}
