import { ConflictException, NotFoundException } from '@nestjs/common';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  esquemaNovoAtendimento,
  MAXIMO_DE_ATENDIMENTOS_ABERTOS,
  type AtendimentoValidado,
} from 'shared';
import { FirestoreFalso } from '../firestore-falso.js';
import type { EnfileiradorDeEventos } from '../outbox/enfileirador.service.js';
import type { RegistroOutbox } from '../outbox/evento.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { configuracaoDoOutbox } from '../outbox/politica.js';
import {
  COLECAO_ATENDIMENTOS,
  idDoAtendimento,
  type DocumentoAtendimento,
} from './atendimento.js';
import {
  AtendimentosService,
  MOTIVO_LIMITE_DE_ABERTOS,
  TETO_DA_LISTA,
} from './atendimentos.service.js';

const CLARA = { uid: 'uid-clara', email: 'clara@exemplo.test' };
const BRUNO = { uid: 'uid-bruno', email: 'bruno@exemplo.test' };
const AGORA = Date.parse('2026-12-13T15:00:00Z');

const DEFESA: AtendimentoValidado = esquemaNovoAtendimento.parse({
  tipo: 'defesa-processo',
  mensagem: 'Fui citada numa ação de cobrança e preciso apresentar defesa.',
  telefone: '(61) 99000-0000',
});

interface Arranjo {
  banco: FirestoreFalso;
  servico: AtendimentosService;
  enfileirados: string[];
}

function montar(): Arranjo {
  const banco = new FirestoreFalso();
  const db = banco as unknown as Firestore;
  const enfileirados: string[] = [];
  const servico = new AtendimentosService(
    db,
    new OutboxService(db, configuracaoDoOutbox({})),
    {
      enfileirarPorId: (id: string) => {
        enfileirados.push(id);
        return Promise.resolve();
      },
    } as unknown as EnfileiradorDeEventos,
  );
  banco.documentos.set(`clientes/${CLARA.uid}`, {
    nome: 'Clara Nunes',
    email: 'clara@exemplo.test',
  });
  banco.documentos.set('administradores/uid-admin-1', { ativo: true });
  banco.documentos.set('administradores/uid-admin-2', { ativo: true });
  banco.documentos.set('administradores/uid-removido', { ativo: false });
  return { banco, servico, enfileirados };
}

function semear(
  banco: FirestoreFalso,
  id: string,
  dados: Partial<DocumentoAtendimento> & { criadoEm?: Timestamp },
): void {
  banco.documentos.set(`${COLECAO_ATENDIMENTOS}/${id}`, {
    clienteId: CLARA.uid,
    tipo: 'audiencia',
    mensagem: 'Preciso de um advogado para uma audiencia de conciliacao.',
    telefone: null,
    nome: 'Clara Nunes',
    email: CLARA.email,
    estado: 'nova',
    criadoEm: Timestamp.fromMillis(AGORA - 60_000),
    atualizadoEm: Timestamp.fromMillis(AGORA - 60_000),
    ...dados,
  });
}

function outboxGravado(banco: FirestoreFalso): RegistroOutbox[] {
  return [...banco.documentos.entries()]
    .filter(([caminho]) => caminho.startsWith('outbox/'))
    .map(([, dados]) => dados as unknown as RegistroOutbox);
}

describe('AtendimentosService.solicitar', () => {
  it('grava a solicitacao com o contato do token e do cadastro', async () => {
    const { banco, servico } = montar();

    const criado = await servico.solicitar(CLARA, DEFESA, AGORA);

    expect(criado).toEqual({
      id: idDoAtendimento(CLARA.uid, DEFESA, AGORA),
      tipo: 'defesa-processo',
      mensagem: DEFESA.mensagem,
      estado: 'nova',
      criadoEm: null,
    });
    expect(
      banco.documentos.get(`${COLECAO_ATENDIMENTOS}/${criado.id}`),
    ).toMatchObject({
      clienteId: CLARA.uid,
      nome: 'Clara Nunes',
      email: CLARA.email,
      telefone: '61990000000',
      estado: 'nova',
    });
  });

  /**
   * Regra inviolavel 3: o aviso nasce na mesma transacao, um por
   * administrador ATIVO, e so e enfileirado depois do commit.
   */
  it('avisa cada administrador ativo, sem dado do cliente no registro', async () => {
    const { banco, servico, enfileirados } = montar();

    const criado = await servico.solicitar(CLARA, DEFESA, AGORA);

    const avisos = outboxGravado(banco);
    expect(avisos.map((aviso) => aviso.destinatarioUid).sort()).toEqual([
      'uid-admin-1',
      'uid-admin-2',
    ]);
    for (const aviso of avisos) {
      expect(aviso.tipo).toBe('solicitacao-atendimento');
      expect(aviso.atendimento).toEqual({
        atendimentoId: criado.id,
        tipo: 'defesa-processo',
      });
      expect(JSON.stringify(aviso)).not.toContain(CLARA.uid);
      expect(JSON.stringify(aviso)).not.toContain('citada');
    }
    expect(enfileirados).toHaveLength(2);
  });

  it('o id nao carrega o uid do cliente', () => {
    expect(idDoAtendimento(CLARA.uid, DEFESA, AGORA)).not.toContain('clara');
  });

  /** O duplo clique cai no mesmo documento, sem segundo aviso. */
  it('e idempotente para o mesmo texto no mesmo dia', async () => {
    const { banco, servico, enfileirados } = montar();

    const primeira = await servico.solicitar(CLARA, DEFESA, AGORA);
    const segunda = await servico.solicitar(CLARA, DEFESA, AGORA + 60_000);

    expect(segunda.id).toBe(primeira.id);
    expect(outboxGravado(banco)).toHaveLength(2);
    expect(enfileirados).toHaveLength(2);
  });

  it('o mesmo texto em outro dia abre outra solicitacao', () => {
    expect(idDoAtendimento(CLARA.uid, DEFESA, AGORA)).not.toBe(
      idDoAtendimento(CLARA.uid, DEFESA, AGORA + 24 * 3_600_000),
    );
  });

  it('clientes diferentes com o mesmo texto nao colidem', () => {
    expect(idDoAtendimento(CLARA.uid, DEFESA, AGORA)).not.toBe(
      idDoAtendimento(BRUNO.uid, DEFESA, AGORA),
    );
  });

  it(`recusa a ${String(MAXIMO_DE_ATENDIMENTOS_ABERTOS + 1)}a aberta com 409 e motivo`, async () => {
    const { banco, servico } = montar();
    semear(banco, 'a1', { estado: 'nova' });
    semear(banco, 'a2', { estado: 'em_atendimento' });
    semear(banco, 'a3', { estado: 'nova' });

    const promessa = servico.solicitar(CLARA, DEFESA, AGORA);

    await expect(promessa).rejects.toBeInstanceOf(ConflictException);
    await expect(promessa).rejects.toMatchObject({
      response: { motivo: MOTIVO_LIMITE_DE_ABERTOS },
    });
    expect(outboxGravado(banco)).toHaveLength(0);
  });

  it('nao conta as encerradas nem as de outro cliente', async () => {
    const { banco, servico } = montar();
    semear(banco, 'a1', { estado: 'encerrada' });
    semear(banco, 'a2', { estado: 'nova' });
    semear(banco, 'a3', { estado: 'nova' });
    semear(banco, 'b1', { estado: 'nova', clienteId: BRUNO.uid });

    await expect(servico.solicitar(CLARA, DEFESA, AGORA)).resolves.toMatchObject(
      { estado: 'nova' },
    );
  });

  it('sem cadastro de cliente, grava o e-mail do token e nome nulo', async () => {
    const { banco, servico } = montar();

    const criado = await servico.solicitar(BRUNO, DEFESA, AGORA);

    expect(
      banco.documentos.get(`${COLECAO_ATENDIMENTOS}/${criado.id}`),
    ).toMatchObject({ nome: null, email: BRUNO.email });
  });

  it('sem administrador ativo, a solicitacao nasce mesmo assim', async () => {
    const { banco, servico, enfileirados } = montar();
    banco.documentos.set('administradores/uid-admin-1', { ativo: false });
    banco.documentos.set('administradores/uid-admin-2', { ativo: false });

    const criado = await servico.solicitar(CLARA, DEFESA, AGORA);

    expect(
      banco.documentos.has(`${COLECAO_ATENDIMENTOS}/${criado.id}`),
    ).toBe(true);
    expect(enfileirados).toHaveLength(0);
  });
});

describe('AtendimentosService.doCliente', () => {
  it('lista so as do cliente, mais recentes primeiro', async () => {
    const { banco, servico } = montar();
    semear(banco, 'velha', {
      criadoEm: Timestamp.fromMillis(AGORA - 3_600_000),
    });
    semear(banco, 'nova', { criadoEm: Timestamp.fromMillis(AGORA) });
    semear(banco, 'alheia', { clienteId: BRUNO.uid });

    const lista = await servico.doCliente(CLARA.uid);

    expect(lista.map((item) => item.id)).toEqual(['nova', 'velha']);
    expect(lista[0]).not.toHaveProperty('telefone');
    expect(lista[0]).not.toHaveProperty('clienteId');
  });
});

describe('AtendimentosService.todas', () => {
  it('lista todas com o contato, e registra a consulta antes de devolver', async () => {
    const { banco, servico } = montar();
    semear(banco, 'a1', { telefone: '61990000000' });
    semear(banco, 'b1', { clienteId: BRUNO.uid, nome: null });

    const lista = await servico.todas('uid-admin-1');

    expect(lista).toHaveLength(2);
    expect(lista.find((item) => item.id === 'a1')).toMatchObject({
      clienteId: CLARA.uid,
      nome: 'Clara Nunes',
      email: CLARA.email,
      telefone: '61990000000',
    });
    const auditoria = [...banco.documentos.entries()].filter(([caminho]) =>
      caminho.startsWith('auditoria/'),
    );
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0][1]).toMatchObject({
      acao: 'atendimentos.consultados',
      atorUid: 'uid-admin-1',
      depois: { atendimentos: 2 },
    });
  });

  it(`para no teto de ${String(TETO_DA_LISTA)}`, async () => {
    const { banco, servico } = montar();
    for (let i = 0; i <= TETO_DA_LISTA; i += 1) {
      semear(banco, `a${String(i).padStart(3, '0')}`, {
        criadoEm: Timestamp.fromMillis(AGORA - i * 1000),
      });
    }

    const lista = await servico.todas('uid-admin-1');

    expect(lista).toHaveLength(TETO_DA_LISTA);
    expect(lista[0].id).toBe('a000');
  });
});

describe('AtendimentosService.mudarEstado', () => {
  it('muda o estado e audita na mesma transacao, com o cliente como alvo', async () => {
    const { banco, servico } = montar();
    semear(banco, 'a1', { estado: 'nova' });

    const mudado = await servico.mudarEstado(
      'a1',
      'em_atendimento',
      'uid-admin-1',
    );

    expect(mudado.estado).toBe('em_atendimento');
    expect(banco.documentos.get(`${COLECAO_ATENDIMENTOS}/a1`)).toMatchObject({
      estado: 'em_atendimento',
      atualizadoPor: 'uid-admin-1',
    });
    const auditoria = [...banco.documentos.values()].filter(
      (dados) => dados['acao'] === 'atendimento.estado-alterado',
    );
    expect(auditoria).toEqual([
      expect.objectContaining({
        atorUid: 'uid-admin-1',
        alvo: CLARA.uid,
        antes: { atendimentoId: 'a1', estado: 'nova' },
        depois: { atendimentoId: 'a1', estado: 'em_atendimento' },
      }),
    ]);
  });

  it('o mesmo estado nao escreve nem audita', async () => {
    const { banco, servico } = montar();
    semear(banco, 'a1', { estado: 'encerrada' });

    await servico.mudarEstado('a1', 'encerrada', 'uid-admin-1');

    expect(
      [...banco.documentos.keys()].some((caminho) =>
        caminho.startsWith('auditoria/'),
      ),
    ).toBe(false);
  });

  it('solicitacao inexistente e 404', async () => {
    const { servico } = montar();

    await expect(
      servico.mudarEstado('nao-existe', 'encerrada', 'uid-admin-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
