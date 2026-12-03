# Produto — Competa

<!-- impeccable:product-schema 1 -->

## Platform

web

O "App" do Responsável é a **PWA** entregue na Fase 10 (Angular + service worker, push FCM,
passkey) — não há app nativo. A Fase 9 (decidir por app nativo) segue **em aberto**; enquanto
estiver, a linguagem visual é uma só, web, sem divergir por sistema operacional.

## Em uma frase

SaaS que elimina o garimpo manual de documentos contábeis: a Contabilidade define o checklist mensal de cada Empresa (template + overrides), **"abre a competência"** e o sistema cobra por email/WhatsApp/push, recebe os arquivos (link sem senha no navegador ou App), acompanha pendências no painel "quem faltou" e entrega tudo organizado em zip por empresa/competência.

## Público e posicionamento

- **Público:** escritórios contábeis pequenos (1–5 pessoas) que acham as suítes (Acessórias/Onvio/Nibo) caras e pesadas.
- **Posicionamento:** ferramenta **focada e barata, com preço público** — não uma suíte. **WhatsApp-first** (critério de troca citado por contadores). Preço recalibrado em 2026-10-21 na [D18](./decisions.md#d18--recalibragem-de-planos-pela-carteira-real-e-segundo-eixo-de-upgrade) (supera os números da [D17](./decisions.md#d17--preço-público-e-métrica-de-cobrança-empresa-ativa-cadastrada)) — fonte canônica dos números: [`libs/contracts/src/plan.ts`](../libs/contracts/src/plan.ts).

  | Plano                 | Preço/mês  | Anual (10×) | Empresas | Contadores |
  | --------------------- | ---------- | ----------- | -------- | ---------- |
  | Teste                 | grátis 14d | —           | até 15   | ilimitados |
  | Essencial             | R$ 119     | R$ 1.190    | até 30   | ilimitados |
  | Profissional (âncora) | R$ 189     | R$ 1.890    | até 80   | ilimitados |
  | Escritório            | R$ 299     | R$ 2.990    | até 200  | ilimitados |

  Métrica de cobrança: **Empresa ativa cadastrada** (teto por plano) — não por usuário, não
  por GB, não por competência aberta (essa última daria ao Contador o incentivo de _deixar
  de abrir competência_ para cair de tier). A trava é no cadastro de Empresa nova
  (`CompanyRepository.assertCompanyCapacity`), nunca em competência já aberta, e tem **folga
  de 20%** com aviso antes de recusar. WhatsApp é BYO: a Contabilidade conecta o próprio WABA
  e a Meta cobra ela direto (~R$10–20/mês no uso típico, fora do preço do Competa). No teste de
  14 dias o WhatsApp sai pelo número do Competa, com teto de 100 mensagens ([D22](./decisions.md#d22--whatsapp-número-próprio-via-embedded-signup-e-número-do-competa-só-no-teste)).

  **Segundo eixo de upgrade** (Profissional+, e liberado no teste): marca do escritório no Link
  de Upload e nos e-mails · cadência de lembretes configurável · zip da competência inteira.
  Existe para os ~20% do mercado com ≤30 clientes, que nunca disparam o eixo de volume.

  A tabela acima é a de lançamento **e** a madura: a D18 cancelou o "preço maduro" R$129/199/349
  da D17. Os 10 primeiros escritórios entram pela **Oferta Fundador** (R$89/139/219 vitalício)
  em troca de depoimento gravado + estudo de caso com número medido.

- **Time:** dev solo.

## Atores

| Ator                           | Quem é                                                                 | O que faz                                                                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **Contador**                   | Usuário da Contabilidade (N Contadores por Contabilidade, via convite) | Cadastra Empresas, escolhe/deriva templates, aplica overrides, abre/encerra competências, revisa documentos (em lote por item), baixa zips |
| **Responsável**                | Pessoa de contato da Empresa                                           | Recebe o link por email/WhatsApp, envia documentos pelo navegador (sem senha) ou pelo App (com cadastro)                                   |
| WhatsApp Cloud API (Meta)      | Sistema externo                                                        | Entrega links e lembretes                                                                                                                  |
| Provedor de email (SES/Resend) | Sistema externo                                                        | Entrega links, lembretes e reenvios (canal que nunca bloqueia o fluxo)                                                                     |
| FCM                            | Sistema externo (push)                                                 | Notifica Responsáveis cadastrados no App                                                                                                   |
| Cloudflare R2                  | Sistema externo                                                        | Armazena documentos e zips (upload direto por URL pré-assinada)                                                                            |
| Better Auth                    | Biblioteca (self-hosted na API)                                        | Autenticação do Contador e do Responsável cadastrado                                                                                       |

## Jornada principal (Ciclo da Competência)

```
[Contador] cadastra Empresas (template + overrides + flags)
    → "Abrir Competência" → fan-out: 1 Solicitação por Empresa ativa (com email)
      (checklist efetivo → snapshot de Itens com due_date congelado)
    → [messaging] envia Link de Upload (email + WhatsApp; push se tem App)
    → [Responsável] sobe Documentos (multi-arquivo ou zip; navegador sem senha OU App)
    → [Contador] revisa EM LOTE: aceita Item | rejeita (reabre Item + reenvia link SÓ por email)
    → [Sistema] lembretes agrupados de pendência (máx. 2); prazo por item estourado → notifica ambos
    → todos aceitos = RequestCompleted → [Contador] Encerra (palavra final; pode com pendências)
    → [Contador] baixa Zip (empresa/competência ou competência inteira)
```

Detalhes: linha do tempo de eventos em [`domain.md`](./domain.md); algoritmo de fan-out em [`database-schema.md`](./database-schema.md).

## Nome e marca

- **Nome decidido:** **Competa** — de "competência", o conceito central do produto (_abrir a
  competência_); ecoa "completa". Domínio `competa.com.br` livre em 2026-08-26.
- Codinome do repositório: `contabilidade`.
- Pendente: verificação de marca no INPI.
- **Voz:** português do Brasil, direta e sem jargão de software. A interface fala a língua do
  escritório: Competência, Solicitação, Item, Responsável, Contabilidade.

## Contexto de mercado (digest do discovery)

Veredito do discovery (2026-08-26): **✅ GO condicionado** ao recorte **web-first, WhatsApp-first, preço público e barato** — não à versão com app mobile na v1 e posicionamento genérico. Nota 29/40.

- **A dor virou categoria.** Concorrentes BR (Acessórias 8.500+, Nibo 15.000+, Gestta/Onvio da Thomson Reuters, Omie G-Click) e globais (Content Snare, TaxDome 10.000+, Financial Cents) vivem dela. Dois patamares de preço comprovados: especializadas US$35–215/mês por firma; suítes US$50–150/user/mês.
- **Gaps reais explorados pelo produto:** preço 100% opaco no BR (única âncora pública: G-Click R$100/mês), produtos pesados, **link sem senha raro**, **zip por cliente/mês inexistente** nos anúncios.
- **Alerta Qive:** NF-e tende a ser resolvida por captura automática na SEFAZ. O valor durável está nos documentos **não estruturados** (extratos, folha, recibos) — por isso o modelo é agnóstico ao tipo de arquivo (sem parsing de XML na v1).
- **Alerta FileInvite:** o único especializado que tentou viver só de coleta no nicho contábil abandonou o segmento — sinal de teto de preço para ferramenta avulsa.
- **Carteira real do escritório-alvo (pesquisa de 2026-10-20, base da D18):** [Fenacon](https://fenacon.org.br/), 111 escritórios — 10 a 300 clientes, média **72,25**; 20% têm 1–30, **34% têm 31–60**, 21% têm 61–90. [Sescon-SP](https://sescon.org.br/), 255 escritórios — média 187, mediana 150, 17% até 50. **PNEC/CFC 2017** — média de 93 clientes para 12 funcionários (≈7,8 clientes por pessoa). Honorários (Sescon-SP): faixa modal **R$301–500/mês** por cliente Simples Nacional. Consequência: o teto de 20 empresas da D17 cobria ~13% do mercado-alvo, e R$189 para 80 empresas é ~R$2,36 por cliente contra um honorário de R$300–500.
- **Regulatório:** nenhum bloqueio. O SaaS opera como **operador LGPD** (obrigações leves, responsabilidade solidária). Sem licença/registro CFC. Tratar storage como se pudesse conter dado sensível (folha revela sensível por inferência: sindicato, atestados). Link sem senha aceitável com expiração curta + escopo só-upload + vínculo a email/telefone.
- **Custo operacional real (revisado em 2026-10-18):** ~R$6,50 por cliente/mês — storage R2 ($0,015/GB-mês, egress grátis) + email + taxa do gateway. **O WhatsApp não entra** nos pagantes: a integração é BYO (Embedded Signup, token do próprio tenant), então a Meta cobra a Contabilidade direto. A exceção é o teste (D22): até 100 mensagens pelo número do Competa, ~R$4 por teste no pior caso. A estimativa anterior (~R$465/mês para 50 escritórios, dominada por mensagem) estava errada por assumir WhatsApp como custo nosso. Margem bruta ~93% em 100 pagantes; a restrição é CAC e suporte, não infra.

### Hipóteses mais arriscadas (validar antes do produto completo)

1. 🔴 Contadores pagam por uma ferramenta **avulsa** de coleta em vez de uma suíte? → landing com preço público + 10 conversas. Com a D18 a validação deixa de ser carta de intenção: a **Oferta Fundador** dá aos 10 primeiros R$89/139/219 vitalício, em troca de depoimento gravado e estudo de caso com número medido. Meta: 3 assinaturas reais.
2. 🔴 O **link sem senha** realmente aumenta a taxa de entrega? → concierge de 1 mês com o contador design-partner (5–10 clientes); medir entrega sem ligação vs. mês anterior.
3. 🟡 Dev solo consegue os primeiros 10 escritórios pagantes sem força de vendas? → 30 dias de outreach (indicação + fórum Contábeis + conteúdo); meta 10 demos.

> Priorize chegar ao fluxo central ponta-a-ponta (ver marco "Após TASK-024" em [`roadmap.md`](./roadmap.md)) — é onde o concierge do discovery pode rodar — antes de construir as fases posteriores.

## Roadmap

Backlog v1 em fatias verticais finas (esqueleto ambulante), fases 0–9 e marcos de validação: [`roadmap.md`](./roadmap.md).

## Princípios de produto

1. **O Responsável nunca precisa de conta.** Conta é oferta, nunca mecanismo — o Link de
   Upload sozinho tem de bastar para enviar documento (D14).
2. **Construir com a rota que existe.** Tela degradada e sinalizada vale mais que endpoint
   inventado; cada lacuna é visível na própria interface (ver `frontend-status.md`).
3. **Foco, não suíte.** O produto ganha por ser barato, previsível e estreito — cada
   funcionalidade nova precisa caber no ciclo da Competência.
4. **Agnóstico ao tipo de arquivo.** O valor durável está no documento não estruturado; sem
   parsing fiscal na v1.
5. **Estado nunca é só cor.** Painel denso, escritório apressado: status pede ícone + texto.

## Acessibilidade e inclusão

- Padrão exigido: **WCAG AA**. Contraste mínimo 4.5:1 para texto pequeno (as pílulas de
  status têm 11px) e 3:1 para ícone decorativo maior.
- Todo controle com nome acessível, todo campo com `label`, um `h1` por página, sem salto de
  nível de heading, sem `id` duplicado.
- Status nunca comunicado só por cor.
- A página pública de envio (`/envio/:token`) é **mobile-first**: chega por WhatsApp/email e é
  aberta no celular do Responsável, muitas vezes fora do escritório.

## Evidências disponíveis

- Discovery de mercado de 2026-08-26 com concorrentes, faixas de preço e alertas
  (seção "Contexto de mercado" acima) — a única âncora de preço pública no BR é G-Click
  R$100/mês.
- Pesquisa de preço de 2026-10-18 (D17): Content Snare US$35–215/mês **por conta**, cobrando
  por *active requests* — o concorrente funcionalmente mais próximo; Karbon US$59–89/user;
  Financial Cents US$19–69/user; TaxDome US$800–1.200/seat/ano; Nibo R$199–479/mês.
- Produto real rodando: API NestJS (`apps/api`) e web Angular (`apps/web`), fases 0–10,
  estado tela a tela em [`frontend-status.md`](./frontend-status.md).
- Decisões registradas em [`decisions.md`](./decisions.md); domínio em [`domain.md`](./domain.md).
- **Não existe ainda** (não inventar): cliente pagante, depoimento, estudo de caso, logotipo,
  identidade visual definida, número de uso, imprensa. O preço da D18 é **pesquisado, não
  validado** — nenhum escritório pagou R$189 ainda.
