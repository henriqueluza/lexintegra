import {
  carrinhoLimitaParcelamento,
  descricaoDetalhadaDe,
  MINIMO_DESCRICAO_DETALHADA,
  ofereceReunioes,
  parcelasAnunciadas,
  parcelasDoCarrinho,
  ROTULO_DO_TIPO_COBRANCA,
  TETO_DESCRICAO_DETALHADA,
  tipoCobrancaDe,
  TIPOS_COBRANCA,
} from './tipo-cobranca.js';

describe('tipoCobrancaDe', () => {
  it.each(TIPOS_COBRANCA)('le %s como esta gravado', (tipo) => {
    expect(tipoCobrancaDe({ tipoCobranca: tipo })).toBe(tipo);
  });

  /**
   * Documento anterior ao campo nao e erro: e legado, e legado se comporta como
   * antes. Quem le um pedido de outubro nao pode cair por um campo de novembro.
   */
  it.each([
    ['ausente', {}],
    ['indefinido', { tipoCobranca: undefined }],
    ['nulo', { tipoCobranca: null }],
    ['desconhecido', { tipoCobranca: 'recorrente' }],
    ['numero', { tipoCobranca: 1 }],
  ])('devolve null quando o tipo e %s', (_caso, origem) => {
    expect(tipoCobrancaDe(origem)).toBeNull();
  });

  it('todo tipo tem rotulo legivel', () => {
    for (const tipo of TIPOS_COBRANCA) {
      expect(ROTULO_DO_TIPO_COBRANCA[tipo]).toMatch(/\S/u);
    }
  });
});

describe('descricaoDetalhadaDe', () => {
  it('le o texto gravado', () => {
    expect(descricaoDetalhadaDe({ descricaoDetalhada: 'Texto longo.' })).toBe(
      'Texto longo.',
    );
  });

  it.each([
    ['ausente', {}],
    ['nula', { descricaoDetalhada: null }],
    ['de outro tipo', { descricaoDetalhada: 42 }],
  ])('e vazia quando a descricao e %s', (_caso, origem) => {
    expect(descricaoDetalhadaDe(origem)).toBe('');
  });

  it('os limites sao os documentados', () => {
    expect(MINIMO_DESCRICAO_DETALHADA).toBe(20);
    expect(TETO_DESCRICAO_DETALHADA).toBe(5000);
  });
});

describe('parcelasAnunciadas', () => {
  it('anuncia as parcelas gravadas no produto', () => {
    expect(parcelasAnunciadas({ parcelas: 12 })).toBe(12);
  });

  /**
   * RESPOSTA DO ESCRITORIO DE 04/12/2026 (item 2.1). Avulso parcela no numero
   * do produto, como a assinatura: o tipo nao entra na conta.
   */
  it('avulso parcela no numero gravado', () => {
    const avulso = { tipoCobranca: 'avulso', parcelas: 3 } as const;
    expect(parcelasAnunciadas(avulso)).toBe(3);
  });

  it('sem o campo, a vista', () => {
    expect(parcelasAnunciadas({})).toBe(1);
  });

  it.each([0, -3, 2.5, Number.NaN])('parcelas %s caem em 1', (parcelas) => {
    expect(parcelasAnunciadas({ parcelas })).toBe(1);
  });

  it('uma parcela e uma parcela', () => {
    expect(parcelasAnunciadas({ parcelas: 1 })).toBe(1);
  });
});

describe('parcelasDoCarrinho', () => {
  const PLANO_12 = { parcelas: 12 } as const;
  const PLANO_6 = { parcelas: 6 } as const;
  const AVULSO_3 = { parcelas: 3 } as const;
  const A_VISTA = { parcelas: 1 } as const;

  it('carrinho vazio e a vista', () => {
    expect(parcelasDoCarrinho([])).toBe(1);
  });

  it('um item so vale o proprio numero', () => {
    expect(parcelasDoCarrinho([PLANO_12])).toBe(12);
    expect(parcelasDoCarrinho([AVULSO_3])).toBe(3);
  });

  /** Decisao de 18/11/2026, mantida: um limite so por cobranca, o menor. */
  it('vale o menor, em qualquer ordem', () => {
    expect(parcelasDoCarrinho([PLANO_12, PLANO_6])).toBe(6);
    expect(parcelasDoCarrinho([PLANO_12, AVULSO_3])).toBe(3);
    expect(parcelasDoCarrinho([AVULSO_3, PLANO_12])).toBe(3);
  });

  it('um item a vista leva a compra inteira para a vista', () => {
    expect(parcelasDoCarrinho([PLANO_12, A_VISTA])).toBe(1);
    expect(parcelasDoCarrinho([A_VISTA, AVULSO_3])).toBe(1);
  });

  it('um item com parcelas invalidas puxa para 1', () => {
    expect(parcelasDoCarrinho([PLANO_12, { parcelas: 0 }])).toBe(1);
  });
});

describe('carrinhoLimitaParcelamento', () => {
  const PLANO = { parcelas: 12 } as const;
  const AVULSO_3 = { parcelas: 3 } as const;
  const A_VISTA = { parcelas: 1 } as const;

  it.each([
    ['plano e avulso em 3x', [PLANO, AVULSO_3]],
    ['plano e item a vista', [A_VISTA, PLANO]],
    ['avulso em 3x e item a vista', [AVULSO_3, A_VISTA]],
  ])('avisa com %s', (_caso, itens) => {
    expect(carrinhoLimitaParcelamento(itens)).toBe(true);
  });

  it.each([
    ['vazio', []],
    ['de um item', [PLANO]],
    ['com o mesmo limite', [AVULSO_3, AVULSO_3]],
    ['so a vista', [A_VISTA, A_VISTA]],
  ])('nao avisa com o carrinho %s', (_caso, itens) => {
    expect(carrinhoLimitaParcelamento(itens)).toBe(false);
  });
});

describe('ofereceReunioes', () => {
  /**
   * A QUANTIDADE MANDA, NAO O TIPO. A "Reuniao avulsa estrategica" e um avulso
   * com uma reuniao.
   */
  it('segue a quantidade congelada', () => {
    expect(ofereceReunioes({ quantidadeReunioes: 1 })).toBe(true);
    expect(ofereceReunioes({ quantidadeReunioes: 12 })).toBe(true);
    expect(ofereceReunioes({ quantidadeReunioes: 0 })).toBe(false);
  });
});
