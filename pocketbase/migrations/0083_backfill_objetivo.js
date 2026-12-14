// Backfill do backfill da 0082: a conversão select → text de
// lead_submissions.objetivo recriou a coluna e zerou os valores já gravados.
// O valor antigo sobreviveu nos espelhos que copiam o contexto da triagem na
// criação (enforce_slot_capacity.js → lead_appointments; fluxo de handoff →
// lead_handoffs), ambos vinculados por lead_submission_id.
//
// Para cada submissão com objetivo vazio, restaura o valor do espelho
// (appointments primeiro, handoffs como fallback). Submissões sem espelho não
// têm de onde recuperar — permanecem vazias (o backend hoje aceita vazio, o
// valor real só existirá numa nova triagem).
//
// Idempotente: só toca em linhas com objetivo vazio e só grava quando encontra
// valor no espelho.
migrate(
  (app) => {
    const vazias = app.findRecordsByFilter('lead_submissions', "objetivo = ''", '', 0, 0)
    for (const sub of vazias) {
      const subId = sub.getString('lead_submission_id', '')
      if (!subId) continue
      let valor = ''
      try {
        const apt = app.findFirstRecordByFilter(
          'lead_appointments',
          "lead_submission_id = {:id} && objetivo != ''",
          { id: subId },
        )
        if (apt) valor = apt.getString('objetivo', '')
      } catch (_) {}
      if (!valor) {
        try {
          const hand = app.findFirstRecordByFilter(
            'lead_handoffs',
            "lead_submission_id = {:id} && objetivo != ''",
            { id: subId },
          )
          if (hand) valor = hand.getString('objetivo', '')
        } catch (_) {}
      }
      if (valor) {
        sub.set('objetivo', valor)
        app.save(sub)
      }
    }
  },
  (app) => {
    // down: nada a desfazer — os valores originais não existem mais fora dos
    // espelhos, e removê-los das submissões não os recuperaria.
  },
)
