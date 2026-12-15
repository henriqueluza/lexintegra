import { Inject, Injectable } from '@nestjs/common';
import type { Firestore } from 'firebase-admin/firestore';
import type { AvisosDoAdvogado } from 'shared';
import { FIRESTORE } from '../firebase/firebase.module.js';
import {
  COLECAO_PEDIDOS,
  contestacaoAberta,
  type DocumentoPedido,
} from '../pedidos/pedido.js';

const TETO = 200;

/**
 * O aviso ativo do advogado (Bloco C do lote de novembro, resposta 4.5 de
 * 04/12/2026): quantas mensagens do cliente ele ainda nao viu.
 *
 * E A LEITURA QUE O PAINEL FAZ A CADA MINUTO, com a aba visivel, e por isso
 * foi desenhada para custar pouco: DUAS IGUALDADES (`advogadoId` e
 * `temObservacaoNaoVista`), que o Firestore atende sem indice composto, e so
 * os pedidos com mensagem nova voltam. Sem nada novo, uma leitura cobrada por
 * consulta. O numero de cada pedido e mantido por `ObservacoesService` e pela
 * distribuicao; aqui nao se conta nada.
 *
 * SO LEITURA, e so o que e do advogado autenticado (item 2.6.1): o `advogadoId`
 * vem do token, nunca da requisicao. Nao devolve texto, cliente nem servico —
 * o indicador so precisa do numero, e o resto ja chega pela lista de demandas.
 */
@Injectable()
export class AvisosDoAdvogadoService {
  constructor(@Inject(FIRESTORE) private readonly db: Firestore) {}

  async doAdvogado(advogadoId: string): Promise<AvisosDoAdvogado> {
    const pagina = await this.db
      .collection(COLECAO_PEDIDOS)
      .where('advogadoId', '==', advogadoId)
      .where('temObservacaoNaoVista', '==', true)
      .limit(TETO)
      .get();

    const pedidos = pagina.docs
      .map((documento) => ({
        id: documento.id,
        dados: documento.data() as DocumentoPedido,
      }))
      /*
       * Pausado por contestacao, nada no pedido muda — nem o "lido" (regra
       * inviolavel 15). Um aviso que nao pode apagar fica de fora, e volta
       * quando a contestacao fecha.
       */
      .filter(({ dados }) => !contestacaoAberta(dados))
      .map(({ id, dados }) => ({
        pedidoId: id,
        observacoesNaoVistas: Math.max(0, dados.observacoesNaoVistas ?? 0),
      }))
      .filter((pedido) => pedido.observacoesNaoVistas > 0);

    return {
      observacoesNaoVistas: pedidos.reduce(
        (soma, pedido) => soma + pedido.observacoesNaoVistas,
        0,
      ),
      pedidos,
    };
  }
}
