// CONTROLE POSITIVO do envio de e-mail (temporário, removido em seguida).
//
// Cria UMA conta de prova para responder duas perguntas com prova:
//   1. O e-mail de redefinição sai de fato pela relay de produção?
//   2. (por consequência) As contas permanentes existem?
//      Se o pedido de reset para uma conta EXISTENTE gerar registro no log de
//      e-mail e para as permanentes não gerar nada, elas não existem.
//
// Não toca em nenhuma conta existente. Senha aleatória: a conta só serve para
// disparar o e-mail.

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users')
    try {
      app.findFirstRecordByData('users', 'email', 'prova.smtp@fellice-fitness.local')
      return // idempotente
    } catch (_) {}
    const record = new Record(users)
    record.set('email', 'prova.smtp@fellice-fitness.local')
    const senha = $security.randomString(24) + 'Ab1'
    record.set('password', senha)
    record.set('passwordConfirm', senha)
    record.set('role', 'champion')
    record.set('name', 'Prova SMTP')
    record.set('verified', true)
    app.save(record)
  },
  (app) => {
    try {
      app.delete(app.findFirstRecordByData('users', 'email', 'prova.smtp@fellice-fitness.local'))
    } catch (_) {}
  },
)
