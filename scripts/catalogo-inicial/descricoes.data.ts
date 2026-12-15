// DESCRICOES DETALHADAS DOS SERVICOS AVULSOS — TEXTO DO ESCRITORIO.
//
// FONTE: "Catalogo de servicos juridicos — Estetica e beleza", recebido em
// 04/12/2026, transcrito sem edicao. A unica mudanca e "serivco" -> "servico"
// no termo de confidencialidade. O documento chama o servico de "Contrato com
// influenciadores"; o produto se chama "Contrato com influenciadora", como na
// tabela de precos devolvida no mesmo dia.
//
// E o texto que o botao "+" do catalogo abre e que fica congelado no pedido.
// Indexado pelo SLUG de `produtos.data.ts`; o que nao estiver aqui fica
// `AGUARDANDO_ESCRITORIO` (os tres planos, em 04/12/2026). NAO escreva texto
// provisorio: descricao de servico juridico e do escritorio.
//
// O mesmo documento traz "Condicoes gerais de contratacao", que NAO entraram em
// nenhuma descricao (CHECKLIST, lista 0: onde publicar).

export const DESCRICOES_DOS_AVULSOS: Readonly<Record<string, string>> = {
  'modelo-contrato-padrao':
    'Receba um modelo de contrato jurídico elaborado para o segmento de ' +
    'estética e beleza, com cláusulas destinadas à proteção do seu negócio ' +
    'e à formalização das suas relações comerciais. O documento será ' +
    'disponibilizado em formato editável, para preenchimento e utilização ' +
    'conforme suas necessidades, sem personalização individualizada.',
  'relatorio-acoes-comarca':
    'Receba um relatório sobre processos judiciais (Trabalhistas, cíveis e ' +
    'tributários) identificados no estado selecionado movidos contra um ' +
    'CNPJ indicado por você, considerando as informações disponíveis para ' +
    'consulta pública. Processos que correm em segredo de justiça poderão ' +
    'não aparecer no relatório.',
  'termo-personalizado':
    'Receba um termo jurídico elaborado especificamente para a necessidade ' +
    'do seu estabelecimento, considerando as particularidades da sua ' +
    'atividade, os serviços prestados e as informações fornecidas na ' +
    'contratação. O documento tem como finalidade formalizar situações ' +
    'específicas, estabelecer responsabilidades e reduzir riscos de ' +
    'conflitos. Cada termo cobre um tipo de serviço prestado por você e a ' +
    'sua empresa.',
  'analise-contratual':
    'Envie um contrato que você utiliza ou pretende assinar e receba uma ' +
    'análise jurídica com a identificação de cláusulas desfavoráveis, ' +
    'inconsistências, riscos e sugestões de alteração. Saiba quais são os ' +
    'seus direitos e obrigações antes de assumir compromissos que possam ' +
    'prejudicar seu negócio.',
  'contrato-personalizado':
    'Receba um contrato desenvolvido especificamente para o seu negócio, ' +
    'considerando seu modelo de operação, suas necessidades comerciais e as' +
    ' particularidades da contratação. Diferentemente de um modelo padrão, ' +
    'o documento será elaborado de acordo com as informações fornecidas, ' +
    'pedidos específicos do serviço e contexto informado, buscando maior ' +
    'segurança jurídica para a sua operação.',
  'diagnostico-trabalhista-ou-regulatorio':
    'Receba uma avaliação jurídica direcionada à área trabalhista ou ' +
    'regulatória do seu estabelecimento, conforme a modalidade contratada. ' +
    'Serão identificados possíveis riscos, irregularidades e pontos de ' +
    'atenção de acordo com as normas legais que regem o seu negócio e, se o' +
    ' caso, de acordo com Convenções e Acordos Coletivos, acompanhados de ' +
    'recomendações práticas para adequação e prevenção de problemas.',
  'parecer-tecnico-premium':
    'Receba um documento jurídico aprofundado sobre uma questão específica ' +
    'do seu negócio, com análise da legislação aplicável, entendimentos dos' +
    ' tribunais, possíveis riscos e alternativas de atuação. Ideal para ' +
    'situações complexas que exigem maior segurança na tomada de decisões ' +
    'empresariais.',
  'diagnostico-operacao-inteira':
    'Receba uma avaliação jurídica abrangente do seu negócio de estética e ' +
    'beleza, contemplando aspectos contratuais, trabalhistas, ' +
    'consumeristas, regulatórios e de proteção de dados, bem como baseado ' +
    'nas suas práticas administrativas e de governança interna da sua ' +
    'operação, conforme as informações e documentos apresentados. O ' +
    'relatório identificará vulnerabilidades e recomendará medidas de ' +
    'adequação, organizadas por prioridade.',
  'termo-uso-de-imagem':
    'Receba um documento destinado a formalizar a autorização de seus ' +
    'clientes para utilização de fotografias e vídeos, inclusive registros ' +
    'de antes e depois dos procedimentos. O termo estabelecerá as ' +
    'condições, finalidades e limites de utilização das imagens, buscando ' +
    'reduzir riscos de reclamações, pedidos de indenização e utilização ' +
    'indevida da imagem, observadas as restrições profissionais aplicáveis.',
  'notificacao-extrajudicial':
    'Receba uma notificação jurídica formal, elaborada de acordo com a ' +
    'situação apresentada, para encaminhamento a clientes, fornecedores, ' +
    'parceiros ou prestadores de serviços. O documento poderá ser utilizado' +
    ' para cobrança de valores, exigência de cumprimento de obrigações, ' +
    'comunicação de irregularidades ou tentativa de solução de conflitos ' +
    'sem a necessidade imediata de um processo judicial.',
  'termo-consentimento-procedimento':
    'Receba um termo de consentimento específico para o procedimento ' +
    'estético realizado, contemplando informações sobre sua natureza, ' +
    'riscos, limitações, possíveis intercorrências, contraindicações e ' +
    'cuidados necessários. O documento auxiliará na comprovação de que o ' +
    'cliente recebeu as informações pertinentes antes de se submeter ao ' +
    'procedimento, devendo seu conteúdo técnico ser validado pelo ' +
    'profissional responsável.',
  'termo-confidencialidade-nao-aliciamento':
    'Receba um documento destinado à proteção das informações estratégicas ' +
    'do seu negócio, incluindo carteira de clientes, dados comerciais, não ' +
    'concorrência, métodos de trabalho e informações internas. O termo ' +
    'estabelecerá obrigações de confidencialidade e limites ao aliciamento ' +
    'indevido de clientes, colaboradores e parceiros, respeitando os ' +
    'limites legais aplicáveis. Esse tipo de termos geralmente é utilizado ' +
    'nas relações com funcionários, parceiros e prestadores de serviço.',
  'termo-acordo-cliente-insatisfeita':
    'Receba um documento personalizado para formalizar uma solução ' +
    'negociada com uma cliente insatisfeita, envolvendo, por exemplo, ' +
    'reembolso, desconto, compensação ou realização de novo procedimento. O' +
    ' termo estabelecerá as condições do acordo e as responsabilidades ' +
    'assumidas pelas partes, buscando encerrar o conflito e reduzir o risco' +
    ' de futuras demandas Judiciais/administrativas relacionadas à questão ' +
    'solucionada.',
  'contrato-pacote-de-tratamento':
    'Receba um contrato específico para comercialização de pacotes de ' +
    'procedimentos estéticos, estabelecendo regras sobre pagamentos, ' +
    'quantidade de sessões, prazo de utilização, agendamentos, faltas, ' +
    'desistências, cancelamentos e eventuais reembolsos. O documento busca ' +
    'proteger o faturamento do estabelecimento e reduzir conflitos com ' +
    'clientes, respeitando os direitos do consumidor.',
  'contrato-locacao-sala-ou-cabine':
    'Receba um contrato destinado à formalização da disponibilização de ' +
    'salas, cabines ou espaços do seu estabelecimento a outros ' +
    'profissionais. O documento estabelecerá condições de pagamento, ' +
    'utilização da estrutura, responsabilidades, conservação, despesas e ' +
    'encerramento da contratação, contribuindo para a prevenção de ' +
    'conflitos contratuais e trabalhistas.',
  'contrato-influenciadora':
    'Receba um contrato específico para parcerias comerciais com ' +
    'influenciadores digitais, inclusive aquelas remuneradas mediante ' +
    'permuta de procedimentos estéticos. O documento estabelecerá as ' +
    'entregas de conteúdo, prazos, condições de divulgação, remuneração, ' +
    'direitos de imagem, responsabilidades e consequências do ' +
    'descumprimento das obrigações assumidas.',
  'contrato-parceria-lei-do-salao':
    'Receba um contrato de parceria destinado à formalização da relação ' +
    'entre o salão de beleza e os profissionais abrangidos pela legislação ' +
    'do Salão-Parceiro. O documento contemplará regras de remuneração, ' +
    'divisão de receitas, responsabilidades, utilização da estrutura e ' +
    'encerramento da parceria, acompanhado de orientações sobre as ' +
    'formalidades necessárias à sua implementação e ausência de vínculo ' +
    'empregatício.',
  'contrato-pj-com-profissional':
    'Receba um contrato de prestação de serviços destinado à contratação de' +
    ' profissionais que atuam por meio de pessoa jurídica. O documento ' +
    'estabelecerá o objeto da contratação, remuneração, autonomia, ' +
    'responsabilidades, obrigações e condições de encerramento, ' +
    'contribuindo para a redução de riscos contratuais e trabalhistas.',
  'kit-lgpd-dados-de-saude':
    'Receba um conjunto de documentos destinados à proteção dos dados ' +
    'pessoais tratados pelo seu estabelecimento, composto por política de ' +
    'privacidade e termo de consentimento para tratamento de dados ' +
    'sensíveis, quando aplicável. O material contemplará informações como ' +
    'fichas de anamnese, histórico de saúde e registros de procedimentos, ' +
    'auxiliando na adequação do negócio à legislação de proteção de dados.',
  'regulamento-interno':
    'Receba um documento que estabelecerá as regras internas de ' +
    'funcionamento do seu estabelecimento, incluindo padrões de conduta, ' +
    'atendimento ao cliente, higiene, apresentação pessoal, utilização de ' +
    'equipamentos, confidencialidade e responsabilidades. O regulamento ' +
    'contribuirá para a organização da equipe, a padronização dos serviços ' +
    'e a prevenção de conflitos internos.',
  'parecer-risco-de-vinculo':
    'Receba uma análise jurídica específica sobre o risco de reconhecimento' +
    ' de vínculo empregatício na contratação de profissionais parceiros ou ' +
    'pessoas jurídicas. Serão avaliadas as condições contratuais e a ' +
    'realidade da prestação dos serviços, com identificação dos fatores de ' +
    'risco e recomendações práticas para reduzir a exposição do ' +
    'estabelecimento a futuras reclamações trabalhistas.',
  'parecer-regulatorio-licencas':
    'Receba uma análise jurídica das exigências regulatórias aplicáveis ao ' +
    'seu estabelecimento e aos procedimentos estéticos informados. O ' +
    'documento abordará as licenças necessárias, exigências sanitárias, ' +
    'habilitações profissionais, limites de atuação e eventuais restrições,' +
    ' auxiliando na prevenção de multas, interdições e responsabilizações ' +
    'decorrentes de irregularidades.',
  'reuniao-avulsa-estrategica':
    'Realize uma reunião individual e remota com um advogado para discutir ' +
    'questões jurídicas específicas do seu negócio de estética e beleza. ' +
    'Durante o atendimento, serão esclarecidas dúvidas, avaliados riscos e ' +
    'apresentadas alternativas de atuação, permitindo que você tome ' +
    'decisões empresariais com maior segurança jurídica – a duração da ' +
    'reunião é de 1h.',
};
