import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-6xl font-black text-brand-600">404</p>
      <h1 className="text-xl font-semibold">Página não encontrada</h1>
      <p className="text-slate-500">O endereço acessado não existe ou foi movido.</p>
      <Link to="/">
        <Button>Voltar ao início</Button>
      </Link>
    </div>
  )
}
