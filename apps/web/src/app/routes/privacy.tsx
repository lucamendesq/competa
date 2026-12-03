import { PublicLayout } from '@/shared/components/layout/public-layout';

const sectionTitle = 'font-display text-base font-semibold text-foreground mt-8';

export function Component() {
  return (
    <PublicLayout title="Política de Privacidade">
      <p>
        O Competa trata documentos fiscais e dados de contato <strong>como operador</strong>, por
        conta da contabilidade que contratou o serviço (controladora dos dados), nos termos da LGPD.
        O serviço é operado pela iThink Soluções Inteligentes Ltda.
      </p>

      <h2 className={sectionTitle}>1. O que coletamos</h2>
      <p>
        Nome, e-mail e telefone dos responsáveis pelas empresas; os documentos enviados (notas,
        extratos, folhas e afins); e registros técnicos de acesso.
      </p>

      <h2 className={sectionTitle}>2. Para quê</h2>
      <p>
        Exclusivamente para a coleta e organização de documentos solicitados pela sua contabilidade.
        Não vendemos dados nem os usamos para publicidade.
      </p>

      <h2 className={sectionTitle}>3. Suboperadores</h2>
      <p>
        Armazenamento de documentos na Cloudflare (R2), banco de dados na Supabase, envio de e-mails
        pela Resend e envio de mensagens de WhatsApp pela Meta (WhatsApp Business Platform). Todos
        sob contrato e criptografia em trânsito.
      </p>

      <h2 className={sectionTitle}>4. WhatsApp</h2>
      <p>
        A contabilidade pode conectar o próprio número de WhatsApp Business por meio do Cadastro
        Incorporado (Embedded Signup) da Meta. Guardamos o identificador da conta e do número e um
        token de acesso, cifrado, usados apenas para enviar as solicitações de documentos que a
        contabilidade criou. Não lemos conversas nem usamos o número para outra finalidade. Durante
        o período de teste, as mensagens podem sair por um número do Competa. A contabilidade pode
        desconectar o número a qualquer momento nas configurações, o que apaga o token.
      </p>
      <p>
        Só enviamos mensagem a contatos que a contabilidade cadastrou e que têm relação com ela. As
        mensagens seguem os termos e as políticas da Meta para o WhatsApp Business.
      </p>

      <h2 className={sectionTitle}>5. Retenção</h2>
      <p>
        Documentos fiscais ficam guardados pelo prazo legal (em geral 5 anos). Quando uma
        contabilidade encerra o contrato, os dados são retidos por 90 dias e depois eliminados.
      </p>

      <h2 className={sectionTitle}>6. Seus direitos</h2>
      <p>
        Você pode pedir acesso, correção ou eliminação dos seus dados (arts. 18 e seguintes da LGPD)
        pelo e-mail contato@competa.com.br — respondemos em até 15 dias. Pedidos sobre documentos
        fiscais são encaminhados à contabilidade responsável, que é a controladora. Para pedir a
        exclusão de dados ligados ao WhatsApp, use o mesmo e-mail.
      </p>
    </PublicLayout>
  );
}
