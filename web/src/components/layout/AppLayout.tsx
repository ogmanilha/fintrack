import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import {
  ArrowLeftRight, BarChart3, BookOpen, Download, Goal, Landmark, LineChart, WifiOff, LayoutDashboard, LogOut, Menu, Moon, PiggyBank, Sun, Tags, Upload, User as UserIcon, Wallet, X,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useTheme } from '@/contexts/ThemeContext'
import { cn } from '@/lib/cn'
import { useNotifications } from '@/hooks/queries'
import { showBrowserNotifications } from '@/lib/notifications'
import { NotificationBell } from '@/components/NotificationBell'
import { useCanInstall, useOnline } from '@/hooks/usePwa'
import { promptInstall } from '@/lib/pwa'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/transactions', label: 'Lançamentos', icon: ArrowLeftRight },
  { to: '/accounts', label: 'Contas', icon: Wallet },
  { to: '/categories', label: 'Categorias', icon: Tags },
  { to: '/budgets', label: 'Orçamentos', icon: PiggyBank },
  { to: '/goals', label: 'Metas', icon: Goal },
  { to: '/reports', label: 'Relatórios', icon: BarChart3 },
  { to: '/forecast', label: 'Previsão', icon: LineChart },
  { to: '/banks', label: 'Bancos', icon: Landmark },
  { to: '/import', label: 'Importar extrato', icon: Upload },
]

export function Logo() {
  return (
    <div className="flex items-center gap-2">
      <img src="/favicon.svg" alt="" className="h-8 w-8" />
      <span className="text-lg font-bold tracking-tight">FinTrack</span>
    </div>
  )
}

function Sidebar({ onNavigate, showBell }: { onNavigate?: () => void; showBell?: boolean }) {
  const { user, logout } = useAuth()
  const { theme, toggle } = useTheme()
  const installable = useCanInstall()

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
      isActive
        ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-100'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
    )

  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <div className="flex items-center justify-between pt-1 pl-2">
        <Logo />
        {showBell && <NotificationBell />}
      </div>
      <nav className="flex flex-1 flex-col gap-1" aria-label="Principal">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={linkClass} onClick={onNavigate}>
            <Icon className="h-4.5 w-4.5" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="space-y-1 border-t border-slate-200 pt-4 dark:border-slate-800">
        {installable && (
          <button type="button" onClick={promptInstall} className={linkClass({ isActive: false }) + ' w-full text-brand-600'}>
            <Download className="h-4.5 w-4.5" />
            Instalar app
          </button>
        )}
        <a href="/api/docs/" target="_blank" rel="noreferrer" className={linkClass({ isActive: false })}>
          <BookOpen className="h-4.5 w-4.5" />
          API (Swagger)
        </a>
        <button type="button" onClick={toggle} className={linkClass({ isActive: false }) + ' w-full'}>
          {theme === 'dark' ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
          {theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
        </button>
        <NavLink to="/profile" className={linkClass} onClick={onNavigate}>
          <UserIcon className="h-4.5 w-4.5" />
          <span className="truncate">{user?.name}</span>
        </NavLink>
        <button type="button" onClick={logout} className={linkClass({ isActive: false }) + ' w-full'}>
          <LogOut className="h-4.5 w-4.5" />
          Sair
        </button>
      </div>
    </div>
  )
}

export function AppLayout() {
  const [open, setOpen] = useState(false)
  const { data: notifications } = useNotifications()
  const online = useOnline()

  // Avisa pelo navegador (se o usuário ativou no Perfil) quando surgem contas a vencer
  useEffect(() => {
    if (notifications) showBrowserNotifications(notifications.items)
  }, [notifications])

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 bg-white lg:block dark:border-slate-800 dark:bg-slate-900">
        <Sidebar showBell />
      </aside>

      {/* Mobile */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:hidden dark:border-slate-800 dark:bg-slate-900/90">
        <Logo />
        <div className="flex items-center gap-1">
          <NotificationBell />
          <button type="button" onClick={() => setOpen(true)} className="rounded-md p-2" aria-label="Abrir menu">
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-white shadow-xl dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute top-4 right-3 rounded-md p-1.5"
              aria-label="Fechar menu"
            >
              <X className="h-5 w-5" />
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      {!online && (
        <div role="status" className="sticky top-14 z-20 flex items-center justify-center gap-2 bg-slate-900 px-4 py-2 text-sm text-white lg:top-0 dark:bg-slate-700">
          <WifiOff className="h-4 w-4" /> Você está offline — os dados exibidos podem estar desatualizados.
        </div>
      )}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <Outlet />
      </main>
    </div>
  )
}
