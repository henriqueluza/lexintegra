/**
 * A FICHA POR PEDIDO (lote de novembro de 2026, Bloco B; respostas do
 * escritorio de 04/12/2026 e decisao do Henrique da mesma data).
 *
 * Cada pedido guarda a sua ficha, em `pedidos/{id}/ficha/atual`, com duas
 * partes:
 *
 * - a PARTE FIXA, os dez blocos de `anamnese-blocos*.ts` (item 3.2: "continua
 *   para todos"). E codigo, e nao dado: o administrador nao consegue apaga-la
 *   pelo painel, porque o diagnostico dela e o que o escritorio usa para
 *   oferecer servico "a mais";
 * - as PERGUNTAS DO SERVICO (item 3.1: "cada servico tem as suas perguntas"),
 *   que o administrador cria e altera no formulario do produto e que o checkout
 *   CONGELA no snapshot do pedido (regra inviolavel 5). O pedido responde as
 *   perguntas do dia da compra, e mudar o produto depois nao o alcanca.
 *
 * A JANELA DE EDICAO (item 3.4): o cliente corrige a ficha ate o pedido ser
 * atribuido a um advogado. A atribuicao a fecha PARA SEMPRE — devolver o pedido
 * a fila nao a reabre, porque o advogado ja pode ter lido o que estava la.
 *
 * ESTE ARQUIVO NAO IMPORTA ZOD: a tela do cliente e o formulario do produto o
 * importam direto. O schema esta em `esquemas/ficha-do-pedido.ts` e usa as
 * mesmas funcoes daqui, para a tela e o servidor recusarem pelas mesmas razoes.
 */

import {
  BLOCOS_ANAMNESE,
  TETO_TEXTO_CURTO,
  camposDaPergunta,
} from './anamnese.js';
import type { FichaAnamnese, SituacaoAnamnese } from './anamnese-tipos.js';
import type { SituacaoPedido } from './situacao-pedido.js';

/** Os seis tipos prometidos no questionario (item 3.3). */
export const TIPOS_PERGUNTA_DO_SERVICO = [
  'texto',
  'textoLongo',
  'unica',
  'multipla',
  'data',
  'simNao',
] as const;
export type TipoPerguntaDoServico = (typeof TIPOS_PERGUNTA_DO_SERVICO)[number];

export const ROTULO_DO_TIPO_DE_PERGUNTA: Readonly<
  Record<TipoPerguntaDoServico, string>
> = {
  texto: 'Texto curto',
  textoLongo: 'Texto longo',
  unica: 'Uma opção entre várias',
  multipla: 'Várias opções',
  data: 'Data',
  simNao: 'Sim e não',
};

/*
 * OS TETOS EXISTEM PELO SNAPSHOT. As perguntas viajam congeladas em cada
 * pedido e em cada item do documento de checkout, e o pior carrinho
 * (`compra-maxima.integration-spec.ts`) precisa continuar cabendo num commit.
 * Vinte perguntas por servico e mais do que qualquer ficha do escritorio tem.
 */
export const TETO_PERGUNTAS_DO_SERVICO = 20;
export const TETO_TEXTO_DA_PERGUNTA = 200;
export const TETO_OPCOES_DA_PERGUNTA = 10;
export const TETO_TEXTO_DA_OPCAO = 80;
/*
 * Metade do texto longo da parte fixa: vinte respostas longas mais a parte fixa
 * inteira precisam caber no corpo de uma requisicao (100 kB do Express).
 */
export const TETO_RESPOSTA_LONGA_DO_SERVICO = 2000;
/** O id e gerado pela tela e so precisa ser unico dentro do produto. */
export const FORMATO_ID_DA_PERGUNTA = /^[a-z0-9][a-z0-9-]{0,39}$/;

export type PerguntaDoServico = {
  /** Estavel: e a chave da resposta. Renomear a pergunta nao o muda. */
  readonly id: string;
  readonly texto: string;
  readonly tipo: TipoPerguntaDoServico;
  /** So `unica` e `multipla` tem opcoes; nas outras e vazia. */
  readonly opcoes: readonly string[];
  readonly obrigatoria: boolean;
};

/** `unica` e `multipla` guardam o TEXTO da opcao: o snapshot o congela. */
export type RespostasDoServico = Readonly<
  Record<string, string | readonly string[]>
>;

/** O corpo que o cliente envia e o que fica gravado. */
export type CorpoFichaDoPedido = {
  readonly fixa: FichaAnamnese;
  readonly servico: RespostasDoServico;
};

export function tipoTemOpcoes(tipo: TipoPerguntaDoServico): boolean {
  return tipo === 'unica' || tipo === 'multipla';
}

/**
 * O que ha de errado nas opcoes de uma pergunta, ou `null`. As de marcar
 * precisam de duas a dez opcoes distintas; as outras ignoram as opcoes. O
 * schema do servidor e o formulario do administrador leem daqui.
 */
export function problemaDasOpcoes(
  tipo: TipoPerguntaDoServico,
  opcoes: readonly string[],
): string | null {
  if (!tipoTemOpcoes(tipo)) return null;
  if (opcoes.length < 2) return 'Liste pelo menos duas opções.';
  if (opcoes.length > TETO_OPCOES_DA_PERGUNTA) {
    return `São no máximo ${String(TETO_OPCOES_DA_PERGUNTA)} opções por pergunta.`;
  }
  if (opcoes.some((opcao) => opcao.length > TETO_TEXTO_DA_OPCAO)) {
    return `Cada opção pode ter no máximo ${String(TETO_TEXTO_DA_OPCAO)} caracteres.`;
  }
  return new Set(opcoes).size === opcoes.length ? null : 'Há opção repetida.';
}

/**
 * As perguntas do servico congeladas no pedido. Pedido anterior ao campo (e
 * produto ainda nao editado) NAO o tem, e nao e reescrito: para ele, a ficha e
 * so a parte fixa. Leia sempre por aqui, nunca o campo cru.
 */
export function perguntasDoServicoDe(origem: {
  readonly perguntasDoServico?: readonly PerguntaDoServico[] | undefined;
}): readonly PerguntaDoServico[] {
  return origem.perguntasDoServico ?? [];
}

/* ------------------------------------------------------------------------ */
/* A janela de edicao                                                        */
/* ------------------------------------------------------------------------ */

export type MotivoFichaFechada =
  'pedido-encerrado' | 'pedido-com-advogado' | 'contestacao-aberta';

export const MOTIVO_DA_FICHA_FECHADA: Readonly<
  Record<MotivoFichaFechada, string>
> = {
  'pedido-encerrado': 'Este pedido foi cancelado ou estornado.',
  'pedido-com-advogado':
    'Este pedido já foi encaminhado ao advogado. A ficha fica disponível só para consulta.',
  'contestacao-aberta':
    'Este pedido está pausado por uma contestação do pagamento.',
};

/**
 * O que a regra precisa saber do pedido. `fichaFechada` e "ja foi atribuido a
 * um advogado alguma vez" — quem calcula a partir do documento e a API
 * (`fichaFechadaNoPedido`), porque so ela conhece os campos gravados.
 */
export type PedidoParaFicha = {
  readonly situacao: SituacaoPedido;
  readonly fichaFechada: boolean;
  readonly contestacaoAberta: boolean;
};

/**
 * `null`: a ficha aceita escrita. Na ordem do motivo mais duradouro para o
 * mais passageiro — o cancelamento nao se desfaz, a atribuicao nao reabre a
 * janela, a contestacao termina.
 */
export function motivoDaFichaFechada(
  pedido: PedidoParaFicha,
): MotivoFichaFechada | null {
  if (pedido.situacao !== 'ativo') return 'pedido-encerrado';
  if (pedido.fichaFechada) return 'pedido-com-advogado';
  if (pedido.contestacaoAberta) return 'contestacao-aberta';
  return null;
}

/* ------------------------------------------------------------------------ */
/* As respostas do servico                                                   */
/* ------------------------------------------------------------------------ */

const DATA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** AAAA-MM-DD de um dia que existe. */
export function dataValida(valor: string): boolean {
  const partes = DATA.exec(valor);
  if (partes === null) return false;
  const [ano, mes, dia] = partes.slice(1).map(Number);
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  return (
    data.getUTCFullYear() === ano &&
    data.getUTCMonth() === mes - 1 &&
    data.getUTCDate() === dia
  );
}

/** Vazio e "nao respondeu": ausente, texto em branco ou nenhuma opcao. */
export function respostaVazia(valor: unknown): boolean {
  if (valor === undefined || valor === null) return true;
  if (typeof valor === 'string') return valor.trim() === '';
  return Array.isArray(valor) && valor.length === 0;
}

function erroDoTexto(valor: unknown, teto: number): string | null {
  if (typeof valor !== 'string') return 'Resposta inválida.';
  return valor.trim().length > teto ? 'Resposta muito longa.' : null;
}

function erroDaUnica(
  pergunta: PerguntaDoServico,
  valor: unknown,
): string | null {
  if (typeof valor !== 'string') return 'Resposta inválida.';
  return pergunta.opcoes.includes(valor) ? null : 'Escolha uma das opções.';
}

function erroDaMultipla(
  pergunta: PerguntaDoServico,
  valor: unknown,
): string | null {
  if (!Array.isArray(valor)) return 'Resposta inválida.';
  if (!valor.every((item) => pergunta.opcoes.includes(item as string))) {
    return 'Escolha uma das opções.';
  }
  return new Set(valor).size === valor.length ? null : 'Opção repetida.';
}

const CONFERENCIAS: Readonly<
  Record<
    TipoPerguntaDoServico,
    (pergunta: PerguntaDoServico, valor: unknown) => string | null
  >
> = {
  texto: (_pergunta, valor) => erroDoTexto(valor, TETO_TEXTO_CURTO),
  textoLongo: (_pergunta, valor) =>
    erroDoTexto(valor, TETO_RESPOSTA_LONGA_DO_SERVICO),
  unica: erroDaUnica,
  multipla: erroDaMultipla,
  data: (_pergunta, valor) =>
    typeof valor === 'string' && dataValida(valor)
      ? null
      : 'Informe uma data válida.',
  simNao: (_pergunta, valor) =>
    valor === 'sim' || valor === 'nao' ? null : 'Responda sim ou não.',
};

/**
 * O erro da resposta a UMA pergunta do servico, ou `null`. A tela usa para
 * mostrar o erro embaixo do campo, e o schema do servidor para recusar: a mesma
 * funcao, pelas mesmas razoes.
 */
export function erroDaResposta(
  pergunta: PerguntaDoServico,
  valor: unknown,
): string | null {
  if (respostaVazia(valor)) {
    return pergunta.obrigatoria ? 'Responda esta pergunta.' : null;
  }
  return CONFERENCIAS[pergunta.tipo](pergunta, valor);
}

/**
 * So as respostas das perguntas DESTE pedido, aparadas e sem as vazias. Chave
 * que nao e pergunta e descartada: o corpo e alcancavel com curl.
 */
export function limparRespostasDoServico(
  perguntas: readonly PerguntaDoServico[],
  respostas: Readonly<Record<string, unknown>>,
): Record<string, string | string[]> {
  const limpas: Record<string, string | string[]> = {};
  for (const pergunta of perguntas) {
    const valor = respostas[pergunta.id];
    if (respostaVazia(valor)) continue;
    limpas[pergunta.id] = Array.isArray(valor)
      ? [...(valor as string[])]
      : String(valor).trim();
  }
  return limpas;
}

/* ------------------------------------------------------------------------ */
/* A leitura: o que o advogado, o administrador e o cliente veem             */
/* ------------------------------------------------------------------------ */

export type CampoDaFicha = { readonly rotulo: string; readonly valor: string };

export type SecaoDaFicha = {
  readonly titulo: string;
  readonly campos: readonly CampoDaFicha[];
};

const NAO_INFORMADO = 'Não informado';

function valorLegivel(
  pergunta: PerguntaDoServico,
  resposta: string | readonly string[] | undefined,
): string {
  if (resposta === undefined) return NAO_INFORMADO;
  if (Array.isArray(resposta)) return resposta.join('; ') || NAO_INFORMADO;
  const texto = resposta as string;
  if (pergunta.tipo === 'simNao') return texto === 'sim' ? 'Sim' : 'Não';
  if (pergunta.tipo === 'data' && dataValida(texto)) {
    return texto.split('-').reverse().join('/');
  }
  return texto || NAO_INFORMADO;
}

/** As perguntas do servico em pares rotulo/valor, na ordem do snapshot. */
export function camposDoServico(
  perguntas: readonly PerguntaDoServico[],
  respostas: RespostasDoServico,
): CampoDaFicha[] {
  return perguntas.map((pergunta) => ({
    rotulo: pergunta.texto,
    valor: valorLegivel(pergunta, respostas[pergunta.id]),
  }));
}

/** A parte fixa, um bloco por secao: dez titulos que o advogado ja conhece. */
export function secoesDaFichaFixa(ficha: FichaAnamnese): SecaoDaFicha[] {
  return BLOCOS_ANAMNESE.map((bloco) => ({
    titulo: bloco.titulo,
    campos: bloco.perguntas.flatMap((pergunta) =>
      camposDaPergunta(pergunta, ficha),
    ),
  }));
}

export const TITULO_DAS_PERGUNTAS_DO_SERVICO = 'Perguntas deste serviço';

/**
 * As secoes que a tela le. `origem` diz de onde vieram:
 * - `pedido`: a ficha deste pedido;
 * - `anterior`: o pedido nao tem ficha propria, e o que existe e a ficha
 *   inicial por cliente (`clientes/{uid}/anamnese`, anterior a 04/12/2026);
 * - `nenhuma`: nada foi preenchido.
 */
export type FichaDoPedidoLeitura = {
  readonly origem: 'pedido' | 'anterior' | 'nenhuma';
  readonly secoes: readonly SecaoDaFicha[];
  /** ISO 8601 da ultima gravacao, quando ha. */
  readonly atualizadaEm: string | null;
};

/** O que o cliente recebe para abrir a ficha de um pedido seu. */
export type FichaDoPedidoParaCliente = {
  readonly pedidoId: string;
  readonly produto: string;
  /** `null`: aberta, aceita gravacao. */
  readonly motivo: MotivoFichaFechada | null;
  readonly perguntasDoServico: readonly PerguntaDoServico[];
  /** O que ja foi gravado neste pedido, ou `null` se ainda nao foi. */
  readonly respostas: CorpoFichaDoPedido | null;
  /**
   * A parte fixa da ficha mais recente do cliente (outro pedido, ou a ficha
   * inicial por cliente), para pre-preencher. `null` sem nenhuma.
   */
  readonly sugestao: FichaAnamnese | null;
  readonly preenchimento: SituacaoAnamnese['preenchimento'];
  readonly leitura: FichaDoPedidoLeitura;
};

/** O que o cartao do pedido precisa para escolher o botao. */
export type FichaNoCartao = {
  readonly preenchida: boolean;
  readonly editavel: boolean;
};
