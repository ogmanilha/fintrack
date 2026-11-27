import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { useAuth } from '@/contexts/AuthContext'
import { AppLayout } from '@/components/layout/AppLayout'
import { PageLoader } from '@/components/ui/misc'
import { LoginPage, RegisterPage } from '@/pages/AuthPages'
import { NotFoundPage } from '@/pages/NotFoundPage'

const DashboardPage = lazy(() => import('@/pages/DashboardPage'))
const TransactionsPage = lazy(() => import('@/pages/TransactionsPage'))
const AccountsPage = lazy(() => import('@/pages/AccountsPage'))
const CategoriesPage = lazy(() => import('@/pages/CategoriesPage'))
const BudgetsPage = lazy(() => import('@/pages/BudgetsPage'))
const GoalsPage = lazy(() => import('@/pages/GoalsPage'))
const CardStatementsPage = lazy(() => import('@/pages/CardStatementsPage'))
const ReportsPage = lazy(() => import('@/pages/ReportsPage'))
const ImportPage = lazy(() => import('@/pages/ImportPage'))
const ProfilePage = lazy(() => import('@/pages/ProfilePage'))

function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <PageLoader />
    </div>
  )
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  if (status === 'loading') return <FullScreenLoader />
  if (status === 'guest') return <Navigate to="/login" replace />
  return children
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  if (status === 'loading') return <FullScreenLoader />
  if (status === 'authenticated') return <Navigate to="/" replace />
  return children
}

const lazyPage = (node: ReactNode) => <Suspense fallback={<PageLoader />}>{node}</Suspense>

const router = createBrowserRouter([
  { path: '/login', element: <GuestOnly><LoginPage /></GuestOnly> },
  { path: '/register', element: <GuestOnly><RegisterPage /></GuestOnly> },
  {
    path: '/',
    element: <RequireAuth><AppLayout /></RequireAuth>,
    children: [
      { index: true, element: lazyPage(<DashboardPage />) },
      { path: 'transactions', element: lazyPage(<TransactionsPage />) },
      { path: 'accounts', element: lazyPage(<AccountsPage />) },
      { path: 'accounts/:id/faturas', element: lazyPage(<CardStatementsPage />) },
      { path: 'categories', element: lazyPage(<CategoriesPage />) },
      { path: 'budgets', element: lazyPage(<BudgetsPage />) },
      { path: 'goals', element: lazyPage(<GoalsPage />) },
      { path: 'reports', element: lazyPage(<ReportsPage />) },
      { path: 'import', element: lazyPage(<ImportPage />) },
      { path: 'profile', element: lazyPage(<ProfilePage />) },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
])

export default function App() {
  return <RouterProvider router={router} />
}
