// Liberação de acesso total — gestão, champion e subgerente (decisão 12/2026).
// MUDANÇA ADITIVA: nenhum papel perde acesso; supervisora e consultor intocados.
// API rules sempre INCONDICIONAIS (guards de field no JSVM são no-op silencioso).
//
// 0084:
//   lead_handoffs            list/view/update → + gestao, + subgerente (mantém champion e consultor)
//   lead_appointments        list/view        → + subgerente (mantém champion, gestao, supervisora, consultor)
//   lead_appointment_events  list/view        → + subgerente (mantém champion, gestao, supervisora, consultor)
//   lead_integration_health_policy (registro default) read_roles →
//     ["champion","gestao","supervisora","subgerente"] (já é a matriz proposta de 0058;
//      esta etapa é idempotente — garante a matriz após replays e restaurações)
// Congelamento do Dashboard (dashboard_data.js canFreeze) segue SOMENTE champion:
// ação de escrita fora do escopo desta liberação.

migrate(
  (app) => {
    // lead_handoffs — base de 0005; 0084 adiciona gestao e subgerente a list/view/update.
    const handoffs = app.findCollectionByNameOrId('lead_handoffs')
    handoffs.listRule =
      '@request.auth.id != "" && (@request.auth.role = "champion" || @request.auth.role = "gestao" || @request.auth.role = "subgerente" || @request.auth.role = "consultor")'
    handoffs.viewRule =
      '@request.auth.id != "" && (@request.auth.role = "champion" || @request.auth.role = "gestao" || @request.auth.role = "subgerente" || @request.auth.role = "consultor")'
    handoffs.updateRule =
      '@request.auth.id != "" && (@request.auth.role = "champion" || @request.auth.role = "gestao" || @request.auth.role = "subgerente" || @request.auth.role = "consultor")'
    app.save(handoffs)

    // lead_appointments — base de 0042 (list) e 0042 down→up final; + subgerente.
    const appointments = app.findCollectionByNameOrId('lead_appointments')
    appointments.listRule =
      '@request.auth.id != "" && (@request.auth.role = "champion" || @request.auth.role = "gestao" || @request.auth.role = "supervisora" || @request.auth.role = "subgerente" || (@request.auth.role = "consultor" && (dono = @request.auth.id || status = "ENCAMINHAMENTO_HUMANO")))'
    appointments.viewRule = appointments.listRule
    app.save(appointments)

    // lead_appointment_events — base de 0042; + subgerente.
    const appointmentEvents = app.findCollectionByNameOrId('lead_appointment_events')
    appointmentEvents.listRule =
      '@request.auth.id != "" && (@request.auth.role = "champion" || @request.auth.role = "gestao" || @request.auth.role = "supervisora" || @request.auth.role = "subgerente" || @request.auth.role = "consultor")'
    appointmentEvents.viewRule = appointmentEvents.listRule
    app.save(appointmentEvents)

    // Singleton lead_integration_health_policy — matriz de leitura do painel de saúde.
    try {
      const policy = app.findFirstRecordByData(
        'lead_integration_health_policy',
        'singleton_id',
        'default',
      )
      policy.set('read_roles', ['champion', 'gestao', 'supervisora', 'subgerente'])
      app.save(policy)
    } catch (_) {
      // Sem registro default (banco recém-restaurado): recria com a matriz da decisão.
      const collection = app.findCollectionByNameOrId('lead_integration_health_policy')
      const record = new Record(collection)
      record.set('singleton_id', 'default')
      record.set('read_roles', ['champion', 'gestao', 'supervisora', 'subgerente'])
      record.set('b4_03_confirmed', false)
      record.set('b4_03_confirmed_by', '')
      record.set('b4_03_confirmed_at', '')
      record.set(
        'reason',
        'Matriz de acesso ao painel de saúde confirmada pela liberação de acesso total 12/2026 (nenhum contato individual visível)',
      )
      app.save(record)
    }
  },
  (app) => {
    // Down: restaura as regras vigentes antes de 0084 (0042/0005) e a matriz de 0058.
    const handoffs = app.findCollectionByNameOrId('lead_handoffs')
    handoffs.listRule =
      '@request.auth.id != "" && (@request.auth.role = "champion" || @request.auth.role = "consultor")'
    handoffs.viewRule =
      '@request.auth.id != "" && (@request.auth.role = "champion" || @request.auth.role = "consultor")'
    handoffs.updateRule =
      '@request.auth.id != "" && (@request.auth.role = "champion" || @request.auth.role = "consultor")'
    app.save(handoffs)

    const appointments = app.findCollectionByNameOrId('lead_appointments')
    appointments.listRule =
      '@request.auth.id != "" && (@request.auth.role = "champion" || @request.auth.role = "gestao" || @request.auth.role = "supervisora" || (@request.auth.role = "consultor" && (dono = @request.auth.id || status = "ENCAMINHAMENTO_HUMANO")))'
    appointments.viewRule = appointments.listRule
    app.save(appointments)

    const appointmentEvents = app.findCollectionByNameOrId('lead_appointment_events')
    appointmentEvents.listRule =
      '@request.auth.id != "" && (@request.auth.role = "champion" || @request.auth.role = "gestao" || @request.auth.role = "supervisora" || @request.auth.role = "consultor")'
    appointmentEvents.viewRule = appointmentEvents.listRule
    app.save(appointmentEvents)

    try {
      const policy = app.findFirstRecordByData(
        'lead_integration_health_policy',
        'singleton_id',
        'default',
      )
      policy.set('read_roles', ['champion', 'gestao', 'supervisora', 'subgerente'])
      app.save(policy)
    } catch (_) {}
  },
)
