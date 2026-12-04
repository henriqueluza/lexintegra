import { z } from 'zod';
import { PARCELAS_MAXIMAS_NO_CARTAO } from '../formas-de-pagamento.js';
import {
  descricaoDetalhadaDe,
  MINIMO_DESCRICAO_DETALHADA,
  TETO_DESCRICAO_DETALHADA,
  tipoCobrancaDe,
  TIPOS_COBRANCA,
  type TipoCobranca,
} from '../tipo-cobranca.js';
import {
  perguntasDoServicoDe,
  type PerguntaDoServico,
} from '../ficha-do-pedido.js';
import { esquemaPerguntasDoServico } from './ficha-do-pedido.js';

/**
 * Contrato do produto do catalogo (itens 2.5.1 a 2.5.4), compartilhado entre a
 * API e o formulario do administrador.
 *
 * Um schema so, nos dois lados, pela mesma razao de `advogado.ts`: a validacao
 * que a interface faz e a que o servidor faz precisam ser o MESMO objeto, senao
 * divergem — e quem afrouxa e sempre o servidor, porque o formulario e o que
 * alguem testa a mao.
 *
 * UNIDADE NO NOME DO CAMPO, e nao so no comentario. `precoCentavos` em vez de
 * `preco`, `prazoValidadeReunioesDias` em vez de `prazoValidadeReunioes`: o erro
 * de trocar reais por centavos nao produz falha nenhuma, produz um pedido cobrado
 * cem vezes menos, e o snapshot do pedido (5.3) o carrega congelado para sempre.
 */

/*
 * Cem milhoes de centavos, ou um milhao de reais. Nao e limite de negocio — e
 * teto de sanidade: um produto juridico de valor maior que isso e erro de digitacao
 * com muito mais probabilidade do que venda real, e o snapshot torna o engano
 * permanente no pedido.
 */
const TETO_PRECO_CENTAVOS = 100_000_000;

/*
 * Dez anos. A janela de validade real e de 12 meses (item 2.7.2); o teto so
 * impede que um zero a mais transforme "365" em prazo que nunca vence.
 */
const TETO_PRAZO_DIAS = 3650;

/*
 * Sessenta entregaveis por produto. Era vinte ate o catalogo inicial do
 * escritorio (outubro de 2026), cujo Plano Prime de 12 meses tem 59: um por
 * contrato, parecer, termo, relatorio e analise do ano.
 *
 * O teto nao e limite de transacao. A confirmacao do pagamento cria todos os
 * pedidos do carrinho, com seus entregaveis e trilhas, num commit so, e o
 * Firestore deixou de limitar o numero de escritas por commit em 29/03/2023 —
 * o que sobra e o tamanho da requisicao, 10 MiB. O pior carrinho
 * (`TETO_ITENS_CARRINHO` produtos com este teto e textos no tamanho maximo)
 * fica abaixo de 1 MiB, e `compra-maxima.integration-spec.ts` o confirma contra
 * o emulador.
 */
export const TETO_ENTREGAVEIS_POR_PRODUTO = 60;

export const esquemaProduto = z.object({
  nome: z
    .string()
    .trim()
    .min(3, 'Informe o nome do produto.')
    .max(120, 'O nome pode ter no maximo 120 caracteres.'),

  /*
   * `trim` antes do `min`, como em `advogado.ts`: espaco em branco tem
   * comprimento e passaria por um minimo aplicado ao valor cru.
   */
  descricao: z
    .string()
    .trim()
    .min(10, 'Descreva o produto em pelo menos 10 caracteres.')
    .max(2000, 'A descricao pode ter no maximo 2000 caracteres.'),

  precoCentavos: z
    .int('Informe o preco em centavos, sem virgula.')
    .positive('O preco precisa ser maior que zero.')
    .max(TETO_PRECO_CENTAVOS, 'Preco acima do teto permitido.'),

  /*
   * Os nomes dos itens que compoem o produto. Cada um vira um documento em
   * `pedidos/{id}/entregaveis` no momento do checkout, com sua propria maquina de
   * estados — por isso a lista nao pode ser vazia: um produto sem entregavel
   * geraria um pedido que nao tem o que entregar.
   */
  entregaveis: z
    .array(
      z
        .string()
        .trim()
        .min(3, 'Cada entregavel precisa de um nome.')
        .max(160, 'Nome de entregavel muito longo.'),
    )
    .min(1, 'Liste ao menos um entregavel.')
    .max(
      TETO_ENTREGAVEIS_POR_PRODUTO,
      `Sao no maximo ${String(TETO_ENTREGAVEIS_POR_PRODUTO)} entregaveis por produto.`,
    ),

  /** Texto de apoio exibido ao cliente. Pode ser vazio. */
  textosOrientativos: z
    .array(
      z
        .string()
        .trim()
        .min(1, 'Texto orientativo vazio.')
        .max(2000, 'Texto orientativo muito longo.'),
    )
    .max(10, 'Sao no maximo 10 textos orientativos.'),

  quantidadeReunioes: z
    .int('Informe um numero inteiro de reunioes.')
    .min(0, 'A quantidade de reunioes nao pode ser negativa.')
    .max(50, 'Quantidade de reunioes acima do teto permitido.'),

  prazoValidadeReunioesDias: z
    .int('Informe o prazo em dias inteiros.')
    .positive('O prazo precisa ser de pelo menos um dia.')
    .max(TETO_PRAZO_DIAS, 'Prazo acima do teto permitido.'),

  intervaloMinimoReunioesDias: z
    .int('Informe o intervalo em dias inteiros.')
    .min(0, 'O intervalo nao pode ser negativo.')
    .max(365, 'Intervalo acima do teto permitido.'),

  /*
   * O UNICO parametro configuravel da maquina de estados (ADR-11 e regra
   * inviolavel 14). Zero e valido e significa "sem direito a revisao": o cliente
   * so pode confirmar. O servidor valida o saldo em toda transicao, mesmo com a
   * interface ja escondendo o botao.
   */
  numeroRevisoesPermitidas: z
    .int('Informe um numero inteiro de revisoes.')
    .min(0, 'O numero de revisoes nao pode ser negativo.')
    .max(20, 'Numero de revisoes acima do teto permitido.'),

  /*
   * Em quantas vezes o site anuncia o produto no cartao (01/11/2026). O teto e
   * o do painel do AbacatePay (`formas-de-pagamento.ts`): anunciar mais do que a
   * conta aceita seria propaganda enganosa. Um (o padrao) e "so a vista".
   *
   * O numero tambem vai ao gateway como teto (`card.maxInstallments`), desde
   * o lote de novembro de 2026: ver `tipo-cobranca.ts` e o ADR-19.
   *
   * O PADRAO EXISTE PELOS DOCUMENTOS ANTIGOS. Produto gravado antes deste campo,
   * e snapshot de checkout aberto antes dele, chegam sem `parcelas`; com o
   * padrao, a revalidacao em `PedidosService.preparar` continua aceitando os
   * dois.
   */
  parcelas: z
    .int('Informe um numero inteiro de parcelas.')
    .min(1, 'Use 1 para pagamento so a vista.')
    .max(
      PARCELAS_MAXIMAS_NO_CARTAO,
      `O cartao parcela em ate ${String(PARCELAS_MAXIMAS_NO_CARTAO)} vezes.`,
    )
    .default(1),

  /*
   * OPCIONAL AQUI, OBRIGATORIO EM `esquemaNovoProduto`. Este schema e o que
   * `PedidosService.preparar` usa para reidratar o snapshot guardado no
   * checkout, e um checkout aberto antes do campo existir chega sem ele: se o
   * tipo fosse exigido aqui, um pagamento confirmado depois do deploy viraria
   * erro em vez de pedido. Ausente e "legado" (`tipo-cobranca.ts`).
   */
  tipoCobranca: z.enum(TIPOS_COBRANCA).optional(),

  /* Mesma razao: vazia nos snapshots antigos, exigida no cadastro. */
  descricaoDetalhada: z
    .string()
    .trim()
    .max(
      TETO_DESCRICAO_DETALHADA,
      `A descricao detalhada pode ter no maximo ${String(TETO_DESCRICAO_DETALHADA)} caracteres.`,
    )
    .default(''),

  /*
   * As perguntas da ficha que sao DESTE servico (Bloco B, item 3.1 das
   * respostas de 04/12/2026). A parte fixa da ficha nao esta aqui: ela e
   * codigo (`anamnese-blocos*.ts`) e o administrador nao a apaga.
   *
   * OPCIONAL, e nao `default([])`: ausente e o produto e o snapshot anteriores
   * ao campo, e quem le usa `perguntasDoServicoDe`. `congelarProduto` sempre a
   * escreve, entao todo snapshot novo e todo produto salvo a tem.
   */
  perguntasDoServico: esquemaPerguntasDoServico.optional(),
});

/**
 * O que o administrador envia para criar e para editar: o schema do produto com
 * os dois campos do lote de novembro de 2026 EXIGIDOS, e a regra que cruza o
 * tipo com as parcelas. `ativo` esta fora dos dois.
 *
 * Produto nasce ativo, e a ativacao e recurso proprio na API
 * (`POST`/`DELETE .../ativacao`), pela mesma razao que `status` esta fora de
 * `esquemaNovoAdvogado`: se `ativo` fosse campo do corpo, um `PUT` de edicao de
 * preco reativaria em silencio um produto que o administrador tinha tirado do ar.
 *
 * SAO DOIS SCHEMAS DESDE NOVEMBRO, e nao um. `esquemaProduto` continua tolerante
 * porque le o que ja foi gravado; este e estrito porque e a porta de entrada. Um
 * produto antigo sem tipo continua legivel e vendavel, mas editar qualquer campo
 * dele obriga a classifica-lo.
 */
export const esquemaNovoProduto = esquemaProduto
  .extend({
    tipoCobranca: z.enum(
      TIPOS_COBRANCA,
      'Escolha se o produto e assinatura ou servico avulso.',
    ),

    /*
     * `trim` antes do `min`: texto so com espacos tem comprimento e passaria
     * por um minimo aplicado ao valor cru.
     */
    descricaoDetalhada: z
      .string()
      .trim()
      .min(
        MINIMO_DESCRICAO_DETALHADA,
        `Detalhe o produto em pelo menos ${String(MINIMO_DESCRICAO_DETALHADA)} caracteres.`,
      )
      .max(
        TETO_DESCRICAO_DETALHADA,
        `A descricao detalhada pode ter no maximo ${String(TETO_DESCRICAO_DETALHADA)} caracteres.`,
      ),
  })
  /*
   * PARCELAMENTO SO EM ASSINATURA (ajuste 11), recusado aqui e nao so escondido
   * na tela. O erro vai em `parcelas`, que e onde o formulario o mostra.
   */
  .superRefine((produto, contexto) => {
    if (produto.tipoCobranca === 'avulso' && produto.parcelas > 1) {
      contexto.addIssue({
        code: 'custom',
        path: ['parcelas'],
        message: 'Servico avulso e sempre a vista: use 1 parcela.',
      });
    }
  });
export type NovoProduto = z.infer<typeof esquemaNovoProduto>;

/** Filtro da listagem administrativa. Vira consulta indexada em `produtos`. */
export const SITUACOES_PRODUTO = ['ativos', 'inativos', 'todos'] as const;
export type SituacaoProduto = (typeof SITUACOES_PRODUTO)[number];

export const esquemaSituacao = z
  .enum(SITUACOES_PRODUTO)
  .catch('todos')
  .default('todos');

/**
 * O que o pedido congela do produto no momento do checkout (arquitetura 5.3,
 * item 2.5.9, regra inviolavel 5).
 *
 * Sao os doze campos do produto MENOS `ativo`: desativar um produto tira ele da
 * vitrine, nao cancela pedido de quem ja comprou. Os nomes sao identicos aos do
 * produto de proposito — a copia em `congelarProduto` fica mecanica, e um campo
 * novo que alguem esqueca de congelar vira erro de compilacao la, nao surpresa
 * silenciosa aqui.
 */
export type SnapshotProduto = {
  readonly nome: string;
  readonly descricao: string;
  readonly precoCentavos: number;
  readonly entregaveis: readonly string[];
  readonly textosOrientativos: readonly string[];
  readonly quantidadeReunioes: number;
  readonly prazoValidadeReunioesDias: number;
  readonly intervaloMinimoReunioesDias: number;
  readonly numeroRevisoesPermitidas: number;
  /**
   * Pedidos criados antes de 01/11/2026 nao tem este campo no Firestore.
   * Nenhum leitor de pedido o usa: ele serve ao catalogo e ao checkout.
   */
  readonly parcelas: number;
  /**
   * Pedidos criados antes do lote de novembro de 2026 nao tem os dois campos
   * abaixo, e NAO sao reescritos. Quem le usa `tipoCobrancaDe` e
   * `descricaoDetalhadaDe` (`tipo-cobranca.ts`), nunca o campo cru: ausente e
   * "legado", que se comporta como antes.
   */
  readonly tipoCobranca?: TipoCobranca;
  readonly descricaoDetalhada?: string;
  /**
   * Bloco B do lote de novembro. Ausente no pedido anterior ao campo, que
   * NAO e reescrito: leia com `perguntasDoServicoDe` (`ficha-do-pedido.ts`).
   */
  readonly perguntasDoServico?: readonly PerguntaDoServico[];
};

/**
 * O produto como pode estar gravado: documentos anteriores a `parcelas`, a
 * `tipoCobranca` e a `descricaoDetalhada` nao os tem. E o que `congelarProduto`
 * aceita, para normalizar na leitura. `null` no tipo e o que a API devolve para
 * o produto ainda nao classificado (`ProdutoResumo`).
 */
export type ProdutoGravado = Omit<
  SnapshotProduto,
  'parcelas' | 'tipoCobranca' | 'descricaoDetalhada' | 'perguntasDoServico'
> & {
  readonly perguntasDoServico?: readonly PerguntaDoServico[];
  readonly parcelas?: number;
  readonly tipoCobranca?: TipoCobranca | null;
  readonly descricaoDetalhada?: string;
};

/**
 * O unico lugar do sistema que sabe QUAIS campos entram no snapshot.
 *
 * Funcao pura e explicita campo a campo, nao um spread: um spread copiaria
 * tambem `ativo`, `criadoEm` e qualquer campo interno que o documento venha a
 * ganhar, e o pedido passaria a carregar estado administrativo congelado que
 * ninguem pediu.
 *
 * `parcelas` ausente vira 1 aqui, e nao no chamador: o Firestore recusa
 * `undefined`, e um produto antigo levado ao carrinho derrubaria o checkout.
 * Pela mesma razao `tipoCobranca` so entra quando existe (a CHAVE fica de fora,
 * em vez de ir como `undefined`) e a descricao detalhada ausente vira vazia.
 */
export function congelarProduto(produto: ProdutoGravado): SnapshotProduto {
  const tipoCobranca = tipoCobrancaDe(produto);

  return {
    nome: produto.nome,
    descricao: produto.descricao,
    precoCentavos: produto.precoCentavos,
    entregaveis: [...produto.entregaveis],
    textosOrientativos: [...produto.textosOrientativos],
    quantidadeReunioes: produto.quantidadeReunioes,
    prazoValidadeReunioesDias: produto.prazoValidadeReunioesDias,
    intervaloMinimoReunioesDias: produto.intervaloMinimoReunioesDias,
    numeroRevisoesPermitidas: produto.numeroRevisoesPermitidas,
    parcelas: produto.parcelas ?? 1,
    ...(tipoCobranca === null ? {} : { tipoCobranca }),
    descricaoDetalhada: descricaoDetalhadaDe(produto),
    /*
     * SEMPRE escrita, mesmo vazia: `ProdutosService.editar` grava com `update`,
     * e uma chave ausente deixaria no produto as perguntas que o administrador
     * acabou de remover. Copia funda: o snapshot nao divide objeto com o produto.
     */
    perguntasDoServico: perguntasDoServicoDe(produto).map((pergunta) => ({
      ...pergunta,
      opcoes: [...pergunta.opcoes],
    })),
  };
}

/**
 * O que a API devolve sobre um produto.
 *
 * `type` e nao `interface`, pela mesma razao documentada em `advogado.ts`: o
 * TypeScript da assinatura de indice implicita a um alias de tipo e nao a uma
 * interface, e sem ela isto nao e atribuivel a `Record<string, unknown>`, que e o
 * que `app-tabela` exige em `linhas`.
 */
export type ProdutoResumo = {
  readonly id: string;
  readonly nome: string;
  readonly descricao: string;
  readonly precoCentavos: number;
  readonly entregaveis: readonly string[];
  readonly textosOrientativos: readonly string[];
  readonly quantidadeReunioes: number;
  readonly prazoValidadeReunioesDias: number;
  readonly intervaloMinimoReunioesDias: number;
  readonly numeroRevisoesPermitidas: number;
  readonly parcelas: number;
  /** `null` no produto gravado antes do campo: ainda nao foi classificado. */
  readonly tipoCobranca: TipoCobranca | null;
  /** Vazia no produto gravado antes do campo. */
  readonly descricaoDetalhada: string;
  /** Vazia no produto gravado antes do campo (Bloco B). */
  readonly perguntasDoServico: readonly PerguntaDoServico[];
  readonly ativo: boolean;
  /** ISO 8601, ou `null` enquanto o carimbo do servidor nao materializou. */
  readonly criadoEm: string | null;
  readonly atualizadoEm: string | null;
};
