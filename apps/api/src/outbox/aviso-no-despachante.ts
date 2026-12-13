import type { EmailRedigido } from '../email/email-transport.js';
import {
  mensagemDeDocumentoDisponivel,
  mensagemDePedidoNovo,
  mensagemDeSolicitacaoDeAtendimento,
} from '../email/textos-de-aviso.js';
import type { RegistroOutbox } from './evento.js';
import { urlDaAplicacao } from './link-de-senha.js';

export const TIPOS_DE_AVISO = [
  'pedido-novo',
  'documento-disponivel',
  'solicitacao-atendimento',
] as const;

export type TipoDeAviso = (typeof TIPOS_DE_AVISO)[number];

export function ehAviso(tipo: string): tipo is TipoDeAviso {
  return (TIPOS_DE_AVISO as readonly string[]).includes(tipo);
}

/**
 * Os dois avisos do Bloco C (04/12/2026) e o da solicitacao de atendimento
 * (13/12/2026), montados para o despachante. Fora de
 * `despachante.service.ts` pelo mesmo motivo de `sala-no-despachante.ts`: o
 * despachante orquestra, e o texto de cada efeito mora ao lado.
 *
 * O que o texto precisa ja esta no registro — o resumo da compra, o nome do
 * servico —, e sem ele a entrega FALHA em vez de mandar um aviso vazio: o
 * painel de entregas mostra o registro, e o reenvio manual existe para isso.
 */
export function mensagemDoAviso(
  registro: RegistroOutbox & { readonly tipo: TipoDeAviso },
): Pick<EmailRedigido, 'assunto' | 'corpoTexto' | 'acao'> {
  if (registro.tipo === 'pedido-novo') {
    if (registro.compra === undefined) {
      throw new Error('registro de pedido novo sem o resumo da compra');
    }
    return mensagemDePedidoNovo(registro.compra, urlDaAplicacao());
  }

  if (registro.tipo === 'solicitacao-atendimento') {
    if (registro.atendimento === undefined) {
      throw new Error('registro de solicitacao de atendimento sem referencia');
    }
    return mensagemDeSolicitacaoDeAtendimento(
      registro.atendimento,
      urlDaAplicacao(),
    );
  }

  if (registro.documento === undefined) {
    throw new Error('registro de documento disponivel sem referencia');
  }
  return mensagemDeDocumentoDisponivel(registro.documento, urlDaAplicacao());
}
