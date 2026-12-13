import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type {
  AtendimentoDoAdmin,
  EstadoDoAtendimento,
} from 'shared/esquemas/atendimento';
import { ApiAtendimentosService } from '../../autenticacao/api-atendimentos.service';
import { AdminAtendimentos } from './admin-atendimentos';

function caso(
  id: string,
  estado: EstadoDoAtendimento,
  resto: Partial<AtendimentoDoAdmin> = {},
): AtendimentoDoAdmin {
  return {
    id,
    tipo: 'defesa-processo',
    mensagem: `Mensagem do caso ${id}.`,
    estado,
    criadoEm: '2026-12-10T15:00:00.000Z',
    clienteId: `c-${id}`,
    nome: `Cliente ${id}`,
    email: `${id}@x.test`,
    telefone: '61990000000',
    atualizadoEm: null,
    ...resto,
  };
}

const NOVA = caso('n1', 'nova');
const EM_ATENDIMENTO = caso('e1', 'em_atendimento', { telefone: null });
const ENCERRADA = caso('x1', 'encerrada');

async function montar(opcoes: {
  lista?: AtendimentoDoAdmin[] | Error;
  falhaAoMudar?: unknown;
}): Promise<{
  fixture: ComponentFixture<AdminAtendimentos>;
  chamadas: string[];
}> {
  const chamadas: string[] = [];
  TestBed.configureTestingModule({
    imports: [AdminAtendimentos],
    providers: [
      {
        provide: ApiAtendimentosService,
        useValue: {
          listarDoAdmin: () => {
            const lista = opcoes.lista ?? [NOVA, EM_ATENDIMENTO, ENCERRADA];
            return lista instanceof Error
              ? Promise.reject(lista)
              : Promise.resolve(lista);
          },
          mudarEstado: (id: string, estado: EstadoDoAtendimento) => {
            chamadas.push(`${id} ${estado}`);
            return opcoes.falhaAoMudar === undefined
              ? Promise.resolve(caso(id, estado))
              : Promise.reject(opcoes.falhaAoMudar);
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(AdminAtendimentos);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, chamadas };
}

function raiz(fixture: ComponentFixture<AdminAtendimentos>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function texto(fixture: ComponentFixture<AdminAtendimentos>): string {
  return raiz(fixture).textContent ?? '';
}

/** Botao de acao de um caso (o filtro tem rotulos iguais, por isso o escopo). */
function acao(
  fixture: ComponentFixture<AdminAtendimentos>,
  rotulo: string,
): HTMLButtonElement {
  const achado = [
    ...raiz(fixture).querySelectorAll('.caso__acoes button'),
  ].find((b) => b.textContent?.trim() === rotulo);
  if (achado === undefined) throw new Error(`sem acao ${rotulo}`);
  return achado as HTMLButtonElement;
}

function botao(
  fixture: ComponentFixture<AdminAtendimentos>,
  rotulo: string,
): HTMLButtonElement {
  const achado = [...raiz(fixture).querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === rotulo,
  );
  if (achado === undefined) throw new Error(`sem botao ${rotulo}`);
  return achado;
}

describe('AdminAtendimentos', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('mostra por padrao so as nao encerradas', async () => {
    const { fixture } = await montar({});

    expect(texto(fixture)).toContain('Cliente n1');
    expect(texto(fixture)).toContain('Cliente e1');
    expect(texto(fixture)).not.toContain('Cliente x1');
  });

  it('o filtro "Encerradas" mostra as encerradas', async () => {
    const { fixture } = await montar({});

    botao(fixture, 'Encerradas').click();
    fixture.detectChanges();

    expect(texto(fixture)).toContain('Cliente x1');
    expect(texto(fixture)).not.toContain('Cliente n1');
  });

  it('o filtro "Todas" mostra tudo', async () => {
    const { fixture } = await montar({});

    botao(fixture, 'Todas').click();
    fixture.detectChanges();

    expect(raiz(fixture).querySelectorAll('.caso')).toHaveLength(3);
  });

  it('mostra e-mail como mailto e telefone formatado como tel', async () => {
    const { fixture } = await montar({});
    const links = [
      ...raiz(fixture).querySelectorAll<HTMLAnchorElement>('.caso__contato'),
    ];

    expect(links[0].getAttribute('href')).toBe('mailto:n1@x.test');
    expect(links[1].getAttribute('href')).toBe('tel:+5561990000000');
    expect(links[1].textContent?.trim()).toBe('(61) 99000-0000');
  });

  it('sem telefone, so o e-mail', async () => {
    const { fixture } = await montar({ lista: [EM_ATENDIMENTO] });

    expect(raiz(fixture).querySelectorAll('.caso__contato')).toHaveLength(1);
  });

  it('sem solicitacoes, mostra o estado vazio', async () => {
    const { fixture } = await montar({ lista: [] });

    expect(texto(fixture)).toContain('Nenhuma solicitação neste filtro.');
  });

  it('falha ao listar fica na tela', async () => {
    const { fixture } = await montar({ lista: new Error('x') });

    expect(texto(fixture)).toContain('Não foi possível carregar');
  });

  it('cada estado oferece so as suas acoes', async () => {
    const { fixture } = await montar({});
    const [primeiro, segundo] = [...raiz(fixture).querySelectorAll('.caso')];

    const rotulos = (el: Element): string[] =>
      [...el.querySelectorAll('.caso__acoes button')].map((b) =>
        (b.textContent ?? '').trim(),
      );
    expect(rotulos(primeiro)).toEqual(['Em atendimento', 'Encerrar']);
    expect(rotulos(segundo)).toEqual(['Encerrar']);

    botao(fixture, 'Todas').click();
    fixture.detectChanges();
    expect(acao(fixture, 'Reabrir')).toBeDefined();
  });

  it('muda o estado e atualiza o cartao', async () => {
    const { fixture, chamadas } = await montar({});

    acao(fixture, 'Em atendimento').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(chamadas).toEqual(['n1 em_atendimento']);
    expect(raiz(fixture).querySelectorAll('.caso')[0].textContent).toContain(
      'Encerrar',
    );
  });

  it('encerrar tira o caso do filtro padrao', async () => {
    const { fixture, chamadas } = await montar({ lista: [EM_ATENDIMENTO] });

    acao(fixture, 'Encerrar').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(chamadas).toEqual(['e1 encerrada']);
    expect(texto(fixture)).toContain('Nenhuma solicitação neste filtro.');
  });

  it('falha ao mudar o estado aparece na tela e mantem o caso', async () => {
    const { fixture } = await montar({
      falhaAoMudar: new HttpErrorResponse({ status: 404 }),
    });

    acao(fixture, 'Em atendimento').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(texto(fixture)).toContain('Este item não existe mais.');
    expect(texto(fixture)).toContain('Cliente n1');
  });
});
