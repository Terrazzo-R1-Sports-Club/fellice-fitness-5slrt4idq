// T01-PWD / SEGURANÇA — Rate limit do login por CONTA e por ORIGEM.
//
// Bug corrigido em 02/12/2026 (verificado no servidor): a versão anterior
// gravava e comparava `attempted_at` com `new Date().toISOString()`
// ("2026-12-02T13:14:00.000Z", com "T"). O campo é do tipo `date` e o
// PocketBase guarda/compare no formato dele ("2026-12-02 13:14:00.000Z", com
// ESPAÇO). Na comparação de texto "T" (0x54) > " " (0x20), então
// `attempted_at >= {:janela}` nunca casava: a contagem ficava sempre 0 e o
// limite NÃO disparava. Prova: 8 senhas erradas seguidas na mesma conta e
// nenhum 429 por conta.
//
// Correção: usar `new DateTime(<iso>).string()` — o formato nativo do
// PocketBase — tanto ao gravar quanto ao comparar.
//
// Regras de segurança aplicadas:
//   - limite por CONTA (5 falhas/15 min) e por ORIGEM/IP (20 falhas/15 min);
//   - bloqueio TEMPORÁRIO: expira com a janela, sem estado permanente;
//   - a mensagem diz QUANTOS minutos faltam para tentar de novo;
//   - nada de senha nos registros: grava só e-mail normalizado, IP, o flag
//     `failed` e o instante. Nenhum hash, nenhuma senha, nenhum payload;
//   - a mensagem de falha de login já é genérica ("Failed to authenticate"),
//     então não revela se o e-mail existe.
//
// Limitação da plataforma (JSVM): callbacks rodam em pool separado, então
// TODA a lógica vive inline dentro do callback — sem funções de topo.

onRecordAuthWithPasswordRequest(function (e) {
  var MAX_FALHAS_CONTA = 5
  var MAX_FALHAS_ORIGEM = 20
  var JANELA_MINUTOS = 15
  var JANELA_SEGUNDOS = JANELA_MINUTOS * 60

  // ---- identidade normalizada (pode chegar como string, bytes ou objeto) ----
  var email = ''
  try {
    var info = e.requestInfo()
    var corpo = info && info.body ? info.body : null
    var bruto = corpo ? corpo.identity : null
    if (bruto !== null && bruto !== undefined) {
      if (typeof bruto === 'string') {
        email = bruto
      } else if (bruto.length !== undefined && typeof bruto !== 'object') {
        // bytes/array
        var partes = []
        for (var i = 0; i < bruto.length; i++) partes.push(String.fromCharCode(bruto[i]))
        email = partes.join('')
      } else {
        email = String(bruto)
      }
    }
  } catch (_) {
    email = ''
  }
  email = String(email)
    .toLowerCase()
    .replace(/^\s+|\s+$/g, '')

  // ---- origem: IP real da requisição ----
  var origem = ''
  try {
    origem = String(e.realIp || '')
  } catch (_) {
    origem = ''
  }
  if (!origem) {
    try {
      var h = e.requestInfo().headers || {}
      origem = String(h['x-forwarded-for'] || h['x-real-ip'] || '')
    } catch (_) {
      origem = ''
    }
  }
  origem = String(origem)
    .split(',')[0]
    .replace(/^\s+|\s+$/g, '')
    .substring(0, 64)

  // ---- instante da janela no formato NATIVO do PocketBase ----
  var janelaIso = new Date(Date.now() - JANELA_SEGUNDOS * 1000).toISOString()
  var janela = new DateTime(janelaIso).string()
  var agora = new DateTime().string()

  // ---- contagem e espera restante ----
  function avaliar(filtro, params) {
    var registros = $app.findRecordsByFilter(
      'login_attempts',
      filtro,
      '-attempted_at',
      300,
      0,
      params,
    )
    if (registros.length === 0) return null
    // espera = até a falha mais antiga da janela sair dela.
    // JSVM: DateTime tem .unix() (segundos) — .time().getTime() não existe.
    var maisAntiga = registros[registros.length - 1]
    var esperaMs = 0
    try {
      var segundos = maisAntiga.getDateTime('attempted_at').unix()
      esperaMs = segundos * 1000 + JANELA_SEGUNDOS * 1000 - Date.now()
    } catch (_) {
      esperaMs = JANELA_SEGUNDOS * 1000
    }
    var minutos = Math.ceil(esperaMs / 60000)
    if (minutos < 1) minutos = 1
    if (minutos > JANELA_MINUTOS) minutos = JANELA_MINUTOS
    return { total: registros.length, minutos: minutos }
  }

  // Bloqueio preventivo por CONTA. Só vale enquanto houver falha recente na
  // janela: passada a espera, o contador deixa de contar e o login volta
  // sozinho — não existe bloqueio permanente nem liberação manual.
  if (email) {
    var conta = avaliar('attempted_at >= {:janela} && email_norm = {:email} && failed = true', {
      janela: janela,
      email: email,
    })
    if (conta && conta.total >= MAX_FALHAS_CONTA) {
      throw new TooManyRequestsError(
        'Muitas tentativas de login para esta conta. Tente novamente em ' +
          conta.minutos +
          ' minuto(s).',
      )
    }
  }
  if (origem) {
    var porOrigem = avaliar('attempted_at >= {:janela} && ip = {:ip} && failed = true', {
      janela: janela,
      ip: origem,
    })
    if (porOrigem && porOrigem.total >= MAX_FALHAS_ORIGEM) {
      throw new TooManyRequestsError(
        'Muitas tentativas de login a partir desta rede. Tente novamente em ' +
          porOrigem.minutos +
          ' minuto(s).',
      )
    }
  }

  // ---- registra SEM dados sensíveis (nunca senha, nunca hash) ----
  function registrar(falhou) {
    try {
      if (!email && !origem) return
      var colecao = $app.findCollectionByNameOrId('login_attempts')
      var registro = new Record(colecao)
      registro.set('email_norm', email || '(nao-informado)')
      registro.set('ip', origem)
      registro.set('failed', falhou)
      registro.set('attempted_at', new DateTime().string())
      $app.save(registro)
    } catch (_) {
      // registro é auditoria; nunca pode derrubar o login em si
    }
  }

  // ---- deixa o PocketBase decidir a autenticação ----
  try {
    e.next()
  } catch (err) {
    registrar(true)
    throw err
  }
  registrar(false)
}, 'users')
