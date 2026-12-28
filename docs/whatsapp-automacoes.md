# Automação de WhatsApp + Instagram (atendente de IA)

Leia só este arquivo para mexer no atendimento automático do WhatsApp e do Instagram (DMs, comentários, aviso para a chefe, automações de post). Atualize aqui (não no CLAUDE.md) quando algo mudar.

## Quando o dono disser "tá alucinando"
1. Ache a conversa: MCP `list_conversations` / `get_conversation` (ou o print que ele mandar). Veja a mensagem do cliente e o que a IA respondeu.
2. Se ele pedir, desligue a IA só nessa conversa (`update_conversation`, IA off + needs_human) e não responda o cliente.
3. Descubra a causa e corrija no lugar certo, nesta ordem:
   - Faltou informação ou a IA chutou → `agent_knowledge` (resposta certa) via `update_brand_settings`.
   - Jeito de falar / quando não responder → `agent_instructions` via `update_brand_settings` (regra curta, com o exemplo do caso).
   - Erro que o prompt não segura (link errado, resposta que não devia sair) → trava no código em `inbox.ts` (como as travas de link de produto e de conversa continuada).
4. Anote o caso na lista "Casos corrigidos" abaixo (data, o que houve, o que mudou).
5. Responda ao dono em 2-3 linhas: o que estava errado e o que mudou.

## Casos corrigidos
- 16/11/2026 — Lory (revendedora) perguntou "guardou os meus?" e a IA mandou link de produto. Correção: trava de conversa continuada (2 h) + regra "ENTENDA ANTES DE RESPONDER"; IA desligada na conversa dela.
- 25/11/2026 — Cliente no WhatsApp disse que comprou presencial ("aqui presencial ontem") e a IA respondeu que ia "chamar alguém da equipe pra confirmar esse pedido"; ela já tinha retirado na hora. Correção: seção "COMPRA PRESENCIAL" no `agent_instructions` — compra presencial não é pedido do site (nada de número de pedido/rastreio); só contar que comprou, agradecer ou mandar foto = não responde (ignore); problema com a compra presencial = handoff calado; só responde pergunta clara de produto/compra nova. O handoff também não diz mais "chamar alguém da equipe".
- 30/11/2026 — Cliente perguntou do "Zé Gotinha do Lula" e a IA disse que não tinha no catálogo (a busca não achou). Correção: bloco "PRESIDENTE / LULA" no `agent_knowledge` — pergunta sobre presidente/Lula/política = manda sempre os 2 links (Zé Gotinha Presidente + Lula é Tetra); e a trava de link em `inbox.ts` agora aceita links de produto escritos na base de conhecimento.

## Estado atual (23/11/2026)
- WhatsApp da loja conectado: 556195175906 ("Brax pins mania"), pelo WAHA no **Render** grátis: serviço `waha:gows`, https://waha-gows-0d5r.onrender.com, sessão `default`, motor GOWS. Roda 24 h na nuvem (não precisa do PC do dono). `wahaKeepAlive` no cron pinga e religa a sessão. Se a sessão cair (FAILED), o dono escaneia o QR de novo no painel do WAHA (chave = `WAHA_API_KEY` nas variáveis do serviço no Render).
  - WAHA Core = 1 número só. Render grátis = 750 h/mês por conta (1 serviço 24 h).
  - `waha-space/Dockerfile` (Hugging Face) ficou sem uso: Spaces Docker passaram a ser pagos.
- Atendente de IA ligado (`brand_settings.agent_enabled` = true) no WhatsApp e no Instagram.
- `brand_settings.handoff_phone` = 6191009274 (a chefe): recebe o resumo de cada handoff.
- IA desligada (conversa tratada à mão, não responder): Instagram lurdiyear (03ce50ef-…), revendedora Lory (3b21ea23-…).

## Regras fixas do dono
- Número da loja **só responde**, nunca puxa conversa nem prospecta. Única exceção: 1 mensagem de carrinho abandonado (ver abaixo).
- Prospecção só de conta WAHA marcada `meta.brand = 'paginaspro'` (`_shared/prospect.ts`).
- Resposta tem que parecer humana (nada de cara de IA).
- Pedido: pede o número do pedido. Loja física / pontos de retirada que não estão no conhecimento, troca e defeito → manda para a chefe (handoff).
- Nunca informar preço (varia por modelo e kit): manda o link do produto/site.

## Como funciona (código)
- **Envio WAHA** (`_shared/whatsapp.ts`): resposta da IA marca como lida, mostra "digitando…" 2,5–12 s (`wahaTypeLikeHuman`) e só então manda.
- **Agente de DM** (`inbox.ts` `autoReply` → `draftReply` → `runAgent` em `claude.ts`). Ferramentas da Nuvemshop (`storeTools`): buscar_produtos, info_loja, cupons_ativos, consultar_pedido.
  - Responde uma vez só a mensagens seguidas.
  - Instagram: só dúvidas de produto/compra/pedido. Menção em story, post compartilhado, sem texto, cumprimento solto, elogio e assunto fora de compra = `ignore`. Dúvida que não sabe = handoff calado (needs_human, sem mensagem).
  - Produto: só manda link se `buscar_produtos` achou exatamente o pedido. Trava no código: link `/produtos/` que a busca não devolveu (nem está no `agent_knowledge`) bloqueia a resposta. Produto fixo por assunto (ex.: presidente/Lula) = escreva os links no `agent_knowledge`.
  - Pedido: pede só o número. No WhatsApp, celular da conversa igual ao da compra (últimos 8 dígitos; `orderSummary` traz `phone`) confirma o comprador; senão pede e-mail ou nome completo.
  - Handoff: aviso no celular + `alertBoss()` manda pelo WhatsApp da loja um resumo (quem, canal, motivo, últimas mensagens) para `handoff_phone`. Mensagem ao cliente = `agent_handoff_message` ("Vou ver isso aqui rapidinho e já te retorno 😊").
  - Não responde mensagens vindas de `handoff_phone` nem `sale_alert_phone`.
  - Conversa continuada (mensagem anterior é da pessoa e está sem resposta no Studio há mais de 2 h = a equipe responde pelo app): não responde, vira `needs_human` calada + aviso + `alertBoss` (caso Lory "guardou os meus?", 16/11/2026).
- **Prompt e conhecimento** ficam no banco, não no código: `brand_settings.agent_instructions` (tom humano + seção "ENTENDA ANTES DE RESPONDER": não chutar; referência a combinado anterior = handoff calado) e `agent_knowledge` (respostas da chefe: retirada no Bloco G do Min. Saúde, Feirinha da Esplanada, às vezes Fiocruz/MEC/PO 700/FS UnB, 10h–18h; revenda mínimo 100; personalizado mínimo 200, arte passa por aprovação, 20 dias — e, até o fim de 2026, avisa que a fábrica está cheia e novos pedidos só saem no começo de 2027 (resposta modelo no próprio conhecimento, 24/11/2026); pré-venda depende da fábrica; emite nota; cartão personalizado; troca/defeito = handoff; cupons PRIMEIRACOMPRA/COMPREAGORA; também vende no Mercado Livre, Shopee e TikTok Shop, com os links das lojas, desde 23/11/2026). Editar pela ferramenta MCP `update_brand_settings` ou em Studio → Claude e API.
- **Mensagem para a chefe pelo GitHub**: `scripts/wa-boss.ts` + workflow `wa-boss.yml` (input TEXT → `handoff_phone`).
- **Mercado Livre na caixa de entrada**: ver `_shared/ml-inbox.ts` (descrito no CLAUDE.md, seção Mercado Livre). 
- **Atendente do Mercado Livre** (pedido do dono em 28/12/2026; `_shared/ml-agent.ts`, `runMlAgent` no cron a cada minuto, depois da leitura do ML): responde sozinho perguntas de anúncio e mensagens de pedido quando sabe. A chefe (`handoff_phone`) só recebe o que a IA não resolve: dúvida que não sabe ou pedido com troca/problema (o que quer, o que comprou, o que escreveu). O que a IA respondeu não gera aviso.
  - Sempre da chefe: troca, defeito, errado/faltando, não recebeu, devolução, reembolso, cancelamento, endereço (`needsBoss`, no código) e o que a IA não souber. No pedido o cliente recebe um "já passei para a equipe"; na pergunta do anúncio NÃO (o ML aceita uma resposta só, fica livre para a chefe).
  - Trava (`forbidden`): resposta com link, contato, outro canal, cupom ou preço não sai, vira aviso para a chefe.
  - `conversations.meta`: `ai_seen` = última mensagem tratada; `boss` = com a chefe (a IA só repassa até a equipe responder pelo app ou pelo Studio); `boss_alert` = aviso que não saiu (tenta de novo). Desligar: botão da IA na conversa, ou `agent_enabled` (desliga todos os canais). Mensagem com mais de 7 dias, ou de mais de 24 h antes de ligar (`social_accounts.meta.ml_agent`), não é respondida.
- **Atendente da PáginasPro** (outra marca, `_shared/paginaspro-agent.ts`) e WhatsApp oficial em coexistência (`PaginasProWhatsApp.tsx`, "Conectar com Facebook"): descritos no CLAUDE.md, seção Landing pages.

## Instagram
- Comentários e DMs chegam pelo cron (`instagram-poller.ts`, a cada minuto). App da Meta aprovado (vale para qualquer conta).
- DM: mesmo atendente do WhatsApp (`autoReply`), com as regras de Instagram acima (só dúvida de produto/compra/pedido; o resto = `ignore` ou handoff calado).
- Comentário: responde pelas automações (palavra-chave → resposta no comentário e/ou link no direct). Contas da PáginasPro e de canal ficam fora.

## Automações
- **Automação por post** (`auto-link.ts`, cron a cada 5 min): post novo no IG → acha o produto (`options.product` ou IA pela legenda/foto) e cria automação só daquele post: qualquer comentário (`match_mode` any, uma vez por pessoa) recebe o link do produto no direct (pedido do dono em 28/11/2026; antes eram só as palavras "eu quero/quero/link" e a da legenda). Palavras-chave ignoram letras esticadas ("querooo" = "quero", `matching.ts`) e "@{username}" não vira "@@". Liga/desliga: `brand_settings.auto_post_link`.
- Automações de comentário: ferramentas MCP `list_automations`/`upsert_automation`/`delete_automation`. Contas da PáginasPro ficam fora.
- **"Enviar todos" (prospecção)** (`SendAll.tsx`; cron `runProspectSends` em `_shared/prospect.ts`): até 30 leads na fila (`leads.send_after` 4–9 min aleatório, `send_text` com `{saudacao}`), 1 por vez pelo WAHA da PáginasPro, seg–sáb 8h–20h, mínimo 3 min entre envios, máx. 30/24 h. Número sem WhatsApp vira "Não fechou". 3 erros em 30 min ou nenhum WAHA = pausa + aviso. Sem WAHA = 1 a 1 pelo wa.me. Ainda não há número da PáginasPro conectado.

## Carrinho abandonado do site (30/11/2026)
- `_shared/cart-recovery.ts` (`runCartRecovery`, cron a cada 10 min, 9h–21h de Brasília; tabela `cart_recovery`; liga/desliga `brand_settings.cart_recovery`).
- 2 h depois do abandono (`/checkouts` da Nuvemshop): cupom com o nome do cliente (VOLTA + nome + 3 sorteados, ex.: VOLTAANA7K2; sem nome, VOLTAxxxxx) só daquele carrinho, aplicado nele (`/checkouts/{id}/coupons`), 1 uso, vale 15 dias, pode ser usado junto com as promoções da loja.
  - Primeira compra (nenhum pedido pago com o e-mail; cupom com `first_consumer_purchase`): 20% a partir de R$ 100, 10% abaixo.
  - Já é cliente: 10% em qualquer valor.
- Avisa por e-mail (Resend) e com **uma** mensagem no WhatsApp da loja, explicando as regras (validade, uso único; o cupom acumula com as promoções da loja, mas isso não é dito ao cliente) e "responda SAIR". **Exceção autorizada pelo dono** à regra "o número da loja só responde". Quem respondeu SAIR não recebe mais.
- 24 h depois, se o cupom não foi usado: 2º e-mail com a data de validade. Cupom usado = `recovered_at`.
- Um cupom por cliente (e-mail ou celular) a cada 30 dias.

## Opções avaliadas (não feitas)
- **2º número (pessoal/PáginasPro)**: WAHA Core só aceita 1 sessão. Caminhos: 2º serviço no Render pago (~US$ 7/mês) ou OpenWA (vários números grátis, mas pesado — um navegador por número — e "roda local" exige PC ligado). Mesmo risco de banimento (não oficial).
- **API oficial (Cloud API / MCP `mcp.facebook.com/whatsapp_business_tools`, beta)**: sem risco de "ferramenta pirata", mas a 1ª mensagem para quem nunca falou precisa de modelo aprovado (marketing, ~R$ 0,35/msg). Faltaria: criar o modelo e o "Enviar todos" usar o modelo quando o número estiver na API oficial.
