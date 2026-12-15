// Backfill (12/2026) — regra nova do gestor: TODO lead com triagem concluída
// entra na Fila, classificado pela nota de prioridade (não só quem pediu ajuda
// humana). As triagens concluídas ANTES desta regra (ex.: as triagens de teste
// da Karol) não geraram handoff e por isso não aparecem na Fila.
//
// Para cada lead_submissions com triagem_status = 'TRIAGEM_CONCLUIDA' sem
// handoff em lead_handoffs (índice único idx_lead_handoffs_submission), cria:
//   1. lead_handoffs PENDENTE com nome, canal_de_retorno, objetivo, proximidade,
//      ocupacao, profissão, interesse_em_visita, utm_* e prioridade_* copiados
//      da submissão;
//   2. lead_handoff_events HANDOFF_CREATED com o motivo CONCLUSAO_TRIAGEM
//      (PEDIDO_DE_AJUDA_HUMANA quando precisa_de_ajuda_humana = true).
//
// Idempotente: só cria quando não existe handoff para o lead_submission_id —
// rodar de novo é no-op. No JSVM, Record.set não aceita objeto: os campos vão
// um a um.
migrate(
  (app) => {
    const concluidas = app.findRecordsByFilter(
      'lead_submissions',
      "triagem_status = 'TRIAGEM_CONCLUIDA'",
      '-created',
      0,
      0,
    )
    const colHandoffs = app.findCollectionByNameOrId('lead_handoffs')
    const colEventos = app.findCollectionByNameOrId('lead_handoff_events')
    for (const sub of concluidas) {
      const subId = sub.getString('lead_submission_id', '')
      if (!subId) continue
      try {
        app.findFirstRecordByFilter('lead_handoffs', 'lead_submission_id = {:id}', { id: subId })
        continue // já tem handoff — idempotência
      } catch (_) {
        // 404: sem handoff — é o caso a preencher
      }
      const now = new Date().toISOString()
      const motivo = sub.getBool('precisa_de_ajuda_humana', false)
        ? 'PEDIDO_DE_AJUDA_HUMANA'
        : 'CONCLUSAO_TRIAGEM'
      const handoffId = $security.randomString(32)
      const handoff = new Record(colHandoffs)
      // Submissões antigas podem ter objetivo vazio (a conversão select→text da
      // 0082 zerou o valor e nenhum espelho tinha o original — ver 0083).
      // lead_handoffs.objetivo é required (decisão de 12/2026): grava o rótulo
      // honesto em vez de inventar um objetivo.
      const objetivo = sub.getString('objetivo', '') || '(não informado)'
      handoff.set('handoff_id', handoffId)
      handoff.set('lead_submission_id', subId)
      handoff.set('form_id', sub.getString('form_id', ''))
      handoff.set('form_version', sub.getString('form_version', ''))
      handoff.set('created_at', now)
      handoff.set('motivo', motivo)
      handoff.set('nome', sub.getString('nome', ''))
      handoff.set('canal_de_retorno', sub.getString('canal_de_retorno', ''))
      handoff.set('objetivo', objetivo)
      handoff.set('proximidade', sub.getString('proximidade', ''))
      handoff.set('ocupacao', sub.getString('ocupacao', ''))
      handoff.set('profissao', sub.getString('profissao', ''))
      handoff.set('interesse_em_visita', sub.getString('interesse_em_visita', ''))
      handoff.set('utm_source', sub.getString('utm_source', ''))
      handoff.set('utm_medium', sub.getString('utm_medium', ''))
      handoff.set('utm_campaign', sub.getString('utm_campaign', ''))
      handoff.set('attribution_status', sub.getString('attribution_status', ''))
      handoff.set('prioridade_nota', sub.getInt('prioridade_nota', 0))
      handoff.set('prioridade_faixa', sub.getString('prioridade_faixa', ''))
      handoff.set('prioridade_matriz', sub.getString('prioridade_matriz', ''))
      handoff.set('prioridade_motivo', sub.getString('prioridade_motivo', ''))
      handoff.set('status', 'PENDENTE')
      app.save(handoff)
      const evento = new Record(colEventos)
      evento.set('event_id', $security.randomString(32))
      evento.set('handoff_id', handoffId)
      evento.set('lead_submission_id', subId)
      evento.set('event_type', 'HANDOFF_CREATED')
      evento.set('occurred_at', now)
      evento.set('actor_id', 'backfill')
      evento.set('payload', { status: 'PENDENTE', motivo: motivo })
      app.save(evento)
    }
  },
  (app) => {
    // down: não remove os handoffs criados — a Fila já pode tê-los em uso
    // (ASSUMIDO/AGENDADO) e apagar registros de produção não é reversível aqui.
  },
)
