/**
 * O tipo de cobranca do produto (lote de novembro de 2026, ajustes 9 e 11).
 *
 * `assinatura` sao os planos; `avulso`, os servicos comprados um a um. O NOME
 * NAO SIGNIFICA COBRANCA RECORRENTE: todo produto e compra unica, cobrada de uma
 * vez (os eventos `subscription.*` do gateway continuam sendo descartados).
 *
 * O TIPO NAO DECIDE MAIS O PARCELAMENTO (respostas do escritorio de 04/12/2026,
 * item 2.1). A regra de novembro era "so assinatura parcela"; o escritorio
 * devolveu a tabela do catalogo com o numero de vezes de cada servico, avulsos
 * inclusive (2x e 3x em varios). Quem decide e o campo `parcelas` do produto,
 * de 1 a 12, para os dois tipos. O tipo segue como classificacao: o selo do
 * painel e o que separa assinatura de servico avulso na vitrine.
 *
 * A REUNIAO NAO SEGUE O TIPO (decisao de 18/11/2026, confirmada pelo escritorio
 * em 04/12/2026, item 2.2): toda assinatura tem reuniao, e entre os avulsos so a
 * "Reuniao avulsa estrategica". Quem diz se o pedido tem reuniao e a quantidade
 * congelada no snapshot (`ofereceReunioes`), e o formulario do administrador so
 * mostra os campos de reuniao de um avulso quando ele marca que o servico inclui
 * reuniao.
 *
 * LEGADO. Produto e pedido gravados antes deste campo nao o tem, e NENHUM pedido
 * e reescrito (regra inviolavel 5). `tipoCobrancaDe` devolve `null` para eles.
 *
 * ESTE ARQUIVO NAO IMPORTA ZOD: e lido pelo catalogo e pelo carrinho, que a home
 * alcanca (ver `carrinho.ts`).
 */
export const TIPOS_COBRANCA = ['assinatura', 'avulso'] as const;

export type TipoCobranca = (typeof TIPOS_COBRANCA)[number];

/** O nome que a tela escreve, num lugar so. */
export const ROTULO_DO_TIPO_COBRANCA: Readonly<Record<TipoCobranca, string>> = {
  assinatura: 'Assinatura',
  avulso: 'Serviço avulso',
};

/*
 * Os limites da descricao detalhada (ajuste 1). Ficam aqui, e nao no schema,
 * para o formulario mostrar o contador sem importar zod.
 *
 * Vinte de minimo: menos que isso nao detalha nada, e o campo e o que o cliente
 * abre para decidir a compra. Cinco mil de teto: cabe uma pagina de texto, e o
 * pior carrinho (dez produtos no teto) continua longe do limite de 1 MiB do
 * documento do checkout (`compra-maxima.integration-spec.ts`).
 */
export const MINIMO_DESCRICAO_DETALHADA = 20;
export const TETO_DESCRICAO_DETALHADA = 5000;

function ehTipoCobranca(valor: unknown): valor is TipoCobranca {
  return (TIPOS_COBRANCA as readonly unknown[]).includes(valor);
}

/**
 * O tipo como esta gravado, ou `null` quando o documento e anterior ao campo.
 *
 * Valor desconhecido tambem vira `null`, e nao erro: quem le um pedido antigo
 * nao pode cair por causa de um campo que ele nunca teve.
 */
export function tipoCobrancaDe(origem: {
  readonly tipoCobranca?: unknown;
}): TipoCobranca | null {
  return ehTipoCobranca(origem.tipoCobranca) ? origem.tipoCobranca : null;
}

/** A descricao detalhada como esta gravada; vazia nos documentos antigos. */
export function descricaoDetalhadaDe(origem: {
  readonly descricaoDetalhada?: unknown;
}): string {
  return typeof origem.descricaoDetalhada === 'string'
    ? origem.descricaoDetalhada
    : '';
}

/** O que basta de um produto, de um item do carrinho ou de um snapshot. */
export type ComParcelamento = {
  readonly parcelas?: number;
};

/**
 * Em quantas vezes o site anuncia ESTE produto, e o teto que vai ao gateway.
 *
 * O numero gravado no produto, qualquer que seja o tipo (04/12/2026). Ausente ou
 * invalido cai em 1: um documento editado por fora nao vira parcela anunciada.
 */
export function parcelasAnunciadas(produto: ComParcelamento): number {
  const parcelas = produto.parcelas ?? 1;
  return Number.isInteger(parcelas) && parcelas >= 1 ? parcelas : 1;
}

/**
 * As parcelas de UMA cobranca com varios itens: o menor numero entre eles.
 *
 * O gateway aceita um limite so por cobranca (`card.maxInstallments`), entao nao
 * existe "parcelar cada item no seu limite": o item com menos parcelas limita a
 * compra inteira (decisao de 18/11/2026, mantida). Carrinho vazio e 1.
 */
export function parcelasDoCarrinho(itens: readonly ComParcelamento[]): number {
  return itens.reduce(
    (menor, item) => Math.min(menor, parcelasAnunciadas(item)),
    itens.length === 0 ? 1 : Number.POSITIVE_INFINITY,
  );
}

/**
 * Um item do carrinho tirou parcelas de outro?
 *
 * E o que decide o aviso do carrinho: so faz sentido dizer "contrate em compras
 * separadas" quando algum item, sozinho, parcelaria em mais vezes do que a
 * compra inteira vai parcelar.
 */
export function carrinhoLimitaParcelamento(
  itens: readonly ComParcelamento[],
): boolean {
  const limite = parcelasDoCarrinho(itens);
  return itens.some((item) => parcelasAnunciadas(item) > limite);
}

/**
 * O pedido (ou o produto) tem reuniao?
 *
 * A quantidade manda, e nao o tipo: ver a nota do topo. E o que decide se o
 * bloco de reunioes aparece no pedido do cliente.
 */
export function ofereceReunioes(origem: {
  readonly quantidadeReunioes: number;
}): boolean {
  return origem.quantidadeReunioes > 0;
}
