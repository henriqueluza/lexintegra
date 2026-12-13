import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import {
  esquemaEstadoDoAtendimento,
  esquemaNovoAtendimento,
  type AtendimentoDoAdmin,
  type AtendimentoDoCliente,
  type AtendimentoValidado,
  type MudancaDeEstadoDoAtendimento,
} from 'shared';
import { Perfis, UsuarioAtual } from '../autenticacao/decoradores.js';
import type { UsuarioAutenticado } from '../autenticacao/usuario.js';
import { Limite } from '../limite/decoradores.js';
import { ZodPipe } from '../validacao/zod.pipe.js';
import { AtendimentosService } from './atendimentos.service.js';

/**
 * A solicitacao de atendimento do CLIENTE (pedido do escritorio de 13/12/2026).
 *
 * `@Perfis('cliente')` na CLASSE (regra inviolavel 18). Nenhuma rota recebe o
 * uid nem o e-mail: os dois saem do token. Nao ha edicao nem exclusao, e o
 * `controladores.spec.ts` confere a ausencia.
 */
@Perfis('cliente')
@Controller('atendimentos')
export class AtendimentosClienteController {
  constructor(private readonly atendimentos: AtendimentosService) {}

  @Get()
  listar(
    @UsuarioAtual() cliente: UsuarioAutenticado,
  ): Promise<AtendimentoDoCliente[]> {
    return this.atendimentos.doCliente(cliente.uid);
  }

  /**
   * Cada envio vira um e-mail para cada administrador. O limite da rota e o
   * freio por endereco; o teto de solicitacoes abertas, conferido no servico,
   * e o freio por cliente.
   */
  @Post()
  @Limite({ janelaMs: 10 * 60_000, maximo: 5 })
  solicitar(
    @Body(new ZodPipe(esquemaNovoAtendimento)) corpo: AtendimentoValidado,
    @UsuarioAtual() cliente: UsuarioAutenticado,
  ): Promise<AtendimentoDoCliente> {
    return this.atendimentos.solicitar(
      { uid: cliente.uid, email: cliente.email },
      corpo,
    );
  }
}

/**
 * A caixa de entrada do ADMINISTRADOR. `@Perfis('admin')` na CLASSE. A
 * resposta ao cliente sai por fora da plataforma (e-mail ou telefone); aqui o
 * escritorio so marca em que pe a solicitacao esta. Quem mudou sai do token.
 */
@Perfis('admin')
@Controller('admin/atendimentos')
export class AtendimentosAdminController {
  constructor(private readonly atendimentos: AtendimentosService) {}

  @Get()
  listar(
    @UsuarioAtual() admin: UsuarioAutenticado,
  ): Promise<AtendimentoDoAdmin[]> {
    return this.atendimentos.todas(admin.uid);
  }

  @Post(':id/estado')
  @HttpCode(200)
  mudarEstado(
    @Param('id') id: string,
    @Body(new ZodPipe(esquemaEstadoDoAtendimento))
    corpo: MudancaDeEstadoDoAtendimento,
    @UsuarioAtual() admin: UsuarioAutenticado,
  ): Promise<AtendimentoDoAdmin> {
    return this.atendimentos.mudarEstado(id, corpo.estado, admin.uid);
  }
}
