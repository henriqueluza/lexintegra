import { Timestamp, type FieldValue } from 'firebase-admin/firestore';
import {
  fimDaJanela,
  motivoDaFichaFechada,
  saldoDeReunioes,
  type CartaoPedido,
  type DemandaResumo,
  type EntregavelResumo,
  type FichaNoCartao,
  type PedidoParaDistribuir,
  type Perfil,
  type ReuniaoResumo,
  type SituacaoPedido,
  type SnapshotProduto,
} from 'shared';

/**
 * Forma do documento de pedido e as projecoes que cada perfil recebe.
 *
 * Separado do servico pela mesma razao de `entregaveis/entregavel.ts`: tres
 * servicos precisam da forma do documento — criacao, consulta e distribuicao — e
 * se um deles importasse o outro so para saber o formato, haveria ciclo, que o
 * `dependency-cruiser` recusa com severidade `error`.
 */
export const COLECAO_PEDIDOS = 'pedidos';

export const SUBCOLECAO_OBSERVACOES = 'observacoes';
export const SUBCOLECAO_ANEXOS = 'anexos';

export interface DocumentoPedido {
  clienteId: string;
  pagamentoId: string;
  /**
   * SO PARA AUDITORIA. Nenhum caminho de leitura resolve este id para mostrar
   * dado ao cliente — o que a tela mostra vem de `snapshot`. O nome carrega o
   * aviso justamente porque `produtoId` convidaria ao contrario, e a regra
   * inviolavel 5 e sobre isso.
   */
  produtoOrigemId: string;
  snapshot: SnapshotProduto;
  criadoEm: Timestamp | FieldValue;

  /**
   * A distribuicao (itens 2.5.5 a 2.5.7, 2.6.1). `null` ate o administrador
   * atribuir.
   *
   * MORA NO PEDIDO E NAO NO ADVOGADO, e a tabela 5.1 da arquitetura, que lista
   * "atribuicoes" na colecao `advogados`, e um resumo escrito antes de existir a
   * consulta. A consulta que existe de verdade e "quais pedidos sao meus",
   * respondida pelo advogado autenticado a cada abertura de tela. Guardada do
   * lado do advogado, ela seria um array que cresce sem limite dentro de um
   * documento e que precisa ser lido inteiro para filtrar; aqui, e uma igualdade
   * indexada.
   */
  advogadoId: string | null;

  /**
   * Redundante com `advogadoId !== null`, e existe assim mesmo.
   *
   * A caixa de entrada do administrador consulta "o que ainda nao foi
   * distribuido". Igualdade contra `null` no Firestore mistura o campo ausente
   * com o campo nulo, e os pedidos criados antes deste campo existir cairiam do
   * lado errado do filtro sem erro nenhum. Um booleano escrito sempre indexa
   * limpo e nao tem esse estado do meio.
   */
  distribuido: boolean;

  atribuidoEm?: Timestamp | FieldValue;
  atribuidoPor?: string;

  /**
   * Bloco B do lote de novembro (ficha por pedido). Gravado UMA VEZ, na
   * transacao de `DistribuicaoService.atribuir`: e o fim da janela em que o
   * cliente corrige a ficha. `remover` NAO o apaga — devolver o pedido a fila
   * nao reabre a janela, porque o advogado ja pode ter lido a ficha.
   */
  fichaFechadaEm?: Timestamp | FieldValue;
  /** Escrito junto da ficha (`FichasService.gravar`), so para o cartao. */
  fichaPreenchidaEm?: Timestamp | FieldValue;

  /**
   * Etapa 8 (ADR-12). SEMPRE ESCRITO na criacao — `ativo` — pela armadilha de
   * sempre: consulta por igualdade ignora documento sem o campo. A leitura trata
   * o ausente como `ativo`, que e o que todo pedido anterior a este campo e.
   */
  situacao?: SituacaoPedido;
  canceladoEm?: Timestamp | FieldValue;
  canceladoPor?: string;
  estornadoEm?: Timestamp | FieldValue;
  estornadoPor?: string;

  /**
   * B2 (decisoes.md, 5.4). A contestacao (chargeback) aberta sobre a cobranca
   * deste pedido: enquanto existir, o pedido esta PAUSADO e nada nele muda (ver
   * `pausa.ts`). `null` ou ausente: sem contestacao aberta — ausente e todo
   * pedido anterior a este campo, e nenhuma consulta filtra por ele.
   *
   * MARCADOR, E NAO SITUACAO: a contestacao provavel e a de um pedido ja
   * cancelado, e uma situacao `pausado` apagaria o que ele era.
   */
  contestacao?: {
    cobrancaId: string;
    abertaEm: Timestamp | FieldValue;
  } | null;

  /**
   * O AVISO ATIVO DO ADVOGADO (Bloco C, resposta 4.5 de 04/12/2026): quantas
   * mensagens do CLIENTE o advogado atribuido ainda nao viu. Soma na mesma
   * transacao que cria a mensagem, zera quando o advogado atribuido abre as
   * observacoes, e e recontado na distribuicao para outro advogado
   * (`ObservacoesService`, `DistribuicaoService.atribuir`).
   *
   * `temObservacaoNaoVista` E REDUNDANTE COM O NUMERO, e existe assim mesmo,
   * pela razao de `distribuido`: o painel consulta "meus pedidos com mensagem
   * nova" por duas igualdades, que o Firestore atende sem indice composto. Uma
   * desigualdade sobre o numero exigiria um. Os dois sao escritos sempre juntos.
   *
   * AUSENTE E ZERO, e nada foi migrado: mensagem anterior a este campo nao
   * acende o aviso. Fica fora do snapshot (regra inviolavel 5).
   */
  observacoesNaoVistas?: number;
  temObservacaoNaoVista?: boolean;

  /**
   * Quando TODOS os entregaveis do pedido chegaram a `entregue` — o gatilho da
   * retencao de 30 dias (arquitetura 7.3 e secao 13, decidido na reuniao).
   *
   * `null` enquanto o pedido nao fechou. E escrito pelo fluxo de confirmacao, nao
   * calculado pelo job: varrer todos os pedidos abertos a cada passagem para
   * descobrir quais fecharam seria trabalho proporcional ao total, e nao ao que
   * mudou.
   */
  /**
   * Etapa 10. Quantas reunioes este pedido ja EMITIU — nao quantas estao ativas.
   *
   * DUAS RAZOES, e cada uma sozinha ja justifica o campo:
   *
   * 1. E a fonte do id sequencial (`idDaReuniao`). Contar os documentos
   *    existentes daria o mesmo numero depois de um cancelamento, e duas
   *    reunioes diferentes acabariam com o mesmo id — a segunda sobrescrevendo a
   *    primeira.
   *
   * 2. E O QUE SERIALIZA as operacoes de reuniao do mesmo pedido. A transacao do
   *    Firestore so entra em conflito nos documentos que TOCA: duas requisicoes
   *    do mesmo pedido para slots DIFERENTES tocariam documentos diferentes, nao
   *    conflitariam, e passariam as duas — furando o saldo e o intervalo. O campo
   *    `reserva` do slot nao cobre esse caso, porque os slots sao outros.
   *    Escrever aqui e o que poe as duas em serie.
   *
   * FICA FORA DO SNAPSHOT, que e imutavel (regra inviolavel 5). Ausente e zero:
   * todo pedido anterior a esta etapa.
   */
  reunioesEmitidas?: number;

  /**
   * Etapa 10. Incrementado por REMARCACAO e CANCELAMENTO, e so por eles.
   *
   * Existe pela mesma razao 2 de `reunioesEmitidas` — serializar as operacoes de
   * reuniao do mesmo pedido —, e e um campo SEPARADO porque `reunioesEmitidas` e
   * a fonte do id sequencial: incrementa-lo numa remarcacao faria o proximo
   * agendamento pular um numero, e o `rNNN` deixaria de dizer quantas reunioes o
   * pedido emitiu.
   *
   * O CONFLITO DO FIRESTORE E POR DOCUMENTO, e nao por campo, entao escrever
   * qualquer um dos dois serializa contra o outro: agendar e remarcar tocam o
   * mesmo `pedidos/{id}` e uma das duas transacoes reexecuta.
   */
  reunioesVersao?: number;

  retencaoEm?: Timestamp | FieldValue | null;
  /**
   * Redundante com `retencaoEm != null`, e existe pela mesma razao de
   * `distribuido`: no Firestore, desigualdade contra `null` exclui o documento em
   * que o campo esta AUSENTE, e todo pedido anterior a este campo cairia fora da
   * varredura do job sem erro nenhum. O sintoma seria arquivo retido para sempre.
   */
  retencaoPendente?: boolean;
  avisoDeExclusaoEnviado?: boolean;
  avisadoEm?: Timestamp | FieldValue;
  arquivosExcluidosEm?: Timestamp | FieldValue;
}

/**
 * O pedido esta pausado por contestacao? Vive AQUI, e nao em `pausa.ts`, porque
 * `pausa.ts` importa este arquivo e as projecoes daqui precisam da resposta —
 * importar de volta seria ciclo. `pausa.ts` reexporta.
 */
export function contestacaoAberta(
  pedido: Pick<DocumentoPedido, 'contestacao'>,
): boolean {
  return pedido.contestacao !== undefined && pedido.contestacao !== null;
}

/** ISO 8601, ou `null` enquanto o carimbo do servidor nao materializou. */
export function paraIso(valor: unknown): string | null {
  return valor instanceof Timestamp ? valor.toDate().toISOString() : null;
}

/**
 * O cartao do cliente. NAO carrega `advogadoId` — nao porque a tela nao mostra,
 * mas porque o tipo nao tem onde guardar. Ver a nota em `shared/esquemas/pedido`.
 */
export function paraCartao(
  id: string,
  pedido: DocumentoPedido,
  entregaveis: readonly EntregavelResumo[],
  reunioes: readonly ReuniaoResumo[] = [],
  agendamentoDisponivel = false,
): CartaoPedido {
  return {
    /*
     * O PADRAO E `false`, e nao `true`. Quem chama sem informar e teste ou
     * caminho que nao tem a configuracao a mao, e o pior que acontece com o
     * padrao fechado e a tela dizer "indisponivel" onde havia agendamento. Com
     * o padrao aberto, o erro seria oferecer o botao onde nao ha agendamento —
     * que e exatamente o defeito que este campo existe para corrigir.
     */
    agendamentoDisponivel,
    id,
    snapshot: pedido.snapshot,
    entregaveis,
    distribuido: pedido.distribuido,
    situacao: situacaoDe(pedido),
    contestacaoAberta: contestacaoAberta(pedido),
    criadoEm: paraIso(pedido.criadoEm),
    reunioes,
    /*
     * CALCULADO AQUI, com a mesma funcao que a tela usa para decidir se habilita
     * o botao. Mandar so a lista e deixar a tela somar seria a mesma aritmetica
     * em dois lugares — e o lugar que errasse seria o que o cliente ve.
     */
    saldoDeReunioes: saldoDeReunioes(
      pedido.snapshot.quantidadeReunioes,
      reunioes,
    ),
    reunioesValidasAte: validadeDasReunioes(pedido),
    ficha: fichaNoCartao(pedido),
  };
}

/**
 * O pedido ja esteve na mao de um advogado? Alem do marcador novo, conta
 * qualquer rastro de distribuicao: o pedido atribuido ANTES do marcador existir
 * nao o tem, e `atribuidoEm` e gravado tanto por `atribuir` quanto por
 * `remover`. Na duvida, fechada — e a leitura conservadora da resposta 3.4.
 */
export function fichaFechadaNoPedido(
  pedido: Pick<
    DocumentoPedido,
    'fichaFechadaEm' | 'atribuidoEm' | 'advogadoId' | 'distribuido'
  >,
): boolean {
  return (
    pedido.fichaFechadaEm !== undefined ||
    pedido.atribuidoEm !== undefined ||
    pedido.advogadoId !== null ||
    pedido.distribuido
  );
}

export function fichaNoCartao(pedido: DocumentoPedido): FichaNoCartao {
  return {
    preenchida: pedido.fichaPreenchidaEm !== undefined,
    editavel:
      motivoDaFichaFechada({
        situacao: situacaoDe(pedido),
        fichaFechada: fichaFechadaNoPedido(pedido),
        contestacaoAberta: contestacaoAberta(pedido),
      }) === null,
  };
}

/**
 * Ate quando uma reuniao deste pedido pode COMECAR (ADR-21, decisao 3).
 *
 * CALCULADO NA LEITURA, sem job no Cloud Scheduler — a mesma escolha da semana de
 * disponibilidade (arquitetura, secao 8). O job de "expiracao da janela de 12
 * meses" que a secao 8 listava deixou de existir por causa desta linha: ele nao
 * teria nada a fazer que isto nao faca, e seria mais uma peca movel que falha em
 * silencio.
 *
 * `null` so enquanto o carimbo do servidor nao materializou, o que e um estado de
 * leitura logo depois da escrita — dentro da transacao o pedido ja foi gravado.
 */
function validadeDasReunioes(pedido: DocumentoPedido): string | null {
  if (!(pedido.criadoEm instanceof Timestamp)) return null;

  return new Date(
    fimDaJanela(
      pedido.criadoEm.toMillis(),
      pedido.snapshot.prazoValidadeReunioesDias,
    ),
  ).toISOString();
}

/** O pedido anterior a Etapa 10 nao tem o campo, e nunca emitiu reuniao. */
export function reunioesEmitidasDe(
  pedido: Pick<DocumentoPedido, 'reunioesEmitidas'>,
): number {
  return pedido.reunioesEmitidas ?? 0;
}

/** O pedido anterior a Etapa 8 nao tem o campo, e e ativo. */
export function situacaoDe(
  pedido: Pick<DocumentoPedido, 'situacao'>,
): SituacaoPedido {
  return pedido.situacao ?? 'ativo';
}

/** A demanda do advogado. Carrega o cliente porque o item 2.6.2 pede. */
export function paraDemanda(
  id: string,
  pedido: DocumentoPedido,
  entregaveis: readonly EntregavelResumo[],
  cliente: { uid: string; nome: string },
): DemandaResumo {
  return {
    id,
    snapshot: pedido.snapshot,
    entregaveis,
    cliente,
    criadoEm: paraIso(pedido.criadoEm),
    contestacaoAberta: contestacaoAberta(pedido),
  };
}

/**
 * A linha da caixa de entrada. Leva o NOME do produto e nao o snapshot inteiro:
 * a tela de distribuicao e uma tabela, e mandar dez campos congelados por linha
 * seria transferir o catalogo para escolher um advogado.
 */
export function paraDistribuir(
  id: string,
  pedido: DocumentoPedido,
  cliente: { uid: string; nome: string },
): PedidoParaDistribuir {
  return {
    id,
    produto: pedido.snapshot.nome,
    cliente,
    advogadoId: pedido.advogadoId,
    distribuido: pedido.distribuido,
    situacao: situacaoDe(pedido),
    criadoEm: paraIso(pedido.criadoEm),
  };
}

/**
 * Quem pode ver e escrever no pedido, num lugar so.
 *
 * As observacoes e os anexos do cartao sao alcancaveis por DOIS perfis — o
 * cliente dono e o advogado atribuido — e o administrador precisa ler os dois
 * para atender ao item 2.5.7. Escrever essa regra dentro de cada servico daria
 * tres copias que divergem na primeira mudanca, e a que divergisse abriria
 * acesso em vez de fechar.
 *
 * `advogadoId === null` recusa TODO advogado, e nao "o primeiro que chegar": um
 * pedido ainda na caixa de entrada nao e de ninguem. O `??` nao aparece aqui
 * porque quem le o documento ja normaliza o campo ausente; ver a nota em
 * `EntregaveisService.ler`.
 */
export function podeAcessarPedido(
  pedido: Pick<DocumentoPedido, 'clienteId' | 'advogadoId'>,
  quem: { readonly uid: string; readonly perfil: Perfil },
): boolean {
  if (quem.perfil === 'admin') return true;
  if (quem.perfil === 'cliente') return pedido.clienteId === quem.uid;
  return pedido.advogadoId !== null && pedido.advogadoId === quem.uid;
}
