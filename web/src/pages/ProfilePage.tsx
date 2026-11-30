import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BellRing, CheckCircle2, Download, Smartphone } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useChangePassword, useUpdateProfile } from '@/hooks/queries'
import { api, getErrorMessage } from '@/lib/api'
import { formatDate } from '@/lib/format'
import {
  browserNotificationsSupported, isBrowserNotifyEnabled, setBrowserNotifyEnabled,
} from '@/lib/notifications'
import { currentSubscription, disablePush, enablePush, isPushActive, pushSupported, serverPushKey } from '@/lib/push'
import { isIos, promptInstall } from '@/lib/pwa'
import { useCanInstall, useStandalone } from '@/hooks/usePwa'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { PageHeader } from '@/components/ui/misc'
import { Modal } from '@/components/ui/Modal'

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Informe a senha atual'),
    newPassword: z.string().min(8, 'Mínimo de 8 caracteres').regex(/[A-Za-z]/, 'Inclua letras').regex(/\d/, 'Inclua números'),
    confirm: z.string(),
  })
  .refine((d) => d.newPassword === d.confirm, { message: 'As senhas não conferem', path: ['confirm'] })

const DAY_OPTIONS = [0, 1, 2, 3, 5, 7, 10, 15, 30]

/**
 * Notificações neste dispositivo:
 *  - push (service worker + servidor com VAPID): chegam mesmo com o app fechado;
 *  - senão, notificações do navegador enquanto o app estiver aberto em uma aba.
 */
function DeviceNotifications() {
  const standalone = useStandalone()
  const support = useQuery({
    queryKey: ['push-support'],
    queryFn: async () => {
      const key = (await pushSupported()) ? await serverPushKey().catch(() => null) : null
      return { key, subscribed: key ? Boolean(await currentSubscription()) && isPushActive() : false }
    },
    staleTime: Infinity,
  })

  if (support.isLoading) return <p className="text-sm text-slate-500">Verificando suporte a notificações…</p>
  // No iPhone, o Safari só libera push para o app instalado na Tela de Início
  if (!support.data?.key && isIos() && !standalone) {
    return (
      <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 dark:border-sky-900/50 dark:bg-sky-500/10 dark:text-sky-200" data-testid="ios-push-hint">
        <p className="font-medium">No iPhone, as notificações push funcionam com o app instalado</p>
        <p className="mt-1">
          Toque em <strong>Compartilhar</strong> → <strong>Adicionar à Tela de Início</strong>, abra o FinTrack pelo ícone, entre na sua conta e
          volte aqui para ativar. Requer iOS 16.4 ou mais recente.
        </p>
      </div>
    )
  }
  return support.data?.key ? <PushToggle publicKey={support.data.key} subscribed={support.data.subscribed} /> : <TabNotificationsToggle />
}

function PushToggle({ publicKey, subscribed }: { publicKey: string; subscribed: boolean }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const devices = useQuery({
    queryKey: ['push-subscriptions'],
    queryFn: () => api.get<{ id: string }[]>('/push/subscriptions').then((r) => r.data),
  })
  const denied = Notification.permission === 'denied'

  const toggle = async (on: boolean) => {
    setBusy(true)
    try {
      if (on) {
        await enablePush(publicKey)
        toast.success('Notificações push ativadas neste dispositivo')
      } else {
        await disablePush()
        toast.success('Notificações push desativadas neste dispositivo')
      }
      await qc.invalidateQueries({ queryKey: ['push-support'] })
      await qc.invalidateQueries({ queryKey: ['push-subscriptions'] })
    } catch (err) {
      toast.error(err instanceof Error && !('isAxiosError' in err) ? err.message : getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const sendTest = async () => {
    try {
      const { data } = await api.post<{ sent: number; failed: number }>('/push/test')
      if (data.sent) toast.success(`Notificação de teste enviada para ${data.sent} dispositivo(s)`)
      else toast.error('Não foi possível entregar a notificação de teste')
    } catch (err) {
      toast.error(getErrorMessage(err))
    }
  }

  return (
    <div className="space-y-3">
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 accent-brand-600"
          checked={subscribed}
          disabled={busy || denied}
          onChange={(e) => toggle(e.target.checked)}
        />
        <span>
          Notificações push neste dispositivo
          <span className="block text-xs text-slate-500">
            {denied
              ? 'Bloqueadas nas configurações do navegador para este site.'
              : 'Chegam mesmo com o FinTrack fechado, uma vez por conta a vencer.'}
          </span>
        </span>
      </label>
      {subscribed && (
        <div className="flex flex-wrap items-center gap-3 pl-6">
          <Button size="sm" variant="secondary" onClick={sendTest}>
            <BellRing className="h-4 w-4" /> Enviar notificação de teste
          </Button>
          {devices.data && (
            <span className="text-xs text-slate-500" data-testid="push-devices">
              {devices.data.length} dispositivo(s) com push ativado
            </span>
          )}
        </div>
      )}
    </div>
  )
}

function TabNotificationsToggle() {
  const supported = browserNotificationsSupported()
  const [browser, setBrowser] = useState(() => supported && isBrowserNotifyEnabled() && Notification.permission === 'granted')
  const denied = supported && Notification.permission === 'denied'

  const toggleBrowser = async (on: boolean) => {
    if (!on) {
      setBrowserNotifyEnabled(false)
      setBrowser(false)
      return
    }
    const permission = await Notification.requestPermission()
    if (permission === 'granted') {
      setBrowserNotifyEnabled(true)
      setBrowser(true)
      new Notification('FinTrack', { body: 'Notificações ativadas neste navegador.', icon: '/favicon.svg' })
    } else {
      toast.error('Permissão negada pelo navegador')
    }
  }

  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 accent-brand-600"
        checked={browser}
        disabled={!supported || denied}
        onChange={(e) => toggleBrowser(e.target.checked)}
      />
      <span>
        Notificações do navegador neste dispositivo
        <span className="block text-xs text-slate-500">
          {!supported
            ? 'Seu navegador não suporta notificações.'
            : denied
              ? 'Bloqueadas nas configurações do navegador para este site.'
              : 'Exibidas enquanto o FinTrack estiver aberto em alguma aba.'}
        </span>
      </span>
    </label>
  )
}

function AppInstallSection() {
  const installable = useCanInstall()
  const standalone = useStandalone()
  return (
    <section className="card p-6" data-testid="app-install">
      <h2 className="mb-1 flex items-center gap-2 font-semibold">
        <Smartphone className="h-4 w-4" /> Aplicativo
      </h2>
      {standalone ? (
        <p className="flex items-center gap-1.5 text-sm text-emerald-600">
          <CheckCircle2 className="h-4 w-4" /> Você está usando o FinTrack instalado.
        </p>
      ) : (
        <>
          <p className="mb-4 text-sm text-slate-500">
            Instale o FinTrack no celular ou computador: abre em janela própria, funciona offline e recebe notificações push.
          </p>
          {installable ? (
            <Button onClick={promptInstall}>
              <Download className="h-4 w-4" /> Instalar app
            </Button>
          ) : (
            <p className="text-xs text-slate-500">
              {isIos()
                ? 'No iPhone/iPad: no Safari, toque em Compartilhar → “Adicionar à Tela de Início”.'
                : 'Se o botão de instalação não aparecer, use “Instalar app” ou “Adicionar à tela inicial” no menu do navegador.'}
            </p>
          )}
        </>
      )}
    </section>
  )
}

function NotificationSettings() {
  const { user, setUser } = useAuth()
  const update = useUpdateProfile()
  const [enabled, setEnabled] = useState(user?.billRemindersEnabled ?? true)
  const [days, setDays] = useState(user?.notifyDaysBefore ?? 3)
  const [budgetAlerts, setBudgetAlerts] = useState(user?.budgetAlertsEnabled ?? true)
  const [threshold, setThreshold] = useState(user?.budgetAlertThreshold ?? 80)
  const [forecastAlerts, setForecastAlerts] = useState(user?.forecastAlertsEnabled ?? true)
  useEffect(() => {
    if (window.location.hash === '#notificacoes') document.getElementById('notificacoes')?.scrollIntoView()
  }, [])

  const save = async () => {
    const updated = await update.mutateAsync({
      billRemindersEnabled: enabled,
      notifyDaysBefore: days,
      budgetAlertsEnabled: budgetAlerts,
      budgetAlertThreshold: threshold,
      forecastAlertsEnabled: forecastAlerts,
    })
    setUser(updated)
  }

  return (
    <section id="notificacoes" className="card scroll-mt-6 p-6">
      <h2 className="mb-1 font-semibold">Notificações</h2>
      <p className="mb-4 text-sm text-slate-500">Escolha o que aparece no sino (e no push, se ativado).</p>
      <div className="space-y-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Lembrar de contas e faturas a vencer
        </label>
        <Field label="Avisar com antecedência de" htmlFor="notify-days" className="max-w-xs">
          <Select id="notify-days" value={days} disabled={!enabled} onChange={(e) => setDays(Number(e.target.value))}>
            {DAY_OPTIONS.map((d) => (
              <option key={d} value={d}>
                {d === 0 ? 'Só no dia do vencimento' : d === 1 ? '1 dia' : `${d} dias`}
              </option>
            ))}
          </Select>
        </Field>
        <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={budgetAlerts} onChange={(e) => setBudgetAlerts(e.target.checked)} />
            Avisar sobre orçamentos do mês
          </label>
          <Field label="Avisar quando o gasto chegar a" htmlFor="budget-threshold" className="max-w-xs" hint="Ao estourar (100%) você também é avisado.">
            <Select id="budget-threshold" value={threshold} disabled={!budgetAlerts} onChange={(e) => setThreshold(Number(e.target.value))}>
              {[50, 60, 70, 80, 90, 95].map((p) => (
                <option key={p} value={p}>
                  {p}% do limite
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-brand-600"
              checked={forecastAlerts}
              onChange={(e) => setForecastAlerts(e.target.checked)}
            />
            <span>
              Avisar se o saldo previsto ficar negativo
              <span className="block text-xs text-slate-500">Considera o que está agendado para os próximos 30 dias.</span>
            </span>
          </label>
        </div>

        <Button loading={update.isPending} onClick={save}>
          Salvar preferências
        </Button>

        <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
          <DeviceNotifications />
        </div>
      </div>
    </section>
  )
}

export default function ProfilePage() {
  const { user, setUser, logout } = useAuth()
  const updateProfile = useUpdateProfile()
  const changePassword = useChangePassword()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleting, setDeleting] = useState(false)

  const profileForm = useForm({ defaultValues: { name: user?.name ?? '', currency: user?.currency ?? 'BRL' } })
  const pwForm = useForm<z.infer<typeof passwordSchema>>({ resolver: zodResolver(passwordSchema) })

  const saveProfile = profileForm.handleSubmit(async (data) => {
    const updated = await updateProfile.mutateAsync(data)
    setUser(updated)
  })

  const savePassword = pwForm.handleSubmit(async ({ currentPassword, newPassword }) => {
    await changePassword.mutateAsync({ currentPassword, newPassword })
    pwForm.reset({ currentPassword: '', newPassword: '', confirm: '' })
  })

  const deleteAccount = async () => {
    setDeleting(true)
    try {
      await api.delete('/me', { data: { password: deletePassword } })
      toast.success('Conta excluída. Até logo!')
      await logout()
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="max-w-2xl">
      <PageHeader title="Perfil" description={`Membro desde ${user ? formatDate(user.createdAt) : ''}`} />

      <div className="space-y-6">
        <section className="card p-6">
          <h2 className="mb-4 font-semibold">Dados pessoais</h2>
          <form onSubmit={saveProfile} className="space-y-4">
            <Field label="E-mail">
              <Input value={user?.email ?? ''} disabled />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome" htmlFor="p-name">
                <Input id="p-name" {...profileForm.register('name', { required: true, minLength: 2 })} />
              </Field>
              <Field label="Moeda" htmlFor="p-cur">
                <Select id="p-cur" {...profileForm.register('currency')}>
                  <option value="BRL">Real (R$)</option>
                  <option value="USD">Dólar (US$)</option>
                  <option value="EUR">Euro (€)</option>
                </Select>
              </Field>
            </div>
            <Button type="submit" loading={updateProfile.isPending}>Salvar alterações</Button>
          </form>
        </section>

        <section className="card p-6">
          <h2 className="mb-4 font-semibold">Alterar senha</h2>
          <form onSubmit={savePassword} className="space-y-4" noValidate>
            <Field label="Senha atual" htmlFor="pw-cur" error={pwForm.formState.errors.currentPassword?.message}>
              <Input id="pw-cur" type="password" autoComplete="current-password" {...pwForm.register('currentPassword')} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nova senha" htmlFor="pw-new" error={pwForm.formState.errors.newPassword?.message}>
                <Input id="pw-new" type="password" autoComplete="new-password" {...pwForm.register('newPassword')} />
              </Field>
              <Field label="Confirmar nova senha" htmlFor="pw-conf" error={pwForm.formState.errors.confirm?.message}>
                <Input id="pw-conf" type="password" autoComplete="new-password" {...pwForm.register('confirm')} />
              </Field>
            </div>
            <Button type="submit" loading={changePassword.isPending}>Alterar senha</Button>
          </form>
        </section>

        <NotificationSettings />

        <AppInstallSection />

        <section className="card border-rose-200 p-6 dark:border-rose-900/50">
          <h2 className="font-semibold text-rose-600">Zona de perigo</h2>
          <p className="mt-1 mb-4 text-sm text-slate-500">Excluir sua conta remove permanentemente todos os seus dados.</p>
          <Button variant="danger" onClick={() => setDeleteOpen(true)}>Excluir minha conta</Button>
        </section>
      </div>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Excluir conta permanentemente"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>Cancelar</Button>
            <Button variant="danger" loading={deleting} disabled={!deletePassword} onClick={deleteAccount}>Excluir</Button>
          </>
        }
      >
        <Field label="Confirme sua senha" htmlFor="del-pw">
          <Input id="del-pw" type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} />
        </Field>
      </Modal>
    </div>
  )
}
