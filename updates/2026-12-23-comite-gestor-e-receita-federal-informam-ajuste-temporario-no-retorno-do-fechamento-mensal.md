---
date: "2026-12-23"
published: "2026-12-15"
title: "Comitê Gestor e Receita Federal informam ajuste temporário no retorno do Fechamento Mensal da DeRE"
origin: "IBS Steering Committee"
source: "https://cgibs.gov.br/cgibs-e-receita-federal-informam-ajuste-temporario-no-retorno-do-fechamento-mensal-da-dere"
reviewed: false
affects: []
---

# Comitê Gestor e Receita Federal informam ajuste temporário no retorno do Fechamento Mensal da DeRE

O aviso MS1271 não afeta o cumprimento da obrigação, e a entrega dos eventos de novembro de 2026 segue no prazo, até 15/12/2026

O Comitê Gestor do Imposto sobre Bens e Serviços (CGIBS) e a Secretaria Especial da Receita Federal do Brasil (RFB) comunicam que, desde esta terça-feira (15/12), o retorno do Fechamento Mensal (D-9199) da Declaração de Regimes Específicos (DeRE) no ambiente de Produção (Beta) é gerado, temporariamente, sem os totalizadores, enquanto são realizados ajustes nas regras de cálculo da totalização. O mesmo ocorre no ambiente de Produção Restrita.

O que muda no retorno

Até a conclusão dos ajustes, o Retorno Totalizador – Fechamento Mensal (D-9199):

não traz os grupos de totalização por regime (serviços financeiros, planos de assistência à saúde e concursos de prognósticos);

traz zerados os valores do grupo de total geral dos tributos (totalTributosGeral);

traz o aviso MS1271 (tipo 2 – aviso), com o seguinte texto: “AVISO: Os totalizadores das bases de cálculo e dos tributos não constam deste retorno, temporariamente, por ajuste em andamento no cálculo da totalização. Os campos do grupo {totalTributosGeral} estão zerados e não representam o valor apurado no período. O retorno completo será disponibilizado após a atualização do sistema.”

Fechamento do período: o Fechamento Mensal (D-1199) continua a ser processado normalmente, e o período é fechado. O aviso MS1271 não indica erro.

Entrega no prazo: basta concluir a entrega dos eventos do período no prazo, sem nenhuma providência adicional e sem necessidade de reenviar os eventos depois.

Leiaute e esquema XSD: não mudam. Os grupos de totalização são opcionais no leiaute; por isso, os sistemas que leem o D-9199 devem tratar a ausência deles.

Não há impacto no cumprimento da obrigação

Totalização da DeRE nos períodos de 2026

Nos períodos de apuração de 2026, os valores totalizados pela DeRE têm caráter meramente informativo. Para os sujeitos passivos que cumprirem as obrigações acessórias, fica dispensado o recolhimento do IBS e da CBS relativo aos fatos geradores ocorridos nesse ano (Lei Complementar nº 214/2025, art. 348, § 1º; Regulamento do IBS, art. 465; Regulamento da CBS, art. 464).

Isso alcança os dois períodos de apuração da DeRE em 2026:

novembro de 2026: entrega até 15/12/2026;

dezembro de 2026: entrega até 15/01/2027.

Retorno dos totalizadores

Assim que os ajustes forem concluídos, os totalizadores voltarão a constar do retorno do Fechamento Mensal.

Serviço

A documentação técnica da DeRE (versão 1.4.0) está disponível no Portal do CGIBS e no Portal SPED (RFB):

Portal do CGIBS: https://www.cgibs.gov.br/declaracao-de-regimes-especificos-dere

Portal SPED: https://www.gov.br/sped/pt-br/assuntos/documentos-fiscais/dere/manuais-e-documentos-tecnicos
