import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { BarChart3, PiggyBank, ShieldCheck, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { getErrorMessage } from '@/lib/api'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { Logo } from '@/components/layout/AppLayout'

function AuthShell({ title, subtitle, children }: { title: string; subtitle: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-brand-600 via-indigo-600 to-violet-700 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -top-24 -right-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-fuchsia-400/20 blur-3xl" />
        <div className="relative flex items-center gap-2 text-xl font-bold">
          <img src="/favicon.svg" alt="" className="h-9 w-9 rounded-lg ring-2 ring-white/30" /> FinTrack
        </div>
        <div className="relative space-y-8">
          <h2 className="text-4xl leading-tight font-bold">
            Suas finanças,
            <br />
            claras e sob controle.
          </h2>
          <ul className="space-y-4 text-indigo-100">
            {[
              [BarChart3, 'Dashboard com evolução mensal e gastos por categoria'],
              [PiggyBank, 'Orçamentos por categoria com alertas de limite'],
              [Sparkles, 'Parcelamentos, recorrências e metas de economia'],
              [ShieldCheck, 'Autenticação segura com JWT e refresh token rotativo'],
            ].map(([Icon, text]) => {
              const I = Icon as typeof BarChart3
              return (
                <li key={text as string} className="flex items-center gap-3">
                  <span className="rounded-lg bg-white/15 p-2">
                    <I className="h-5 w-5" />
                  </span>
                  {text as string}
                </li>
              )
            })}
          </ul>
        </div>
        <p className="relative text-sm text-indigo-200">
          Projeto de portfólio · Node.js + React ·{' '}
          <a href="/api/docs/" target="_blank" rel="noreferrer" className="font-medium text-white underline-offset-4 hover:underline">
            Documentação da API ↗
          </a>
        </p>
      </div>

      <div className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="mt-2 mb-8 text-sm text-slate-500">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  )
}

const loginSchema = z.object({
  email: z.string().email('E-mail inválido'),
  password: z.string().min(1, 'Informe a senha'),
})

export function LoginPage() {
  const { login } = useAuth()
  const [loading, setLoading] = useState(false)
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) })

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setLoading(true)
    try {
      await login(email, password)
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  })

  return (
    <AuthShell
      title="Bem-vindo de volta"
      subtitle={
        <>
          Não tem conta?{' '}
          <Link to="/register" className="font-medium text-brand-600 hover:underline">
            Cadastre-se grátis
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="E-mail" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} />
        </Field>
        <Field label="Senha" htmlFor="password" error={errors.password?.message}>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            {...register('password')}
          />
        </Field>
        <Button type="submit" className="w-full" loading={loading}>
          Entrar
        </Button>
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => {
            setValue('email', 'demo@fintrack.dev')
            setValue('password', 'demo1234')
            onSubmit()
          }}
        >
          Entrar com conta demo
        </Button>
      </form>
    </AuthShell>
  )
}

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Nome muito curto'),
    email: z.string().email('E-mail inválido'),
    password: z
      .string()
      .min(8, 'Mínimo de 8 caracteres')
      .regex(/[A-Za-z]/, 'Inclua letras')
      .regex(/\d/, 'Inclua números'),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { message: 'As senhas não conferem', path: ['confirm'] })

export function RegisterPage() {
  const { register: signUp } = useAuth()
  const [loading, setLoading] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof registerSchema>>({ resolver: zodResolver(registerSchema) })

  const onSubmit = handleSubmit(async ({ name, email, password }) => {
    setLoading(true)
    try {
      await signUp(name, email, password)
      toast.success('Conta criada! Já deixamos algumas categorias prontas para você.')
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  })

  return (
    <AuthShell
      title="Crie sua conta"
      subtitle={
        <>
          Já tem conta?{' '}
          <Link to="/login" className="font-medium text-brand-600 hover:underline">
            Entrar
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Nome" htmlFor="name" error={errors.name?.message}>
          <Input id="name" autoComplete="name" aria-invalid={!!errors.name} {...register('name')} />
        </Field>
        <Field label="E-mail" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} />
        </Field>
        <Field label="Senha" htmlFor="password" error={errors.password?.message} hint="Mínimo 8 caracteres, com letras e números">
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            aria-invalid={!!errors.password}
            {...register('password')}
          />
        </Field>
        <Field label="Confirmar senha" htmlFor="confirm" error={errors.confirm?.message}>
          <Input id="confirm" type="password" autoComplete="new-password" aria-invalid={!!errors.confirm} {...register('confirm')} />
        </Field>
        <Button type="submit" className="w-full" loading={loading}>
          Criar conta
        </Button>
      </form>
    </AuthShell>
  )
}
