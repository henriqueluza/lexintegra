import { Body, Controller, Get, HttpCode, Param, Put } from '@nestjs/common';
import type { FichaDoPedidoLeitura, FichaDoPedidoParaCliente } from 'shared';
import { Perfis, UsuarioAtual } from '../autenticacao/decoradores.js';
import type { UsuarioAutenticado } from '../autenticacao/usuario.js';
import { FichasService } from './fichas.service.js';

/**
 * A ficha por pedido, um controlador por perfil (como `pedidos/`): `@Perfis`
 * na CLASSE (regra inviolavel 18), entao rota nova aqui nasce restrita.
 *
 * NENHUMA ROTA RECEBE O UID. Ele sai do token; o id do caminho e o do pedido,
 * e quem confere se o pedido e da pessoa e o servico (404 para o alheio).
 */
@Perfis('cliente')
@Controller('pedidos')
export class FichasClienteController {
  constructor(private readonly fichas: FichasService) {}

  @Get(':pedidoId/ficha')
  obter(
    @Param('pedidoId') pedidoId: string,
    @UsuarioAtual() cliente: UsuarioAutenticado,
  ): Promise<FichaDoPedidoParaCliente> {
    return this.fichas.paraCliente(pedidoId, cliente.uid);
  }

  /**
   * `PUT`: a ficha e um recurso so por pedido, criado na primeira gravacao e
   * substituido nas correcoes, ate a atribuicao fechar a janela (409 com o
   * `motivo`). O corpo e validado no servico, contra o snapshot do pedido.
   */
  @Put(':pedidoId/ficha')
  @HttpCode(200)
  gravar(
    @Param('pedidoId') pedidoId: string,
    @Body() corpo: unknown,
    @UsuarioAtual() cliente: UsuarioAutenticado,
  ): Promise<FichaDoPedidoParaCliente> {
    return this.fichas.gravar(pedidoId, cliente.uid, corpo);
  }
}

/**
 * O advogado le a ficha da demanda ATRIBUIDA a ele, so para consulta
 * (resposta 3.5 do escritorio). Nao ha escrita para este perfil.
 */
@Perfis('advogado')
@Controller('advogado/pedidos')
export class FichasAdvogadoController {
  constructor(private readonly fichas: FichasService) {}

  @Get(':pedidoId/ficha')
  obter(
    @Param('pedidoId') pedidoId: string,
    @UsuarioAtual() advogado: UsuarioAutenticado,
  ): Promise<FichaDoPedidoLeitura> {
    return this.fichas.leitura(pedidoId, advogado);
  }
}

/**
 * O administrador le a ficha de qualquer pedido: "mantenha disponivel qualquer
 * informacao estrategica para venda" (resposta 3.5). So leitura.
 */
@Perfis('admin')
@Controller('admin/pedidos')
export class FichasAdminController {
  constructor(private readonly fichas: FichasService) {}

  @Get(':pedidoId/ficha')
  obter(
    @Param('pedidoId') pedidoId: string,
    @UsuarioAtual() admin: UsuarioAutenticado,
  ): Promise<FichaDoPedidoLeitura> {
    return this.fichas.leitura(pedidoId, admin);
  }
}
