import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type {
  AtendimentoDoCliente,
  NovoAtendimento,
} from 'shared/esquemas/atendimento';
import { ApiAtendimentosService } from '../../autenticacao/api-atendimentos.service';
import { ClienteAtendimento } from './cliente-atendimento';

const ANTIGA: AtendimentoDoCliente = {
  id: 'a1',
  tipo: 'audiencia',
  mensagem: 'Preciso de advogado numa audiencia em Brasilia.',
  estado: 'em_atendimento',
  criadoEm: '2026-12-10T15:00:00.000Z',
};

const MENSAGEM_VALIDA =
  'Fui citado numa acao de cobranca e preciso me defender.';

interface Interno {
  formulario: {
    setValue: (v: { tipo: string; mensagem: string; telefone: string }) => void;
  };
  enviar: () => Promise<void>;
}

async function montar(opcoes: {
  lista?: AtendimentoDoCliente[] | Error;
  falhaAoEnviar?: unknown;
}): Promise<{
  fixture: ComponentFixture<ClienteAtendimento>;
  recebidos: NovoAtendimento[];
  interno: Interno;
}> {
  const recebidos: NovoAtendimento[] = [];
  TestBed.configureTestingModule({
    imports: [ClienteAtendimento],
    providers: [
      {
        provide: ApiAtendimentosService,
        useValue: {
          listarDoCliente: () => {
            const lista = opcoes.lista ?? [ANTIGA];
            return lista instanceof Error
              ? Promise.reject(lista)
              : Promise.resolve(lista);
          },
          solicitar: (novo: NovoAtendimento) => {
            recebidos.push(novo);
            return opcoes.falhaAoEnviar === undefined
              ? Promise.resolve({ ...ANTIGA, id: 'novo' })
              : Promise.reject(opcoes.falhaAoEnviar);
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ClienteAtendimento);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return {
    fixture,
    recebidos,
    interno: fixture.componentInstance as unknown as Interno,
  };
}

function raiz(fixture: ComponentFixture<ClienteAtendimento>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function texto(fixture: ComponentFixture<ClienteAtendimento>): string {
  return raiz(fixture).textContent ?? '';
}

async function submeter(
  fixture: ComponentFixture<ClienteAtendimento>,
  interno: Interno,
): Promise<void> {
  await interno.enviar();
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('ClienteAtendimento', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('oferece os quatro tipos de servico', async () => {
    const { fixture } = await montar({});
    const valores = [
      ...raiz(fixture).querySelectorAll<HTMLInputElement>('input[type=radio]'),
    ].map((r) => r.value);

    expect(valores).toEqual([
      'defesa-processo',
      'propositura-acao',
      'audiencia',
      'diligencia-administrativa',
    ]);
  });

  it('explica que nao e compra', async () => {
    const { fixture } = await montar({});

    expect(texto(fixture)).toContain('não gera cobrança');
  });

  it('lista as solicitacoes anteriores com tipo e estado', async () => {
    const { fixture } = await montar({});

    expect(texto(fixture)).toContain('Realização de audiência');
    expect(texto(fixture)).toContain('Em atendimento');
    expect(texto(fixture)).toContain('1 de 3 em andamento');
  });

  it('sem solicitacoes, mostra o estado vazio', async () => {
    const { fixture } = await montar({ lista: [] });

    expect(texto(fixture)).toContain('Nenhuma solicitação ainda');
  });

  it('falha ao listar fica na tela', async () => {
    const { fixture } = await montar({ lista: new Error('x') });

    expect(texto(fixture)).toContain(
      'Não foi possível carregar suas solicitações',
    );
  });

  it('nao manda vazio e mostra o que falta', async () => {
    const { fixture, recebidos, interno } = await montar({});

    await submeter(fixture, interno);

    expect(recebidos).toEqual([]);
    expect(texto(fixture)).toContain('Escolha o tipo de serviço.');
    expect(texto(fixture)).toContain('pelo menos 20 caracteres');
  });

  it('recusa mensagem curta e telefone sem DDD', async () => {
    const { fixture, recebidos, interno } = await montar({});
    interno.formulario.setValue({
      tipo: 'audiencia',
      mensagem: 'curta',
      telefone: '1234',
    });

    await submeter(fixture, interno);

    expect(recebidos).toEqual([]);
    expect(texto(fixture)).toContain('Informe um telefone com DDD');
  });

  it('manda sem telefone quando em branco, limpa o formulario e confirma', async () => {
    const { fixture, recebidos, interno } = await montar({});
    interno.formulario.setValue({
      tipo: 'defesa-processo',
      mensagem: `  ${MENSAGEM_VALIDA}  `,
      telefone: '',
    });

    await submeter(fixture, interno);

    expect(recebidos).toEqual([
      { tipo: 'defesa-processo', mensagem: MENSAGEM_VALIDA },
    ]);
    expect(texto(fixture)).toContain('Solicitação enviada.');
    expect(raiz(fixture).querySelector('textarea')?.value).toBe('');
  });

  it('manda o telefone quando preenchido', async () => {
    const { fixture, recebidos, interno } = await montar({});
    interno.formulario.setValue({
      tipo: 'audiencia',
      mensagem: MENSAGEM_VALIDA,
      telefone: '(61) 99000-0000',
    });

    await submeter(fixture, interno);

    expect(recebidos[0].telefone).toBe('(61) 99000-0000');
  });

  it('409 do limite vira mensagem amigavel', async () => {
    const { fixture, interno } = await montar({
      falhaAoEnviar: new HttpErrorResponse({
        status: 409,
        error: { motivo: 'limite-de-abertos' },
      }),
    });
    interno.formulario.setValue({
      tipo: 'audiencia',
      mensagem: MENSAGEM_VALIDA,
      telefone: '',
    });

    await submeter(fixture, interno);

    expect(texto(fixture)).toContain('Você já tem 3 solicitações em andamento');
    expect(texto(fixture)).not.toContain('Solicitação enviada.');
  });

  it('nao dispara dois envios ao mesmo tempo', async () => {
    const { fixture, recebidos, interno } = await montar({});
    interno.formulario.setValue({
      tipo: 'audiencia',
      mensagem: MENSAGEM_VALIDA,
      telefone: '',
    });

    const primeiro = interno.enviar();
    const segundo = interno.enviar();
    await Promise.all([primeiro, segundo]);
    await fixture.whenStable();

    expect(recebidos).toHaveLength(1);
  });

  it('mensagem longa vem recolhida e abre com "Ler tudo"', async () => {
    const longa = { ...ANTIGA, mensagem: 'palavra '.repeat(60) };
    const { fixture } = await montar({ lista: [longa] });
    const dom = raiz(fixture);

    const alternar = dom.querySelector<HTMLButtonElement>(
      '.solicitacao__alternar',
    );
    expect(alternar?.textContent?.trim()).toBe('Ler tudo');
    expect(
      dom.querySelector('.solicitacao__mensagem--recolhida'),
    ).not.toBeNull();

    alternar?.click();
    fixture.detectChanges();

    expect(dom.querySelector('.solicitacao__mensagem--recolhida')).toBeNull();
    expect(alternar?.getAttribute('aria-expanded')).toBe('true');
  });
});
