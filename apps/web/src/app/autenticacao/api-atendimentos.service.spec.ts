import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiAtendimentosService } from './api-atendimentos.service';

describe('ApiAtendimentosService', () => {
  let api: ApiAtendimentosService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ApiAtendimentosService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lista as solicitacoes do cliente', async () => {
    const promessa = api.listarDoCliente();
    const chamada = http.expectOne('/api/atendimentos');
    expect(chamada.request.method).toBe('GET');
    chamada.flush([]);
    await expect(promessa).resolves.toEqual([]);
  });

  it('manda a solicitacao com tipo, mensagem e telefone', async () => {
    const corpo = {
      tipo: 'audiencia' as const,
      mensagem: 'Preciso de advogado numa audiencia.',
      telefone: '11999998888',
    };
    const promessa = api.solicitar(corpo);
    const chamada = http.expectOne('/api/atendimentos');
    expect(chamada.request.method).toBe('POST');
    expect(chamada.request.body).toEqual(corpo);
    chamada.flush({ id: 'a1' });
    await expect(promessa).resolves.toEqual({ id: 'a1' });
  });

  it('lista a caixa de entrada do administrador', async () => {
    const promessa = api.listarDoAdmin();
    http.expectOne('/api/admin/atendimentos').flush([]);
    await expect(promessa).resolves.toEqual([]);
  });

  it('muda o estado mandando so o estado', async () => {
    const promessa = api.mudarEstado('a/1', 'encerrada');
    const chamada = http.expectOne('/api/admin/atendimentos/a%2F1/estado');
    expect(chamada.request.method).toBe('POST');
    expect(chamada.request.body).toEqual({ estado: 'encerrada' });
    chamada.flush({ id: 'a/1' });
    await expect(promessa).resolves.toEqual({ id: 'a/1' });
  });
});
