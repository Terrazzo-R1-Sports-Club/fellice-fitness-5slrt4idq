// Fila → Agendar (12/2026): quando o atendente chega à /agendar pelo botão
// "Agendar aula experimental" da Fila, o estado de navegação traz o handoff
// (LeadHandoffNavigationState). Ao confirmar o agendamento, o caso da fila é
// concluído como AGENDADO (migração 0085) com o evento HANDOFF_SCHEDULED —
// o mesmo patch + evento que a Fila gravaria, sem duplicar o caminho.
import type { LeadHandoff } from '@/pages/Queue'

export type TriageContext = {
  lead_submission_id: string
  nome: string
  telefone: string
  email: string
  proximidade: string
  ocupacao: string
  profissao?: string
  objetivo?: string
  prioridade?: {
    nota: number
    faixa: 'alta' | 'media' | 'baixa' | 'sem_pontuacao'
    matriz: string
    motivo: string
  }
  handoff?: LeadHandoffNavigationState
}

export type LeadHandoffNavigationState = {
  id: string
  handoff_id: string
  lead_submission_id: string
  status: 'PENDENTE' | 'ASSUMIDO' | 'ENCERRADO_SEM_AGENDAMENTO' | 'AGENDADO'
}

export const contextoFilaValido = (state: unknown): state is LeadHandoffNavigationState => {
  if (!state || typeof state !== 'object') return false
  const s = state as Record<string, unknown>
  return (
    typeof s.id === 'string' &&
    s.id.length > 0 &&
    typeof s.handoff_id === 'string' &&
    s.handoff_id.length > 0 &&
    typeof s.lead_submission_id === 'string' &&
    s.lead_submission_id.length > 0
  )
}

// Conclui o caso da fila como AGENDADO + evento HANDOFF_SCHEDULED. Falha de
// permissão (ex.: consultor sem acesso a outro dono) não derruba o agendamento:
// o erro é só registrado no console.
export const concluirCasoFila = async (
  handoff: LeadHandoffNavigationState,
  actorId: string,
): Promise<void> => {
  const pb = (await import('@/lib/pocketbase/client')).default
  const now = new Date().toISOString()
  await pb.collection('lead_handoffs').update(handoff.id, {
    status: 'AGENDADO',
    closed_at: now,
  })
  await pb.collection('lead_handoff_events').create({
    event_id: crypto.randomUUID(),
    handoff_id: handoff.handoff_id,
    lead_submission_id: handoff.lead_submission_id,
    event_type: 'HANDOFF_SCHEDULED',
    occurred_at: now,
    actor_id: actorId,
    payload: { from: handoff.status, to: 'AGENDADO' },
  })
}
