import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  FieldValue,
  type CollectionReference,
  type Firestore,
  type Transaction,
} from 'firebase-admin/firestore';
import {
  MAXIMO_DE_ATENDIMENTOS_ABERTOS,
  type AtendimentoDoAdmin,
  type AtendimentoDoCliente,
  type AtendimentoValidado,
  type EstadoDoAtendimento,
} from 'shared';
import { COLECAO_ADMINISTRADORES } from '../administradores/administradores.service.js';
import { auditar, registrarConsulta } from '../auditoria/auditoria.js';
import { COLECAO_CLIENTES, type DocumentoCliente } from '../clientes/cliente.js';
import { FIRESTORE } from '../firebase/firebase.module.js';
import { EnfileiradorDeEventos } from '../outbox/enfileirador.service.js';
import type { NovoEvento } from '../outbox/evento.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { agora as agora_ } from '../relogio.js';
import {
  COLECAO_ATENDIMENTOS,
  idDoAtendimento,
  maisRecentesPrimeiro,
  paraAdmin,
  paraCliente,
  type DocumentoAtendimento,
} from './atendimento.js';

/** Teto da lista do administrador, como o do andamento: sem paginacao ainda. */
export const TETO_DA_LISTA = 200;

/**
 * O 409 do limite diz o `motivo`, como o cancelamento e a ficha: a tela
 * escolhe o texto pelo motivo, e nao pela mensagem.
 */
export const MOTIVO_LIMITE_DE_ABERTOS = 'limite-de-abertos';

/**
 * O que a transacao devolve. `administradores` e `null` quando a solicitacao ja
 * existia (o duplo clique): nada foi escrito, e nao ha o que registrar.
 */
interface ResultadoDaSolicitacao {
  readonly atendimento: AtendimentoDoCliente;
  readonly ids: readonly string[];
  readonly administradores: number | null;
}

/** Quem chama: o uid e o e-mail saem do TOKEN, nunca do corpo. */
export interface Solicitante {
  readonly uid: string;
  readonly email: string | null;
}

/**
 * A solicitacao de atendimento (pedido do escritorio de 13/12/2026).
 *
 * O CLIENTE ENVIA E LE AS PROPRIAS; o administrador le todas e muda o estado.
 * Nenhuma rota apaga, e nenhuma edita a mensagem: o que o cliente pediu fica
 * como ele escreveu, e a eliminacao e a da LGPD.
 *
 * O AVISO NASCE NA MESMA TRANSACAO da solicitacao (regra inviolavel 3): um por
 * administrador ATIVO, lido ali dentro, como o `pedido-novo`. O e-mail leva so
 * o tipo do servico.
 */
@Injectable()
export class AtendimentosService {
  private readonly log = new Logger('Atendimentos');

  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    private readonly outbox: OutboxService,
    private readonly enfileirador: EnfileiradorDeEventos,
  ) {}

  /**
   * Cria a solicitacao, ou devolve a que ja existe com o mesmo id (o duplo
   * clique). Recusa com 409 quando o cliente ja tem
   * `MAXIMO_DE_ATENDIMENTOS_ABERTOS` nao encerradas — conferido DENTRO da
   * transacao, para dois envios simultaneos nao passarem os dois.
   */
  async solicitar(
    solicitante: Solicitante,
    corpo: AtendimentoValidado,
    agora: number = agora_(),
  ): Promise<AtendimentoDoCliente> {
    const id = idDoAtendimento(solicitante.uid, corpo, agora);

    const resultado = await this.db.runTransaction((transacao) =>
      this.transacaoDaSolicitacao(transacao, id, solicitante, corpo),
    );

    /*
     * Depois do commit (regra inviolavel 2). Falha aqui nao desfaz nada: o
     * enfileirador registra e o varredor tenta de novo.
     */
    for (const idDoEvento of resultado.ids) {
      await this.enfileirador.enfileirarPorId(idDoEvento);
    }
    if (resultado.administradores === 0) {
      /*
       * Sem administrador registrado o aviso nao tem a quem ir, mas a
       * solicitacao existe e aparece na tela. Nada do cliente no log.
       */
      this.log.warn(`solicitacao ${id} sem administrador ativo para avisar`, {
        sinal: 'atendimento.sem-administrador',
      });
    }
    if (resultado.administradores !== null) {
      this.log.log(`solicitacao de atendimento ${id} registrada`);
    }
    return resultado.atendimento;
  }

  /** TODA LEITURA ANTES DE TODA ESCRITA, como em `ConfirmacaoService`. */
  private async transacaoDaSolicitacao(
    transacao: Transaction,
    id: string,
    solicitante: Solicitante,
    corpo: AtendimentoValidado,
  ): Promise<ResultadoDaSolicitacao> {
    const referencia = this.colecao().doc(id);
    const existente = await transacao.get(referencia);
    if (existente.exists) {
      return {
        atendimento: paraCliente(id, existente.data() as DocumentoAtendimento),
        ids: [],
        administradores: null,
      };
    }

    const abertos = await this.abertosDoCliente(transacao, solicitante.uid);
    if (abertos >= MAXIMO_DE_ATENDIMENTOS_ABERTOS) {
      throw new ConflictException({
        motivo: MOTIVO_LIMITE_DE_ABERTOS,
        message:
          `Você já tem ${String(MAXIMO_DE_ATENDIMENTOS_ABERTOS)} solicitações ` +
          'esperando resposta. Aguarde o escritório responder a uma delas.',
      });
    }

    const cliente = (
      await transacao.get(
        this.db.collection(COLECAO_CLIENTES).doc(solicitante.uid),
      )
    ).data() as DocumentoCliente | undefined;
    const administradores = await this.administradoresAtivos(transacao);
    const ids = await this.outbox.registrarSeAusenteEmLote(
      transacao,
      avisosDeAtendimento(administradores, id, corpo),
    );

    const documento: DocumentoAtendimento = {
      clienteId: solicitante.uid,
      tipo: corpo.tipo,
      mensagem: corpo.mensagem,
      telefone: corpo.telefone,
      nome: cliente?.nome ?? null,
      email: solicitante.email ?? cliente?.email ?? null,
      estado: 'nova',
      criadoEm: FieldValue.serverTimestamp(),
      atualizadoEm: FieldValue.serverTimestamp(),
    };
    transacao.create(referencia, documento);

    return {
      atendimento: paraCliente(id, documento),
      ids,
      administradores: administradores.length,
    };
  }

  /** As do proprio cliente, mais recentes primeiro. */
  async doCliente(clienteId: string): Promise<AtendimentoDoCliente[]> {
    const consulta = await this.colecao()
      .where('clienteId', '==', clienteId)
      .get();
    return maisRecentesPrimeiro(
      consulta.docs.map((documento) =>
        paraCliente(documento.id, documento.data() as DocumentoAtendimento),
      ),
    );
  }

  /**
   * Todas, para o administrador. LEITURA AUDITADA, como a do andamento: a
   * lista mostra nome, contato e o texto do caso de todos os clientes, e quem
   * olhou fica na trilha antes de a resposta sair.
   */
  async todas(adminUid: string): Promise<AtendimentoDoAdmin[]> {
    const consulta = await this.colecao()
      .orderBy('criadoEm', 'desc')
      .limit(TETO_DA_LISTA)
      .get();
    const lista = consulta.docs.map((documento) =>
      paraAdmin(documento.id, documento.data() as DocumentoAtendimento),
    );
    await registrarConsulta(this.db, {
      acao: 'atendimentos.consultados',
      atorUid: adminUid,
      alvo: 'todos',
      depois: { atendimentos: lista.length },
    });
    return lista;
  }

  /**
   * O administrador muda o estado. Auditado NA MESMA TRANSACAO, com o cliente
   * como `alvo`: e o que faz a mudanca aparecer na exportacao LGPD dele.
   */
  async mudarEstado(
    id: string,
    estado: EstadoDoAtendimento,
    adminUid: string,
  ): Promise<AtendimentoDoAdmin> {
    const referencia = this.colecao().doc(id);
    return this.db.runTransaction(async (transacao) => {
      const atual = await transacao.get(referencia);
      if (!atual.exists) {
        throw new NotFoundException('Solicitação não encontrada.');
      }
      const dados = atual.data() as DocumentoAtendimento;
      if (dados.estado === estado) return paraAdmin(id, dados);

      const mudanca = {
        estado,
        atualizadoEm: FieldValue.serverTimestamp(),
        atualizadoPor: adminUid,
      };
      transacao.update(referencia, mudanca);
      auditar(this.db, transacao, {
        acao: 'atendimento.estado-alterado',
        atorUid: adminUid,
        alvo: dados.clienteId,
        antes: { atendimentoId: id, estado: dados.estado },
        depois: { atendimentoId: id, estado },
      });
      return paraAdmin(id, { ...dados, ...mudanca });
    });
  }

  /**
   * Quantas do cliente nao estao encerradas. A consulta e so por `clienteId`
   * (indice automatico), e o filtro de estado e feito aqui: sao poucas por
   * cliente, e um indice composto seria infraestrutura a mais por nada.
   */
  private async abertosDoCliente(
    transacao: Transaction,
    clienteId: string,
  ): Promise<number> {
    const consulta = await transacao.get(
      this.colecao().where('clienteId', '==', clienteId),
    );
    return consulta.docs.filter(
      (documento) =>
        (documento.data() as DocumentoAtendimento).estado !== 'encerrada',
    ).length;
  }

  /** Como em `ConfirmacaoService`: so o uid sai daqui, lido na transacao. */
  private async administradoresAtivos(
    transacao: Transaction,
  ): Promise<string[]> {
    const consulta = await transacao.get(
      this.db.collection(COLECAO_ADMINISTRADORES).where('ativo', '==', true),
    );
    return consulta.docs.map((documento) => documento.id).sort();
  }

  private colecao(): CollectionReference {
    return this.db.collection(COLECAO_ATENDIMENTOS);
  }
}

/** Um aviso por administrador ativo, com o id e o tipo, e nada do cliente. */
export function avisosDeAtendimento(
  administradores: readonly string[],
  atendimentoId: string,
  corpo: Pick<AtendimentoValidado, 'tipo'>,
): NovoEvento[] {
  return administradores.map((uid) => ({
    tipo: 'solicitacao-atendimento',
    destinatarioUid: uid,
    atendimento: { atendimentoId, tipo: corpo.tipo },
  }));
}
