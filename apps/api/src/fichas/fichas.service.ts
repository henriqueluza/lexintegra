import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  FieldValue,
  Timestamp,
  type DocumentReference,
  type Firestore,
} from 'firebase-admin/firestore';
import {
  MODELO_ANAMNESE,
  TITULO_DAS_PERGUNTAS_DO_SERVICO,
  camposDoServico,
  esquemaFichaDoPedido,
  motivoDaFichaFechada,
  perguntasDoServicoDe,
  secoesDaFichaFixa,
  type FichaDoPedidoLeitura,
  type FichaDoPedidoParaCliente,
  type MotivoFichaFechada,
  type SecaoDaFicha,
} from 'shared';
import { FIRESTORE } from '../firebase/firebase.module.js';
import {
  AcessoPedidoService,
  type QuemAcessa,
} from '../pedidos/acesso.service.js';
import {
  COLECAO_PEDIDOS,
  contestacaoAberta,
  fichaFechadaNoPedido,
  situacaoDe,
  type DocumentoPedido,
} from '../pedidos/pedido.js';
import { ZodPipe } from '../validacao/zod.pipe.js';
import { FichasAnterioresService } from './anteriores.service.js';
import {
  ID_DA_FICHA,
  MODELO_FICHA_DO_PEDIDO,
  SUBCOLECAO_FICHA,
  conflitoDaFicha,
  type DocumentoFicha,
} from './ficha.js';

function motivoDe(pedido: DocumentoPedido): MotivoFichaFechada | null {
  return motivoDaFichaFechada({
    situacao: situacaoDe(pedido),
    fichaFechada: fichaFechadaNoPedido(pedido),
    contestacaoAberta: contestacaoAberta(pedido),
  });
}

function paraIso(valor: unknown): string | null {
  return valor instanceof Timestamp ? valor.toDate().toISOString() : null;
}

function referenciaDaFicha(pedido: DocumentReference): DocumentReference {
  return pedido.collection(SUBCOLECAO_FICHA).doc(ID_DA_FICHA);
}

/**
 * A ficha por pedido (Bloco B do lote de novembro de 2026; respostas do
 * escritorio de 04/12/2026, itens 3.1 a 3.5).
 *
 * TRES LEITORES E UM ESCRITOR. O cliente dono le e grava, e so enquanto a
 * janela esta aberta (`motivoDaFichaFechada`, conferida DENTRO da transacao que
 * grava, contra o pedido lido ali — a atribuicao escreve no mesmo documento,
 * entao as duas nao se cruzam). O advogado atribuido e o administrador so
 * leem. Quem pode ler o pedido e `AcessoPedidoService`, a mesma regra das
 * observacoes e dos anexos: 404 para pedido alheio, sem confirmar que existe.
 *
 * O CONTEUDO NAO ENTRA EM LOG (AGENTS.md, LGPD): o log diz so que houve
 * gravacao, e de qual pedido.
 */
@Injectable()
export class FichasService {
  private readonly log = new Logger('Fichas');

  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    private readonly acesso: AcessoPedidoService,
    private readonly anteriores: FichasAnterioresService,
  ) {}

  async paraCliente(
    pedidoId: string,
    clienteId: string,
  ): Promise<FichaDoPedidoParaCliente> {
    const { referencia, pedido } = await this.acesso.exigir(pedidoId, {
      uid: clienteId,
      perfil: 'cliente',
    });
    const documento = await referenciaDaFicha(referencia).get();
    const ficha = documento.exists
      ? (documento.data() as DocumentoFicha)
      : null;

    const [sugestao, preenchimento, leitura] = await Promise.all([
      ficha === null ? this.anteriores.ultimaFixa(clienteId) : null,
      this.anteriores.preenchimento(clienteId),
      this.montarLeitura(pedido, ficha),
    ]);

    return {
      pedidoId,
      produto: pedido.snapshot.nome,
      motivo: motivoDe(pedido),
      perguntasDoServico: perguntasDoServicoDe(pedido.snapshot),
      respostas:
        ficha === null ? null : { fixa: ficha.fixa, servico: ficha.servico },
      sugestao,
      preenchimento,
      leitura,
    };
  }

  /**
   * Cria ou corrige a ficha do pedido. O corpo e validado contra as perguntas
   * DO SNAPSHOT deste pedido (regra inviolavel 5), e nao as do produto vivo.
   *
   * `corpo` chega cru porque o schema depende do pedido; quem valida e o
   * mesmo `ZodPipe` das outras rotas, com o mesmo formato de erro por campo.
   */
  async gravar(
    pedidoId: string,
    clienteId: string,
    corpo: unknown,
  ): Promise<FichaDoPedidoParaCliente> {
    const referencia = this.db.collection(COLECAO_PEDIDOS).doc(pedidoId);

    await this.db.runTransaction(async (transacao) => {
      const lido = await transacao.get(referencia);
      const pedido = lido.data() as DocumentoPedido | undefined;
      if (pedido === undefined || pedido.clienteId !== clienteId) {
        throw new NotFoundException('Pedido nao encontrado.');
      }
      const fichaRef = referenciaDaFicha(referencia);
      const anterior = await transacao.get(fichaRef);

      const motivo = motivoDe(pedido);
      if (motivo !== null) throw conflitoDaFicha(motivo);

      const ficha = new ZodPipe(
        esquemaFichaDoPedido(perguntasDoServicoDe(pedido.snapshot)),
      ).transform(corpo);
      const antes = anterior.data() as DocumentoFicha | undefined;
      const agora = FieldValue.serverTimestamp();

      const documento: DocumentoFicha = {
        clienteId,
        modelo: MODELO_FICHA_DO_PEDIDO,
        modeloFixo: MODELO_ANAMNESE,
        fixa: {
          respostas: { ...ficha.fixa.respostas },
          outros: { ...ficha.fixa.outros },
        },
        servico: { ...ficha.servico } as Record<string, string | string[]>,
        edicoes: (antes?.edicoes ?? 0) + 1,
        criadoEm: antes?.criadoEm ?? agora,
        atualizadoEm: agora,
      };
      transacao.set(fichaRef, documento);
      if (pedido.fichaPreenchidaEm === undefined) {
        transacao.update(referencia, { fichaPreenchidaEm: agora });
      }
    });

    this.log.log(`ficha do pedido ${pedidoId} gravada`);
    return this.paraCliente(pedidoId, clienteId);
  }

  /** O advogado atribuido e o administrador: so leitura. */
  async leitura(
    pedidoId: string,
    quem: QuemAcessa,
  ): Promise<FichaDoPedidoLeitura> {
    const { referencia, pedido } = await this.acesso.exigir(pedidoId, quem);
    const documento = await referenciaDaFicha(referencia).get();
    return this.montarLeitura(
      pedido,
      documento.exists ? (documento.data() as DocumentoFicha) : null,
    );
  }

  /**
   * A ficha deste pedido; sem ela, a ficha por cliente anterior a 04/12/2026
   * (pedidos antigos, e o pedido novo de quem ainda nao preencheu a dele).
   */
  private async montarLeitura(
    pedido: DocumentoPedido,
    ficha: DocumentoFicha | null,
  ): Promise<FichaDoPedidoLeitura> {
    if (ficha !== null) {
      const perguntas = perguntasDoServicoDe(pedido.snapshot);
      const servico: SecaoDaFicha[] =
        perguntas.length === 0
          ? []
          : [
              {
                titulo: TITULO_DAS_PERGUNTAS_DO_SERVICO,
                campos: camposDoServico(perguntas, ficha.servico),
              },
            ];
      return {
        origem: 'pedido',
        secoes: [...servico, ...secoesDaFichaFixa(ficha.fixa)],
        atualizadaEm: paraIso(ficha.atualizadoEm),
      };
    }

    const secoes = await this.anteriores.secoesPorCliente(pedido.clienteId);
    return {
      origem: secoes.length === 0 ? 'nenhuma' : 'anterior',
      secoes,
      atualizadaEm: null,
    };
  }
}
