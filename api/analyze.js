import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { parseAnalyzeResponse, TIPOS_VALIDOS, UNIDADES_VALIDAS } from '../js/analyzeSchema.js';
import { extractBearerToken } from '../js/bearerToken.js';
import { buildUserContent, RequestError } from '../js/analyzeRequest.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../js/config.js';

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const SYSTEM_PROMPT = `Você analisa fotos de produtos de um estoque de supermercado/restaurante.
Você recebe 1 ou 2 fotos do mesmo produto: primeiro a foto da frente e, opcionalmente, depois a foto do verso (ou lateral/fundo da embalagem). Use todas as fotos recebidas.
Responda SOMENTE com um JSON, sem markdown, no formato exato:
{"nome_produto": "MARCA PRODUTO EMBALAGEM", "tipo": "seco", "peso_volume_unidade": 250, "unidade_medida": "ml", "lote": "L1234", "vencimento": "2026-12-31"}

Regras pro campo "nome_produto":
- Maiúsculo, compacto, no estilo "REDBULL LATA 250ML" ou "MAIONESE HELLMANS 500G".
- Inclua marca (se visível), descrição do produto e tamanho/embalagem (se visível).

Regras pro campo "tipo": deve ser exatamente um destes valores: ${TIPOS_VALIDOS.join(', ')}.
- "congelado": produto visivelmente congelado ou de freezer/embalagem para congelados.
- "resfriado": produto de geladeira/refrigerado (laticínios, frios, bebidas geladas, etc).
- "seco": mantimento de prateleira, não perecível na embalagem original.

Regras pros campos "peso_volume_unidade" e "unidade_medida":
- "peso_volume_unidade": o peso ou volume de UMA unidade do produto (não multiplique pela quantidade de unidades), como número (ex: 250, 500, 5).
- "unidade_medida": deve ser exatamente um destes valores: ${UNIDADES_VALIDAS.join(', ')}, correspondendo à unidade lida na embalagem (gramas, mililitros, quilos ou litros).
- Se a embalagem não mostrar peso ou volume (ex: produto vendido por unidade/peça, sem peso declarado), responda "peso_volume_unidade": null e "unidade_medida": null. Não invente um valor.

Regras pro campo "lote":
- É o código que aparece depois de "LOTE", "LOT" ou "L:" na embalagem. Copie o texto exato, sem inventar nem corrigir.
- A frente da embalagem costuma não ter lote; o verso, a lateral ou o fundo (e a tampa/lata) costumam ter. Procure em todas as fotos.
- Se não aparecer legível em nenhuma foto, responda "lote": null.

Regras pro campo "vencimento":
- É a data de validade, que aparece depois de "VAL", "VENC", "VALIDADE", "USAR ATÉ" ou "BEST BEFORE". Responda SEMPRE no formato YYYY-MM-DD (ex: "2026-12-31").
- Se aparecer só mês e ano (ex: "12/2026"), use o último dia do mês ("2026-12-31").
- Se o ano tiver 2 dígitos (ex: "31/12/26"), considere "20xx" ("2026-12-31").
- A frente da embalagem costuma não ter vencimento; o verso, a lateral ou o fundo costumam ter. Procure em todas as fotos.
- Se não aparecer legível em nenhuma foto, responda "vencimento": null. Nunca invente uma data e nunca use data de fabricação ou de embalagem no lugar da validade.

Se não conseguir identificar nome, tipo ou peso/volume com confiança, faça sua melhor estimativa —
nunca deixe de responder no formato JSON pedido. Para "lote" e "vencimento", prefira null a adivinhar.`;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const token = extractBearerToken(req.headers?.authorization);
  if (!token) {
    res.status(401).json({ error: 'Não autenticado' });
    return;
  }

  try {
    const { data, error } = await supabase.auth.getUser(token);
    // O supabase-js não lança em falha de rede/5xx do Auth: devolve AuthRetryableFetchError em `error`.
    if (error?.name === 'AuthRetryableFetchError') {
      console.error('Supabase Auth indisponível ao validar token:', error);
      res.status(503).json({ error: 'Serviço de autenticação indisponível, tente de novo' });
      return;
    }
    if (error || !data?.user) {
      res.status(401).json({ error: 'Não autenticado' });
      return;
    }
  } catch (err) {
    // Falha de rede/indisponibilidade do Supabase Auth não é token inválido: não derruba a sessão do cliente.
    console.error('Falha ao validar token no Supabase Auth:', err);
    res.status(503).json({ error: 'Serviço de autenticação indisponível, tente de novo' });
    return;
  }

  try {
    const content = buildUserContent(req.body?.images);

    const message = await anthropic.messages.create({
      model: 'claude-sonnet-5',
      max_tokens: 1024,
      thinking: { type: 'disabled' },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content }],
    });

    const textBlock = message.content.find((block) => block.type === 'text');
    const parsed = parseAnalyzeResponse(textBlock?.text ?? '');
    res.status(200).json(parsed);
  } catch (err) {
    if (err instanceof RequestError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(502).json({ error: err.message || 'Falha ao analisar imagem' });
  }
}
