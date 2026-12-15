// Acesso da equipe — matriz única de ÁREA × PAPEL.
//
// Esta matriz REPLICA no cliente o que o servidor já exige. Ela existe para
// montar o menu e bloquear a navegação; NUNCA é a autoridade final. Quem
// decide de verdade é a regra de coleção (RLS) e o gate dos hooks do Skip
// Cloud, que respondem 403/401 a quem não tem papel autorizado — mesmo que a
// pessoa force a URL ou edite o JavaScript no navegador.
//
// Origem de cada linha (checagens já existentes no código publicado):
//   fila      → Queue.tsx: role === 'champion' || 'consultor'
//   (12/2026) gestao, champion e subgerente têm acesso TOTAL a todas as áreas
//   visao     → Visao.tsx: champion, gestao, supervisora
//   funil     → agregado server-side (hook funnel_aggregate) com papel autorizado
//   dashboard → Dashboard.tsx: champion, gestao, supervisora, subgerente
//   saude     → Saude.tsx: champion, gestao, supervisora, subgerente

export type Papel = 'champion' | 'consultor' | 'gestao' | 'supervisora' | 'marketing' | 'subgerente'

/** Papéis com acesso TOTAL a todas as áreas da equipe (decisão do responsável, 12/2026). */
const PAPEIS_ACESSO_TOTAL: Papel[] = ['gestao', 'champion', 'subgerente']

export type AreaId = 'fila' | 'visao' | 'funil' | 'dashboard' | 'saude'

export interface Area {
  id: AreaId
  caminho: string
  titulo: string
  descricao: string
  papeis: Papel[]
}

export const AREAS: Area[] = [
  {
    id: 'fila',
    caminho: '/fila',
    titulo: 'Fila',
    descricao: 'Encaminhamentos aguardando atendimento humano, com prioridade.',
    papeis: ['champion', 'consultor'],
  },
  {
    id: 'visao',
    caminho: '/visao',
    titulo: 'Visão dos atendimentos',
    descricao: 'Acompanhamento dos atendimentos em andamento e concluídos.',
    papeis: ['champion', 'gestao', 'supervisora'],
  },
  {
    id: 'funil',
    caminho: '/funil',
    titulo: 'Funil',
    descricao: 'Consolidação da conversão por período, formulário e campanha.',
    papeis: ['champion', 'gestao', 'supervisora'],
  },
  {
    id: 'dashboard',
    caminho: '/dashboard',
    titulo: 'Dashboard',
    descricao: 'Indicadores do período, comparativos e saúde da operação.',
    papeis: ['champion', 'gestao', 'supervisora', 'subgerente'],
  },
  {
    id: 'saude',
    caminho: '/saude',
    titulo: 'Saúde do sistema',
    descricao: 'Monitoramento de sincronização, pendências e integrações.',
    papeis: ['champion', 'gestao', 'supervisora', 'subgerente'],
  },
]

export const ROTULO_PAPEL: Record<Papel, string> = {
  champion: 'Champion',
  consultor: 'Consultor Comercial',
  gestao: 'Gestão',
  supervisora: 'Supervisora',
  marketing: 'Marketing',
  subgerente: 'Subgerente',
}

/** Áreas que o papel pode abrir, na ordem do menu. */
export const areasDoPapel = (papel?: string | null): Area[] => {
  if (!papel) return []
  if (PAPEIS_ACESSO_TOTAL.indexOf(papel as Papel) >= 0) return AREAS
  return AREAS.filter((area) => area.papeis.includes(papel as Papel))
}

/** Esta área é permitida para este papel? */
export const podeAcessar = (papel: string | null | undefined, areaId: AreaId): boolean =>
  areasDoPapel(papel).some((area) => area.id === areaId)

/** Área correspondente a um caminho (ex.: '/fila' → fila), se for uma área da equipe. */
export const areaDoCaminho = (caminho: string): Area | undefined =>
  AREAS.find((area) => area.caminho === caminho)

/** Caminho interno seguro para redirecionar depois do login (evita open redirect). */
export const caminhoSeguro = (valor?: string | null): string => {
  if (!valor) return '/equipe/painel'
  // só aceita caminho absoluto simples da própria aplicação
  if (!valor.startsWith('/') || valor.startsWith('//') || valor.includes('\\')) {
    return '/equipe/painel'
  }
  return valor
}
