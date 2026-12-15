import { createRecord, updateRecord } from '@/lib/records'

export interface HandoffMirrorInput {
  handoffId: string
  now: string
  motivo: string
  leadSubmissionId: string
  prioridade: { nota: number; faixa: string; matriz: string; motivo: string }
  nome: string
  telefone: string
  email: string
  objetivo: string
  proximidade: string
  ocupacao: string
  profissao: string
  interesse_em_visita: string
  utmSource: string
  utmMedium: string
  utmCampaign: string
  attributionStatus: string
}

export interface HandoffMirrorResult {
  /** id do registro lead_handoffs criado (usado para concluir o caso como AGENDADO em /agendar) */
  id: string
  handoffId: string
  status: 'PENDENTE'
}

// Espelho do handoff na triagem: grava lead_handoffs + evento HANDOFF_CREATED
// com nome, canal de retorno e objetivo do lead (nunca em branco).
export async function criarHandoffTriagem(input: HandoffMirrorInput): Promise<HandoffMirrorResult> {
  const canalDeRetorno = `${input.telefone.trim()} | ${input.email.trim()}`
  const rec = await createRecord('lead_handoffs', {
    handoff_id: input.handoffId,
    lead_submission_id: input.leadSubmissionId,
    form_id: 'fellice-captura-01',
    form_version: 'v1.2.1',
    created_at: input.now,
    motivo: input.motivo,
    nome: input.nome.trim(),
    canal_de_retorno: canalDeRetorno,
    objetivo: input.objetivo.trim(),
    proximidade: input.proximidade,
    ocupacao: input.ocupacao,
    profissao: input.profissao,
    interesse_em_visita: input.interesse_em_visita,
    utm_source: input.utmSource,
    utm_medium: input.utmMedium,
    utm_campaign: input.utmCampaign,
    attribution_status: input.attributionStatus,
    prioridade_nota: input.prioridade.nota,
    prioridade_faixa: input.prioridade.faixa,
    prioridade_matriz: input.prioridade.matriz,
    prioridade_motivo: input.prioridade.motivo,
    status: 'PENDENTE',
  })
  await createRecord('lead_handoff_events', {
    event_id: crypto.randomUUID(),
    handoff_id: input.handoffId,
    lead_submission_id: input.leadSubmissionId,
    event_type: 'HANDOFF_CREATED',
    occurred_at: input.now,
    payload: { status: 'PENDENTE', motivo: input.motivo },
  })
  return { id: rec.id, handoffId: input.handoffId, status: 'PENDENTE' }
}
