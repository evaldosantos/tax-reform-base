---
date: "2027-01-01"
published: "2026-12-31"
title: "Produção (beta) recebe os eventos transacionais em 01/01, e documentação técnica chega à versão 1.4.1"
origin: "IBS Steering Committee"
source: "https://cgibs.gov.br/dere-producao-beta-recebe-os-eventos-transacionais-em-1-de-janeiro-e-documentacao-tecnica-chega-a-versao-1-4-1"
reviewed: false
affects: []
---

# Produção (beta) recebe os eventos transacionais em 01/01, e documentação técnica chega à versão 1.4.1

Os 11 eventos usam as mesmas versões dos esquemas XSD da Produção Restrita.

O Comitê Gestor do Imposto sobre Bens e Serviços (CGIBS) e a Secretaria Especial da Receita Federal do Brasil (RFB) informam que, a partir desta sexta-feira (1º/01/2027), o ambiente de Produção (Beta) da Declaração de Regimes Específicos (DeRE) passa a receber os eventos periódicos transacionais. A data é a mesma do início da obrigatoriedade desses eventos. Também foi publicada a versão 1.4.1 da documentação técnica.

A DeRE reúne as informações para o cálculo do Imposto sobre Bens e Serviços (IBS), da Contribuição Social sobre Bens e Serviços (CBS) e, quando aplicável, do Imposto Seletivo nos regimes específicos de serviços financeiros, planos de assistência à saúde e concursos de prognósticos. Os eventos transacionais identificam, por operação, o adquirente, a base de cálculo e os tributos, e são enviados ao longo do mês, conforme a janela de cada evento.

Eventos que passam a ser recebidos

Cada contribuinte transmite somente os eventos das operações que realiza:

D-2201 – Serviços Remunerados por Preço – Identificação de Adquirentes;

D-2202 – Tarifas do Regime Geral – Identificação de Adquirentes;

D-2211 – Operações de Crédito e Valores Mobiliários (TVM) – Identificação de Adquirentes;

D-2221 – Antecipação de Recebíveis (Securitização, Faturização e Arranjos) – Identificação de Adquirentes;

D-2231 – Arrendamento Mercantil – Identificação de Adquirentes;

D-2241 – Arranjos de Pagamento – Identificação de Credenciados ou Destinatários dos Serviços;

D-2242 – Arranjos de Pagamento – Operações entre Participantes;

D-2251 – Seguros, Previdência Complementar e Capitalização – Identificação de Adquirentes;

D-2252 – Seguros de Ramos Elementares e de Pessoas sem Cobertura por Sobrevivência – Identificação de Adquirentes Contribuintes;

D-3201 – Planos de Assistência à Saúde – Identificação de Adquirentes e Beneficiários;

D-4201 – Concursos de Prognósticos – Discriminação de Apostas, Prêmios e Apostadores.

Observações:

Retorno: o resultado do processamento desses eventos é informado no D-9209;

Demais eventos: os que já estão em uso na Produção (Beta) continuam com as mesmas versões dos esquemas XSD.

Primeiros prazos de transmissão

| Eventos | Operações de | Transmissão até |
| --- | --- | --- |
| D-2241 e D-2242 (arranjos de pagamento) | 1º a 5/01/2027 | 10/01/2027 |
| Demais eventos, exceto o D-2252 | 1º a 7/01/2027 | 14/01/2027 |
| D-2252 (seguros, adquirentes contribuintes) | 1º a 31/01/2027 | 06/02/2027 |

Os prazos são contados em dias corridos e não são prorrogados quando terminam em dia não útil (Ato Conjunto RFB/CGIBS nº 12/2026, art. 174). O calendário completo está no Manual de Orientação do Usuário 1.4.1 (Capítulo II, item 2.5.3).

Cronograma mantido

O início em 1º/01/2027 está previsto no Ato Conjunto RFB/CGIBS nº 4/2026, alterado pelos Atos Conjuntos RFB/CGIBS nº 7/2026 e nº 27/2026, e foi mantido pelo comunicado conjunto de 23/12/2026. Conforme esse comunicado, a CBS e o IBS começam a ser cobrados em 1º/03/2027, sem recolhimento até 28/02/2027.

Documentação técnica 1.4.1

O Ato Técnico Conjunto RFB/SUFIS/CGIBS/Diretoria-Executiva nº 18, de 23/12/2026, publicado em edição extra do Diário Oficial da União de 30/12/2026, aprovou a versão 1.4.1 da documentação técnica. Não há evento novo nem mudança nos grupos e campos dos eventos que o contribuinte transmite. As principais alterações, detalhadas no histórico de versões de cada documento, são:

Manual de Orientação do Usuário (MOD): alinhamento às alterações dos Regulamentos do IBS e da CBS, alíquotas de 2027, selo eletrônico na assinatura dos eventos (exceto no Fechamento Mensal, D-1199) e indicação dos ativos garantidores no evento D-1106;

Leiautes dos Eventos: descrições revistas, com o registro, no evento D-2211, das operações de qualquer tomador ou emissor, exceto os títulos públicos;

Anexo II – Regras de Validação: nove regras incluídas, 42 alteradas e uma retirada.

O Anexo I – Tabelas continua na versão 1.4.0. O Manual do Desenvolvedor também foi atualizado (versão 1.0.3), com os limites dos lotes e a recuperação do protocolo após falha de comunicação. Para transmitir, vale a versão do esquema XSD em uso em cada ambiente, indicada na tabela de versões.

Serviço

A documentação técnica 1.4.1, os esquemas XSD, a tabela de versões e o Manual do Desenvolvedor (versão 1.0.3) estão disponíveis em:

Portal do CGIBS: https://www.cgibs.gov.br/declaracao-de-regimes-especificos-dere

Portal SPED: https://www.gov.br/sped/pt-br/assuntos/documentos-fiscais/dere/manuais-e-documentos-tecnicos

Dúvidas: Fale Conosco da DeRE, no portal da Receita Federal.
