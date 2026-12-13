import { createHash } from 'node:crypto';
import type { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type {
  AtendimentoDoAdmin,
  AtendimentoDoCliente,
  AtendimentoValidado,
  EstadoDoAtendimento,
  TipoDeAtendimento,
} from 'shared';
import { paraIso } from '../pedidos/pedido.js';

/**
 * A solicitacao de atendimento (pedido do escritorio de 13/12/2026): o cliente
 * pede defesa, acao, audiencia ou diligencia pela plataforma, e nao por
 * WhatsApp. Colecao RAIZ, como `contestacoes`: o administrador lista as de
 * todos os clientes numa tela so.
 *
 * GUARDA DADO DO TITULAR — a mensagem pode trazer detalhe do caso, e o
 * telefone e o nome sao o caminho de resposta. Por isso esta no mapa da LGPD
 * (`lgpd/mapa.ts`, grupo `atendimentos`, pelo `clienteId`), e nada daqui entra
 * em log nem no e-mail de aviso.
 */
export const COLECAO_ATENDIMENTOS = 'solicitacoes-atendimento';

export interface DocumentoAtendimento {
  clienteId: string;
  tipo: TipoDeAtendimento;
  mensagem: string;
  /** So digitos, conferido por `shared/telefone`; `null` quando nao veio. */
  telefone: string | null;
  /**
   * O nome e o e-mail NO MOMENTO do envio: o caminho de resposta que o
   * administrador ve. O e-mail vem do TOKEN, nunca do corpo; o nome, do
   * cadastro do cliente, quando existe.
   */
  nome: string | null;
  email: string | null;
  estado: EstadoDoAtendimento;
  criadoEm: Timestamp | FieldValue;
  atualizadoEm: Timestamp | FieldValue;
  /** Quem mudou o estado por ultimo. Ausente enquanto ninguem mudou. */
  atualizadoPor?: string;
}

/**
 * ID DETERMINISTICO (regra inviolavel 4): o mesmo cliente mandando o mesmo
 * texto, do mesmo tipo, no mesmo dia, cai no mesmo documento — o duplo clique
 * e a reenvio da rede nao viram duas solicitacoes nem dois avisos. O dia entra
 * para que o mesmo texto, reenviado depois de uma solicitacao encerrada, abra
 * outra.
 *
 * E UM HASH, e nao `{uid}_...`: o id vai para o registro do outbox do
 * ADMINISTRADOR, e o uid do cliente la seria dado de um titular guardado no
 * registro de outro.
 */
export function idDoAtendimento(
  clienteId: string,
  corpo: Pick<AtendimentoValidado, 'tipo' | 'mensagem'>,
  agora: number,
): string {
  const dia = new Date(agora).toISOString().slice(0, 10);
  return createHash('sha256')
    .update([clienteId, corpo.tipo, corpo.mensagem, dia].join('\u0000'))
    .digest('hex')
    .slice(0, 32);
}

export function paraCliente(
  id: string,
  dados: DocumentoAtendimento,
): AtendimentoDoCliente {
  return {
    id,
    tipo: dados.tipo,
    mensagem: dados.mensagem,
    estado: dados.estado,
    criadoEm: paraIso(dados.criadoEm),
  };
}

export function paraAdmin(
  id: string,
  dados: DocumentoAtendimento,
): AtendimentoDoAdmin {
  return {
    ...paraCliente(id, dados),
    clienteId: dados.clienteId,
    nome: dados.nome,
    email: dados.email,
    telefone: dados.telefone,
    atualizadoEm: paraIso(dados.atualizadoEm),
  };
}

/**
 * Mais recentes primeiro. O documento recem-criado ainda tem o carimbo como
 * sentinela (`null` no ISO) e vai para o topo: e o que acabou de chegar.
 */
export function maisRecentesPrimeiro<
  T extends { readonly criadoEm: string | null },
>(lista: readonly T[]): T[] {
  return [...lista].sort((a, b) => {
    if (a.criadoEm === b.criadoEm) return 0;
    if (a.criadoEm === null) return -1;
    if (b.criadoEm === null) return 1;
    return a.criadoEm < b.criadoEm ? 1 : -1;
  });
}
