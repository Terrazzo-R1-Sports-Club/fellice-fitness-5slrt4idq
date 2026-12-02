import { useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { areaDoCaminho, podeAcessar, type Papel } from '@/lib/acesso'

// Guarda de ÁREA da equipe.
//
// Comportamento pedido (item 5): abrir um link direto sem sessão leva ao login
// e, depois de entrar, devolve a pessoa à área pedida — desde que ela tenha
// permissão. Sem permissão, mostra a negativa (não volta ao formulário).
//
// Isto é a camada de NAVEGAÇÃO. A autorização de verdade continua no servidor:
// as coleções têm RLS e os hooks do Skip Cloud respondem 403/401 a quem não tem
// o papel — mesmo que alguém force a URL ou edite o JavaScript.
export default function ProtegerArea({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  const [pronto, setPronto] = useState(false)

  useEffect(() => {
    // garante que o authStore já foi restaurado do localStorage antes de decidir
    setPronto(true)
  }, [])

  if (!pronto) return null

  const area = areaDoCaminho(location.pathname)
  const autenticado = pb.authStore.isValid
  const papel = pb.authStore.record?.role as Papel | undefined

  if (!autenticado) {
    const destino = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/equipe?redirect=${destino}`} replace />
  }

  if (!area) return <>{children}</>

  if (!podeAcessar(papel, area.id)) {
    return <SemPermissao titulo={area.titulo} papel={papel} />
  }

  return <>{children}</>
}

function SemPermissao({ titulo, papel }: { titulo: string; papel?: string }) {
  return (
    <main className="min-h-screen bg-[#fffaf5] px-5 py-12 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-lg">
        <section className="rounded-3xl border border-orange-100 bg-white p-7 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-bold uppercase tracking-[0.24em] text-orange-600">
            Fellice Fitness · Área da equipe
          </p>
          <h1 className="mt-2 text-2xl font-black tracking-tight">Acesso não liberado</h1>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            O perfil <strong>{papel || 'sem perfil'}</strong> não tem permissão para abrir{' '}
            <strong>{titulo}</strong>.
          </p>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Se precisar desta área, fale com o responsável pelo sistema para ajustar seu perfil.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="/equipe/painel"
              className="rounded-xl bg-orange-600 px-4 py-3 text-sm font-bold text-white"
            >
              Ir para minhas áreas
            </a>
            <button
              onClick={() => {
                pb.authStore.clear()
                window.location.href = '/equipe'
              }}
              className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-900"
            >
              Sair
            </button>
          </div>
        </section>
      </div>
    </main>
  )
}
