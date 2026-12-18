import { supabase } from './supabaseClient.js';
import { onSession, signInWithGoogle, signOut } from './auth.js';
import { nomeResponsavel } from './authUser.js';
import { findCatalogMatch } from './catalogMatch.js';
import { isIsoDate, parseDataBr } from './dates.js';
import { findDuplicateProduto } from './duplicateCheck.js';
import { formatVencimento } from './format.js';
import { buildFotoPath } from './fotoPath.js';
import { uploadFoto } from './fotoStorage.js';
import { mergeVersoAnalysis } from './previewMerge.js';
import { renderCatalogBadge, renderDuplicateBadge, renderTable } from './render.js';
import { filtrarProdutos } from './searchProdutos.js';
import { buildExportRows } from './xlsxExport.js';

const UNIDADES_VALIDAS = ['g', 'ml', 'kg', 'l'];

let catalogo = [];
let produtos = [];
let currentMatch = null;
let termoBusca = '';
let usuarioAtual = null;
let iniciado = false;
// Fotos escolhidas do produto em edição (a mesma imagem JPEG vai pra IA e, na Task 8, pro bucket).
// PhotoData = { base64, mediaType: 'image/jpeg', blob }
let fotos = { frente: null, verso: null };
let uploadId = crypto.randomUUID();
const thumbUrls = { frente: null, verso: null };
// Cada análise (frente ou verso) pega um número; só a mais recente pode escrever no card.
let analiseAtual = 0;
// Estados que travam o botão Adicionar: IA analisando ou envio (upload + insert) em andamento.
let analisando = false;
let adicionando = false;

const loginSection = document.getElementById('login-section');
const loginBtn = document.getElementById('login-btn');
const loginError = document.getElementById('login-error');
const appSection = document.getElementById('app-section');
const userName = document.getElementById('user-name');
const logoutBtn = document.getElementById('logout-btn');
const photoInput = document.getElementById('photo-input');
const photoVersoInput = document.getElementById('photo-verso-input');
const versoButton = document.getElementById('verso-button');
const thumbFrente = document.getElementById('thumb-frente');
const thumbVerso = document.getElementById('thumb-verso');
const previewSection = document.getElementById('preview-section');
const previewNome = document.getElementById('preview-nome');
const previewTipo = document.getElementById('preview-tipo');
const previewLote = document.getElementById('preview-lote');
const previewVencimento = document.getElementById('preview-vencimento');
const previewQuantidade = document.getElementById('preview-quantidade');
const previewPesoVolume = document.getElementById('preview-peso-volume');
const previewUnidade = document.getElementById('preview-unidade');
const addBtn = document.getElementById('add-btn');
const exportBtn = document.getElementById('export-btn');
const searchInput = document.getElementById('search-input');
const searchClear = document.getElementById('search-clear');
const toast = document.getElementById('toast');

function renderProdutos() {
  renderTable(filtrarProdutos(produtos, termoBusca), { onEdit: onEditProduto, onDelete: onDeleteProduto }, {
    termo: termoBusca,
    totalProdutos: produtos.length,
  });
}

function onBuscaChange(valor) {
  termoBusca = valor;
  searchClear.hidden = valor.trim() === '';
  renderProdutos();
}

function showToast(message) {
  toast.textContent = message;
  toast.hidden = false;
  toast.className = 'toast toast-error';
  setTimeout(() => { toast.hidden = true; }, 4000);
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler imagem comprimida'));
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(blob);
  });
}

// Redimensiona (máx. 1600px) e comprime em JPEG. O base64 sai do MESMO blob que vai pro bucket.
function resizeImageForUpload(file, maxDimension = 1600, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem'));
    reader.onload = () => {
      img.onerror = () => reject(new Error('Falha ao carregar imagem'));
      img.onload = () => {
        // Exceção síncrona dentro de um handler não rejeita a Promise: sem o try/catch ela ficaria pendente.
        try {
          const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob((blob) => {
            if (!blob) {
              reject(new Error('Falha ao comprimir imagem'));
              return;
            }
            blobToBase64(blob)
              .then((base64) => resolve({ base64, mediaType: 'image/jpeg', blob }))
              .catch(reject);
          }, 'image/jpeg', quality);
        } catch (err) {
          reject(err);
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function mostrarMiniatura(lado, blob) {
  const img = lado === 'frente' ? thumbFrente : thumbVerso;
  if (thumbUrls[lado]) URL.revokeObjectURL(thumbUrls[lado]);
  if (blob) {
    thumbUrls[lado] = URL.createObjectURL(blob);
    img.src = thumbUrls[lado];
    img.hidden = false;
  } else {
    thumbUrls[lado] = null;
    img.removeAttribute('src');
    img.hidden = true;
  }
}

function definirFoto(lado, photo) {
  fotos[lado] = photo;
  mostrarMiniatura(lado, photo ? photo.blob : null);
}

// Enquanto a IA analisa ou o produto está sendo enviado: não deixa adicionar nem trocar o verso
// (evita corrida, envio duplicado e dados pela metade).
function atualizarControles() {
  const ocupado = analisando || adicionando;
  addBtn.disabled = ocupado;
  photoVersoInput.disabled = ocupado;
  versoButton.classList.toggle('photo-button-disabled', ocupado);
}

function setAnalisando(ativo) {
  analisando = ativo;
  atualizarControles();
}

function sessaoExpirada() {
  showToast('Sessão expirada, entre de novo');
  setTimeout(() => location.reload(), 1500);
  const err = new Error('Sessão expirada');
  err.sessaoExpirada = true;
  return err;
}

async function analisarFotos(lista) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw sessaoExpirada();

  const response = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      images: lista.map(({ lado, foto }) => ({ imageBase64: foto.base64, mediaType: foto.mediaType, lado })),
    }),
  });
  if (response.status === 401) throw sessaoExpirada();
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `Erro ${response.status}`);
  }
  return response.json();
}

function falhaDeAnalise(err) {
  if (err.sessaoExpirada) return;
  showToast(`Não deu pra analisar a foto: ${err.message}. Preencha manualmente.`);
}

async function handlePhotoSelected(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;

  // Nova foto da frente = novo produto: zera o card, descarta o verso e gera novo uploadId.
  const analise = ++analiseAtual;
  setAnalisando(true);
  previewSection.hidden = false;
  previewNome.value = '';
  previewTipo.value = 'seco';
  previewLote.value = '';
  previewVencimento.value = '';
  previewQuantidade.value = '';
  previewPesoVolume.value = '';
  previewUnidade.value = '';
  currentMatch = null;
  renderCatalogBadge(null);
  renderDuplicateBadge(null);
  definirFoto('frente', null);
  definirFoto('verso', null);
  uploadId = crypto.randomUUID();

  try {
    const frente = await resizeImageForUpload(file);
    if (analise !== analiseAtual) return;
    definirFoto('frente', frente);

    const resultado = await analisarFotos([{ lado: 'frente', foto: frente }]);
    if (analise !== analiseAtual) return;

    const { nome_produto, tipo, peso_volume_unidade, unidade_medida, lote, vencimento } = resultado;
    previewNome.value = nome_produto;
    previewTipo.value = tipo;
    previewPesoVolume.value = peso_volume_unidade ?? '';
    previewUnidade.value = unidade_medida ?? '';
    previewLote.value = lote ?? '';
    previewVencimento.value = isIsoDate(vencimento) ? vencimento : '';
    currentMatch = findCatalogMatch(nome_produto, catalogo);
    renderCatalogBadge(currentMatch);
    renderDuplicateBadge(findDuplicateProduto(nome_produto, produtos));
  } catch (err) {
    if (analise === analiseAtual) falhaDeAnalise(err);
  } finally {
    if (analise === analiseAtual) setAnalisando(false);
  }
}

async function handleVersoSelected(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (!fotos.frente) return showToast('Tire primeiro a foto da frente.');

  const analise = ++analiseAtual;
  setAnalisando(true);

  try {
    const verso = await resizeImageForUpload(file);
    if (analise !== analiseAtual) return;
    definirFoto('verso', verso);

    const resultado = await analisarFotos([
      { lado: 'frente', foto: fotos.frente },
      { lado: 'verso', foto: verso },
    ]);
    if (analise !== analiseAtual) return;

    // O verso só completa o que está em branco; nome/tipo/badges ficam como estão.
    const mesclado = mergeVersoAnalysis(
      {
        lote: previewLote.value,
        vencimento: previewVencimento.value,
        peso_volume_unidade: previewPesoVolume.value,
        unidade_medida: previewUnidade.value,
      },
      {
        lote: resultado.lote ?? null,
        vencimento: isIsoDate(resultado.vencimento) ? resultado.vencimento : null,
        peso_volume_unidade: resultado.peso_volume_unidade ?? null,
        unidade_medida: resultado.unidade_medida ?? null,
      }
    );
    previewLote.value = mesclado.lote;
    previewVencimento.value = mesclado.vencimento;
    previewPesoVolume.value = mesclado.peso_volume_unidade;
    previewUnidade.value = mesclado.unidade_medida;
  } catch (err) {
    if (analise === analiseAtual) falhaDeAnalise(err);
  } finally {
    if (analise === analiseAtual) setAnalisando(false);
  }
}

function limparAposAdicionar() {
  previewSection.hidden = true;
  definirFoto('frente', null);
  definirFoto('verso', null);
  previewLote.value = '';
  previewVencimento.value = '';
}

async function handleAdd() {
  if (!usuarioAtual) return showToast('Sessão expirada, entre de novo');
  if (!fotos.frente) return showToast('Tire a foto da frente do produto.');

  const nome = previewNome.value.trim();
  const tipo = previewTipo.value;
  const quantidadeStr = previewQuantidade.value.trim();
  const quantidade = Number(quantidadeStr);
  const pesoVolumeStr = previewPesoVolume.value.trim();
  const unidadeMedida = previewUnidade.value || null;

  if (!nome) return showToast('Preencha o nome do produto.');
  if (!quantidadeStr || !Number.isFinite(quantidade) || quantidade < 0) return showToast('Preencha uma quantidade válida.');

  let pesoVolumeUnidade = null;
  if (pesoVolumeStr || unidadeMedida) {
    if (!pesoVolumeStr || !unidadeMedida) {
      return showToast('Preencha peso/volume e unidade juntos, ou deixe os dois em branco.');
    }
    pesoVolumeUnidade = Number(pesoVolumeStr.replace(',', '.'));
    if (!Number.isFinite(pesoVolumeUnidade) || pesoVolumeUnidade <= 0) {
      return showToast('Peso/volume por unidade inválido.');
    }
  }

  // Vazio vira null (nunca ''): a tabela e o export mostram '-' só pra null.
  const lote = previewLote.value.trim() || null;
  const vencimento = previewVencimento.value.trim() || null;
  if (vencimento !== null && !isIsoDate(vencimento)) return showToast('Vencimento inválido.');

  // Tira uma "foto" do estado agora: se o usuário começar outro produto durante o envio,
  // este insert continua com os dados do produto que ele clicou em Adicionar.
  const { frente, verso } = fotos;
  const idDoEnvio = uploadId;
  const analiseNoInicio = analiseAtual;
  const produtoNovo = currentMatch === null;
  const userId = usuarioAtual.id;
  const responsavel = nomeResponsavel(usuarioAtual);

  adicionando = true;
  atualizarControles();
  try {
    const frentePath = buildFotoPath(userId, idDoEnvio, 'frente');
    const versoPath = verso ? buildFotoPath(userId, idDoEnvio, 'verso') : null;

    // Só insere se TODOS os uploads deram certo. Mesmo caminho + upsert: o retry sobrescreve.
    try {
      await Promise.all([
        uploadFoto(frentePath, frente.blob),
        verso ? uploadFoto(versoPath, verso.blob) : Promise.resolve(),
      ]);
    } catch (err) {
      showToast(`Erro ao enviar foto: ${err.message}`);
      return;
    }

    const { error } = await supabase.from('produtos').insert({
      nome,
      tipo,
      quantidade,
      produto_novo: produtoNovo,
      peso_volume_unidade: pesoVolumeUnidade,
      unidade_medida: unidadeMedida,
      responsavel,
      lote,
      vencimento,
      foto_frente_path: frentePath,
      foto_verso_path: versoPath,
    });
    if (error) throw error;
    // Se outra foto/análise começou durante o envio, o card já é de outro produto: não mexe.
    if (analiseAtual === analiseNoInicio) limparAposAdicionar();
  } catch (err) {
    showToast(`Erro ao adicionar: ${err.message}`);
  } finally {
    adicionando = false;
    atualizarControles();
  }
}

async function onEditProduto(produto) {
  const novoNome = window.prompt('Nome do produto:', produto.nome);
  if (novoNome === null) return;
  const novoTipo = window.prompt('Tipo (seco/resfriado/congelado):', produto.tipo);
  if (novoTipo === null) return;
  if (!['seco', 'resfriado', 'congelado'].includes(novoTipo)) {
    window.alert('Tipo inválido. Use: seco, resfriado ou congelado.');
    return;
  }
  const novaQuantidadeStr = window.prompt('Quantidade:', String(produto.quantidade));
  if (novaQuantidadeStr === null) return;
  const novaQuantidade = Number(novaQuantidadeStr);
  if (!Number.isFinite(novaQuantidade) || novaQuantidade < 0) {
    window.alert('Quantidade inválida.');
    return;
  }
  const novoPesoVolumeStr = window.prompt(
    'Peso/volume por unidade (deixe em branco se não souber):',
    produto.peso_volume_unidade != null ? String(produto.peso_volume_unidade) : ''
  );
  if (novoPesoVolumeStr === null) return;
  const novaUnidadeStr = window.prompt(
    'Unidade (g/ml/kg/l — deixe em branco se peso/volume estiver em branco):',
    produto.unidade_medida ?? ''
  );
  if (novaUnidadeStr === null) return;

  const pesoVolumeTrim = novoPesoVolumeStr.trim();
  const unidadeTrim = novaUnidadeStr.trim().toLowerCase();
  let novoPesoVolumeUnidade = null;
  let novaUnidadeFinal = null;
  if (pesoVolumeTrim || unidadeTrim) {
    if (!pesoVolumeTrim || !unidadeTrim || !UNIDADES_VALIDAS.includes(unidadeTrim)) {
      window.alert('Preencha peso/volume e uma unidade válida (g/ml/kg/l) juntos, ou deixe os dois em branco.');
      return;
    }
    novoPesoVolumeUnidade = Number(pesoVolumeTrim.replace(',', '.'));
    if (!Number.isFinite(novoPesoVolumeUnidade) || novoPesoVolumeUnidade <= 0) {
      window.alert('Peso/volume por unidade inválido.');
      return;
    }
    novaUnidadeFinal = unidadeTrim;
  }

  const novoLoteStr = window.prompt('Lote (deixe em branco se não souber):', produto.lote ?? '');
  if (novoLoteStr === null) return;
  const novoVencimentoStr = window.prompt(
    'Vencimento dd/mm/aaaa (deixe em branco se não souber):',
    produto.vencimento ? formatVencimento(produto.vencimento) : ''
  );
  if (novoVencimentoStr === null) return;

  const novoLote = novoLoteStr.trim() || null;
  const vencimentoTrim = novoVencimentoStr.trim();
  let novoVencimento = null;
  if (vencimentoTrim) {
    novoVencimento = parseDataBr(vencimentoTrim);
    if (novoVencimento === null) {
      window.alert('Vencimento inválido. Use dd/mm/aaaa.');
      return;
    }
  }

  const { error } = await supabase
    .from('produtos')
    .update({
      nome: novoNome.trim(),
      tipo: novoTipo,
      quantidade: novaQuantidade,
      peso_volume_unidade: novoPesoVolumeUnidade,
      unidade_medida: novaUnidadeFinal,
      lote: novoLote,
      vencimento: novoVencimento,
    })
    .eq('id', produto.id);
  if (error) window.alert(`Erro ao salvar: ${error.message}`);
}

async function onDeleteProduto(produto) {
  if (!window.confirm(`Excluir "${produto.nome}"?`)) return;
  const { error } = await supabase
    .from('produtos')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', produto.id);
  if (error) window.alert(`Erro ao excluir: ${error.message}`);
}

function applyRealtimeChange(payload) {
  if (payload.eventType === 'INSERT') {
    if (payload.new.deleted_at) return;
    produtos = [...produtos, payload.new].sort(
      (a, b) => new Date(a.created_at) - new Date(b.created_at)
    );
  } else if (payload.eventType === 'UPDATE') {
    if (payload.new.deleted_at) {
      produtos = produtos.filter((p) => p.id !== payload.new.id);
    } else {
      produtos = produtos.map((p) => (p.id === payload.new.id ? payload.new : p));
    }
  } else if (payload.eventType === 'DELETE') {
    produtos = produtos.filter((p) => p.id !== payload.old.id);
  }
  renderProdutos();
}

function exportToXlsx(rows) {
  const data = buildExportRows(rows);
  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Estoque');
  const dateStr = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `contagem-estoque-${dateStr}.xlsx`);
}

async function init() {
  const { data: catalogData, error: catalogError } = await supabase.from('catalogo_produtos').select('*');
  if (catalogError) {
    console.warn('Catálogo não carregou, seguindo sem match:', catalogError.message);
  } else {
    catalogo = catalogData;
  }

  const { data: produtosData, error: produtosError } = await supabase
    .from('produtos')
    .select('*')
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  if (produtosError) {
    showToast(`Erro ao carregar tabela: ${produtosError.message}`);
  } else {
    produtos = produtosData;
  }
  renderProdutos();

  supabase
    .channel('produtos-realtime')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'produtos' }, applyRealtimeChange)
    .subscribe();

  searchInput.addEventListener('input', (event) => onBuscaChange(event.target.value));
  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    onBuscaChange('');
    searchInput.focus();
  });
  photoInput.addEventListener('change', handlePhotoSelected);
  photoVersoInput.addEventListener('change', handleVersoSelected);
  addBtn.addEventListener('click', handleAdd);
  exportBtn.addEventListener('click', () => exportToXlsx(produtos));
}

function mostrarLogin() {
  appSection.hidden = true;
  loginSection.hidden = false;
}

function mostrarApp(user) {
  usuarioAtual = user;
  userName.textContent = nomeResponsavel(user);
  loginSection.hidden = true;
  appSection.hidden = false;
}

async function handleLogin() {
  loginError.hidden = true;
  loginBtn.disabled = true;
  try {
    await signInWithGoogle();
  } catch (err) {
    loginError.textContent = `Não deu pra entrar com o Google: ${err.message}`;
    loginError.hidden = false;
    loginBtn.disabled = false;
  }
}

async function handleLogout() {
  logoutBtn.disabled = true;
  try {
    await signOut();
  } catch (err) {
    console.warn('Falha ao sair:', err.message);
  }
  location.reload();
}

loginBtn.addEventListener('click', handleLogin);
logoutBtn.addEventListener('click', handleLogout);

onSession((session) => {
  if (!session) {
    // Sessão acabou (saiu em outra aba ou expirou) depois do app iniciar: recarrega limpo.
    if (iniciado) {
      location.reload();
      return;
    }
    mostrarLogin();
    return;
  }
  mostrarApp(session.user);
  if (!iniciado) {
    iniciado = true;
    init();
  }
});
