import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { useChangePassword, useUpdateProfile } from '@/hooks/queries'
import { api, getErrorMessage } from '@/lib/api'
import { formatDate } from '@/lib/format'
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
