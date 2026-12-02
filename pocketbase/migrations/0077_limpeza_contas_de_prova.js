// LIMPEZA FINAL — remove as contas EFÊMERAS de prova antes de publicar.
//
// São contas criadas pelas migrações 0072 e 0076 exclusivamente para:
//   - provar a T06 (usuário de verificação);
//   - provar o bloqueio de área sem permissão (perfil restrito).
//
// Nenhuma delas é conta de operação. Removê-las é requisito do go-live.
// As contas permanentes (gerencia@, r1@, administracao@) NÃO são tocadas.
//
// Idempotente: se já não existirem, não faz nada.

migrate(
  (app) => {
    const emails = ['t06.prova@fellice-fitness.local', 'perfil.restrito@fellice-fitness.local']
    for (const email of emails) {
      try {
        app.delete(app.findFirstRecordByData('users', 'email', email))
      } catch (_) {}
    }
  },
  (app) => {
    // rollback vazio: contas de prova não devem ser recriadas
  },
)
