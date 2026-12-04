import {
  camposDoServico,
  erroDaResposta,
  motivoDaFichaFechada,
  perguntasDoServicoDe,
  problemaDasOpcoes,
  secoesDaFichaFixa,
  type PedidoParaFicha,
  type PerguntaDoServico,
} from './ficha-do-pedido.js';
import { BLOCOS_ANAMNESE } from './anamnese.js';

const ABERTO: PedidoParaFicha = {
  situacao: 'ativo',
  fichaFechada: false,
  contestacaoAberta: false,
};

function pergunta(
  tipo: PerguntaDoServico['tipo'],
  extra: Partial<PerguntaDoServico> = {},
): PerguntaDoServico {
  return {
    id: `p-${tipo}`,
    texto: `Pergunta ${tipo}`,
    tipo,
    opcoes: tipo === 'unica' || tipo === 'multipla' ? ['Uma', 'Outra'] : [],
    obrigatoria: false,
    ...extra,
  };
}

/**
 * A JANELA DE EDICAO (resposta do escritorio de 04/12/2026, item 3.4): o
 * cliente corrige a ficha ate o pedido cair na mao do advogado. Nesse momento
 * a janela fecha, e nao reabre.
 */
describe('motivoDaFichaFechada', () => {
  it('pedido ativo, nunca distribuido e sem contestacao: aberta', () => {
    expect(motivoDaFichaFechada(ABERTO)).toBeNull();
  });

  it('fecha quando o pedido foi atribuido a um advogado, e nao reabre', () => {
    expect(motivoDaFichaFechada({ ...ABERTO, fichaFechada: true })).toBe(
      'pedido-com-advogado',
    );
  });

  it.each(['cancelado', 'estornado'] as const)(
    'pedido %s nao aceita ficha',
    (situacao) => {
      expect(motivoDaFichaFechada({ ...ABERTO, situacao })).toBe(
        'pedido-encerrado',
      );
    },
  );

  it('contestacao aberta pausa o pedido, e a ficha com ele (regra 15)', () => {
    expect(motivoDaFichaFechada({ ...ABERTO, contestacaoAberta: true })).toBe(
      'contestacao-aberta',
    );
  });

  it('o motivo mais duradouro vence', () => {
    expect(
      motivoDaFichaFechada({
        situacao: 'cancelado',
        fichaFechada: true,
        contestacaoAberta: true,
      }),
    ).toBe('pedido-encerrado');
    expect(
      motivoDaFichaFechada({
        ...ABERTO,
        fichaFechada: true,
        contestacaoAberta: true,
      }),
    ).toBe('pedido-com-advogado');
  });
});

describe('perguntasDoServicoDe', () => {
  it('pedido anterior ao campo nao tem perguntas do servico', () => {
    expect(perguntasDoServicoDe({})).toEqual([]);
    expect(perguntasDoServicoDe({ perguntasDoServico: undefined })).toEqual([]);
  });

  it('devolve as perguntas congeladas', () => {
    const lista = [pergunta('texto')];
    expect(perguntasDoServicoDe({ perguntasDoServico: lista })).toEqual(lista);
  });
});

describe('erroDaResposta', () => {
  it('vazio so e erro na obrigatoria', () => {
    expect(erroDaResposta(pergunta('texto'), undefined)).toBeNull();
    expect(erroDaResposta(pergunta('texto'), '   ')).toBeNull();
    expect(erroDaResposta(pergunta('texto', { obrigatoria: true }), '  ')).toBe(
      'Responda esta pergunta.',
    );
    expect(
      erroDaResposta(pergunta('multipla', { obrigatoria: true }), []),
    ).toBe('Responda esta pergunta.');
  });

  it('texto curto e longo respeitam o teto', () => {
    expect(erroDaResposta(pergunta('texto'), 'a'.repeat(200))).toBeNull();
    expect(erroDaResposta(pergunta('texto'), 'a'.repeat(201))).toBe(
      'Resposta muito longa.',
    );
    expect(erroDaResposta(pergunta('textoLongo'), 'a'.repeat(2000))).toBeNull();
    expect(erroDaResposta(pergunta('textoLongo'), 'a'.repeat(2001))).toBe(
      'Resposta muito longa.',
    );
  });

  it('uma opcao: so as da lista', () => {
    expect(erroDaResposta(pergunta('unica'), 'Uma')).toBeNull();
    expect(erroDaResposta(pergunta('unica'), 'Inventada')).toBe(
      'Escolha uma das opções.',
    );
    expect(erroDaResposta(pergunta('unica'), ['Uma'])).toBe(
      'Resposta inválida.',
    );
  });

  it('varias opcoes: da lista e sem repeticao', () => {
    expect(erroDaResposta(pergunta('multipla'), ['Uma', 'Outra'])).toBeNull();
    expect(erroDaResposta(pergunta('multipla'), ['Uma', 'Uma'])).toBe(
      'Opção repetida.',
    );
    expect(erroDaResposta(pergunta('multipla'), ['Nada'])).toBe(
      'Escolha uma das opções.',
    );
    expect(erroDaResposta(pergunta('multipla'), 'Uma')).toBe(
      'Resposta inválida.',
    );
  });

  it('data: dia que existe, no formato AAAA-MM-DD', () => {
    expect(erroDaResposta(pergunta('data'), '2026-12-04')).toBeNull();
    expect(erroDaResposta(pergunta('data'), '2026-02-30')).toBe(
      'Informe uma data válida.',
    );
    expect(erroDaResposta(pergunta('data'), '04/12/2026')).toBe(
      'Informe uma data válida.',
    );
  });

  it('sim e nao: so sim ou nao', () => {
    expect(erroDaResposta(pergunta('simNao'), 'sim')).toBeNull();
    expect(erroDaResposta(pergunta('simNao'), 'nao')).toBeNull();
    expect(erroDaResposta(pergunta('simNao'), 'talvez')).toBe(
      'Responda sim ou não.',
    );
  });
});

describe('camposDoServico', () => {
  it('le cada tipo como o advogado le, na ordem das perguntas', () => {
    const perguntas = [
      pergunta('texto'),
      pergunta('multipla'),
      pergunta('data'),
      pergunta('simNao'),
      pergunta('unica'),
    ];
    expect(
      camposDoServico(perguntas, {
        'p-texto': 'Livre',
        'p-multipla': ['Uma', 'Outra'],
        'p-data': '2026-12-04',
        'p-simNao': 'nao',
      }),
    ).toEqual([
      { rotulo: 'Pergunta texto', valor: 'Livre' },
      { rotulo: 'Pergunta multipla', valor: 'Uma; Outra' },
      { rotulo: 'Pergunta data', valor: '04/12/2026' },
      { rotulo: 'Pergunta simNao', valor: 'Não' },
      { rotulo: 'Pergunta unica', valor: 'Não informado' },
    ]);
  });
});

describe('secoesDaFichaFixa', () => {
  it('uma secao por bloco, com o titulo do bloco', () => {
    const secoes = secoesDaFichaFixa({ respostas: {}, outros: {} });
    expect(secoes.map((secao) => secao.titulo)).toEqual(
      BLOCOS_ANAMNESE.map((bloco) => bloco.titulo),
    );
  });
});

describe('problemaDasOpcoes', () => {
  it('as de marcar pedem de duas a dez opcoes distintas e curtas', () => {
    expect(problemaDasOpcoes('unica', ['A'])).toBe(
      'Liste pelo menos duas opções.',
    );
    expect(problemaDasOpcoes('multipla', ['A', 'A'])).toBe(
      'Há opção repetida.',
    );
    expect(
      problemaDasOpcoes(
        'unica',
        Array.from({ length: 11 }, (_, i) => String(i)),
      ),
    ).toContain('no máximo 10');
    expect(problemaDasOpcoes('unica', ['A', 'b'.repeat(81)])).toContain(
      '80 caracteres',
    );
    expect(problemaDasOpcoes('unica', ['A', 'B'])).toBeNull();
  });

  it('as outras nao olham as opcoes', () => {
    expect(problemaDasOpcoes('texto', [])).toBeNull();
    expect(problemaDasOpcoes('simNao', ['so uma'])).toBeNull();
  });
});
