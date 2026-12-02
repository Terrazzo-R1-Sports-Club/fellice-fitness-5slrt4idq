// SEGURANÇA — conta EFÊMERA de perfil restrito, só para provar o bloqueio de
// área sem permissão (item 6.4 do pedido). Já não é possível criar conta pela
// API pública (0075 fechou o cadastro), então a criação vai por migração.
//
// Perfil `consultor`: pela matriz (src/lib/acesso.ts) só tem FILA. Portanto
// deve ser BARRADO em /visao, /funil, /dashboard e /saude.
//
// REMOVER antes de publicar (migração de limpeza junto com t06.prova).

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users')
    try {
      app.findFirstRecordByData('users', 'email', 'perfil.restrito@fellice-fitness.local')
      return // idempotente
    } catch (_) {}
    const record = new Record(users)
    record.set('email', 'perfil.restrito@fellice-fitness.local')
    record.set('password', 'Restrito@2026')
    record.set('passwordConfirm', 'Restrito@2026')
    record.set('role', 'consultor')
    record.set('name', 'Prova Perfil Restrito')
    record.set('verified', true)
    app.save(record)
  },
  (app) => {
    try {
      app.delete(
        app.findFirstRecordByData('users', 'email', 'perfil.restrito@fellice-fitness.local'),
      )
    } catch (_) {}
  },
)
