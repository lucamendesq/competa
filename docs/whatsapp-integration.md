# Integração WhatsApp (Meta Cloud API)

## Variáveis de Ambiente

As seguintes variáveis devem ser configuradas no arquivo `.env` para o funcionamento da integração:

- `META_APP_ID`: ID do aplicativo Meta (necessário para o OAuth / Embedded Signup).
- `META_APP_SECRET`: Segredo do aplicativo Meta (necessário para o OAuth e validação do webhook).
- `WHATSAPP_VERIFY_TOKEN`: Token de verificação (string arbitrária) configurado no painel da Meta para assinatura e validação do webhook.
- `WHATSAPP_SHARED_WABA_ID`, `WHATSAPP_SHARED_PHONE_NUMBER_ID`, `WHATSAPP_SHARED_ACCESS_TOKEN`: número do Competa usado no teste de 14 dias (D22). Opcionais: sem eles o teste só manda email. O token é de usuário de sistema e vive só no env.
- Web: `VITE_META_APP_ID` e `VITE_META_CONFIG_ID` (ID da configuração do Embedded Signup). Sem eles, fora de produção o web usa um cadastro de mentira.
- `META_GRAPH_VERSION`: (Opcional) Versão da API Graph da Meta. Exemplo: `v19.0`. Se não for informada, será assumido `v19.0`.
- `WHATSAPP_ENCRYPTION_KEY`: 32 bytes em hexadecimal (64 caracteres, gerada com `openssl rand -hex 32`) usada pelo `WhatsappCryptoService` para cifrar (AES-256-GCM) os tokens de acesso de cada tenant no banco. Obrigatória em produção (`REQUIRED_IN_PRODUCTION`) e sem fallback: sem ela a API não sobe.

## Nota de Arquitetura

### Isolamento de Tenant (Tenant Isolation)

Toda comunicação e configuração referente ao WhatsApp no banco de dados (`whatsapp_integration` e relatórios de envio em `message`) está vinculada estritamente à `accounting_firm_id`. Todas as chamadas para as rotas da API usam o decorador `@CurrentScope()` resolvendo `FirmScope`, que impede que um usuário interaja, consulte ou envie mensagens utilizando as credenciais de outra Contabilidade (tenant).

### Segurança de Credenciais

O token de acesso de longa duração (long-lived / system-user token) recebido via Embedded Signup é sensível, visto que ele permite enviar mensagens tarifadas em nome do cliente. Para protegê-lo:

1. O fluxo OAuth ocorre no backend (troca de código) e o token final nunca é exposto ao frontend (`WhatsappSettingsController.getStatus` não o devolve).
2. O token é salvo criptografado na tabela `whatsapp_integration` usando o `WhatsappCryptoService` e uma chave mantida apenas no `.env` (`WHATSAPP_ENCRYPTION_KEY`).
3. **Tokens cifrados com a antiga chave zerada (COM-188): nada a re-cifrar.** Até a correção, a falta da variável fazia o serviço cifrar com `'0'.repeat(64)`. Nenhum token real da Meta chegou a ser gravado com ela: em produção o `POST /whatsapp/onboard` responde 503 antes de gravar qualquer integração, e fora de produção ele grava só o token de mentira (`MOCK_INTEGRATION`). Linha antiga de dev/staging cifrada com outra chave deixa de decifrar; o envio por WhatsApp falha, degrada para email (regra 11 do `AGENTS.md`), e reconectar a integração regrava o token com a chave atual. Quando o Embedded Signup real entrar, a chave já é obrigatória.

### Roteamento de Webhooks

Os webhooks enviados pela Meta (status `delivered`, `read`, `failed`) fornecem o `metaMessageId` e também o ID do número de telefone associado.
A rota de webhook é pública (`@PUBLIC()`), então verificamos:

- A autenticidade pelo `WHATSAPP_VERIFY_TOKEN` no desafio (`GET`).
- As atualizações (`POST`) não possuem token de escopo na requisição. Em vez disso, o sistema busca pela mensagem enviada usando o `metaMessageId` gerado no envio original e assim atualiza o seu status (`deliveredAt`, `readAt`, `failedAt`) de forma idempotente, sem vazar informações entre tenants, visto que o ID da mensagem já carrega indiretamente o tenant correspondente na base.

### Ciclo de Vida da Mensagem

1. Uma solicitação de envio invoca o `WhatsappProvider.send()`.
2. Caso o tenant tenha uma integração ativa, o serviço injeta as variáveis no modelo Utility (padrão `competa_test_message` ou outras notificações) e despacha à Meta via `POST /{phone-number-id}/messages`.
3. A API responde com um `messages[0].id` (referido internamente como `metaMessageId`).
4. A base (tabela `message`) salva o registro de envio contendo: `tenantId`, `recipient`, `metaMessageId`, data da solicitação, e `purpose`.
5. Ao longo do tempo, a Meta dispara webhooks atualizando o status dessa mensagem (entregue, lida, falha).
6. O sistema atualiza de forma assíncrona o log local da mensagem, viabilizando métricas e auditoria.

### Número do Competa no teste (D22)

`WhatsappRepo.senderFor(firmId)` decide o remetente: número próprio `active` vence; senão, o
número do Competa se a assinatura está `trialing` e vigente e a Contabilidade usou menos de
`TRIAL_WHATSAPP_MESSAGE_CAP` mensagens de WhatsApp não falhas. Sem remetente, o `link_delivery`
nem tenta (`MessagesRepo.whatsappAvailable`), para não gravar `failed` por Solicitação.

### Embedded Signup

`POST /whatsapp/onboard` (dono) recebe `{ code, wabaId, phoneNumberId }` e, só em produção,
chama a Meta (`providers/meta-onboarding.ts`): troca do `code`, leitura do número, assinatura do
app no WABA, registro do número com PIN aleatório (descartado) e criação dos modelos. Fora de
produção é o mock e a integração já nasce `active`. O PIN não é guardado: redefinir a
verificação em duas etapas exige o Business Manager.

## Guia de Setup / Onboarding para Desenvolvedores

1. **App Meta:** Crie um aplicativo empresarial no Meta for Developers, configure o produto "WhatsApp".
2. **Webhooks:** Vá em Configurações > Webhooks no Meta for Developers e cadastre sua URL (ex: `https://api.competa.com.br/whatsapp/webhook`). Insira o mesmo `WHATSAPP_VERIFY_TOKEN` que você declarou nas variáveis de ambiente e marque a assinatura para `messages`.
3. **Embedded Signup:** vire Tech Provider, crie a configuração do Embedded Signup (WhatsApp Business Account + número) e informe o ID dela em `VITE_META_CONFIG_ID`. Ajuste os domínios permitidos para dev/prod.
4. **Número do Competa (teste):** crie um WABA próprio com número verificado, gere um token de usuário de sistema, preencha `WHATSAPP_SHARED_*` e rode `pnpm --filter api whatsapp:shared-templates` para enviar os modelos à aprovação.

## Guia do Cliente (Contabilidade)

1. Acesse **Configurações > WhatsApp** no painel da plataforma.
2. Durante o teste de 14 dias o link já vai por WhatsApp pelo número do Competa (até 100 mensagens). Para o número do seu escritório, certifique-se de que conta e cartão estão no Facebook/Meta Business Manager, pois a Meta cobra os envios de você.
3. Clique em "Conectar WhatsApp" (o fluxo "Meta Embedded Signup" abrirá). Siga as etapas, selecionando seu WABA e o número de telefone de disparo.
4. Ao final, a página retornará o seu status de conexão.
5. Utilize a ferramenta de **Mensagem de Teste** para verificar o envio e a recepção no seu celular (apenas usuários autenticados da Contabilidade podem enviar testes do seu próprio número configurado).
