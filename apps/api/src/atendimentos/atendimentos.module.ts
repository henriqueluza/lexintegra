import { Module } from '@nestjs/common';
import {
  AtendimentosAdminController,
  AtendimentosClienteController,
} from './atendimentos.controller.js';
import { AtendimentosService } from './atendimentos.service.js';

/**
 * A solicitacao de atendimento (pedido do escritorio de 13/12/2026): o cliente
 * pede, pela plataforma, um servico fora do catalogo, e o administrador
 * recebe o aviso e a mensagem. O outbox e o enfileirador vem do
 * `OutboxModule`, que e global.
 */
@Module({
  controllers: [AtendimentosClienteController, AtendimentosAdminController],
  providers: [AtendimentosService],
})
export class AtendimentosModule {}
