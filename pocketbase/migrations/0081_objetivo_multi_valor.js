// Correção do bug de submissão da triagem (rota "/"): a etapa 4 passou a aceitar
// múltiplos objetivos, e o payload envia o valor combinado legível
// (ex.: "Emagrecimento | Ganho de massa muscular"). O campo objetivo de
// lead_submissions ainda era um select de valor único — o PocketBase rejeitava a
// gravação com HTTP 400 e o lead via "Não foi possível salvar agora".
//
// Solução: objetivo passa a ser texto (mesmo tipo de coluna que os espelhos em
// lead_handoffs e lead_appointments), aceitando tanto um objetivo quanto vários.
// Nenhum leitor muda: dashboard_data.js, enforce_slot_capacity.js e
// protect_appointment_create.js leem o campo como texto (getString) — o valor
// combinado permanece legível em todos eles.
//
// Além disso, os espelhos que recebem a string combinada são alargados para
// caber a pior combinação possível (7 objetivos ~ 215 caracteres):
//  - lead_handoffs.objetivo: text max 160 → 250
//  - lead_appointments.objetivo: text max 200 → 250
//
// Dados históricos não mudam: todo valor gravado dentro da lista antiga continua
// válido como texto, sem backfill necessário (a conversão select → text
// preserva os valores já gravados).
migrate(
  (app) => {
    const submissions = app.findCollectionByNameOrId('lead_submissions')
    const objetivo = submissions.fields.getByName('objetivo')
    if (objetivo && objetivo.type === 'select') {
      submissions.fields.removeByName('objetivo')
      submissions.fields.add(new TextField({ name: 'objetivo', required: true, max: 250 }))
    }
    app.save(submissions)

    const handoffs = app.findCollectionByNameOrId('lead_handoffs')
    const objetivoHandoff = handoffs.fields.getByName('objetivo')
    if (objetivoHandoff && objetivoHandoff.max < 250) {
      objetivoHandoff.max = 250
      app.save(handoffs)
    }

    const appointments = app.findCollectionByNameOrId('lead_appointments')
    const objetivoAppointment = appointments.fields.getByName('objetivo')
    if (objetivoAppointment && objetivoAppointment.max < 250) {
      objetivoAppointment.max = 250
      app.save(appointments)
    }
  },
  (app) => {
    const submissions = app.findCollectionByNameOrId('lead_submissions')
    const objetivo = submissions.fields.getByName('objetivo')
    if (objetivo && objetivo.type === 'text') {
      submissions.fields.removeByName('objetivo')
      submissions.fields.add(
        new SelectField({
          name: 'objetivo',
          required: true,
          values: [
            'Emagrecimento',
            'Ganho de massa muscular',
            'Condicionamento físico e resistência',
            'Saúde, mobilidade e qualidade de vida',
            'Recuperação de lesões',
            'Melhorar a performance esportiva',
            'Ainda não defini meu objetivo',
          ],
          maxSelect: 1,
        }),
      )
    }
    app.save(submissions)

    const handoffs = app.findCollectionByNameOrId('lead_handoffs')
    const objetivoHandoff = handoffs.fields.getByName('objetivo')
    if (objetivoHandoff && objetivoHandoff.max >= 250) {
      objetivoHandoff.max = 160
      app.save(handoffs)
    }

    const appointments = app.findCollectionByNameOrId('lead_appointments')
    const objetivoAppointment = appointments.fields.getByName('objetivo')
    if (objetivoAppointment && objetivoAppointment.max >= 250) {
      objetivoAppointment.max = 200
      app.save(appointments)
    }
  },
)
