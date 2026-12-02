// LIMPEZA — remove a conta de controle do SMTP e encerra a investigação.
//
// A conta `prova.smtp@fellice-fitness.local` foi criada apenas para provar se
// o envio de e-mail funcionava. Resultado da prova (registrado no log do
// servidor): "email recipient dropped" / "email not sent", status "skipped".
// O domínio `.local` não é um destinatário válido — a relay descarta.
//
// Conclusão: o problema NÃO é a configuração de SMTP (a relay de produção já
// está ativa e aceita envio). É que as contas da equipe usam endereços
// `@fellice-fitness.local`, que não recebem e-mail. Para a recuperação de
// senha funcionar, as contas precisam de endereços reais.

migrate(
  (app) => {
    try {
      app.delete(app.findFirstRecordByData('users', 'email', 'prova.smtp@fellice-fitness.local'))
    } catch (_) {}
  },
  (app) => {},
)
