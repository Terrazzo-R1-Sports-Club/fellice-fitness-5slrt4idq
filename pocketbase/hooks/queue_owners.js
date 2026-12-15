// Fila 12/2026 — nomes dos atendentes (dono) para os cards da Fila.
// GET /backend/v1/queue/owners → { owners: { <user id>: <nome> } } apenas dos donos
// presentes nos casos de lead_handoffs. A coleção users só permite a cada usuário ler
// a si mesmo (regra de coleção), então o cliente não resolveria os nomes sozinho.
// Autorização espelha queue_control.js (champion/gestao/supervisora/subgerente) — o
// consultor não recebe nomes de outros atendentes.
// JSVM: toda a lógica INLINE no callback (sem funções/variáveis de topo).
routerAdd(
  'GET',
  '/backend/v1/queue/owners',
  (e) => {
    const actor = e.auth
    if (!actor) return e.unauthorizedError('Autenticação necessária.')
    const role = actor.getString('role', '')
    if (
      role !== 'champion' &&
      role !== 'gestao' &&
      role !== 'supervisora' &&
      role !== 'subgerente'
    ) {
      return e.forbiddenError('Sem permissão para consultar os atendentes da fila.')
    }
    const owners = {}
    const vistos = {}
    let rows = []
    try {
      rows = $app.findRecordsByFilter('lead_handoffs', "dono != ''", '', 0, 0)
    } catch (_) {
      rows = []
    }
    for (const row of rows) {
      const id = row.getString('dono', '')
      if (!id || vistos[id]) continue
      vistos[id] = true
      let nome = ''
      try {
        const user = $app.findRecordById('users', id)
        // o nome do atendente pode não estar preenchido — o e-mail da conta
        // (visível à liderança autorizada) evita voltar a exibir o id interno
        nome = user.getString('name', '') || user.getString('email', '')
      } catch (_) {
        nome = ''
      }
      if (nome) owners[id] = nome
    }
    return e.json(200, { owners: owners })
  },
  $apis.requireAuth(),
)
