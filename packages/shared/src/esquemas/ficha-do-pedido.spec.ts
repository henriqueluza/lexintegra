import {
  esquemaFichaDoPedido,
  esquemaPerguntaDoServico,
  esquemaPerguntasDoServico,
  esquemaRespostasDoServico,
} from './ficha-do-pedido.js';
import { congelarProduto, esquemaProduto } from './produto.js';
import type { PerguntaDoServico } from '../ficha-do-pedido.js';

const UNICA: PerguntaDoServico = {
  id: 'porte',
  texto: 'Qual o porte da clinica?',
  tipo: 'unica',
  opcoes: ['Pequeno', 'Grande'],
  obrigatoria: true,
};

const DATA: PerguntaDoServico = {
  id: 'inicio',
  texto: 'Quando a clinica abriu?',
  tipo: 'data',
  opcoes: [],
  obrigatoria: false,
};

describe('esquemaPerguntaDoServico', () => {
  it.each(['texto', 'textoLongo', 'data', 'simNao'] as const)(
    'aceita o tipo %s sem opcoes',
    (tipo) => {
      expect(
        esquemaPerguntaDoServico.safeParse({ ...DATA, tipo }).success,
      ).toBe(true);
    },
  );

  it('aceita as de marcar com opcoes, e recusa tipo desconhecido', () => {
    expect(esquemaPerguntaDoServico.safeParse(UNICA).success).toBe(true);
    expect(
      esquemaPerguntaDoServico.safeParse({ ...UNICA, tipo: 'multipla' })
        .success,
    ).toBe(true);
    expect(
      esquemaPerguntaDoServico.safeParse({ ...UNICA, tipo: 'arquivo' }).success,
    ).toBe(false);
  });

  it('as de marcar exigem duas opcoes distintas', () => {
    expect(
      esquemaPerguntaDoServico.safeParse({ ...UNICA, opcoes: ['So uma'] })
        .success,
    ).toBe(false);
    expect(
      esquemaPerguntaDoServico.safeParse({ ...UNICA, opcoes: ['A', 'A'] })
        .success,
    ).toBe(false);
  });

  it('as outras descartam as opcoes que vierem', () => {
    expect(
      esquemaPerguntaDoServico.parse({ ...DATA, opcoes: ['sobra'] }).opcoes,
    ).toEqual([]);
  });

  it('recusa id fora do formato e texto curto demais', () => {
    expect(
      esquemaPerguntaDoServico.safeParse({ ...DATA, id: 'Com Espaco' }).success,
    ).toBe(false);
    expect(
      esquemaPerguntaDoServico.safeParse({ ...DATA, texto: ' a ' }).success,
    ).toBe(false);
  });
});

describe('esquemaPerguntasDoServico', () => {
  it('recusa id repetido', () => {
    expect(esquemaPerguntasDoServico.safeParse([DATA, DATA]).success).toBe(
      false,
    );
  });

  it('aceita ate vinte perguntas', () => {
    const muitas = Array.from({ length: 21 }, (_, i) => ({
      ...DATA,
      id: `p${String(i)}`,
    }));
    expect(esquemaPerguntasDoServico.safeParse(muitas).success).toBe(false);
    expect(
      esquemaPerguntasDoServico.safeParse(muitas.slice(0, 20)).success,
    ).toBe(true);
  });
});

describe('esquemaRespostasDoServico', () => {
  it('confere cada resposta contra as perguntas do pedido', () => {
    const esquema = esquemaRespostasDoServico([UNICA, DATA]);
    const recusada = esquema.safeParse({
      porte: 'Medio',
      inicio: '2026-13-01',
    });
    expect(recusada.success).toBe(false);
    expect(
      recusada.error?.issues.map((problema) => problema.path.join('.')),
    ).toEqual(['porte', 'inicio']);
  });

  it('obrigatoria sem resposta e recusada', () => {
    expect(esquemaRespostasDoServico([UNICA]).safeParse({}).success).toBe(
      false,
    );
  });

  it('descarta chave que nao e pergunta e resposta vazia', () => {
    expect(
      esquemaRespostasDoServico([UNICA, DATA]).parse({
        porte: 'Grande',
        inicio: '',
        intrusa: 'x',
      }),
    ).toEqual({ porte: 'Grande' });
  });
});

describe('esquemaFichaDoPedido', () => {
  it('o erro da parte fixa aponta para a parte fixa', () => {
    const resultado = esquemaFichaDoPedido([]).safeParse({
      fixa: { respostas: {} },
    });
    expect(resultado.success).toBe(false);
    expect(
      resultado.error?.issues.every((problema) => problema.path[0] === 'fixa'),
    ).toBe(true);
  });
});

describe('o produto e o snapshot', () => {
  const PRODUTO = {
    nome: 'Servico',
    descricao: 'Descricao do servico',
    precoCentavos: 100,
    entregaveis: ['Parecer'],
    textosOrientativos: [],
    quantidadeReunioes: 0,
    prazoValidadeReunioesDias: 30,
    intervaloMinimoReunioesDias: 0,
    numeroRevisoesPermitidas: 1,
  };

  it('produto anterior ao campo le sem perguntas', () => {
    expect(esquemaProduto.parse(PRODUTO).perguntasDoServico).toBeUndefined();
    expect(congelarProduto(PRODUTO).perguntasDoServico).toEqual([]);
  });

  it('o snapshot congela uma COPIA das perguntas', () => {
    const opcoes = ['Pequeno', 'Grande'];
    const snapshot = congelarProduto({
      ...PRODUTO,
      perguntasDoServico: [{ ...UNICA, opcoes }],
    });
    opcoes.push('Mudou depois');
    expect(snapshot.perguntasDoServico).toEqual([UNICA]);
  });
});
