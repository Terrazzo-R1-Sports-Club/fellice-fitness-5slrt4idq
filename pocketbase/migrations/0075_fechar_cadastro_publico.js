// SEGURANÇA DO ACESSO — fecha o cadastro público de usuários.
//
// Estado anterior (verificado em 02/12/2026): a regra de criação da coleção
// `users` era
//
//     "@request.body.role:isset = false"
//
// Essa regra barra criar COM papel, mas AUTORIZA criar SEM papel. Texto da
// regra que se aplica a qualquer requisição: com `role` ausente a condição é
// verdadeira e a criação passa. Prova registrada: POST anônimo em
// /api/collections/users/records com e-mail+senha (sem campo `role`) respondeu
// HTTP 200 e criou um registro de verdade — a conta de sondagem foi removida
// no mesmo minuto (DELETE 204) e o login nela passou a falhar.
//
// Correção: createRule = null. No PocketBase, `null` significa "somente
// superusuário". O cadastro público fecha por completo, inclusive por POST
// direto na API, e a gestão de usuários continua inteira para quem administra
// (painel do Skip Cloud / superusuário), que não passa por regra de coleção.
//
// O que NÃO muda:
//   - login (auth-with-password) de contas existentes;
//   - recuperação de senha (request-password-reset) de contas existentes;
//   - listRule/viewRule/updateRule/deleteRule (cada usuário só vê a si mesmo);
//   - nenhuma conta, senha ou dado existente é tocado.

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users')
    users.createRule = null
    app.save(users)
  },
  (app) => {
    // rollback devolve a regra anterior (que permitia cadastro sem papel)
    const users = app.findCollectionByNameOrId('users')
    users.createRule = '@request.body.role:isset = false'
    app.save(users)
  },
)
