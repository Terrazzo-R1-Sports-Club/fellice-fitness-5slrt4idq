// Visibilidade de leads na Fila (decisão do gestor, 12/2026): quando um
// consultor pega um lead, o caso passa a ser visível SOMENTE para ele —
// os demais consultores não veem o caso nem os dados dele, nem pela API.
//
// Regras (coleção lead_handoffs):
//   list/view/update → gestão, champion e subgerente veem TUDO (0084);
//   consultor vê/atualiza apenas casos SEM dono (status PENDENTE — para poder
//   assumi-los) e os próprios casos (dono = @request.auth.id — WhatsApp,
//   "Agendar aula experimental" e "Encerrar sem agendamento" continuam
//   funcionando). Supervisora permanece sem acesso à Fila (intocada).
//   createRule público ("") intocado: a triagem do lead continua criando o
//   handoff sem autenticação.
//
// A Fila (/fila) lista com getFullList e conta os chips a partir da própria
// lista — com a regra no banco, contagens e lista refletem automaticamente só
// os casos visíveis ao usuário logado.
//
// API rules sempre INCONDICIONAIS (guards de field no JSVM são no-op silencioso).

migrate(
  (app) => {
    const handoffs = app.findCollectionByNameOrId('lead_handoffs')
    handoffs.listRule =
      '@request.auth.id != "" && (@request.auth.role = "gestao" || @request.auth.role = "champion" || @request.auth.role = "subgerente" || (@request.auth.role = "consultor" && (status = "PENDENTE" || dono = @request.auth.id)))'
    handoffs.viewRule =
      '@request.auth.id != "" && (@request.auth.role = "gestao" || @request.auth.role = "champion" || @request.auth.role = "subgerente" || (@request.auth.role = "consultor" && (status = "PENDENTE" || dono = @request.auth.id)))'
    handoffs.updateRule =
      '@request.auth.id != "" && (@request.auth.role = "gestao" || @request.auth.role = "champion" || @request.auth.role = "subgerente" || (@request.auth.role = "consultor" && (status = "PENDENTE" || dono = @request.auth.id)))'
    app.save(handoffs)
  },
  (app) => {
    // Down: restaura as regras de 0084 (acesso total dos quatro papéis).
    const handoffs = app.findCollectionByNameOrId('lead_handoffs')
    handoffs.listRule =
      '@request.auth.id != "" && (@request.auth.role = "champion" || @request.auth.role = "gestao" || @request.auth.role = "subgerente" || @request.auth.role = "consultor")'
    handoffs.viewRule =
      '@request.auth.id != "" && (@request.auth.role = "champion" || @request.auth.role = "gestao" || @request.auth.role = "subgerente" || @request.auth.role = "consultor")'
    handoffs.updateRule =
      '@request.auth.id != "" && (@request.auth.role = "champion" || @request.auth.role = "gestao" || @request.auth.role = "subgerente" || @request.auth.role = "consultor")'
    app.save(handoffs)
  },
)
