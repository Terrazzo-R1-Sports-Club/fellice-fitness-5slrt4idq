// Fila 12/2026 — novo desfecho "AGENDADO" para os casos de atendimento humano.
// Aditivo: mantém PENDENTE/ASSUMIDO/ENCERRADO_SEM_AGENDAMENTO intactos e cria apenas
// o valor AGENDADO no status de lead_handoffs (conclusão via /agendar, com o lead em
// mãos) e o evento HANDOFF_SCHEDULED na trilha lead_handoff_events. Nenhum valor
// existente muda; nenhuma regra de acesso é alterada.
migrate(
  (app) => {
    const handoffs = app.findCollectionByNameOrId('lead_handoffs')
    const st = handoffs.fields.getByName('status')
    st.values = st.values.filter((v) => v !== 'AGENDADO').concat(['AGENDADO'])
    app.save(handoffs)
    const events = app.findCollectionByNameOrId('lead_handoff_events')
    const et = events.fields.getByName('event_type')
    et.values = et.values.filter((v) => v !== 'HANDOFF_SCHEDULED').concat(['HANDOFF_SCHEDULED'])
    app.save(events)
  },
  (app) => {
    const handoffs = app.findCollectionByNameOrId('lead_handoffs')
    const st = handoffs.fields.getByName('status')
    st.values = st.values.filter((v) => v !== 'AGENDADO')
    app.save(handoffs)
    const events = app.findCollectionByNameOrId('lead_handoff_events')
    const et = events.fields.getByName('event_type')
    et.values = et.values.filter((v) => v !== 'HANDOFF_SCHEDULED')
    app.save(events)
  },
)
