import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Firestore } from 'firebase-admin/firestore';
import request from 'supertest';
import type { AtendimentoDoAdmin, AtendimentoDoCliente } from 'shared';
import { AppModule } from '../app.module.js';
import { escutarNoLoopback } from '../arnes-http.js';
import { configurar, OPCOES_DA_APLICACAO } from '../configurar.js';
import {
  authDeTeste,
  firestoreDeTeste,
  idTokenDe,
  limparEmuladores,
} from '../emulador.js';
import { COLECAO_ATENDIMENTOS } from './atendimento.js';

/**
 * A solicitacao de atendimento sobre HTTP e contra os emuladores (pedido do
 * escritorio de 13/12/2026).
 *
 * O QUE SO APARECE AQUI: a ordem leitura-antes-de-escrita da transacao que cria
 * a solicitacao e os avisos — o duble em memoria nao a impoe —, o carimbo do
 * servidor materializado, a consulta do administrador ordenada pelo carimbo e
 * a cadeia de guards com ID token de verdade.
 */
const ADMIN = 'uid-admin';
const ANA = 'uid-ana';
const CLARA = 'uid-clara';

const CORPO = {
  tipo: 'defesa-processo',
  mensagem: 'Recebi uma citação de ação de cobrança e preciso de defesa.',
  telefone: '(61) 99000-0000',
};

let app: INestApplication;
let banco: Firestore;
const tokens: Record<string, string> = {};

beforeAll(() => {
  banco = firestoreDeTeste();
});

beforeEach(async () => {
  await limparEmuladores();

  for (const [uid, role] of [
    [ADMIN, 'admin'],
    [ANA, 'advogado'],
    [CLARA, 'cliente'],
  ] as const) {
    await authDeTeste().createUser({ uid, email: `${uid}@exemplo.test` });
    await authDeTeste().setCustomUserClaims(uid, { role });
    tokens[uid] = await idTokenDe(uid);
  }
  await banco
    .collection('clientes')
    .doc(CLARA)
    .set({ nome: 'Clara Nunes', email: `${CLARA}@exemplo.test` });
  await banco.collection('administradores').doc(ADMIN).set({ ativo: true });

  app = await NestFactory.create<NestExpressApplication>(AppModule, {
    ...OPCOES_DA_APLICACAO,
    logger: false,
  });
  configurar(app as NestExpressApplication);
  await escutarNoLoopback(app);
});

afterEach(async () => {
  await app.close();
});

function http(): ReturnType<typeof request> {
  return request(app.getHttpServer());
}

describe('fronteiras', () => {
  it('sem token e 401, e advogado e administrador nao enviam', async () => {
    await http().post('/api/atendimentos').send(CORPO).expect(401);
    await http()
      .post('/api/atendimentos')
      .set('Authorization', `Bearer ${tokens[ANA]}`)
      .send(CORPO)
      .expect(403);
    await http()
      .post('/api/atendimentos')
      .set('Authorization', `Bearer ${tokens[ADMIN]}`)
      .send(CORPO)
      .expect(403);
  });

  it('cliente e advogado nao leem a caixa do administrador', async () => {
    for (const uid of [CLARA, ANA]) {
      await http()
        .get('/api/admin/atendimentos')
        .set('Authorization', `Bearer ${tokens[uid]}`)
        .expect(403);
    }
  });

  it('corpo invalido e 400, e nada e gravado', async () => {
    await http()
      .post('/api/atendimentos')
      .set('Authorization', `Bearer ${tokens[CLARA]}`)
      .send({ tipo: 'divorcio', mensagem: 'curta' })
      .expect(400);

    expect((await banco.collection(COLECAO_ATENDIMENTOS).get()).size).toBe(0);
  });
});

describe('do envio ao administrador', () => {
  it('grava, avisa pelo outbox na mesma transacao e aparece nas duas listas', async () => {
    const { body: criado } = (await http()
      .post('/api/atendimentos')
      .set('Authorization', `Bearer ${tokens[CLARA]}`)
      .send(CORPO)
      .expect(201)) as { body: AtendimentoDoCliente };

    expect(criado).toMatchObject({ tipo: 'defesa-processo', estado: 'nova' });

    const avisos = await banco
      .collection('outbox')
      .where('tipo', '==', 'solicitacao-atendimento')
      .get();
    expect(avisos.docs.map((documento) => documento.id)).toEqual([
      `solicitacao-atendimento_${criado.id}_${ADMIN}`,
    ]);

    const { body: doCliente } = (await http()
      .get('/api/atendimentos')
      .set('Authorization', `Bearer ${tokens[CLARA]}`)
      .expect(200)) as { body: AtendimentoDoCliente[] };
    expect(doCliente).toHaveLength(1);
    expect(doCliente[0].criadoEm).not.toBeNull();

    const { body: daCaixa } = (await http()
      .get('/api/admin/atendimentos')
      .set('Authorization', `Bearer ${tokens[ADMIN]}`)
      .expect(200)) as { body: AtendimentoDoAdmin[] };
    expect(daCaixa).toEqual([
      expect.objectContaining({
        id: criado.id,
        clienteId: CLARA,
        nome: 'Clara Nunes',
        email: `${CLARA}@exemplo.test`,
        telefone: '61990000000',
      }),
    ]);

    const consultas = await banco
      .collection('auditoria')
      .where('acao', '==', 'atendimentos.consultados')
      .get();
    expect(consultas.size).toBe(1);
  });

  it('o duplo clique nao cria duas solicitacoes nem dois avisos', async () => {
    for (let vez = 0; vez < 2; vez += 1) {
      await http()
        .post('/api/atendimentos')
        .set('Authorization', `Bearer ${tokens[CLARA]}`)
        .send(CORPO)
        .expect(201);
    }

    expect((await banco.collection(COLECAO_ATENDIMENTOS).get()).size).toBe(1);
    expect(
      (
        await banco
          .collection('outbox')
          .where('tipo', '==', 'solicitacao-atendimento')
          .get()
      ).size,
    ).toBe(1);
  });

  it('a quarta aberta e 409 com o motivo, e encerrar libera', async () => {
    const ids: string[] = [];
    for (let vez = 0; vez < 3; vez += 1) {
      const { body } = (await http()
        .post('/api/atendimentos')
        .set('Authorization', `Bearer ${tokens[CLARA]}`)
        .send({ ...CORPO, mensagem: `${CORPO.mensagem} (caso ${String(vez)})` })
        .expect(201)) as { body: AtendimentoDoCliente };
      ids.push(body.id);
    }

    const quarta = { ...CORPO, mensagem: `${CORPO.mensagem} (caso 4)` };
    const { body: recusa } = (await http()
      .post('/api/atendimentos')
      .set('Authorization', `Bearer ${tokens[CLARA]}`)
      .send(quarta)
      .expect(409)) as { body: { motivo: string } };
    expect(recusa.motivo).toBe('limite-de-abertos');

    await http()
      .post(`/api/admin/atendimentos/${ids[0]}/estado`)
      .set('Authorization', `Bearer ${tokens[ADMIN]}`)
      .send({ estado: 'encerrada' })
      .expect(200);

    await http()
      .post('/api/atendimentos')
      .set('Authorization', `Bearer ${tokens[CLARA]}`)
      .send(quarta)
      .expect(201);

    const mudancas = await banco
      .collection('auditoria')
      .where('acao', '==', 'atendimento.estado-alterado')
      .get();
    expect(mudancas.docs.map((documento) => documento.data())).toEqual([
      expect.objectContaining({ atorUid: ADMIN, alvo: CLARA }),
    ]);
  });

  it('estado desconhecido e 400, e solicitacao inexistente e 404', async () => {
    await http()
      .post('/api/admin/atendimentos/nao-existe/estado')
      .set('Authorization', `Bearer ${tokens[ADMIN]}`)
      .send({ estado: 'apagada' })
      .expect(400);
    await http()
      .post('/api/admin/atendimentos/nao-existe/estado')
      .set('Authorization', `Bearer ${tokens[ADMIN]}`)
      .send({ estado: 'encerrada' })
      .expect(404);
  });
});
