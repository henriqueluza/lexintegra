import type { FieldValue, Timestamp } from 'firebase-admin/firestore';
import {
  MOTIVO_DA_FICHA_FECHADA,
  type FichaAnamnese,
  type MotivoFichaFechada,
} from 'shared';
import { ConflictException } from '@nestjs/common';

/**
 * A ficha por pedido gravada (Bloco B do lote de novembro de 2026).
 *
 * MORA EM `pedidos/{id}/ficha/atual`, e nao num campo do pedido: o pedido e
 * lido em toda tela (cartao, caixa de entrada, andamento), e a ficha tem
 * faturamento, passivo e autuacoes. Subcolecao e o mesmo motivo de
 * `clientes/{uid}/anamnese`: leitura do pedido nao arrasta a ficha, e a
 * eliminacao tem caminho proprio (`lgpd/mapa.ts`, grupo `fichas`).
 *
 * UM DOCUMENTO SO, reescrito a cada correcao enquanto a janela esta aberta, sem
 * historico: ate a atribuicao, ninguem do escritorio trabalhou sobre a ficha, e
 * depois dela a ficha nao muda mais. `edicoes` conta as gravacoes, para a
 * exportacao do titular e para quem investigar dizer "foi corrigida".
 */
export const SUBCOLECAO_FICHA = 'ficha';
export const ID_DA_FICHA = 'atual';
export const MODELO_FICHA_DO_PEDIDO = 'pedido-v1';

export interface DocumentoFicha {
  clienteId: string;
  modelo: typeof MODELO_FICHA_DO_PEDIDO;
  /** Qual parte fixa respondeu: `definitiva-v1` (`shared/anamnese`). */
  modeloFixo: string;
  fixa: FichaAnamnese;
  /** Respostas as perguntas do SNAPSHOT do pedido, pelo id da pergunta. */
  servico: Record<string, string | string[]>;
  edicoes: number;
  criadoEm: Timestamp | FieldValue;
  atualizadoEm: Timestamp | FieldValue;
}

/** O 409 com o motivo, no mesmo formato de `pedidos/pausa.ts`. */
export function conflitoDaFicha(motivo: MotivoFichaFechada): ConflictException {
  return new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    message: MOTIVO_DA_FICHA_FECHADA[motivo],
    motivo,
  });
}
