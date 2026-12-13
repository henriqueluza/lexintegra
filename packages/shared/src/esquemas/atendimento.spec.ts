import {
  ESTADOS_DO_ATENDIMENTO,
  ROTULO_DO_ATENDIMENTO,
  ROTULO_DO_ESTADO_DO_ATENDIMENTO,
  TIPOS_DE_ATENDIMENTO,
  esquemaEstadoDoAtendimento,
  esquemaNovoAtendimento,
} from './atendimento.js';

const MENSAGEM = 'Recebi uma citação e preciso apresentar defesa no prazo.';

describe('solicitacao de atendimento', () => {
  /*
   * Os quatro servicos que o escritorio pediu em 13/12/2026, e so eles. Um tipo
   * novo muda o e-mail, as duas telas e o manual: este teste obriga a passar
   * por aqui.
   */
  it('tem exatamente os quatro tipos pedidos pelo escritorio', () => {
    expect(TIPOS_DE_ATENDIMENTO).toEqual([
      'defesa-processo',
      'propositura-acao',
      'audiencia',
      'diligencia-administrativa',
    ]);
    expect(Object.keys(ROTULO_DO_ATENDIMENTO).sort()).toEqual(
      [...TIPOS_DE_ATENDIMENTO].sort(),
    );
    expect(Object.keys(ROTULO_DO_ESTADO_DO_ATENDIMENTO).sort()).toEqual(
      [...ESTADOS_DO_ATENDIMENTO].sort(),
    );
  });

  it('aceita a solicitacao sem telefone, e o grava como null', () => {
    const resultado = esquemaNovoAtendimento.parse({
      tipo: 'defesa-processo',
      mensagem: `  ${MENSAGEM}  `,
    });
    expect(resultado).toEqual({
      tipo: 'defesa-processo',
      mensagem: MENSAGEM,
      telefone: null,
    });
  });

  it('trata telefone em branco como ausente', () => {
    expect(
      esquemaNovoAtendimento.parse({
        tipo: 'audiencia',
        mensagem: MENSAGEM,
        telefone: '   ',
      }).telefone,
    ).toBeNull();
  });

  it('normaliza o telefone que confere', () => {
    expect(
      esquemaNovoAtendimento.parse({
        tipo: 'audiencia',
        mensagem: MENSAGEM,
        telefone: '+55 (61) 99000-0000',
      }).telefone,
    ).toBe('61990000000');
  });

  it('recusa telefone que nao confere', () => {
    const resultado = esquemaNovoAtendimento.safeParse({
      tipo: 'audiencia',
      mensagem: MENSAGEM,
      telefone: '1234',
    });
    expect(resultado.success).toBe(false);
  });

  it('recusa tipo fora da lista', () => {
    expect(
      esquemaNovoAtendimento.safeParse({ tipo: 'divorcio', mensagem: MENSAGEM })
        .success,
    ).toBe(false);
  });

  it('confere o tamanho da mensagem depois do trim', () => {
    const curta = `${' '.repeat(30)}curta${' '.repeat(30)}`;
    expect(
      esquemaNovoAtendimento.safeParse({ tipo: 'audiencia', mensagem: curta })
        .success,
    ).toBe(false);
    expect(
      esquemaNovoAtendimento.safeParse({
        tipo: 'audiencia',
        mensagem: 'x'.repeat(20),
      }).success,
    ).toBe(true);
    expect(
      esquemaNovoAtendimento.safeParse({
        tipo: 'audiencia',
        mensagem: 'x'.repeat(19),
      }).success,
    ).toBe(false);
    expect(
      esquemaNovoAtendimento.safeParse({
        tipo: 'audiencia',
        mensagem: 'x'.repeat(4000),
      }).success,
    ).toBe(true);
    expect(
      esquemaNovoAtendimento.safeParse({
        tipo: 'audiencia',
        mensagem: 'x'.repeat(4001),
      }).success,
    ).toBe(false);
  });

  it('so aceita os tres estados', () => {
    for (const estado of ESTADOS_DO_ATENDIMENTO) {
      expect(esquemaEstadoDoAtendimento.safeParse({ estado }).success).toBe(
        true,
      );
    }
    expect(
      esquemaEstadoDoAtendimento.safeParse({ estado: 'apagada' }).success,
    ).toBe(false);
  });
});
