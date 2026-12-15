import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { rotuloPrioridade } from '@/lib/prioridade'

export type HandoffStatus = 'PENDENTE' | 'ASSUMIDO' | 'ENCERRADO_SEM_AGENDAMENTO' | 'AGENDADO'

export interface LeadHandoff {
  id: string
  handoff_id: string
  lead_submission_id: string
  form_id: string
  form_version: string
  created_at: string
  motivo: string
  nome: string
  canal_de_retorno: string
  objetivo: string
  proximidade: string
  ocupacao?: string
  interesse_em_visita: string
  utm_source?: string
  utm_medium?: string
  utm_campaign?: string
  attribution_status: string
  prioridade_nota?: number
  prioridade_faixa?: 'alta' | 'media' | 'baixa' | 'sem_pontuacao'
  prioridade_matriz?: string
  prioridade_motivo?: string
  status: HandoffStatus
  dono?: string
  assumed_at?: string
  closed_at?: string
  motivo_encerramento?: string
  responsavel_anterior?: string
}

const statuses: HandoffStatus[] = ['PENDENTE', 'ASSUMIDO', 'ENCERRADO_SEM_AGENDAMENTO', 'AGENDADO']

// Rótulos simples pedidos pelo gestor (12/2026): o valor cru do banco
// (PENDENTE/ASSUMIDO/...) não aparece na tela.
const ROTULO_STATUS: Record<HandoffStatus, string> = {
  PENDENTE: 'Aguardando atendimento',
  ASSUMIDO: 'Em atendimento',
  ENCERRADO_SEM_AGENDAMENTO: 'Encerrado sem agendamento',
  AGENDADO: 'Agendado',
}

const STATUS_CLASSE: Record<HandoffStatus, string> = {
  PENDENTE: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  ASSUMIDO: 'bg-green-50 text-green-800 dark:bg-green-950/60 dark:text-green-300',
  ENCERRADO_SEM_AGENDAMENTO: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  AGENDADO: 'bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
}

const formatDate = (value?: string) => (value ? new Date(value).toLocaleString('pt-BR') : '—')

// WhatsApp (ajuste do gestor, 12/2026): o canal chega como
// "(71) 98827-1988 | e-mail" — o telefone vira link wa.me SEM mensagem pronta;
// o texto do link é o próprio número.
const partesDoCanal = (canal: string) =>
  (canal || '')
    .split('|')
    .map((parte) => parte.trim())
    .filter(Boolean)

const telefoneDoCanal = (canal: string) =>
  partesDoCanal(canal).find((parte) => parte.replace(/\D/g, '').length >= 10) || ''

const emailDoCanal = (canal: string) =>
  partesDoCanal(canal).find((parte) => parte.includes('@')) || ''

// Só renderiza o link com 12–13 dígitos (55 + DDD + número) e DDD ≥ 11.
const numeroWhatsApp = (telefone: string) => {
  const digitos = telefone.replace(/\D/g, '').replace(/^0+/, '')
  const completo = digitos.length >= 10 && digitos.length <= 11 ? `55${digitos}` : digitos
  const partes = /^55(\d{2})(\d{8,9})$/.exec(completo)
  if (!partes || Number(partes[1]) < 11) return ''
  return completo
}

const formatarTelefone = (telefone: string) => {
  const d = telefone.replace(/\D/g, '').replace(/^0+/, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return telefone
}

const CanalContato = ({ canal }: { canal: string }) => {
  const telefone = telefoneDoCanal(canal)
  const whatsapp = numeroWhatsApp(telefone)
  const email = emailDoCanal(canal)
  return (
    <dd className="flex flex-col gap-0.5">
      {whatsapp ? (
        <a
          href={`https://wa.me/${whatsapp}`}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-green-700 underline decoration-green-500/50 underline-offset-2 hover:text-green-800 dark:text-green-400 dark:hover:text-green-300"
        >
          {formatarTelefone(telefone)}
        </a>
      ) : (
        <span>{telefone || '—'}</span>
      )}
      {email && <span>{email}</span>}
    </dd>
  )
}

const Queue = () => {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [handoffs, setHandoffs] = useState<LeadHandoff[]>([])
  const [owners, setOwners] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [action, setAction] = useState('')
  // Filtro por status (somente exibição): 'TODOS' mostra a fila inteira.
  const [filtro, setFiltro] = useState<'TODOS' | HandoffStatus>('TODOS')
  const visiveis = filtro === 'TODOS' ? handoffs : handoffs.filter((h) => h.status === filtro)
  const contar = (status: HandoffStatus) => handoffs.filter((h) => h.status === status).length

  const load = async () => {
    if (!pb.authStore.isValid) return
    setLoading(true)
    setError('')
    try {
      const result = await pb
        .collection<LeadHandoff>('lead_handoffs')
        .getFullList({ sort: '-created_at' })
      // REF-05 — Fila reordena por prioridade: nota desc; empate = mais antigo
      // primeiro (insumo 3/3 aprovado em 06/11/2026).
      const ordem: Record<string, number> = { alta: 3, media: 2, baixa: 1, sem_pontuacao: 0 }
      const ordenados = [...result].sort((a, b) => {
        const oa = ordem[a.prioridade_faixa ?? 'sem_pontuacao'] ?? 0
        const ob = ordem[b.prioridade_faixa ?? 'sem_pontuacao'] ?? 0
        if (oa !== ob) return ob - oa
        return a.created_at.localeCompare(b.created_at)
      })
      setHandoffs(ordenados)
      void loadOwners()
    } catch (err) {
      console.error(err)
      setError('Não foi possível carregar a fila. Confirme que seu usuário tem o papel autorizado.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (pb.authStore.isValid) load()
  }, [])

  // Dono com nome (não o id interno): a coleção users só permite a cada usuário
  // ler a si mesmo, então a liderança busca os nomes pela rota do servidor
  // (queue_owners.js). Consultor não tem a rota — cai no fallback abaixo.
  const loadOwners = async () => {
    try {
      const resposta = await pb.send<{ owners: Record<string, string> }>(
        '/backend/v1/queue/owners',
        {
          method: 'GET',
        },
      )
      setOwners(resposta?.owners || {})
    } catch {
      setOwners({})
    }
  }

  const nomeDono = (dono?: string) => {
    if (!dono) return 'Sem dono'
    if (owners[dono]) return owners[dono]
    const registro = pb.authStore.record
    if (registro && registro.id === dono) return registro.name || registro.email || dono
    return dono
  }

  // Contexto da triagem enviado por /agendar (TriageContext), montado do handoff:
  // o atendente escolhe o horário lá e o caso volta concluído como AGENDADO.
  const contextoDoHandoff = (handoff: LeadHandoff) => ({
    lead_submission_id: handoff.lead_submission_id,
    nome: handoff.nome,
    telefone: telefoneDoCanal(handoff.canal_de_retorno) || handoff.canal_de_retorno,
    email: emailDoCanal(handoff.canal_de_retorno),
    proximidade: handoff.proximidade,
    ocupacao: handoff.ocupacao || '',
    prioridade:
      handoff.prioridade_nota != null
        ? {
            nota: handoff.prioridade_nota,
            faixa: handoff.prioridade_faixa ?? 'sem_pontuacao',
            matriz: handoff.prioridade_matriz || 'v1',
            motivo: handoff.prioridade_motivo || '',
          }
        : undefined,
  })

  const agendarAula = (handoff: LeadHandoff) => {
    navigate('/agendar', { state: contextoDoHandoff(handoff) })
  }

  const login = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setLoading(true)
    setLoginError('')
    try {
      await pb.collection('users').authWithPassword(email, password)
      const role = pb.authStore.record?.role
      const autorizado =
        role === 'champion' ||
        role === 'consultor' ||
        role === 'gestao' ||
        role === 'subgerente' ||
        role === 'supervisora'
      if (!autorizado) {
        pb.authStore.clear()
        throw new Error('Papel não autorizado')
      }
      await load()
    } catch (err) {
      console.error(err)
      // T01-PWD — o hook de rate limit responde 429 com mensagem de bloqueio
      // temporário; nesse caso exibimos a mensagem do servidor, não a genérica.
      const status = (err as { status?: number })?.status
      if (status === 429) {
        const mensagem =
          (err as { response?: { message?: string } })?.response?.message ||
          'Muitas tentativas de login. Aguarde alguns minutos antes de tentar novamente.'
        setLoginError(mensagem)
      } else {
        setLoginError('Login inválido ou usuário sem papel autorizado para a Fila.')
      }
    } finally {
      setLoading(false)
    }
  }

  const updateHandoff = async (handoff: LeadHandoff, nextStatus: HandoffStatus) => {
    if (!pb.authStore.isValid) return
    setAction(handoff.id)
    setError('')
    try {
      const actorId = pb.authStore.record?.id || ''
      const now = new Date().toISOString()
      const patch: Record<string, unknown> = { status: nextStatus }
      if (nextStatus === 'ASSUMIDO') {
        if (handoff.status !== 'PENDENTE')
          throw new Error('Somente casos PENDENTE podem ser assumidos.')
        patch.dono = actorId
        patch.assumed_at = now
      }
      if (nextStatus === 'ENCERRADO_SEM_AGENDAMENTO') {
        if (handoff.status !== 'ASSUMIDO')
          throw new Error('O caso precisa estar ASSUMIDO antes de ser encerrado.')
        const reason = window.prompt('Informe o motivo do encerramento:')?.trim()
        if (!reason) throw new Error('O motivo do encerramento é obrigatório.')
        patch.closed_at = now
        patch.motivo_encerramento = reason
        patch.responsavel_anterior = handoff.dono || ''
      }
      await pb.collection('lead_handoffs').update(handoff.id, patch)
      await pb.collection('lead_handoff_events').create({
        event_id: crypto.randomUUID(),
        handoff_id: handoff.handoff_id,
        lead_submission_id: handoff.lead_submission_id,
        event_type: nextStatus === 'ASSUMIDO' ? 'HANDOFF_ASSUMED' : 'HANDOFF_CLOSED',
        occurred_at: now,
        actor_id: actorId,
        payload: { from: handoff.status, to: nextStatus },
      })
      await load()
    } catch (err) {
      console.error(err)
      setError(
        err instanceof Error ? err.message : 'Não foi possível atualizar o envio para atendimento.',
      )
    } finally {
      setAction('')
    }
  }

  return (
    <main className="min-h-screen bg-[#fffaf5] px-5 py-10 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-7xl">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link to="/" className="text-sm font-semibold text-orange-600">
              ← Voltar ao formulário
            </Link>
            <p className="mt-5 text-xs font-bold uppercase tracking-[0.24em] text-orange-600">
              Fellice Fitness
            </p>
            <h1 className="mt-2 text-4xl font-black tracking-tight">Fila de atendimento humano</h1>
            <p className="mt-3 text-slate-600 dark:text-slate-300">
              Contexto preservado para consultores autorizados.
            </p>
          </div>
          {pb.authStore.isValid && (
            <button
              onClick={() => {
                pb.authStore.clear()
                setHandoffs([])
              }}
              className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-900"
            >
              Sair
            </button>
          )}
        </div>

        {!pb.authStore.isValid ? (
          <form
            onSubmit={login}
            className="mx-auto max-w-md rounded-3xl border border-orange-100 bg-white p-7 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-2xl font-bold">Acesso do atendente</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Entre com usuário autorizado da equipe de atendimento.
            </p>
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
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-2 min-h-12 w-full rounded-xl border border-slate-200 px-4 dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            {loginError && (
              <p
                role="alert"
                className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-300"
              >
                {loginError}
              </p>
            )}
            <button
              disabled={loading}
              className="mt-5 min-h-12 w-full rounded-xl bg-orange-600 px-4 font-bold text-white disabled:opacity-50"
            >
              {loading ? 'Entrando...' : 'Entrar na fila'}
            </button>
            <Link
              to="/recuperar-senha"
              className="mt-4 block text-center text-sm font-semibold text-orange-600 hover:underline"
            >
              Esqueci minha senha
            </Link>
          </form>
        ) : (
          <>
            <div className="mb-5 flex justify-end">
              <button
                onClick={load}
                className="rounded-xl border border-orange-200 bg-white px-4 py-3 text-sm font-bold text-orange-700 dark:border-slate-700 dark:bg-slate-900 dark:text-orange-300"
              >
                Atualizar fila
              </button>
            </div>
            {error && (
              <p
                role="alert"
                className="mb-6 rounded-xl bg-red-50 p-4 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-300"
              >
                {error}
              </p>
            )}
            {loading ? (
              <p>Carregando fila...</p>
            ) : handoffs.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-orange-200 p-8 text-center text-slate-600 dark:border-slate-700 dark:text-slate-300">
                Nenhum envio para atendimento encontrado.
              </p>
            ) : (
              <>
                {/* Filtros por status — parte de cima da lista (pedido do gestor,
                  12/2026): clicar num chip mostra só os casos daquele status. */}
                <div
                  role="group"
                  aria-label="Filtrar casos por status"
                  className="mb-5 flex flex-wrap gap-2 text-sm"
                >
                  <button
                    type="button"
                    aria-pressed={filtro === 'TODOS'}
                    onClick={() => setFiltro('TODOS')}
                    className={`rounded-full px-3 py-1 text-xs font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${
                      filtro === 'TODOS'
                        ? 'bg-orange-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    Todos ({handoffs.length})
                  </button>
                  {statuses.map((status) => (
                    <button
                      key={status}
                      type="button"
                      aria-pressed={filtro === status}
                      onClick={() => setFiltro(filtro === status ? 'TODOS' : status)}
                      className={`rounded-full px-3 py-1 text-xs font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${
                        filtro === status
                          ? `${STATUS_CLASSE[status]} ring-2 ring-offset-1 ring-current dark:ring-offset-slate-950`
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      {ROTULO_STATUS[status]} ({contar(status)})
                    </button>
                  ))}
                </div>
                {visiveis.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-orange-200 p-8 text-center text-slate-600 dark:border-slate-700 dark:text-slate-300">
                    Nenhum caso com este status no momento.
                  </p>
                ) : (
                  <div className="grid gap-5 lg:grid-cols-2">
                    {visiveis.map((handoff) => (
                      <article
                        key={handoff.id}
                        className="rounded-2xl border border-orange-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <h2 className="text-xl font-bold">{handoff.nome}</h2>
                            <p className="mt-1 text-xs text-slate-500">
                              {handoff.handoff_id} · {formatDate(handoff.created_at)}
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_CLASSE[handoff.status] ?? ''}`}
                          >
                            {ROTULO_STATUS[handoff.status] ?? handoff.status}
                          </span>
                          <span
                            className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            title={handoff.prioridade_motivo || 'sem resposta de rotina'}
                          >
                            {rotuloPrioridade({
                              nota: handoff.prioridade_nota ?? 0,
                              faixa: handoff.prioridade_faixa ?? 'sem_pontuacao',
                              matriz: '',
                              motivo: '',
                            })}
                          </span>
                        </div>
                        <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
                          <div>
                            <dt className="font-semibold text-slate-500">Canal</dt>
                            <CanalContato canal={handoff.canal_de_retorno} />
                          </div>
                          <div>
                            <dt className="font-semibold text-slate-500">Versão</dt>
                            <dd>{handoff.form_version}</dd>
                          </div>
                          <div>
                            <dt className="font-semibold text-slate-500">Objetivo</dt>
                            <dd>{handoff.objetivo}</dd>
                          </div>
                          <div>
                            <dt className="font-semibold text-slate-500">Proximidade</dt>
                            <dd>{handoff.proximidade}</dd>
                          </div>
                          <div>
                            <dt className="font-semibold text-slate-500">Ocupação</dt>
                            <dd>{handoff.ocupacao || '—'}</dd>
                          </div>
                          <div>
                            <dt className="font-semibold text-slate-500">Interesse</dt>
                            <dd>{handoff.interesse_em_visita}</dd>
                          </div>
                          <div>
                            <dt className="font-semibold text-slate-500">Atribuição</dt>
                            <dd>{handoff.attribution_status}</dd>
                          </div>
                          <div>
                            <dt className="font-semibold text-slate-500">Dono</dt>
                            <dd>{nomeDono(handoff.dono)}</dd>
                          </div>
                        </dl>
                        <div className="mt-5 flex flex-wrap gap-3">
                          {handoff.status === 'PENDENTE' && (
                            <button
                              disabled={action === handoff.id}
                              onClick={() => updateHandoff(handoff, 'ASSUMIDO')}
                              className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                            >
                              Assumir caso
                            </button>
                          )}
                          {handoff.status === 'ASSUMIDO' && (
                            <button
                              disabled={action === handoff.id}
                              onClick={() => agendarAula(handoff)}
                              className="rounded-xl bg-green-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                            >
                              Agendar aula experimental
                            </button>
                          )}
                          {handoff.status === 'ASSUMIDO' && (
                            <button
                              disabled={action === handoff.id}
                              onClick={() => updateHandoff(handoff, 'ENCERRADO_SEM_AGENDAMENTO')}
                              className="rounded-xl border border-red-200 px-4 py-2 text-sm font-bold text-red-700 disabled:opacity-50"
                            >
                              Encerrar sem agendamento
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </main>
  )
}

export default Queue
