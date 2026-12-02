// DIAGNÓSTICO (somente leitura) — lista as contas que existem, sem alterar nada.
//
// Motivo: as contas permanentes (gerencia@, r1@, administracao@) foram criadas
// em 24–25/09 por um administrador no painel do Skip. O backup da T06, feito
// antes de qualquer exclusão, registrou APENAS 1 usuário no banco. É preciso
// saber, com prova, quais contas existem hoje — e se as permanentes estão
// realmente lá — antes de afirmar qualquer coisa sobre recuperação de senha.
//
// Esta migração NÃO cria, NÃO apaga e NÃO altera nada: só escreve no log.

migrate(
  (app) => {
    let total = 0
    let linhas = []
    try {
      const todos = app.findRecordsByFilter('users', '', 'created', 0, 0)
      total = todos.length
      for (const r of todos) {
        const email = r.getString('email', '')
        const papel = r.getString('role', '')
        const nome = r.getString('name', '')
        // não registra hash nem token: só e-mail, papel e nome
        linhas.push(email + ' | ' + papel + ' | ' + nome)
      }
    } catch (err) {
      linhas.push('ERRO: ' + String(err))
    }
    console.log('DIAG usuarios total=' + String(total))
    for (const l of linhas) console.log('DIAG conta: ' + l)
  },
  (app) => {
    // rollback vazio: diagnóstico não altera nada
  },
)
