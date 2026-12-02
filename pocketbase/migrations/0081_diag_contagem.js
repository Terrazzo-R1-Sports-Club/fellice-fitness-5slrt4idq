// DIAGNÓSTICO (sem alterar nada) — falha de propósito para reportar a contagem.
//
// Preciso saber, com prova, se as contas da equipe existem neste backend e com
// qual domínio. O print do painel mostra 6 contas em @risportsclub.com.br, mas
// esse domínio NÃO existe no DNS (NXDOMAIN); o correto é @r1sportsclub.com.br.
//
// Esta migração NÃO cria, NÃO altera e NÃO apaga nada: só conta e lança um erro
// com o resultado, que aparece no retorno da aplicação. Removida em seguida.

migrate(
  (app) => {
    let total = 0
    let comI = 0
    let semI = 0
    let amostra = []
    try {
      const todos = app.findRecordsByFilter('users', '', 'created', 0, 0)
      total = todos.length
      for (const r of todos) {
        const email = r.getString('email', '')
        if (email.indexOf('risportsclub') >= 0) comI += 1
        if (email.indexOf('r1sportsclub') >= 0) semI += 1
        if (amostra.length < 8) {
          amostra.push(email + '/' + r.getString('role', ''))
        }
      }
    } catch (err) {
      throw new Error('DIAG_ERRO=' + String(err))
    }
    throw new Error(
      'DIAG total=' +
        String(total) +
        ' com_i=' +
        String(comI) +
        ' sem_i=' +
        String(semI) +
        ' contas=[' +
        amostra.join(' | ') +
        ']',
    )
  },
  (app) => {},
)
