import { FichasModule } from './fichas/fichas.module.js';
import { Module } from '@nestjs/common';
import { AdvogadosModule } from './advogados/advogados.module.js';
import { AndamentoModule } from './andamento/andamento.module.js';
import { AtendimentosModule } from './atendimentos/atendimentos.module.js';
import { AlertasModule } from './alertas/alertas.module.js';
import { AppCheckModule } from './app-check/app-check.module.js';
import { AutenticacaoModule } from './autenticacao/autenticacao.module.js';
import { ArmazenamentoModule } from './armazenamento/armazenamento.module.js';
import { ArquivosModule } from './arquivos/arquivos.module.js';
import { CheckoutModule } from './checkout/checkout.module.js';
import { ClientesModule } from './clientes/clientes.module.js';
import { DisponibilidadesModule } from './disponibilidades/disponibilidades.module.js';
import { SenhaModule } from './autenticacao/senha/senha.module.js';
import { EntregaveisModule } from './entregaveis/entregaveis.module.js';
import { ContestacoesModule } from './contestacoes/contestacoes.module.js';
import { PagamentosAdminModule } from './pagamentos/admin/pagamentos-admin.module.js';
import { AdministradoresModule } from './administradores/administradores.module.js';
import { EstornosModule } from './estornos/estornos.module.js';
import { FirebaseModule } from './firebase/firebase.module.js';
import { GatewayPagamentoModule } from './pagamentos/gateway/gateway.module.js';
import { WebhookModule } from './pagamentos/webhook/webhook.module.js';
import { HealthModule } from './health/health.module.js';
import { LimiteModule } from './limite/limite.module.js';
import { OutboxModule } from './outbox/outbox.module.js';
import { PedidosModule } from './pedidos/pedidos.module.js';
import { ErrosDoNavegadorModule } from './erros-do-navegador/erros-do-navegador.module.js';
import { SinaisModule } from './sinais/sinais.module.js';
import { PreCadastrosModule } from './pre-cadastros/pre-cadastros.module.js';
import { SalaDeReuniaoModule } from './reunioes/sala/sala.module.js';
import { RetencaoModule } from './retencao/retencao.module.js';
import { TarefasModule } from './tarefas/tarefas.module.js';
import { TermosModule } from './termos/termos.module.js';
import { VarreduraModule } from './varredura/varredura.module.js';
import { ProdutosModule } from './produtos/produtos.module.js';
import { VitrineModule } from './vitrine/vitrine.module.js';
import { LgpdModule } from './lgpd/lgpd.module.js';

@Module({
  imports: [
    FirebaseModule,
    AlertasModule,
    /*
     * ORDEM CARREGA SIGNIFICADO daqui para baixo: o Nest executa os `APP_GUARD`
     * na ordem em que os modulos que os registram sao importados. O limite roda
     * antes da autenticacao porque recusar cedo custa um `Map` e recusar tarde
     * custa uma ida ao Firebase por requisicao.
     */
    LimiteModule,
    AppCheckModule,
    AutenticacaoModule,
    /*
     * O guard das rotas internas (Cloud Tasks e Cloud Scheduler). Vem depois da
     * autenticacao porque a rota interna e `@Publico()` — passa batido pelos
     * guards de sessao e e aqui que a credencial dela e conferida.
     */
    TarefasModule,
    /*
     * Etapa 11. `ArmazenamentoModule` e `VarreduraModule` sao `@Global`: a porta
     * de armazenamento e a fila sao usadas por quatro modulos, e importa-las em
     * cada um seria fiacao repetida sem fronteira a mais.
     */
    ArmazenamentoModule,
    VarreduraModule,
    /*
     * `@Global()`: o enfileirador e usado por `advogados` e por `senha`, e a
     * Etapa 8 acrescenta o checkout. Tambem e quem publica os dois controladores
     * do outbox — o interno das tarefas e o do painel do administrador.
     */
    OutboxModule,
    /*
     * Etapa 8. `@Global()`: checkout, webhook e o despachante do outbox usam o
     * gateway. A configuracao e validada aqui, no boot — `PAGAMENTOS_MODO`
     * invalido ou `producao` derruba a inicializacao (regra inviolavel 20).
     */
    GatewayPagamentoModule,
    /*
     * Etapa 10. `@Global()`: a usam o agendamento, que recusa cedo quando o modo
     * e `desligado`, e o despachante do outbox, que e quem cria a sala. A
     * configuracao e validada aqui, no boot — `REUNIOES_MODO=graph` derruba a
     * inicializacao (ADR-21), e o que esta do outro lado dessa trava e o tenant
     * da B&C com advogados e clientes reais.
     */
    SalaDeReuniaoModule,
    HealthModule,
    SenhaModule,
    AdvogadosModule,
    ProdutosModule,
    PreCadastrosModule,
    // Etapa 12. Endpoint publico do ADR-08: erro de frontend vira log estruturado.
    ErrosDoNavegadorModule,
    // Etapa 12. Sonda dos sinais que so existem dentro do Firestore.
    SinaisModule,
    VitrineModule,
    CheckoutModule,
    WebhookModule,
    FichasModule,
    EstornosModule,
    ContestacoesModule,
    // B2 (decisoes.md 4.2): pagamentos orfao, divergente e conflito_de_conta.
    PagamentosAdminModule,
    // B2 (decisoes.md 5.5): o terceiro escritor de claim, so de `admin`.
    AdministradoresModule,
    // Lote de novembro (ajuste 5): o andamento dos advogados, so leitura.
    AndamentoModule,
    // Pedido do escritorio de 13/12/2026: o cliente pede defesa, acao, audiencia ou diligencia.
    AtendimentosModule,
    ClientesModule,
    PedidosModule,
    EntregaveisModule,
    DisponibilidadesModule,
    TermosModule,
    ArquivosModule,
    RetencaoModule,
    LgpdModule,
  ],
})
export class AppModule {}
