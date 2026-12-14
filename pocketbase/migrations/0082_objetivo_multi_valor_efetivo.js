// Correção efetiva do bug de submissão da triagem (rota "/"): a etapa 4 aceita
// múltiplos objetivos e o payload envia o valor combinado legível
// (ex.: "Emagrecimento | Ganho de massa muscular"), que o select de valor único
// de lead_submissions.objetivo rejeitava com HTTP 400.
//
// A 0081 não alterou o campo: no JSVM do PocketBase as propriedades do campo
// (type, max) não são legíveis como atributos do objeto retornado por
// fields.getByName — os guards silenciosamente não passaram e a migração virou
// no-op. Esta 0082 refaz a mudança SEM guards de propriedade, de forma
// incondicional (idempotente na prática: reexecutar em cima do estado já
// convertido produz o mesmo resultado).
//
// O que muda:
//  - lead_submissions.objetivo: select (maxSelect 1) → text (required, max 250).
//    Aceita um objetivo ou vários, unidos por " | ". Nenhum leitor muda:
//    dashboard_data.js, enforce_slot_capacity.js e protect_appointment_create.js
//    leem o campo como texto (getString) — o valor combinado permanece legível.
//  - lead_handoffs.objetivo: text max 160 → 250
//  - lead_appointments.objetivo: text max 200 → 250
//    (ambos recebem a string combinada; a pior combinação — 7 objetivos — tem
//    ~215 caracteres.)
//
// Dados históricos não mudam: todo valor gravado dentro da lista antiga continua
// válido como texto, sem backfill necessário (a conversão select → text
// preserva os valores já gravados).
migrate(
  (app) => {
    const submissions = app.findCollectionByNameOrId('lead_submissions')
    submissions.fields.removeByName('objetivo')
    submissions.fields.add(new TextField({ name: 'objetivo', required: true, max: 250 }))
    app.save(submissions)

    const handoffs = app.findCollectionByNameOrId('lead_handoffs')
    handoffs.fields.getByName('objetivo').max = 250
    app.save(handoffs)

    const appointments = app.findCollectionByNameOrId('lead_appointments')
    appointments.fields.getByName('objetivo').max = 250
    app.save(appointments)
  },
  (app) => {
    const submissions = app.findCollectionByNameOrId('lead_submissions')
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
    app.save(submissions)

    const handoffs = app.findCollectionByNameOrId('lead_handoffs')
    handoffs.fields.getByName('objetivo').max = 160
    app.save(handoffs)

    const appointments = app.findCollectionByNameOrId('lead_appointments')
    appointments.fields.getByName('objetivo').max = 200
    app.save(appointments)
  },
)
