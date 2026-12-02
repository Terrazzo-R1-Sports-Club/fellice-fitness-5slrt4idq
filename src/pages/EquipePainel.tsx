import { useEffect } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { areasDoPapel, type Area, type Papel } from '@/lib/acesso'

// Painel da equipe: depois do login, mostra SÓ as áreas permitidas ao papel.
// O menu é conveniência — a autorização real é do servidor (RLS + hooks).
export default function EquipePainel() {
  const navigate = useNavigate()
  const location = useLocation()
  const papel = pb.authStore.record?.role as Papel | undefined
  const nome = (pb.authStore.record?.name as string) || pb.authStore.record?.email || 'Equipe'
  const areas = areasDoPapel(papel)

  useEffect(() => {
    if (!pb.authStore.isValid) return
    if (areas.length === 0) {
      pb.authStore.clear()
      navigate('/equipe', { replace: true })
    }
  }, [areas.length, navigate])

  if (!pb.authStore.isValid) {
    return <Navigate to={`/equipe?redirect=${encodeURIComponent(location.pathname)}`} replace />
  }

  const sair = () => {
    pb.authStore.clear()
    navigate('/equipe', { replace: true })
  }

  return (
    <main className="min-h-screen bg-[#fffaf5] px-5 py-10 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link to="/" className="text-sm font-semibold text-orange-600">
              ← Voltar ao site
            </Link>
            <p className="mt-5 text-xs font-bold uppercase tracking-[0.24em] text-orange-600">
              Fellice Fitness · Área da equipe
            </p>
            <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Olá, {nome}</h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Perfil: <strong>{papel}</strong> · {areas.length}{' '}
              {areas.length === 1 ? 'área disponível' : 'áreas disponíveis'}
            </p>
          </div>
          <button
            onClick={sair}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-900"
          >
            Sair
          </button>
        </header>

        <section className="mt-8 grid gap-4 sm:grid-cols-2">
          {areas.map((area) => (
            <MenuCard key={area.id} area={area} />
          ))}
        </section>

        {areas.length === 0 && (
          <p className="mt-8 rounded-2xl border border-dashed border-orange-200 p-8 text-center text-slate-600 dark:border-slate-700 dark:text-slate-300">
            Nenhuma área liberada para este perfil. Fale com o responsável pelo sistema.
          </p>
        )}

        <p className="mt-10 text-xs text-slate-500 dark:text-slate-400">
          Cada usuário vê somente as áreas do seu perfil. As permissões também são conferidas no
          servidor — abrir um endereço direto não contorna a restrição.
        </p>
      </div>
    </main>
  )
}

function MenuCard({ area }: { area: Area }) {
  return (
    <Link
      to={area.caminho}
      className="group flex flex-col rounded-2xl border border-orange-100 bg-white p-6 shadow-sm transition hover:border-orange-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-600"
    >
      <h2 className="text-xl font-bold group-hover:text-orange-600">{area.titulo}</h2>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{area.descricao}</p>
      <span className="mt-4 text-sm font-bold text-orange-600">Abrir →</span>
    </Link>
  )
}
