import { Controller, Get } from '@nestjs/common';
import type { AvisosDoAdvogado } from 'shared';
import { Perfis, UsuarioAtual } from '../autenticacao/decoradores.js';
import type { UsuarioAutenticado } from '../autenticacao/usuario.js';
import { AvisosDoAdvogadoService } from './avisos.service.js';

/**
 * `GET /api/advogado/avisos` (Bloco C): o numero de mensagens do cliente que o
 * advogado ainda nao viu, para o indicador do menu e do cartao da demanda.
 *
 * SO `GET`, e o `controladores.spec.ts` confere. Fechada por `@Perfis` na
 * classe, e o advogado sai do TOKEN — nenhuma rota aceita o id dele na query.
 * Em controlador proprio, e nao em `advogado/pedidos/avisos`, para nao
 * disputar a rota com `advogado/pedidos/:pedidoId`.
 */
@Perfis('advogado')
@Controller('advogado/avisos')
export class AvisosAdvogadoController {
  constructor(private readonly avisos: AvisosDoAdvogadoService) {}

  @Get()
  obter(
    @UsuarioAtual() advogado: UsuarioAutenticado,
  ): Promise<AvisosDoAdvogado> {
    return this.avisos.doAdvogado(advogado.uid);
  }
}
