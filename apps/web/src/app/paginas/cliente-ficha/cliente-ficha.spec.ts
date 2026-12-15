import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { PERGUNTAS_ANAMNESE } from 'shared/anamnese';
import type {
  FichaDoPedidoParaCliente,
  PerguntaDoServico,
} from 'shared/ficha-do-pedido';
import { ApiClienteService } from '../../autenticacao/api-cliente.service';
import { AVISO_FICHA, AVISO_JANELA, ClienteFicha } from './cliente-ficha';

const PERGUNTAS: PerguntaDoServico[] = [
  {
    id: 'operacao',
    texto: 'Qual é a operação?',
    tipo: 'unica',
    opcoes: ['Compra', 'Venda'],
    obrigatoria: true,
  },
  {
    id: 'prazo',
    texto: 'Até quando?',
    tipo: 'data',
    opcoes: [],
    obrigatoria: false,
  },
];

const ABERTA: FichaDoPedidoParaCliente = {
  pedidoId: 'p1',
  produto: 'Due Diligence',
  motivo: null,
  perguntasDoServico: PERGUNTAS,
  respostas: null,
  sugestao: null,
  preenchimento: {
    nome: 'Clara Nunes',
    email: 'cliente@exemplo.test',
    telefone: '61990000000',
  },
  leitura: { origem: 'nenhuma', secoes: [], atualizadaEm: null },
};

const LEITURA: FichaDoPedidoParaCliente['leitura'] = {
  origem: 'pedido',
  secoes: [
    {
      titulo: 'Perguntas deste serviço',
      campos: [{ rotulo: 'Qual é a operação?', valor: 'Compra' }],
    },
  ],
  atualizadaEm: null,
};

interface Cenario {
  fixture: ComponentFixture<ClienteFicha>;
  enviadas: { pedido: string; corpo: unknown }[];
  leituras: number;
}

async function montar(
  respostas: Promise<FichaDoPedidoParaCliente>[] = [Promise.resolve(ABERTA)],
  gravacao: () => Promise<unknown> = () =>
    Promise.resolve({ ...ABERTA, respostas: {}, leitura: LEITURA }),
): Promise<Cenario> {
  const cenario = { enviadas: [], leituras: 0 } as unknown as Cenario;

  TestBed.configureTestingModule({
    imports: [ClienteFicha],
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { queryParamMap: convertToParamMap({ pedido: 'p1' }) },
        },
      },
      {
        provide: ApiClienteService,
        useValue: {
          obterFichaDoPedido: () => {
            cenario.leituras += 1;
            return respostas[Math.min(cenario.leituras, respostas.length) - 1];
          },
          gravarFichaDoPedido: (pedido: string, corpo: unknown) => {
            cenario.enviadas.push({ pedido, corpo });
            return gravacao();
          },
        },
      },
    ],
  });

  cenario.fixture = TestBed.createComponent(ClienteFicha);
  cenario.fixture.detectChanges();
  await cenario.fixture.whenStable();
  cenario.fixture.detectChanges();
  return cenario;
}

interface Interno {
  respostas: {
    patchValue: (v: Record<string, unknown>) => void;
    controls: Record<string, { value: unknown; enabled: boolean }>;
  };
  outros: {
    patchValue: (v: Record<string, string>) => void;
    controls: Record<string, { enabled: boolean }>;
  };
  servico: { patchValue: (v: Record<string, unknown>) => void };
  enviar: () => Promise<void>;
  corrigir: () => void;
}

function interno(fixture: ComponentFixture<ClienteFicha>): Interno {
  return fixture.componentInstance as unknown as Interno;
}

function texto(fixture: ComponentFixture<ClienteFicha>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

/** A primeira opcao de cada pergunta de marcar, e "Nao" nas condicionais. */
function marcarTudo(fixture: ComponentFixture<ClienteFicha>): void {
  interno(fixture).respostas.patchValue({
    ...Object.fromEntries(
      PERGUNTAS_ANAMNESE.filter(
        (p) => (p.tipo === 'unica' || p.tipo === 'multipla') && !p.condicao,
      ).map((p) => {
        const primeira = p.opcoes?.[0].valor ?? '';
        return [p.chave, p.tipo === 'multipla' ? [primeira] : primeira];
      }),
    ),
    reclamacaoTrabalhista: 'nao',
    publicaFotos: 'nao',
  });
  interno(fixture).servico.patchValue({ operacao: 'Compra' });
}

describe('ClienteFicha', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('abre o formulario com as perguntas do servico, os dez blocos e os avisos', async () => {
    const { fixture } = await montar();
    const raiz = fixture.nativeElement as HTMLElement;

    expect(raiz.querySelectorAll('h2')).toHaveLength(11);
    expect(raiz.querySelector('h2')?.textContent).toContain(
      'Perguntas deste serviço',
    );
    expect(texto(fixture)).toContain('Qual é a operação?');
    expect(texto(fixture)).toContain(AVISO_FICHA);
    expect(texto(fixture)).toContain(AVISO_JANELA);
  });

  it('pre-preenche a parte fixa com a ultima ficha e o cadastro', async () => {
    const { fixture } = await montar([
      Promise.resolve({
        ...ABERTA,
        sugestao: { respostas: { razaoSocial: 'Clinica' }, outros: {} },
      }),
    ]);
    const { controls } = interno(fixture).respostas;

    expect(controls['razaoSocial'].value).toBe('Clinica');
    expect(controls['responsavel'].value).toBe('Clara Nunes');
    expect(controls['telefone'].value).toBe('61990000000');
  });

  it('a condicional e o "Qual?" so aparecem quando cabem', async () => {
    const { fixture } = await montar();
    const { controls } = interno(fixture).respostas;

    expect(controls['autorizacaoFotos'].enabled).toBe(false);
    interno(fixture).respostas.patchValue({
      publicaFotos: 'sim',
      cargo: 'outro',
    });
    fixture.detectChanges();
    expect(controls['autorizacaoFotos'].enabled).toBe(true);
    expect(interno(fixture).outros.controls['cargo'].enabled).toBe(true);
  });

  it('nao envia sem a pergunta obrigatoria do servico', async () => {
    const { fixture, enviadas } = await montar();
    marcarTudo(fixture);
    interno(fixture).servico.patchValue({ operacao: '' });

    await interno(fixture).enviar();
    fixture.detectChanges();

    expect(enviadas).toEqual([]);
    expect(texto(fixture)).toContain('Responda esta pergunta.');
  });

  it('envia a parte fixa e as do servico, e mostra o resumo salvo', async () => {
    const { fixture, enviadas } = await montar();
    marcarTudo(fixture);
    interno(fixture).respostas.patchValue({ cargo: 'outro' });
    interno(fixture).outros.patchValue({ cargo: 'Gerente', servicos: 'x' });

    await interno(fixture).enviar();
    fixture.detectChanges();

    expect(enviadas).toHaveLength(1);
    const { pedido, corpo } = enviadas[0] as {
      pedido: string;
      corpo: {
        fixa: { respostas: Record<string, unknown>; outros: object };
        servico: object;
      };
    };
    expect(pedido).toBe('p1');
    expect(corpo.servico).toEqual({ operacao: 'Compra' });
    expect(corpo.fixa.respostas).not.toHaveProperty('autorizacaoFotos');
    expect(corpo.fixa.outros).toEqual({ cargo: 'Gerente' });
    expect(texto(fixture)).toContain('Ficha salva.');
    expect(texto(fixture)).toContain('Corrigir respostas');
  });

  it('ja enviada e aberta: mostra o que respondeu, e corrige num clique', async () => {
    const { fixture } = await montar([
      Promise.resolve({
        ...ABERTA,
        respostas: {
          fixa: { respostas: { razaoSocial: 'Clinica' }, outros: {} },
          servico: { operacao: 'Venda' },
        },
        leitura: LEITURA,
      }),
    ]);

    expect(texto(fixture)).toContain('Corrigir respostas');
    expect(texto(fixture)).not.toContain('Enviar ficha');

    interno(fixture).corrigir();
    fixture.detectChanges();
    expect(texto(fixture)).toContain('Enviar ficha');
    expect(interno(fixture).respostas.controls['razaoSocial'].value).toBe(
      'Clinica',
    );
  });

  it('com a janela fechada, so consulta, e diz por que', async () => {
    const { fixture } = await montar([
      Promise.resolve({
        ...ABERTA,
        motivo: 'pedido-com-advogado',
        leitura: LEITURA,
      }),
    ]);

    expect(texto(fixture)).toContain('já foi encaminhado ao advogado');
    expect(texto(fixture)).toContain('Compra');
    expect(texto(fixture)).not.toContain('Enviar ficha');
    expect(texto(fixture)).not.toContain('Corrigir respostas');
  });

  it('se a janela fechou durante o preenchimento, recarrega e mostra o motivo', async () => {
    const cenario = await montar(
      [
        Promise.resolve(ABERTA),
        Promise.resolve({ ...ABERTA, motivo: 'pedido-com-advogado' }),
      ],
      () => Promise.reject(new HttpErrorResponse({ status: 409 })),
    );
    marcarTudo(cenario.fixture);

    await interno(cenario.fixture).enviar();
    cenario.fixture.detectChanges();

    expect(cenario.leituras).toBe(2);
    expect(texto(cenario.fixture)).toContain('já foi encaminhado ao advogado');
  });

  it('outra falha fica na tela', async () => {
    const { fixture } = await montar(undefined, () =>
      Promise.reject(new HttpErrorResponse({ status: 500 })),
    );
    marcarTudo(fixture);

    await interno(fixture).enviar();
    fixture.detectChanges();

    expect(texto(fixture)).toContain('Não foi possível concluir a operação.');
  });
});
