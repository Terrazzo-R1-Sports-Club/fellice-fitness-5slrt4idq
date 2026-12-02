import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { areasDoPapel, caminhoSeguro, ROTULO_PAPEL, type Papel } from '@/lib/acesso'

// Login ÚNICO da equipe. Reaproveita a coleção `users` e a autenticação que já
// existem (pb.collection('users').authWithPassword) — nenhuma conta nova e
// nenhuma senha alterada aqui.
//
// Fluxo de link direto: /fila sem sessão → /equipe?redirect=/fila → login →
// volta para /fila, se o papel permitir; senão para o painel.
export default function EquipeLogin() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const destino = caminhoSeguro(params.get('redirect'))

  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [entrando, setEntrando] = useState(false)

  // já autenticado: não mostra o formulário de novo
  useEffect(() => {
    const papel = pb.authStore.record?.role as Papel | undefined
    if (pb.authStore.isValid && papel && areasDoPapel(papel).length > 0) {
      navigate(destino, { replace: true })
    }
  }, [destino, navigate])

  const entrar = async (evento: React.FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    setEntrando(true)
    setErro('')
    try {
      await pb.collection('users').authWithPassword(email.trim(), senha)
      const papel = pb.authStore.record?.role as Papel | undefined
      if (!papel || areasDoPapel(papel).length === 0) {
        setErro(
          'Este usuário não tem acesso a nenhuma área da equipe. Fale com o responsável pelo sistema.',
        )
        pb.authStore.clear()
        return
      }
      navigate(destino, { replace: true })
    } catch (err) {
      const status = (err as { status?: number })?.status
      if (status === 429) {
        const mensagem =
          (err as { response?: { message?: string } })?.response?.message ||
          'Muitas tentativas de login. Aguarde alguns minutos antes de tentar novamente.'
        setErro(mensagem)
      } else {
        setErro('E-mail ou senha inválidos.')
      }
    } finally {
      setEntrando(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#fffaf5] px-5 py-12 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-md">
        <Link to="/" className="text-sm font-semibold text-orange-600">
          ← Voltar ao site
        </Link>

        <section className="mt-6 rounded-3xl border border-orange-100 bg-white p-7 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-bold uppercase tracking-[0.24em] text-orange-600">
            Fellice Fitness
          </p>
          <h1 className="mt-2 text-2xl font-black tracking-tight">Acesso da equipe</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Entre com o usuário da equipe para abrir as áreas de trabalho.
          </p>

          <form onSubmit={entrar}>
            <label className="mt-6 block text-sm font-semibold">
              E-mail
              <input
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-2 min-h-12 w-full rounded-xl border border-slate-200 px-4 dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="mt-4 block text-sm font-semibold">
              Senha
              <input
                required
                type="password"
                autoComplete="current-password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className="mt-2 min-h-12 w-full rounded-xl border border-slate-200 px-4 dark:border-slate-700 dark:bg-slate-950"
              />
            </label>

            {erro && (
              <p
                role="alert"
                className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-300"
              >
                {erro}
              </p>
            )}

            <button
              disabled={entrando}
              className="mt-5 min-h-12 w-full rounded-xl bg-orange-600 px-4 font-bold text-white disabled:opacity-50"
            >
              {entrando ? 'Entrando...' : 'Entrar'}
            </button>
          </form>

          <Link
            to="/recuperar-senha"
            className="mt-4 block text-center text-sm font-semibold text-orange-600 hover:underline"
          >
            Esqueci minha senha
          </Link>
        </section>

        <p className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
          O acesso é individual: cada usuário vê apenas as áreas do seu perfil.
        </p>
      </div>
    </main>
  )
}
