import { Inject, Injectable, Logger } from '@nestjs/common';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import {
  TIPO_DOCX,
  BYTES_NECESSARIOS,
  conteudoBateComTipo,
  type EstadoArquivo,
} from 'shared';
import {
  ARMAZENAMENTO,
  type Armazenamento,
  type Objeto,
} from '../armazenamento/armazenamento.js';
import type { DocumentoArquivo } from '../arquivos/arquivo.js';
import { FIRESTORE } from '../firebase/firebase.module.js';
import {
  SUBCOLECAO_ENTREGAVEIS,
  type DocumentoEntregavel,
} from '../entregaveis/entregavel.js';
import { EnfileiradorDeEventos } from '../outbox/enfileirador.service.js';
import { OutboxService } from '../outbox/outbox.service.js';
import {
  COLECAO_PEDIDOS,
  SUBCOLECAO_ANEXOS,
  type DocumentoPedido,
} from '../pedidos/pedido.js';
import type { TarefaDeVarredura } from './fila.js';
import { problemaDoDocx } from './docx.js';
import {
  instantesDe,
  Medicao,
  SEM_INSTANTES,
  type InstantesDoArquivo,
} from './medicao.js';
import { SCANNER, type Scanner } from './scanner.js';

/** O que a varredura le do documento: o tipo declarado e os instantes. */
interface Registro {
  readonly tipo: string;
  readonly instantes: InstantesDoArquivo;
}

/** O que acompanha uma execucao da rota interna de ponta a ponta. */
interface Execucao {
  readonly tarefa: TarefaDeVarredura;
  readonly emQuarentena: Objeto;
  readonly medicao: Medicao;
}

/**
 * O que a API faz com o veredito (ADR-18).
 *
 * O FLUXO INTEIRO: Cloud Tasks chama esta API, a API chama o scanner, e a API
 * decide. O scanner nunca escreve no banco — ele recebe um caminho e devolve um
 * veredito (ver `scanner.ts`).
 *
 * SAO DUAS CONFERENCIAS, E ELAS RESPONDEM PERGUNTAS DIFERENTES:
 *
 *   1. O ClamAV responde "tem malware conhecido?".
 *   2. Os magic bytes respondem "isto e mesmo um PDF?".
 *
 * Nenhuma cobre a outra. Um HTML com extensao `.pdf` passa limpo pelo antivirus
 * — nao ha malware nele — e, servido de um dominio que compartilhe cookie com a
 * aplicacao, vira XSS na propria origem (arquitetura 7.3).
 *
 * O ARQUIVO SO MUDA DE BALDE QUANDO PASSA NAS DUAS. Reprovado em qualquer uma, o
 * objeto e DESCARTADO da quarentena e o documento fica como trilha — com o
 * motivo, que vai para o painel do administrador e nao para o titular.
 */
@Injectable()
export class VarreduraService {
  private readonly log = new Logger('Varredura');

  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    @Inject(ARMAZENAMENTO) private readonly armazenamento: Armazenamento,
    @Inject(SCANNER) private readonly scanner: Scanner,
    private readonly outbox: OutboxService,
    private readonly enfileirador: EnfileiradorDeEventos,
  ) {}

  /**
   * `tentativa` e quantas vezes o Cloud Tasks ja tentou esta tarefa (zero na
   * primeira; `null` quando quem chama nao sabe). So entra na medicao.
   */
  async processar(
    tarefa: TarefaDeVarredura,
    tentativa: number | null = null,
  ): Promise<EstadoArquivo> {
    const medicao = new Medicao(tentativa);
    const emQuarentena: Objeto = {
      balde: 'quarentena',
      caminho: tarefa.caminho,
    };

    /*
     * Objeto ausente NAO e erro: o Cloud Tasks reentrega, e uma tarefa repetida
     * chega depois de o arquivo ja ter sido movido para o balde limpo. Tratar
     * como falha faria a fila insistir para sempre num trabalho ja feito.
     */
    if (!(await this.armazenamento.existe(emQuarentena))) {
      this.log.warn(
        `objeto ausente na quarentena, tarefa ignorada: ${tarefa.caminho}`,
      );
      return 'pendente_scan';
    }

    const resultado = await medicao.cronometrar('scannerMs', () =>
      this.scanner.varrer(emQuarentena),
    );
    medicao.registrarScanner(resultado.medidas);
    this.registrarIdadeDaBase(resultado.baseAtualizadaEm);

    if (resultado.veredito === 'indisponivel') {
      /*
       * Scanner fora do ar: o arquivo FICA em `pendente_scan` e a tarefa falha,
       * para o Cloud Tasks tentar de novo. Marcar como reprovado aqui apagaria um
       * arquivo legitimo por indisponibilidade de infraestrutura.
       */
      throw new Error('Scanner indisponivel; a tarefa sera reentregue.');
    }

    if (resultado.veredito === 'infectado') {
      return this.reprovar(
        { tarefa, emQuarentena, medicao },
        'infectado',
        `ClamAV: ${resultado.assinatura ?? 'assinatura nao informada'}`,
      );
    }

    return this.conferirConteudo({ tarefa, emQuarentena, medicao });
  }

  /**
   * A idade da base que decidiu ESTE veredito.
   *
   * O sinal existe porque o job diario pode terminar verde com base velha: o
   * `freshclam` sai com sucesso quando o mirror recusa por limite de taxa. Um
   * scanner que responde "limpo" com assinaturas de tres semanas parece estar
   * funcionando, e e esse o pior desfecho possivel (arquitetura, secao 9).
   *
   * Ausencia do campo nao e erro: scanner falso em desenvolvimento e versao
   * antiga do contentor nao o preenchem, e a varredura vale do mesmo jeito.
   */
  private registrarIdadeDaBase(geradaEm: string | undefined): void {
    if (geradaEm === undefined) return;

    const instante = Date.parse(geradaEm);
    if (Number.isNaN(instante)) return;

    this.log.log('base do ClamAV usada na varredura', {
      sinal: 'clamav.base-usada',
      geradaEm,
      idadeHoras: Math.max(0, Math.round((Date.now() - instante) / 3_600_000)),
    });
  }

  /**
   * A segunda conferencia. Le so os primeiros bytes, por FAIXA — baixar o objeto
   * inteiro para olhar cinco bytes desfaria a economia de a API nao tocar no
   * arquivo (arquitetura 7.3).
   */
  private async conferirConteudo(execucao: Execucao): Promise<EstadoArquivo> {
    const { tarefa, emQuarentena, medicao } = execucao;
    const registro = await this.ler(tarefa);
    if (registro === null) {
      this.log.warn(`registro sumiu durante a varredura: ${tarefa.caminho}`);
      return 'pendente_scan';
    }

    const inicio = await medicao.cronometrar('conferenciaMs', () =>
      this.armazenamento.lerPrimeirosBytes(emQuarentena, BYTES_NECESSARIOS),
    );

    if (!conteudoBateComTipo(inicio, registro.tipo)) {
      return this.reprovar(
        execucao,
        'rejeitado',
        `O conteudo nao corresponde ao tipo declarado (${registro.tipo}).`,
        registro,
      );
    }

    const estrutural = await medicao.cronometrar('conferenciaMs', () =>
      this.problemaEstrutural(registro.tipo, emQuarentena),
    );
    if (estrutural !== null) {
      return this.reprovar(execucao, 'rejeitado', estrutural, registro);
    }

    await medicao.cronometrar('moverMs', () =>
      this.armazenamento.mover(emQuarentena, {
        balde: 'arquivos',
        caminho: tarefa.caminho,
      }),
    );

    await this.liberar(tarefa);
    this.log.log(`arquivo liberado: ${tarefa.caminho}`);
    this.registrarMedicao(execucao, 'limpo', registro);
    return 'limpo';
  }

  /**
   * Grava `limpo`. No anexo do cliente, e so isso (regra inviolavel 16: o anexo
   * nao avisa ninguem). No ENTREGAVEL, o veredito e o aviso ao cliente saem na
   * MESMA TRANSACAO (Bloco C, resposta 4.3 de 04/12/2026; regras inviolaveis 2
   * e 3): nao existe estado em que o arquivo ficou disponivel e o aviso nao
   * nasceu, nem aviso de arquivo que o portao ainda nao serve. O enfileiramento
   * vem depois do commit.
   */
  private async liberar(tarefa: TarefaDeVarredura): Promise<void> {
    if (tarefa.fluxo === 'anexo-cliente') {
      await this.gravarEstado(tarefa, 'limpo');
      return;
    }

    const idDoAviso = await this.db.runTransaction((transacao) =>
      this.liberarEntregavel(transacao, tarefa),
    );
    if (idDoAviso !== null) await this.enfileirador.enfileirarPorId(idDoAviso);
  }

  /**
   * Toda leitura antes de toda escrita: o entregavel, o pedido e o outbox
   * (`registrarSeAusente` le e depois cria). Devolve o id do aviso, ou `null`
   * quando nao ha o que avisar.
   *
   * A VERSAO VARRIDA PRECISA SER A ATUAL. A tarefa de uma versao antiga pode
   * terminar depois de o advogado ter pedido o envio da seguinte; gravar
   * `limpo` entao marcaria como servivel a versao NOVA, que ninguem varreu, e o
   * aviso falaria de um arquivo que o portao recusa. O caminho leva a versao
   * (`caminhoDaVersao`), entao a comparacao e pelo caminho.
   */
  private async liberarEntregavel(
    transacao: FirebaseFirestore.Transaction,
    tarefa: TarefaDeVarredura,
  ): Promise<string | null> {
    const referencia = this.referencia(tarefa);
    const entregavel = (await transacao.get(referencia)).data() as
      DocumentoEntregavel | undefined;
    const arquivo = entregavel?.arquivoAtual ?? null;
    if (arquivo === null || arquivo.caminho !== tarefa.caminho) {
      this.log.warn(
        `versao superada, veredito nao gravado no entregavel: ${tarefa.caminho}`,
      );
      return null;
    }

    const pedido = (
      await transacao.get(
        this.db.collection(COLECAO_PEDIDOS).doc(tarefa.pedidoId),
      )
    ).data() as DocumentoPedido | undefined;

    const idDoAviso =
      pedido === undefined
        ? null
        : await this.outbox.registrarSeAusente(transacao, {
            tipo: 'documento-disponivel',
            destinatarioUid: pedido.clienteId,
            documento: {
              pedidoId: tarefa.pedidoId,
              entregavelId: tarefa.alvoId,
              versao: arquivo.versao,
              servico: pedido.snapshot.nome,
            },
          });

    transacao.update(referencia, {
      ...camposDoVeredito(tarefa, 'limpo'),
      atualizadoEm: FieldValue.serverTimestamp(),
    });
    return idDoAviso;
  }

  /**
   * A linha `arquivo.varrido` (ver `medicao.ts`): uma por arquivo que recebeu
   * veredito, com a duracao de cada fase. Sai DEPOIS de o estado estar gravado,
   * para o total incluir a gravacao.
   */
  private registrarMedicao(
    { tarefa, medicao }: Execucao,
    veredito: EstadoArquivo,
    registro: Registro | null,
  ): void {
    this.log.log(
      'arquivo varrido',
      medicao.linha(
        tarefa.fluxo,
        veredito,
        registro?.instantes ?? SEM_INSTANTES,
      ),
    );
  }

  /**
   * A TERCEIRA conferencia, so para o DOCX (decisoes.md, 3.1): todo ZIP passa
   * pelo magic bytes, inclusive o `.docm` com macro. Le a estrutura por faixa
   * (`docx.ts`). Os outros tipos nao tem o que conferir aqui.
   */
  private async problemaEstrutural(
    tipo: string,
    objeto: Objeto,
  ): Promise<string | null> {
    if (tipo !== TIPO_DOCX) return null;
    return problemaDoDocx(
      (inicio, quantidade) =>
        this.armazenamento.lerFaixa(objeto, inicio, quantidade),
      await this.armazenamento.tamanho(objeto),
    );
  }

  /** Descarta o objeto e registra o motivo. O documento FICA — e a trilha. */
  private async reprovar(
    execucao: Execucao,
    estado: EstadoArquivo,
    motivo: string,
    registro?: Registro | null,
  ): Promise<EstadoArquivo> {
    const { tarefa, emQuarentena } = execucao;
    await this.armazenamento.excluir(emQuarentena);
    await this.gravarEstado(tarefa, estado, motivo);
    /*
     * O infectado e reprovado antes de o documento ser lido; a medicao o le
     * agora, so pelos instantes. E a unica leitura que a medicao acrescenta.
     */
    this.registrarMedicao(
      execucao,
      estado,
      registro === undefined ? await this.ler(tarefa) : registro,
    );

    /*
     * O log registra o CAMINHO e o motivo tecnico, nunca o nome do arquivo — nome
     * de arquivo enviado por cliente e dado pessoal (LGPD, secao 13).
     */
    this.log.warn(
      `arquivo reprovado (${estado}): ${tarefa.caminho} — ${motivo}`,
    );
    return estado;
  }

  private referencia(
    tarefa: TarefaDeVarredura,
  ): FirebaseFirestore.DocumentReference {
    const pedido = this.db.collection(COLECAO_PEDIDOS).doc(tarefa.pedidoId);

    return tarefa.fluxo === 'anexo-cliente'
      ? pedido.collection(SUBCOLECAO_ANEXOS).doc(tarefa.alvoId)
      : pedido.collection(SUBCOLECAO_ENTREGAVEIS).doc(tarefa.alvoId);
  }

  private async ler(tarefa: TarefaDeVarredura): Promise<Registro | null> {
    const documento = await this.referencia(tarefa).get();
    if (!documento.exists) return null;

    if (tarefa.fluxo === 'anexo-cliente') {
      const anexo = documento.data() as DocumentoArquivo;
      return {
        tipo: anexo.tipo,
        instantes: instantesDe(anexo, anexo.criadoEm),
      };
    }

    const arquivo = (documento.data() as DocumentoEntregavel).arquivoAtual;
    if (arquivo === null) return null;
    return {
      tipo: arquivo.tipo,
      instantes: instantesDe(arquivo, arquivo.enviadoEm),
    };
  }

  /**
   * O caminho do campo difere entre os fluxos: o anexo E o documento, e o
   * entregavel guarda o arquivo em `arquivoAtual`. E a unica assimetria entre os
   * dois aqui, e ela vem do ADR-11 — o entregavel e uma maquina de estados que
   * carrega um arquivo, nao um arquivo.
   */
  private async gravarEstado(
    tarefa: TarefaDeVarredura,
    estado: EstadoArquivo,
    motivo?: string,
  ): Promise<void> {
    await this.referencia(tarefa).update({
      ...camposDoVeredito(tarefa, estado, motivo),
      atualizadoEm: FieldValue.serverTimestamp(),
    });
  }
}

/**
 * Os campos do veredito, nos dois fluxos. `varridoEm` e o instante do
 * veredito, e so dele. `atualizadoEm` nao serve: qualquer escrita posterior no
 * documento o leva junto.
 */
function camposDoVeredito(
  tarefa: TarefaDeVarredura,
  estado: EstadoArquivo,
  motivo?: string,
): Record<string, unknown> {
  return tarefa.fluxo === 'anexo-cliente'
    ? {
        estado,
        motivo: motivo ?? null,
        varridoEm: FieldValue.serverTimestamp(),
      }
    : {
        'arquivoAtual.estado': estado,
        'arquivoAtual.motivo': motivo ?? null,
        'arquivoAtual.varridoEm': FieldValue.serverTimestamp(),
      };
}
