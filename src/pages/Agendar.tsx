import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { avaliarElegibilidade } from '@/lib/elegibilidade'
import { calcularPrioridade } from '@/lib/prioridade'
import { concluirCasoFila, contextoFilaValido, type TriageContext } from '@/lib/filaAgendamento'

// F2-IMP-003 / SPEC-2-001 — seleção e conclusão do agendamento.
// Fluxo do lead: escolher slot ABERTO (RN-2.01) → preencher campos mínimos (F2-T003) →
// confirmar (RN-2.03: TENTATIVA → CONCLUIDO com concluded_at). Fallback RN-2.05:
// grade vazia ou falha → ENCAMINHAMENTO_HUMANO com handoff_reason, sem confirmação falsa.
// RN-2.06: se o lead volta e escolhe outro slot, a tentativa não confirmada é ATUALIZADA
// (índice único lead_submission_id+slot_id — contrato F2-IMP-001).
// F2-IMP-004 debug: capacidade por slot — a página lê a ocupação real (coleção pública
// agenda_slot_occupancy, migração 0018, espelho sincronizado de lead_appointments ativos).
// Slot cheio (active >= capacidade) permanece na grade como "Lotado", desabilitado.
// LGPD: campos mínimos sob execução de serviço solicitado; e-mail opcional e voluntário.

const FORM_ID = 'fellice-captura-01'
const FORM_VERSION = 'v1.0.0'
const BACKEND_URL = import.meta.env.VITE_POCKETBASE_URL

// Capacidade fixa por horário exibida na grade (teto por slot). Ajuste o valor aqui
// para mudar o teto; as vagas restantes = min(capacidade do slot, VAGAS_POR_HORARIO) -
// agendamentos ativos daquele horário. O servidor continua recusando reservas acima da
// capacidade real do slot (hook enforce_slot_capacity), por isso o min().
const VAGAS_POR_HORARIO = 4

type Slot = {
  id: string
  slot_id: string
  slot_datetime: string
  slot_duration_min: number
  capacity: number
  status: string
}

type Step = 'grade' | 'dados' | 'confirmado' | 'encaminhado'

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

// A grade é do clube em Salvador: "hoje" e o dia de cada slot são resolvidos no fuso
// America/Bahia (não no fuso local do visitante, que pode estar em outro continente).
// Nenhum horário já passado é ofertado — o corte é por INSTANTE (slot_datetime > agora),
// então os horários de hoje que ainda não passaram continuam na grade. A coleção tem
// ~1.600 slots (30/11 a 29/01), muito além de uma página de 200: a leitura pagina até
// o fim — sem isso a página 1 só traz os dias antigos e a grade aparecia vazia.
const FUSO_CLUBE = 'America/Bahia'
const PER_PAGE_SLOTS = 200
const MAX_PAGINAS_SLOTS = 20

const dataIsoNoFuso = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO_CLUBE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)

const hojeNoClube = () => dataIsoNoFuso(new Date())

const diaNoClube = (slotDatetime: string) => dataIsoNoFuso(new Date(slotDatetime.replace(' ', 'T')))

// slot_datetime vem como "YYYY-MM-DD HH:MM:SS.SSSZ" (UTC); "T" o torna ISO parseável.
const instanteDoSlot = (slotDatetime: string) => new Date(slotDatetime.replace(' ', 'T')).getTime()

const formatDay = (iso: string) => {
  const date = new Date(iso.replace(' ', 'T'))
  // âncora 12:00 UTC: a extração da data nunca desloca um dia por fuso
  const ancorado = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12),
  )
  return `${WEEKDAYS[ancorado.getUTCDay()]}, ${ancorado.getUTCDate()} ${MONTHS[ancorado.getUTCMonth()]}`
}

const formatTime = (iso: string) => iso.slice(11, 16)

// REF-02 / SPEC-4-004 — reaproveitar as respostas da triagem no mesmo atendimento.
// O transporte usa o estado de navegação do roteador (mesma sessão, sem dados na
// URL e sem armazenamento local). Acesso direto a /agendar sem triagem mantém o
// comportamento anterior (formulário vazio e novo identificador). Falha de leitura
// mantém o formulário vazio, sem indicar sucesso falso.
// TriageContext e os utilitários da Fila→Agendar vivem em @/lib/filaAgendamento.

async function createRecord(collection: string, data: Record<string, unknown>) {
  if (!BACKEND_URL) throw new Error('Backend do Skip não configurado')
  const response = await fetch(`${BACKEND_URL}/api/collections/${collection}/records`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!response.ok) throw new Error(`Falha ao salvar (${response.status})`)
  return response.json()
}

async function updateRecord(collection: string, recordId: string, data: Record<string, unknown>) {
  if (!BACKEND_URL) throw new Error('Backend do Skip não configurado')
  const response = await fetch(`${BACKEND_URL}/api/collections/${collection}/records/${recordId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!response.ok) throw new Error(`Falha ao atualizar (${response.status})`)
  return response.json()
}

const inputClass =
  'min-h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base font-normal text-slate-800 outline-none transition focus:border-orange-500 focus:ring-4 focus:ring-orange-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-orange-500 dark:focus:ring-orange-950/60'

const Agendar = () => {
  const [step, setStep] = useState<Step>('grade')
  const [slots, setSlots] = useState<Slot[]>([])
  const [loadingSlots, setLoadingSlots] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [selected, setSelected] = useState<Slot | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [appointmentId, setAppointmentId] = useState('')
  const [existingAppointment, setExistingAppointment] = useState<{
    id: string
    slot_id: string
  } | null>(null)
  const [form, setForm] = useState({
    nome: '',
    telefone_ou_canal_de_retorno: '',
    localidade: '',
    profissao: '',
    email: '',
  })
  const location = useLocation()
  // REF-02: contexto da triagem chega pelo estado do roteador; sem triagem, permanece vazio.
  const triage = (location.state ?? null) as TriageContext | null
  const triageValida =
    !!triage &&
    typeof triage.lead_submission_id === 'string' &&
    triage.lead_submission_id.length > 0 &&
    typeof triage.nome === 'string' &&
    typeof triage.telefone === 'string' &&
    typeof triage.email === 'string' &&
    typeof triage.proximidade === 'string' &&
    typeof triage.ocupacao === 'string'
  const leadSubmissionId = useRef(
    triageValida && triage ? triage.lead_submission_id : crypto.randomUUID(),
  )
  // REF-06 / SPEC-4-004 (CA-4-R06) — acesso direto a /agendar sem triagem: sem respostas
  // não há perfil a avaliar (insumo 3) → caminho do atendente, sem grade e sem reserva.
  const acessoDireto = !triageValida
  useEffect(() => {
    if (!acessoDireto || step !== 'grade') return
    let cancelado = false
    const encaminhar = async () => {
      try {
        await handoffToHuman('ACESSO_DIRETO_SEM_TRIAGEM: perfil não avaliado; atendimento humano')
      } catch (err) {
        if (!cancelado) {
          console.error(err)
          setError('Não foi possível registrar seu pedido agora. Tente novamente em instantes.')
        }
      }
    }
    encaminhar()
    return () => {
      cancelado = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acessoDireto, step])
  const [occupancy, setOccupancy] = useState<Record<string, number>>({})
  // Degradação: falha ao ler a ocupação → grade segue disponível, mas sem contagem de
  // vagas e com aviso de indisponibilidade (nunca um número inventado).
  const [occupancyError, setOccupancyError] = useState(false)

  // REF-02: pré-preencher uma única vez com as respostas da triagem do mesmo atendimento.
  // O lead pode corrigir qualquer campo antes de confirmar.
  useEffect(() => {
    if (!triageValida || !triage) return
    setForm((atual) => ({
      ...atual,
      nome: triage.nome.trim(),
      telefone_ou_canal_de_retorno: triage.telefone.trim(),
      email: triage.email.trim(),
      profissao: triage.profissao || triage.ocupacao,
      localidade:
        triage.proximidade === 'Trabalho na região do Itaigara' ? 'comercial' : 'residencial',
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadSlots = async () => {
    if (!BACKEND_URL) {
      setLoadError('Backend do Skip não configurado.')
      setLoadingSlots(false)
      return
    }
    setLoadingSlots(true)
    setLoadError('')
    try {
      // Corte temporal no SERVIDOR: slot_datetime > @now descarta o que já passou
      // (independente de paginação) e mantém os horários de hoje que ainda valem.
      // A coleção tem mais registros do que uma página: itera até totalPages.
      const coletados: Slot[] = []
      let page = 1
      for (;;) {
        if (page > MAX_PAGINAS_SLOTS) break
        // O valor do filtro precisa ir codificado na query string: sem
        // encodeURIComponent, o "&&" segue literal e o servidor o interpreta
        // como separador de parâmetros, truncando o filtro (400).
        const filtro = encodeURIComponent("(status='ABERTO' && slot_datetime > @now)")
        const response = await fetch(
          `${BACKEND_URL}/api/collections/agenda_slots/records?filter=${filtro}&sort=slot_datetime&page=${page}&perPage=${PER_PAGE_SLOTS}`,
        )
        if (!response.ok) throw new Error(`Falha ao carregar grade (${response.status})`)
        const data = await response.json()
        coletados.push(...((data.items || []) as Slot[]))
        const totalPages = Number(data.totalItems) > 0 ? Number(data.totalPages) : 1
        if (page >= totalPages) break
        page += 1
      }
      // Defesa em profundidade (nunca ofertar horário passado): refiltra no cliente
      // pelo instante real, cobrindo a janela entre a resposta e a renderização.
      const agora = Date.now()
      setSlots(coletados.filter((slot) => instanteDoSlot(slot.slot_datetime) > agora))
    } catch (err) {
      console.error(err)
      setLoadError('Não foi possível carregar os horários agora.')
    } finally {
      setLoadingSlots(false)
    }
  }

  // RN-2.01: ocupação real por slot — lida da coleção pública agenda_slot_occupancy
  // (1 registro por slot, campo active = reservas ativas, recalculada pela migração 0018).
  // A página NÃO OFERTA slot cheio (active >= capacity).
  const loadOccupancy = async () => {
    if (!BACKEND_URL) {
      setOccupancyError(true)
      return
    }
    try {
      const response = await fetch(
        `${BACKEND_URL}/api/collections/agenda_slot_occupancy/records?perPage=500`,
      )
      if (!response.ok) throw new Error(`Falha ao carregar ocupação (${response.status})`)
      const data = await response.json()
      const map: Record<string, number> = {}
      for (const row of data.items || []) {
        map[row.slot_id] = row.active || 0
      }
      setOccupancy(map)
      setOccupancyError(false)
    } catch (err) {
      console.warn('Não foi possível carregar a ocupação da grade.', err)
      setOccupancyError(true)
    }
  }

  useEffect(() => {
    loadSlots()
    loadOccupancy()
  }, [])

  // REF-03 — "hoje" no fuso do clube, recalculado a cada montagem da grade. O corte de
  // horários passados já aconteceu na leitura (slot_datetime > agora) e aqui é reforçado:
  // a grade agrupa pelo dia de cada slot resolvido no fuso America/Bahia, começando no
  // dia corrente — nunca uma data fixa nem o relógio do visitante.
  const hoje = hojeNoClube()
  const slotsFuturos = slots.filter((slot) => diaNoClube(slot.slot_datetime) >= hoje)

  const byDay = slotsFuturos.reduce<Record<string, Slot[]>>((acc, slot) => {
    const day = diaNoClube(slot.slot_datetime)
    acc[day] = acc[day] || []
    acc[day].push(slot)
    return acc
  }, {})

  // Capacidade efetiva do slot: teto fixo por horário (VAGAS_POR_HORARIO) limitado pela
  // capacidade própria do slot na grade — o servidor recusa reservas acima dela.
  const capacidadeSlot = (slot: Slot) => Math.min(slot.capacity, VAGAS_POR_HORARIO)

  // Espelho com dados do lead (12/2026): quando há contexto da triagem, os registros
  // gravam nome/telefone/objetivo/profissão — não mais anônimos. Sem triagem
  // (acesso direto), mantém o comportamento anterior (sem dados para preencher).
  const espelhoDoLead = () => {
    if (!triageValida || !triage) return {}
    return {
      nome: triage.nome.trim(),
      telefone_ou_canal_de_retorno: triage.telefone.trim(),
      profissao: triage.profissao || triage.ocupacao || '',
      objetivo: triage.objetivo || '',
      localidade:
        triage.proximidade === 'Trabalho na região do Itaigara' ? 'comercial' : 'residencial',
      email: triage.email.trim(),
    }
  }

  const handoffToHuman = async (reason: string) => {
    const now = new Date().toISOString()
    // REF-05 — prioridade da triagem (ou calculada aqui, se acesso direto) vai
    // para o agendamento; a Visão exibe a mesma faixa da Fila.
    const prioridadeAgendamento =
      triage?.prioridade ?? calcularPrioridade(triage?.ocupacao, triage?.profissao)
    const appointment = await createRecord('lead_appointments', {
      ...espelhoDoLead(),
      appointment_id: crypto.randomUUID(),
      lead_submission_id: leadSubmissionId.current,
      form_id: FORM_ID,
      form_version: FORM_VERSION,
      slot_id: '',
      slot_datetime: now,
      slot_duration_min: 30,
      status: 'ENCAMINHAMENTO_HUMANO',
      conflict_detected: false,
      handoff_reason: reason,
      created_at: now,
      prioridade_nota: prioridadeAgendamento.nota,
      prioridade_faixa: prioridadeAgendamento.faixa,
      prioridade_matriz: prioridadeAgendamento.matriz,
      prioridade_motivo: prioridadeAgendamento.motivo,
    })
    await createRecord('lead_appointment_events', {
      event_id: crypto.randomUUID(),
      appointment_id: appointment.appointment_id,
      lead_submission_id: leadSubmissionId.current,
      event_type: 'APPOINTMENT_HANDOFF',
      occurred_at: now,
      actor_id: 'public',
      payload: { handoff_reason: reason },
    })
    setStep('encaminhado')
  }

  const confirmAppointment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selected) return
    // RN-2.03: campos mínimos ausentes impedem CONCLUIDO (validação no cliente,
    // conforme contrato F2-IMP-001 — a prova de borda é da F2-IMP-004)
    if (
      !form.nome.trim() ||
      !form.telefone_ou_canal_de_retorno.trim() ||
      !form.localidade ||
      !form.profissao.trim()
    ) {
      setError('Preencha nome, canal de retorno, localidade e profissão para confirmar.')
      return
    }
    setSending(true)
    setError('')
    const now = new Date().toISOString()
    try {
      // REF-05 — prioridade da triagem (ou calculada aqui, se acesso direto) vai
      // para o agendamento; a Visão exibe a mesma faixa da Fila.
      const prioridadeAgendamento =
        triage?.prioridade ?? calcularPrioridade(triage?.ocupacao, triage?.profissao)
      let appointmentRecord: Record<string, unknown>
      if (existingAppointment && existingAppointment.slot_id !== selected.slot_id) {
        // RN-2.06: reescolha de slot atualiza a mesma tentativa (não duplica)
        appointmentRecord = await updateRecord('lead_appointments', existingAppointment.id, {
          ...espelhoDoLead(),
          slot_id: selected.slot_id,
          slot_datetime: selected.slot_datetime,
          slot_duration_min: selected.slot_duration_min,
          nome: form.nome,
          telefone_ou_canal_de_retorno: form.telefone_ou_canal_de_retorno,
          localidade: form.localidade,
          profissao: form.profissao,
          email: form.email,
          status: 'CONCLUIDO',
          conflict_detected: false,
          concluded_at: now,
          prioridade_nota: prioridadeAgendamento.nota,
          prioridade_faixa: prioridadeAgendamento.faixa,
          prioridade_matriz: prioridadeAgendamento.matriz,
          prioridade_motivo: prioridadeAgendamento.motivo,
        })
        await createRecord('lead_appointment_events', {
          event_id: crypto.randomUUID(),
          appointment_id: appointmentRecord.appointment_id,
          lead_submission_id: leadSubmissionId.current,
          event_type: 'APPOINTMENT_CONCLUDED',
          occurred_at: now,
          actor_id: 'public',
          payload: { slot_id: selected.slot_id, rescheduled: true },
        })
      } else {
        appointmentRecord = await createRecord('lead_appointments', {
          ...espelhoDoLead(),
          appointment_id: crypto.randomUUID(),
          lead_submission_id: leadSubmissionId.current,
          form_id: FORM_ID,
          form_version: FORM_VERSION,
          slot_id: selected.slot_id,
          slot_datetime: selected.slot_datetime,
          slot_duration_min: selected.slot_duration_min,
          nome: form.nome,
          telefone_ou_canal_de_retorno: form.telefone_ou_canal_de_retorno,
          localidade: form.localidade,
          profissao: form.profissao,
          email: form.email,
          status: 'CONCLUIDO',
          conflict_detected: false,
          created_at: now,
          concluded_at: now,
          prioridade_nota: prioridadeAgendamento.nota,
          prioridade_faixa: prioridadeAgendamento.faixa,
          prioridade_matriz: prioridadeAgendamento.matriz,
          prioridade_motivo: prioridadeAgendamento.motivo,
        })
        await createRecord('lead_appointment_events', {
          event_id: crypto.randomUUID(),
          appointment_id: appointmentRecord.appointment_id,
          lead_submission_id: leadSubmissionId.current,
          event_type: 'APPOINTMENT_CREATED',
          occurred_at: now,
          actor_id: 'public',
          payload: { slot_id: selected.slot_id },
        })
        await createRecord('lead_appointment_events', {
          event_id: crypto.randomUUID(),
          appointment_id: appointmentRecord.appointment_id,
          lead_submission_id: leadSubmissionId.current,
          event_type: 'APPOINTMENT_CONCLUDED',
          occurred_at: now,
          actor_id: 'public',
          payload: { slot_id: selected.slot_id },
        })
      }
      setAppointmentId(String(appointmentRecord.appointment_id))
      // Fila → Agendar: o caso da fila (handoff) é concluído como AGENDADO com o
      // evento HANDOFF_SCHEDULED. Falha não derruba o agendamento (lead já confirmado).
      if (triage?.handoff && contextoFilaValido(triage.handoff)) {
        try {
          await concluirCasoFila(triage.handoff, pb.authStore.record?.id || 'atendente-fila')
        } catch (erroFila) {
          console.error('Falha ao concluir o caso da fila como AGENDADO:', erroFila)
        }
      }
      setStep('confirmado')
    } catch (err) {
      console.error(err)
      const status = err instanceof Error && err.message.includes('400') ? 400 : 0
      if (status === 400) {
        // provável conflito: slot tomado ou duplicado — RN-2.06 sem confirmação falsa
        setError('Este horário acabou de ser ocupado. Escolha outro, por favor.')
        setSelected(null)
        setStep('grade')
        await loadSlots()
        await loadOccupancy()
      } else {
        // RN-2.05: falha de salvamento → encaminhamento humano, sem confirmação falsa
        try {
          await handoffToHuman('falha de sistema ao salvar o agendamento (sintético)')
        } catch {
          setError('Não foi possível concluir agora. Tente novamente em instantes.')
        }
      }
    } finally {
      setSending(false)
    }
  }

  const chooseSlot = (slot: Slot) => {
    // RN-2.01/CA-2.02: bloqueia slot cheio no momento do clique (defesa em profundidade —
    // a grade já esconde, mas a ocupação pode ter mudado desde o carregamento)
    const active = occupancy[slot.slot_id] || 0
    if (active >= capacidadeSlot(slot)) {
      setError('Este horário acabou de encher. Escolha outro, por favor.')
      return
    }
    setSelected(slot)
    setError('')
    setStep('dados')
  }

  const requestHuman = async () => {
    setSending(true)
    setError('')
    try {
      await handoffToHuman('lead solicitou atendimento humano na tela de agendamento')
    } catch (err) {
      console.error(err)
      setError('Não foi possível registrar o pedido agora. Tente novamente.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#fffaf5] text-slate-900 transition-colors duration-200 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-orange-100/80 bg-white/90 backdrop-blur transition-colors duration-200 dark:border-slate-800/80 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-orange-600 dark:text-orange-500">
              Fellice Fitness
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Terrazzo R1 Sports Club · Rua Rubens Guelli, 68 - Terraço - Itaigara, Salvador - BA,
              41815-135
            </p>
          </div>
          <Link to="/" className="text-sm font-semibold text-orange-600">
            ← Voltar à triagem
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-12">
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
          Escolha o melhor horário para conhecer a academia
        </h1>
        <p className="mt-3 text-slate-600 dark:text-slate-300">
          Visita presencial ou aula experimental de 30 minutos, com um atendente dedicado.
        </p>

        {step === 'grade' && (
          <section className="mt-8">
            {/* REF-06 — falha do encaminhamento no acesso direto não pode ficar silenciosa */}
            {error && (
              <p
                role="alert"
                className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-300"
              >
                {error}
              </p>
            )}
            {loadingSlots && <p className="text-slate-500">Carregando horários...</p>}
            {!loadingSlots && !loadError && occupancyError && slotsFuturos.length > 0 && (
              <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                Não foi possível carregar a quantidade de vagas agora. Os horários seguem
                disponíveis, mas sem contagem de vagas.
              </p>
            )}
            {loadError && (
              <div className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-800 dark:border-slate-800 dark:bg-red-950/50 dark:text-red-300">
                <p>{loadError}</p>
                <button
                  onClick={loadSlots}
                  className="mt-3 rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white"
                >
                  Tentar novamente
                </button>
              </div>
            )}
            {!loadingSlots && !loadError && slotsFuturos.length === 0 && (
              <div className="rounded-2xl border border-dashed border-orange-200 p-8 text-center dark:border-slate-700">
                <p className="font-semibold">Nenhum horário disponível no momento.</p>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  Deixe seu pedido e nossa equipe entra em contato para combinar o melhor horário.
                </p>
                <button
                  disabled={sending}
                  onClick={requestHuman}
                  className="mt-5 min-h-12 rounded-xl bg-orange-600 px-5 font-bold text-white disabled:opacity-60"
                >
                  {sending ? 'Registrando...' : 'Quero falar com um atendente'}
                </button>
              </div>
            )}
            {!loadingSlots &&
              Object.entries(byDay).map(([day, daySlots]) => (
                <div key={day} className="mt-8">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {formatDay(`${day} 12:00:00.000Z`)}
                  </h2>
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {daySlots.map((slot) => {
                      // RN-2.01: slot cheio (ocupação >= capacidade) fica visível como
                      // "Lotado", desabilitado — a defesa no clique permanece em chooseSlot
                      const active = occupancy[slot.slot_id] || 0
                      const capacity = capacidadeSlot(slot)
                      const full = active >= capacity
                      const remaining = Math.max(capacity - active, 0)
                      return (
                        <button
                          key={slot.slot_id}
                          type="button"
                          disabled={full}
                          onClick={() => chooseSlot(slot)}
                          aria-label={`${formatTime(slot.slot_datetime)}${
                            full
                              ? ' — Lotado'
                              : ` — ${remaining} ${remaining === 1 ? 'vaga restante' : 'vagas restantes'}`
                          }`}
                          className={`rounded-xl border px-3 py-3 text-center font-bold transition ${
                            full
                              ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-500'
                              : 'border-orange-100 bg-white text-slate-800 hover:border-orange-400 hover:bg-orange-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-orange-600 dark:hover:bg-slate-800'
                          }`}
                        >
                          {formatTime(slot.slot_datetime)}
                          {full ? (
                            <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                              Lotado
                            </span>
                          ) : (
                            !occupancyError && (
                              <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wide text-orange-600 dark:text-orange-400">
                                {remaining} {remaining === 1 ? 'vaga restante' : 'vagas restantes'}
                              </span>
                            )
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            {!loadingSlots && slotsFuturos.length > 0 && (
              <button
                disabled={sending}
                onClick={requestHuman}
                className="mt-10 text-sm font-semibold text-orange-600 underline-offset-4 hover:underline disabled:opacity-60"
              >
                Não encontrei um bom horário — prefiro falar com um atendente
              </button>
            )}
          </section>
        )}

        {step === 'dados' && selected && (
          <form
            onSubmit={confirmAppointment}
            className="mt-8 rounded-3xl border border-orange-100 bg-white p-6 shadow-xl shadow-orange-100/50 sm:p-9 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none"
          >
            <div className="mb-6 rounded-2xl bg-orange-50 p-4 dark:bg-slate-800/60">
              <p className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                Horário escolhido
              </p>
              <p className="mt-1 text-lg font-black">
                {formatDay(selected.slot_datetime)} às {formatTime(selected.slot_datetime)}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelected(null)
                  setStep('grade')
                }}
                className="mt-2 text-sm font-semibold text-orange-600"
              >
                Escolher outro horário
              </button>
            </div>
            <h2 className="text-xl font-bold">Seus dados</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              <span className="text-orange-600">*</span> Campos obrigatórios
            </p>
            <div className="mt-6 space-y-5">
              <label className="block text-sm font-medium">
                <span>
                  Nome completo <span className="text-orange-600">*</span>
                </span>
                <input
                  required
                  value={form.nome}
                  onChange={(e) => setForm({ ...form, nome: e.target.value })}
                  placeholder="Seu nome"
                  className={`mt-2 ${inputClass}`}
                />
              </label>
              <label className="block text-sm font-medium">
                <span>
                  Telefone ou canal de retorno <span className="text-orange-600">*</span>
                </span>
                <input
                  required
                  value={form.telefone_ou_canal_de_retorno}
                  onChange={(e) =>
                    setForm({ ...form, telefone_ou_canal_de_retorno: e.target.value })
                  }
                  placeholder="WhatsApp ou telefone com DDD"
                  className={`mt-2 ${inputClass}`}
                />
              </label>
              <div className="text-sm font-medium">
                <span>
                  Onde você mora ou trabalha mais perto da academia?{' '}
                  <span className="text-orange-600">*</span>
                </span>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  {['residencial', 'comercial'].map((option) => (
                    <button
                      type="button"
                      key={option}
                      onClick={() => setForm({ ...form, localidade: option })}
                      className={`min-h-12 rounded-xl border px-4 font-bold capitalize transition ${
                        form.localidade === option
                          ? 'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300'
                          : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block text-sm font-medium">
                <span>
                  Profissão <span className="text-orange-600">*</span>
                </span>
                <input
                  required
                  value={form.profissao}
                  onChange={(e) => setForm({ ...form, profissao: e.target.value })}
                  placeholder="Sua profissão"
                  className={`mt-2 ${inputClass}`}
                />
              </label>
              <label className="block text-sm font-medium">
                <span>E-mail (opcional)</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="Se quiser receber confirmação por e-mail"
                  className={`mt-2 ${inputClass}`}
                />
              </label>
            </div>
            {error && (
              <p
                role="alert"
                className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-300"
              >
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={sending}
              className="mt-6 min-h-12 w-full rounded-xl bg-orange-600 px-5 font-bold text-white transition hover:bg-orange-700 disabled:cursor-wait disabled:opacity-60"
            >
              {sending ? 'Confirmando...' : 'Confirmar meu horário'}
            </button>
          </form>
        )}

        {step === 'confirmado' && (
          <section className="mt-8 rounded-3xl border border-emerald-100 bg-emerald-50 p-8 text-center dark:border-slate-800 dark:bg-emerald-950/40">
            <p className="text-4xl">✅</p>
            <h2 className="mt-4 text-2xl font-black text-emerald-900 dark:text-emerald-200">
              Horário reservado!
            </h2>
            <p className="mt-3 text-emerald-800 dark:text-emerald-300">
              {selected && (
                <>
                  {formatDay(selected.slot_datetime)} às {formatTime(selected.slot_datetime)} — te
                  esperamos na Fellice Fitness (Terrazzo R1 Sports Club, Rua Rubens Guelli, 68 -
                  Terraço - Itaigara, Salvador - BA).
                </>
              )}
            </p>
            <p className="mt-4 text-xs text-emerald-700 dark:text-emerald-400">
              Código da reserva: {appointmentId}
            </p>
            <Link
              to="/"
              className="mt-6 inline-block min-h-12 rounded-xl bg-orange-600 px-6 leading-[3rem] font-bold text-white"
            >
              Concluir
            </Link>
          </section>
        )}

        {step === 'encaminhado' && (
          <section className="mt-8 rounded-3xl border border-orange-100 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="text-4xl">🤝</p>
            <h2 className="mt-4 text-2xl font-black">Vamos combinar o horário com você</h2>
            <p className="mt-3 text-slate-600 dark:text-slate-300">
              Registramos seu pedido e a equipe da Fellice Fitness vai entrar em contato pelo canal
              informado para encontrar o melhor horário.
            </p>
            <Link
              to="/"
              className="mt-6 inline-block min-h-12 rounded-xl bg-orange-600 px-6 leading-[3rem] font-bold text-white"
            >
              Voltar ao início
            </Link>
          </section>
        )}
      </main>
    </div>
  )
}

export default Agendar
