import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  AtendimentoDoAdmin,
  AtendimentoDoCliente,
  EstadoDoAtendimento,
  NovoAtendimento,
} from 'shared/esquemas/atendimento';

/**
 * As solicitacoes de atendimento (servico fora do catalogo): o cliente manda e
 * acompanha as proprias; o administrador le a caixa de entrada e muda o estado.
 * Um servico so, como `ApiEstornosService`: as duas superficies compartilham o
 * contrato, e quem separa os perfis e o guard da API.
 */
@Injectable({ providedIn: 'root' })
export class ApiAtendimentosService {
  private readonly http = inject(HttpClient);

  listarDoCliente(): Promise<AtendimentoDoCliente[]> {
    return firstValueFrom(
      this.http.get<AtendimentoDoCliente[]>('/api/atendimentos'),
    );
  }

  solicitar(novo: NovoAtendimento): Promise<AtendimentoDoCliente> {
    return firstValueFrom(
      this.http.post<AtendimentoDoCliente>('/api/atendimentos', novo),
    );
  }

  listarDoAdmin(): Promise<AtendimentoDoAdmin[]> {
    return firstValueFrom(
      this.http.get<AtendimentoDoAdmin[]>('/api/admin/atendimentos'),
    );
  }

  mudarEstado(
    id: string,
    estado: EstadoDoAtendimento,
  ): Promise<AtendimentoDoAdmin> {
    return firstValueFrom(
      this.http.post<AtendimentoDoAdmin>(
        `/api/admin/atendimentos/${encodeURIComponent(id)}/estado`,
        { estado },
      ),
    );
  }
}
