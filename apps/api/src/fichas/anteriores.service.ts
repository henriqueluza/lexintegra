import { Inject, Injectable } from '@nestjs/common';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  MODELO_ANAMNESE,
  MODELO_ANAMNESE_PROVISORIA,
  type FichaAnamnese,
  type SecaoDaFicha,
  type SituacaoAnamnese,
} from 'shared';
import {
  COLECAO_CLIENTES,
  SUBCOLECAO_ANAMNESE,
  type DocumentoAnamnese,
} from '../clientes/cliente.js';
import { ClientesService } from '../clientes/clientes.service.js';
import { FIRESTORE } from '../firebase/firebase.module.js';
import { COLECAO_PEDIDOS } from '../pedidos/pedido.js';
import { idDoPreCadastro } from '../pre-cadastros/liberacao.js';
import { COLECAO_PRE_CADASTROS } from '../pre-cadastros/pre-cadastros.service.js';
import { ID_DA_FICHA, SUBCOLECAO_FICHA, type DocumentoFicha } from './ficha.js';

/** Quantos pedidos do cliente olhar atras da ultima ficha. */
const TETO_PEDIDOS = 50;

const TITULO_DO_MODELO: Readonly<Record<string, string>> = {
  [MODELO_ANAMNESE]: 'Ficha inicial (preenchida antes da ficha por pedido)',
  [MODELO_ANAMNESE_PROVISORIA]: 'Ficha provisória (Etapa 8)',
};

function emMilissegundos(valor: unknown): number {
  return valor instanceof Timestamp ? valor.toMillis() : 0;
}

/**
 * O que a ficha de um pedido aproveita de fora dele: o pre-preenchimento
 * (decisao do Henrique de 04/12/2026: a parte fixa vem com a ULTIMA resposta do
 * cliente) e as fichas por cliente anteriores a ficha por pedido, que
 * continuam legiveis para os pedidos antigos.
 *
 * NADA DAQUI ENTRA EM LOG.
 */
@Injectable()
export class FichasAnterioresService {
  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    private readonly clientes: ClientesService,
  ) {}

  /**
   * A parte fixa mais recente do cliente: a ficha de pedido gravada por
   * ultimo; sem nenhuma, a ficha inicial por cliente (`definitiva-v1`). O stub
   * `provisoria-v0` nao serve: as perguntas eram outras.
   *
   * Le os pedidos pela consulta que o cartao ja usa (`clienteId` + `criadoEm`,
   * indice existente) e as fichas por id: sem indice de grupo de colecao novo.
   */
  async ultimaFixa(clienteId: string): Promise<FichaAnamnese | null> {
    const pedidos = await this.db
      .collection(COLECAO_PEDIDOS)
      .where('clienteId', '==', clienteId)
      .orderBy('criadoEm', 'desc')
      .limit(TETO_PEDIDOS)
      .get();
    const fichas = await Promise.all(
      pedidos.docs.map((pedido) =>
        pedido.ref.collection(SUBCOLECAO_FICHA).doc(ID_DA_FICHA).get(),
      ),
    );

    let ultima: DocumentoFicha | null = null;
    for (const documento of fichas) {
      if (!documento.exists) continue;
      const ficha = documento.data() as DocumentoFicha;
      /* `>`, e nao `>=`: no empate vence o pedido mais novo, que vem antes. */
      if (
        ultima === null ||
        emMilissegundos(ficha.atualizadoEm) >
          emMilissegundos(ultima.atualizadoEm)
      ) {
        ultima = ficha;
      }
    }
    if (ultima !== null) return ultima.fixa;
    return this.fichaPorCliente(clienteId);
  }

  /** As fichas por cliente, como secoes. Vazio quando nao ha nenhuma. */
  async secoesPorCliente(clienteId: string): Promise<SecaoDaFicha[]> {
    const fichas = await this.clientes.anamneseDe(clienteId);
    return fichas.map((ficha) => ({
      titulo: TITULO_DO_MODELO[ficha.id] ?? 'Ficha anterior',
      campos: ficha.campos,
    }));
  }

  /**
   * Nome e e-mail vem do cadastro do cliente; o telefone, do pre-cadastro, que
   * e o unico lugar onde ele existe — o checkout nao o pede (ADR-19,
   * minimizacao). O id do pre-cadastro e o hash do e-mail, entao a busca e uma
   * leitura por id. Sem pre-cadastro, o campo vem vazio e a pessoa digita.
   */
  async preenchimento(
    clienteId: string,
  ): Promise<SituacaoAnamnese['preenchimento']> {
    const cliente = (
      await this.db.collection(COLECAO_CLIENTES).doc(clienteId).get()
    ).data();
    const nome = typeof cliente?.['nome'] === 'string' ? cliente['nome'] : '';
    const email =
      typeof cliente?.['email'] === 'string' ? cliente['email'] : '';
    if (email === '') return { nome, email, telefone: '' };

    const lead = await this.db
      .collection(COLECAO_PRE_CADASTROS)
      .doc(idDoPreCadastro(email.trim().toLowerCase()))
      .get();
    const telefone = lead.data()?.['telefone'];
    return {
      nome,
      email,
      telefone: typeof telefone === 'string' ? telefone : '',
    };
  }

  private async fichaPorCliente(
    clienteId: string,
  ): Promise<FichaAnamnese | null> {
    const documento = await this.db
      .collection(COLECAO_CLIENTES)
      .doc(clienteId)
      .collection(SUBCOLECAO_ANAMNESE)
      .doc(MODELO_ANAMNESE)
      .get();
    if (!documento.exists) return null;
    const dados = documento.data() as DocumentoAnamnese;
    return { respostas: dados.respostas ?? {}, outros: dados.outros ?? {} };
  }
}
