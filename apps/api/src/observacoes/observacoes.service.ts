import { Inject, Injectable } from '@nestjs/common';
import {
  FieldValue,
  type DocumentReference,
  type Firestore,
  type Query,
  type QueryDocumentSnapshot,
} from 'firebase-admin/firestore';
import type { NovaObservacao, ObservacaoResumo, Perfil } from 'shared';
import { FIRESTORE } from '../firebase/firebase.module.js';
import { AcessoPedidoService } from '../pedidos/acesso.service.js';
import {
  contestacaoAberta,
  paraIso,
  SUBCOLECAO_OBSERVACOES,
  type DocumentoPedido,
} from '../pedidos/pedido.js';

export type Autor = { readonly uid: string; readonly perfil: Perfil };

interface DocumentoObservacao {
  texto: string;
  autorUid: string;
  autorPerfil: Perfil;
  criadoEm: FieldValue;
}

const TETO = 200;

/**
 * As observacoes do cartao do pedido (item 2.3.3).
 *
 * APPEND-ONLY, E NAO POR SIMPLICIDADE. O advogado trabalha a partir do que o
 * cliente escreveu: se o texto pudesse ser reescrito, "o cliente pediu X" viraria
 * "o cliente sempre pediu Y", sem trilha. Nao ha metodo de edicao nem de
 * exclusao neste servico, e ha teste que defende a ausencia — do mesmo jeito que
 * `ProdutosController` tem teste defendendo a ausencia de `DELETE`.
 *
 * O AVISO ATIVO DO ADVOGADO (Bloco C, resposta 4.5 de 04/12/2026): nenhum
 * e-mail por mensagem, para ninguem. A mensagem do CLIENTE soma um em
 * `observacoesNaoVistas` no pedido, na mesma transacao que a cria, e a leitura
 * do advogado ATRIBUIDO zera o numero. O painel do advogado le o numero por
 * `GET /api/advogado/avisos` (`AvisosDoAdvogadoService`).
 *
 * LGPD: o texto pode trazer detalhe do caso juridico. Ele nao entra em log
 * nenhum, nem em mensagem de erro — este servico nao loga, e a ausencia do
 * `Logger` aqui e a decisao, nao esquecimento.
 */
@Injectable()
export class ObservacoesService {
  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    private readonly acesso: AcessoPedidoService,
  ) {}

  async registrar(
    pedidoId: string,
    autor: Autor,
    dados: NovaObservacao,
  ): Promise<ObservacaoResumo> {
    const { referencia: pedido } = await this.acesso.exigirParaAlterar(
      pedidoId,
      autor,
    );

    /*
     * ID automatico, e nao deterministico. A regra inviolavel 4 pede id
     * deterministico onde a repeticao e reentrega da MESMA operacao — webhook,
     * slot de reuniao. Aqui a repeticao e outra observacao: alguem que escreve
     * duas vezes escreveu duas coisas, e colapsa-las perderia o segundo texto.
     */
    const documento = pedido.collection(SUBCOLECAO_OBSERVACOES).doc();
    const observacao = {
      texto: dados.texto,
      autorUid: autor.uid,
      autorPerfil: autor.perfil,
      criadoEm: FieldValue.serverTimestamp(),
    } satisfies DocumentoObservacao;

    /*
     * A mensagem do cliente e o aviso no pedido saem JUNTOS: nao ha estado em
     * que a mensagem existe e o advogado nao tem como saber. Conta tambem a
     * mensagem escrita antes da distribuicao — quando o pedido chegar ao
     * advogado, ela esta la, nao vista. A do advogado e a do administrador nao
     * acendem nada.
     */
    if (autor.perfil === 'cliente') {
      await this.db.runTransaction((transacao) => {
        transacao.set(documento, observacao);
        transacao.update(pedido, {
          observacoesNaoVistas: FieldValue.increment(1),
          temObservacaoNaoVista: true,
        });
        return Promise.resolve();
      });
    } else {
      await documento.set(observacao);
    }

    return {
      id: documento.id,
      texto: dados.texto,
      autorUid: autor.uid,
      autorPerfil: autor.perfil,
      criadoEm: null,
    };
  }

  async listar(pedidoId: string, quem: Autor): Promise<ObservacaoResumo[]> {
    const { referencia: pedido } = await this.acesso.exigir(pedidoId, quem);
    const consulta = pedido
      .collection(SUBCOLECAO_OBSERVACOES)
      .orderBy('criadoEm')
      .limit(TETO);

    const documentos =
      quem.perfil === 'advogado'
        ? await this.listarEMarcarVistas(pedido, consulta, quem.uid)
        : (await consulta.get()).docs;

    return documentos.map((documento) => {
      const dados = documento.data() as DocumentoObservacao;
      return {
        id: documento.id,
        texto: dados.texto,
        autorUid: dados.autorUid,
        autorPerfil: dados.autorPerfil,
        criadoEm: paraIso(dados.criadoEm),
      };
    });
  }

  /**
   * A leitura do advogado ATRIBUIDO apaga o aviso — e a lista e o zero saem da
   * MESMA TRANSACAO. Sem isso, uma mensagem do cliente gravada entre a leitura
   * da lista e o zero seria apagada sem ter sido mostrada: a transacao le o
   * pedido, e a escrita concorrente do cliente no pedido a faz reexecutar.
   *
   * Nada e escrito quando nao ha o que apagar, nem com o pedido pausado por
   * contestacao (regra inviolavel 15: nada nele muda por caminho nenhum, nem o
   * marcador de leitura). GET com escrita, e de proposito: abrir as observacoes
   * E ver as mensagens, e um segundo pedido do navegador so para "marcar como
   * lido" teria a mesma janela que a transacao fecha.
   */
  private listarEMarcarVistas(
    pedido: DocumentReference,
    consulta: Query,
    advogadoId: string,
  ): Promise<QueryDocumentSnapshot[]> {
    return this.db.runTransaction(async (transacao) => {
      const atual = (await transacao.get(pedido)).data() as
        DocumentoPedido | undefined;
      const lista = await transacao.get(consulta);

      if (
        atual !== undefined &&
        atual.advogadoId === advogadoId &&
        !contestacaoAberta(atual) &&
        (atual.temObservacaoNaoVista === true ||
          (atual.observacoesNaoVistas ?? 0) > 0)
      ) {
        transacao.update(pedido, {
          observacoesNaoVistas: 0,
          temObservacaoNaoVista: false,
        });
      }
      return lista.docs;
    });
  }
}
