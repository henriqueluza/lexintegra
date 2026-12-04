import { Module } from '@nestjs/common';
import { ClientesModule } from '../clientes/clientes.module.js';
import { AcessoPedidoModule } from '../pedidos/acesso.module.js';
import { FichasAnterioresService } from './anteriores.service.js';
import {
  FichasAdminController,
  FichasAdvogadoController,
  FichasClienteController,
} from './fichas.controller.js';
import { FichasService } from './fichas.service.js';

/**
 * A ficha por pedido (Bloco B do lote de novembro de 2026). Substitui o modulo
 * `anamnese/`, que gravava uma ficha por cliente: as fichas antigas continuam
 * legiveis por `FichasAnterioresService`.
 */
@Module({
  imports: [AcessoPedidoModule, ClientesModule],
  controllers: [
    FichasClienteController,
    FichasAdvogadoController,
    FichasAdminController,
  ],
  providers: [FichasService, FichasAnterioresService],
})
export class FichasModule {}
