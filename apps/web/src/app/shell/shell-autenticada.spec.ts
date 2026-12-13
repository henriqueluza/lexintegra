import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { SessaoService } from '../autenticacao/sessao.service';
import { AvisosDoAdvogadoService } from '../comum/avisos-do-advogado';
import { ShellAutenticada } from './shell-autenticada';

/** O dublê do aviso ativo: o numero e quantas vezes ligou e desligou. */
const avisos = {
  total: signal(0),
  inicios: 0,
  paradas: 0,
  iniciar(): void {
    avisos.inicios += 1;
  },
  parar(): void {
    avisos.paradas += 1;
  },
};

function montar(
  usuario: {
    nome: string | null;
    email: string | null;
  } | null,
  perfil: 'cliente' | 'advogado' | 'admin' | null = 'cliente',
): {
  fixture: ComponentFixture<ShellAutenticada>;
  saidas: number;
  destinos: string[];
} {
  const estado = { saidas: 0 };
  const destinos: string[] = [];

  TestBed.configureTestingModule({
    imports: [ShellAutenticada],
    providers: [
      provideRouter([]),
      { provide: AvisosDoAdvogadoService, useValue: avisos },
      {
        provide: SessaoService,
        useValue: {
          usuario: () => usuario,
          perfil: () => perfil,
          sair: () => {
            estado.saidas += 1;
            return Promise.resolve();
          },
        },
      },
    ],
  });

  const router = TestBed.inject(Router);
  jest.spyOn(router, 'navigateByUrl').mockImplementation((url) => {
    destinos.push(String(url));
    return Promise.resolve(true);
  });

  const fixture = TestBed.createComponent(ShellAutenticada);
  fixture.detectChanges();
  return {
    fixture,
    get saidas() {
      return estado.saidas;
    },
    destinos,
  };
}

beforeEach(() => {
  avisos.total.set(0);
  avisos.inicios = 0;
  avisos.paradas = 0;
});

/*
 * Bloco C (resposta 4.5 de 04/12/2026): o advogado tem ciencia da mensagem do
 * cliente enquanto esta logado. O numero mora no item "Demandas".
 */
describe('ShellAutenticada: aviso ativo do advogado', () => {
  it('liga a consulta so para o advogado', () => {
    montar({ nome: 'Ana', email: 'ana@x.test' }, 'advogado');
    expect(avisos.inicios).toBe(1);
  });

  it.each(['cliente', 'admin'] as const)(
    'nao consulta nada para %s',
    (perfil) => {
      montar({ nome: 'Ana', email: 'ana@x.test' }, perfil);
      expect(avisos.inicios).toBe(0);
    },
  );

  it('mostra o numero no item Demandas, com a frase para o leitor de tela', () => {
    avisos.total.set(2);
    const { fixture } = montar(
      { nome: 'Ana', email: 'ana@x.test' },
      'advogado',
    );

    const item = (
      [
        ...fixture.nativeElement.querySelectorAll('.shell__link'),
      ] as HTMLElement[]
    ).find((link) => link.textContent?.includes('Demandas'));

    expect(item?.querySelector('.shell__avisos')?.textContent?.trim()).toBe(
      '2',
    );
    expect(item?.textContent).toContain('2 mensagens novas do cliente');
  });

  it('sem mensagem nova, nao ha numero', () => {
    const { fixture } = montar(
      { nome: 'Ana', email: 'ana@x.test' },
      'advogado',
    );
    expect(fixture.nativeElement.querySelector('.shell__avisos')).toBeNull();
  });

  it('desliga a consulta quando a shell sai de cena', () => {
    const { fixture } = montar(
      { nome: 'Ana', email: 'ana@x.test' },
      'advogado',
    );
    fixture.destroy();
    expect(avisos.paradas).toBe(1);
  });
});

describe('ShellAutenticada', () => {
  /**
   * A unica coisa estrutural que a shell faz. Se o atributo sumir, toda a area
   * autenticada volta a renderizar na Direcao A (Catedra), e o sintoma seria
   * "as cores ficaram estranhas" — nao um teste vermelho, sem esta asercao.
   */
  it('declara a Direcao B (Pauta) no proprio elemento raiz', () => {
    const { fixture } = montar({ nome: 'Ana', email: 'ana@x.test' });
    const raiz = fixture.nativeElement.querySelector('.shell') as HTMLElement;

    expect(raiz.getAttribute('data-direcao')).toBe('pauta');
  });

  it('mostra o nome quando ha nome', () => {
    const { fixture } = montar({ nome: 'Ana Souza', email: 'ana@x.test' });
    expect(fixture.nativeElement.textContent).toContain('Ana Souza');
  });

  it('cai no e-mail quando nao ha nome', () => {
    const { fixture } = montar({ nome: null, email: 'ana@x.test' });
    expect(fixture.nativeElement.textContent).toContain('ana@x.test');
  });

  it('nao mostra identidade nenhuma sem sessao', () => {
    const { fixture } = montar(null);
    const rotulo = fixture.nativeElement.querySelector(
      '.shell__usuario',
    ) as HTMLElement;
    expect(rotulo.textContent?.trim()).toBe('');
  });

  it('sai e volta para a entrada', async () => {
    const cenario = montar({ nome: 'Ana', email: 'ana@x.test' });
    const botao = cenario.fixture.nativeElement.querySelector(
      '.shell__sair',
    ) as HTMLButtonElement;

    botao.click();
    await cenario.fixture.whenStable();

    expect(cenario.saidas).toBe(1);
    expect(cenario.destinos).toEqual(['/entrar']);
  });
});

describe('navegacao da shell', () => {
  /**
   * Ate a Etapa 4 nao havia navegacao: uma pagina por area. Com quatro telas
   * administrativas, sem menu o administrador so chegaria as demais digitando a
   * URL.
   */
  it('oferece as doze secoes administrativas ao admin', () => {
    const { fixture } = montar(
      { nome: 'Marcos', email: 'admin@x.test' },
      'admin',
    );
    const links = [
      ...fixture.nativeElement.querySelectorAll('.shell__link'),
    ] as HTMLAnchorElement[];

    expect(links.map((link) => link.textContent?.trim())).toEqual([
      'Distribuição',
      /* Servico fora do catalogo (13/12/2026). */
      'Atendimentos',
      /* Lote de novembro, ajuste 5. */
      'Andamento',
      'Clientes',
      'Advogados',
      'Produtos',
      /* Etapa 8: as devolucoes feitas por fora do gateway. */
      'Estornos',
      /* B2, decisoes.md 5.5. */
      'Administradores',
      /* O grupo do fim e diagnostico, visitado quando algo deu errado. */
      'Contestações',
      'Pagamentos',
      'Entregas',
      /* Etapa 10, arquitetura 7.2: a fila de reunioes sem sala. */
      'Reuniões',
    ]);
  });

  /**
   * O advogado ganhou duas telas na Etapa 9 — demandas e grade semanal — e a
   * agenda na Etapa 10. Ela fica ENTRE as duas: e o que ele olha todo dia,
   * enquanto a grade e o que ele publica toda segunda.
   */
  it('oferece as tres secoes do advogado', () => {
    const { fixture } = montar(
      { nome: 'Ana', email: 'ana@x.test' },
      'advogado',
    );
    const links = [
      ...fixture.nativeElement.querySelectorAll('.shell__link'),
    ] as HTMLAnchorElement[];

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/advogado/demandas',
      /* Desde 07/10/2026 a agenda do mes inclui a disponibilidade. */
      '/advogado/agenda',
    ]);
  });

  /**
   * O CLIENTE GANHOU MENU no redesign (ADR-22), e nenhum item e de agendamento.
   * A reuniao continua dentro do cartao do pedido: um item "Reunioes" aqui seria
   * a tela de agendamento solta que o criterio de aceite da Etapa 9 proibe.
   */
  it('oferece ao cliente os pedidos e o catalogo, sem agendamento nem ficha solta', () => {
    const { fixture } = montar(
      { nome: 'Clara', email: 'clara@x.test' },
      'cliente',
    );
    const links = [
      ...fixture.nativeElement.querySelectorAll('.shell__link'),
    ] as HTMLAnchorElement[];

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/painel',
      '/servicos',
      /* Servico fora do catalogo (13/12/2026). */
      '/painel/atendimento',
    ]);
    expect(links.map((link) => link.textContent).join(' ')).not.toMatch(
      /reuni|agend/i,
    );
  });

  it('nao mostra navegacao sem perfil', () => {
    const { fixture } = montar({ nome: 'Clara', email: 'clara@x.test' }, null);

    expect(fixture.nativeElement.querySelector('.shell__nav')).toBeNull();
  });

  it('mostra as iniciais da pessoa', () => {
    const { fixture } = montar(
      { nome: 'Ana Maria Souza', email: 'ana@x.test' },
      'cliente',
    );

    expect(
      fixture.nativeElement
        .querySelector('.shell__avatar')
        ?.textContent?.trim(),
    ).toBe('AS');
  });

  /**
   * Esconder link nao e controle de acesso — quem protege sao os guards de
   * `canMatch` e o `@Perfis('admin')` da API. Este teste existe para que ninguem
   * leia a ausencia do menu como se fosse protecao.
   */
  it('aponta para as rotas reais, sem depender do menu para proteger', () => {
    const { fixture } = montar(
      { nome: 'Marcos', email: 'admin@x.test' },
      'admin',
    );
    const links = [
      ...fixture.nativeElement.querySelectorAll('.shell__link'),
    ] as HTMLAnchorElement[];

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/admin/distribuicao',
      '/admin/atendimentos',
      '/admin/andamento',
      '/admin/clientes',
      '/admin/advogados',
      '/admin/produtos',
      '/admin/estornos',
      '/admin/administradores',
      '/admin/contestacoes',
      '/admin/pagamentos',
      '/admin/entregas',
      '/admin/reunioes',
    ]);
  });
});
