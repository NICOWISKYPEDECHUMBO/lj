/**
 * Modal Guias • Remessas • Status • Totais
 * Vite vanilla entry
 */

/** =========================
 *  Utilidades
 *  ========================= */
const LS_KEY = "guia_modal_app_v1";
const $ = (sel) => document.querySelector(sel);

let toastTimer = null;
function showToast(msg){
  const el = $("#toast");
  if (!el) return;
  el.textContent = String(msg || "");
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function makeId(){
  // Compatível com browsers mais antigos
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `id_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function nowISO(){
  const d = new Date();
  return d.toISOString();
}
function fmtDateBR(isoOrDate){
  try{
    const d = new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString("pt-BR");
  }catch{ return "—"; }
}
function onlyDigits(s){
  return String(s ?? "").replace(/\D+/g, "");
}
function normalizeStr(s){
  return String(s ?? "").trim().toLowerCase();
}

function stripDiacritics(s){
  try{
    return String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }catch{
    return String(s ?? "");
  }
}

function normHeader(s){
  let x = stripDiacritics(normalizeStr(s));
  // Normaliza variações de Nº / N° / N.º
  x = x.replace(/n[º°\.]/g, "numero");
  x = x.replace(/[^a-z0-9]+/g, " ").trim();
  x = x.replace(/\s+/g, " ");
  return x;
}

function countDigits(s){
  return onlyDigits(s).length;
}

function isAllSameDigits(d){
  const s = String(d || "");
  return s.length && /^([0-9])\1+$/.test(s);
}

function isValidCPF(cpf){
  const d = onlyDigits(cpf);
  if (d.length !== 11) return false;
  if (isAllSameDigits(d)) return false;
  const nums = d.split("").map(n => Number(n));
  // d1
  let sum = 0;
  for (let i=0, w=10; i<9; i++, w--) sum += nums[i]*w;
  let mod = (sum*10) % 11;
  if (mod === 10) mod = 0;
  if (mod !== nums[9]) return false;
  // d2
  sum = 0;
  for (let i=0, w=11; i<10; i++, w--) sum += nums[i]*w;
  mod = (sum*10) % 11;
  if (mod === 10) mod = 0;
  return mod === nums[10];
}

// Extrai um identificador numérico “longo” sem grudar datas/colunas.
// Ex.: "2 376.465.537" => "2376465537"
function extractLongDigits(text, minDigits = 8){
  const s = String(text ?? "");

  // Caso específico: número começando com um dígito e depois um bloco com pontos (muito comum no portal)
  // "2 376.465.537" => 2376465537
  {
    const m = s.match(/\b(\d)\s+(\d{3}(?:\.\d{3}){1,})\b/);
    if (m){
      const joined = onlyDigits(m[1] + m[2]);
      if (joined.length >= minDigits && !isValidCPF(joined)) return joined;
    }
  }

  // Números com separador de milhar por ponto (ex.: 2.376.465.537)
  {
    const m = s.match(/\b\d{1,3}(?:\.\d{3}){2,}\b/);
    if (m){
      const joined = onlyDigits(m[0]);
      if (joined.length >= minDigits && !isValidCPF(joined)) return joined;
    }
  }

  // Sequências simples (não inclui '/' para evitar juntar data)
  const simples = (s.match(/\b\d{8,}\b/g) || [])
    .map(x => onlyDigits(x))
    .filter(x => x.length >= minDigits && !isValidCPF(x));

  if (!simples.length) return "";

  // Preferência: guias geralmente começam com 23/237...
  const prefer = simples.find(x => x.startsWith("237")) || simples.find(x => x.startsWith("23"));
  return prefer || simples[0];
}

function splitIntoLines(text){
  // Inclui separadores raros que às vezes aparecem em “copiar do portal”.
  return String(text||"").split(/\r\n|\r|\n|\u2028|\u2029|\u000b|\u000c/g);
}
function detectDelimiterFromLines(lines){
  const sample = (lines || []).slice(0, Math.min(12, lines.length)).filter(Boolean);
  if (!sample.length) return null;

  // Regra 1: TAB (Excel/portal) é sempre o mais confiável
  if (sample.some(l => l.includes("\t"))) return "\t";

  // Regra 2: CSV brasileiro costuma ser ';'
  if (sample.some(l => l.includes(";"))) return ";";

  // Regra 3: ',' só se for CSV real (muitas colunas) — não confundir com vírgula decimal (93,86)
  const commaCounts = sample.map(l => (l.match(/,/g) || []).length);
  const commaTotal = commaCounts.reduce((a,b) => a+b, 0);
  const commaSplits = sample.map(l => l.split(",").length);
  const avgCols = commaSplits.reduce((a,b) => a+b, 0) / commaSplits.length;
  const uniqCols = new Set(commaSplits).size;

  // Exige: muitas vírgulas e muitas colunas — evita erro quando só existe vírgula de moeda
  if (commaTotal >= sample.length * 6 && avgCols >= 6 && uniqCols <= 4) return ",";

  return null;
}
function splitLine(line, delim){
  if (!line) return [];
  if (delim === "\t") return line.split("\t");
  if (delim === ";") return line.split(";");
  if (delim === ",") return line.split(",");
  return line.trim().split(/\s{2,}/g);
}
function parseCurrencyBR(v){
  let s = String(v ?? "").trim();
  if (!s) return 0;
  s = s.replace(/[^\d,.\-]/g, "");
  if (s.includes(",") && s.includes(".")){
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (s.includes(",") && !s.includes(".")){
    s = s.replace(",", ".");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

// Quantidade (pode vir como 1, 1.0000, 1,25 etc.)
function parseQty(v){
  let s = String(v ?? "").trim();
  if (!s) return 1;
  s = s.replace(/[^\d,.\-]/g, "");

  // Heurística: se tiver os dois, decide pelo separador mais à direita como decimal
  if (s.includes(",") && s.includes(".")){
    const lastComma = s.lastIndexOf(",");
    const lastDot = s.lastIndexOf(".");
    if (lastComma > lastDot){
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (s.includes(",")){
    s = s.replace(",", ".");
  }

  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : 1;
}
function fmtMoneyBR(n){
  const v = Number(n) || 0;
  return v.toLocaleString("pt-BR", {style:"currency", currency:"BRL"});
}
function dominantStatus(statuses){
  const norm = statuses.map(normalizeStr);
  if (norm.some(s => s.includes("pago"))) return "Pago";
  if (norm.some(s => s.includes("auditoria"))) return "Em Auditoria";
  if (norm.some(s => s.includes("devol") || s.includes("cancel"))) return "Devolvida/Cancelada";
  const first = statuses.find(Boolean);
  return first ? first : "—";
}
function statusTagClass(status){
  const s = normalizeStr(status);
  if (s.includes("pago")) return "good";
  if (s.includes("auditoria")) return "warn";
  if (s.includes("devol") || s.includes("cancel")) return "bad";
  return "muted";
}

// Detecta linhas do relatório SADT/Status (alguns sistemas colam como "SATD")
function isSadtLine(line){
  const s = normalizeStr(line);
  if (!s) return false;
  // padrão comum: "12 - SP / SADT"
  if (/^\s*\d+\s*-\s*sp\s*\/\s*sadt\b/i.test(line)) return true;
  // às vezes vem como "SADT - 12 - SP / SADT" ou "SATD - ..."
  if (/\bsa?td\b/i.test(s) && /\bsp\s*\/\s*sadt\b/i.test(s)) return true;
  // se tiver "SP / SADT" em qualquer lugar, é praticamente certo
  if (s.includes("sp / sadt")) return true;
  return false;
}

// Quando o usuário cola GUIAS + SADT no mesmo bloco, às vezes o portal "gruda" o início do SADT
// no fim da última linha de GUIA. Essa função força uma quebra de linha antes do marcador SADT.
function normalizeMixedPaste(text){
  let t = String(text || "").replace(/\u00A0/g, " ");
  // Insere '\n' antes de "SADT -" ou "SATD -" quando não houver quebra imediatamente antes.
  t = t.replace(/([^\n])\s+((?:SATD|SADT)\s*-\s*\d+\s*-\s*SP\s*\/\s*SADT\b)/gi, "$1\n$2");
  return t;
}

function splitMixedPaste(text){
  const t = normalizeMixedPaste(text);
  const lines = splitIntoLines(t)
    .map(l => String(l ?? "").replace(/\u00A0/g, " "))
    .filter(l => l.trim().length);

  const main = [];
  const sadt = [];
  for (const line of lines){
    if (isSadtLine(line)) sadt.push(line);
    else main.push(line);
  }
  return {
    mainText: main.join("\n"),
    sadtText: sadt.join("\n"),
    counts: { mainLines: main.length, sadtLines: sadt.length }
  };
}

function pasteSeemsLikeSadt(text){
  const lines = splitIntoLines(String(text || ""))
    .map(l => String(l ?? "").replace(/\u00A0/g, " "))
    .filter(l => l.trim().length);
  if (!lines.length) return false;

  let hasStatusWords = false;
  let allNumericOnly = true;

  for (const line of lines){
    const s = normalizeStr(line);
    if (s.includes("pago") || s.includes("auditoria") || s.includes("devol") || s.includes("cancel")){
      hasStatusWords = true;
    }
    if (!/^\d{8,}$/.test(s)) allNumericOnly = false;
  }

  return hasStatusWords || allNumericOnly;
}


function looksLikeHeaderRow(parts){
  if (!parts || parts.length < 3) return false;

  const rawJoined = String(parts.join(" ") || "");
  // Linha de dado típica do portal: "Remessa: Lote: Documento:" — nunca é header.
  if (/remessa\s*:\s*lote\s*:\s*documento\s*:/i.test(rawJoined)) return false;

  const joined = normHeader(rawJoined);
  const digits = onlyDigits(rawJoined);

  // Score por palavras-chave de cabeçalho (precisa bater em vários campos, não só 1)
  let score = 0;
  if (joined.includes("numero guia") || joined.includes("guia operadora") || joined === "guia") score += 3;
  else if (joined.includes("guia")) score += 1;
  if (joined.includes("remessa")) score += 2;
  if (joined.includes("documento")) score += 1;
  if (joined.includes("nome") || joined.includes("benefici") || joined.includes("paciente")) score += 2;
  if (joined.includes("cpf")) score += 1;
  if (joined.includes("descricao")) score += 1;
  if (joined.includes("valor")) score += 2;
  if (joined.includes("data")) score += 1;

  // Header normalmente não tem muitos números (evita confundir com primeira linha de dado)
  const hasTooManyDigits = digits.length >= 8;
  return score >= 6 && !hasTooManyDigits;
}

function pickIndex(headersNorm, predicate){
  for (let i=0; i<headersNorm.length; i++){
    if (predicate(headersNorm[i])) return i;
  }
  return -1;
}

function buildHeaderMap(headers){
  const hn = headers.map(normHeader);

  const guiaIdx = pickIndex(hn, h => (
    h.includes("numero guia operadora") || h.includes("numero guia") || h === "guia" || h.includes("guia operadora")
  ));

  const remessaIdx = pickIndex(hn, h => h === "remessa" || h.includes("remessa"));
  const docIdx = pickIndex(hn, h => h === "documento" || h.includes("documento"));
  const nomeIdx = pickIndex(hn, h => h === "nome" || h.includes("nome") || h.includes("benefici") || h.includes("paciente"));
  const descricaoIdx = pickIndex(hn, h => h === "descricao" || h.includes("descricao"));
  const qtdIdx = pickIndex(hn, h => h === "qtd" || h.includes("qtd") || h.includes("quantidade"));

  // valor: evitar total
  let valorIdx = pickIndex(hn, h => h.includes("valor") && !h.includes("total") && !h.includes("fonte"));
  if (valorIdx === -1) valorIdx = pickIndex(hn, h => h.includes("valor") && !h.includes("total"));

  const fonteIdx = pickIndex(hn, h => h.includes("fonte"));

  // exame/nomenclatura
  const exameIdx = pickIndex(hn, h => h.includes("nomenclatura") || h === "exame" || h.includes("exame") || h.includes("procedimento"));

  // data
  const dataIdx = pickIndex(hn, h => h.includes("data atendimento") || h.includes("data atendi") || h.includes("atendimento") || h.includes("data emiss") || h === "data");

  const situacaoIdx = pickIndex(hn, h => h.includes("situacao") && h.includes("guia"));

  return { guiaIdx, remessaIdx, docIdx, nomeIdx, descricaoIdx, qtdIdx, valorIdx, fonteIdx, exameIdx, dataIdx, situacaoIdx };
}

function inferMainRowFromParts(parts, rawLine){
  // Inferência sem header (mantém compatibilidade quando o usuário cola 1 linha sem cabeçalho)
  const n = parts.length;

  // Caso “tabela grande” (como seu exemplo completo)
  // Índices (0-based): guia0, situacao1, remessa2, lote3, documento4, ... , dataAtendimento17, descricao18, qtd19, valor20, fonte21, nomenclatura22, exame23, total24, dataLancada25
  if (n >= 22){
    return {
      guia: parts[0] ?? "",
      situacao: parts[1] ?? "",
      remessa: parts[2] ?? "",
      documento: parts[4] ?? "",
      nome: parts[9] ?? "",
      data: parts[17] ?? "",
      descricao: parts[18] ?? "",
      qtd: parts[19] ?? "",
      valor: parts[20] ?? "",
      fonte: parts[21] ?? "",
      exame: (parts[22] ?? parts[23] ?? "")
    };
  }

  // Caso menor (export/colagem com menos colunas):
  // Heurística: guia = primeiro número longo, valor = menor moeda da linha
  const guia = extractLongDigits(rawLine, 8) || onlyDigits(parts[0] ?? "") || (parts[0] ?? "");

  const nums = [];
  for (const p of parts){
    const v = parseCurrencyBR(p);
    if (v > 0) nums.push(v);
  }
  const valor = nums.length ? Math.min(...nums) : 0;

  // nome: maior campo com letras
  let nome = "";
  for (const p of parts){
    const t = String(p||"").trim();
    if (t.length < 6) continue;
    if (/\d/.test(t) && t.length < 12) continue;
    if (t.toUpperCase() === t && /[A-Z]/.test(t) && t.length > nome.length) nome = t;
  }

  // remessa: outro número (>=6) que não seja a guia
  let remessa = "";
  const allNumsRaw = (String(rawLine||"").match(/[0-9][0-9\s.\-\/]{4,}[0-9]/g) || []).map(String);
  const allNums = allNumsRaw.map(onlyDigits).filter(d => d.length >= 6);
  const guiaDigits = onlyDigits(guia);
  const r = allNums.find(d => d && d !== guiaDigits);
  if (r) remessa = r;

  return {
    guia,
    situacao: "",
    remessa,
    documento: "",
    nome,
    data: "",
    descricao: "",
    qtd: "1",
    valor: valor ? String(valor) : "",
    fonte: "",
    exame: ""
  };
}

// =========================
// Parsing extra: relatório “texto alinhado” do portal (múltiplas linhas por item)
// =========================

function looksLikePortalReport(lines){
  const sample = (lines || []).slice(0, Math.min(80, lines.length)).filter(Boolean);
  if (!sample.length) return false;

  // Não é TAB/CSV
  if (sample.some(l => l.includes("\t"))) return false;

  const startRe = /^\s*\d{5,12}\s+\d{2}\/\d{2}\/\d{4}\s+/;
  const startCount = sample.filter(l => startRe.test(l)).length;
  const moneyCount = sample.filter(l => /R\$\s*\d/.test(l)).length;
  const hasHash = sample.some(l => /(?:\b[0-9A-F]{4}\.){5}[0-9A-F]{4}\b/i.test(l));
  const hasPortalWords = sample.some(l => /em\s+edi[cç][aã]o|alterar|registro\s+ans/i.test(l));

  return moneyCount >= 1 && (startCount >= 2 || (startCount >= 1 && hasHash)) && (hasHash || hasPortalWords);
}

function groupPortalRecords(lines){
  const startRe = /^\s*\d{5,12}\s+\d{2}\/\d{2}\/\d{4}\s+/;
  const groups = [];
  let cur = [];
  for (const line of (lines || [])){
    const l = String(line ?? "").replace(/\u00A0/g, " ").trimEnd();
    if (!l.trim()) continue;
    if (startRe.test(l)){
      if (cur.length) groups.push(cur);
      cur = [l];
    } else if (cur.length){
      cur.push(l);
    }
  }
  if (cur.length) groups.push(cur);
  return groups;
}

function parsePortalRecord(lines){
  const blockText = (lines || []).join("\n").replace(/\u00A0/g, " ");
  const data = (blockText.match(/\b\d{2}\/\d{2}\/\d{4}\b/) || [""])[0];

  // Guia/documento
  const allNums = (blockText.match(/\b\d{8,12}\b/g) || []).map(onlyDigits);
  const nums = allNums.filter(n => n.length >= 8 && n.length <= 12 && !isValidCPF(n));
  const guia = (nums.find(n => n.startsWith("237")) || nums.find(n => n.startsWith("23")) || nums.sort((a,b)=>b.length-a.length)[0] || "");

  // Nome: hash costuma vir antes do nome no relatório
  let nome = "";
  const hashRe = /(?:\b[0-9A-F]{4}\.){5}[0-9A-F]{4}\b/i;
  const hashLineIdx = (lines || []).findIndex(l => hashRe.test(l));
  if (hashLineIdx >= 0){
    const line = String(lines[hashLineIdx] || "");
    const m = line.match(hashRe);
    if (m && m.index != null){
      const after = line.slice(m.index + m[0].length).trim();
      if (after) nome = after;
    }
    const next = String((lines || [])[hashLineIdx+1] || "");
    if (next){
      const beforeDob = next.split(/\b\d{2}\/\d{2}\/\d{4}\b/)[0].trim();
      if (beforeDob && beforeDob.toUpperCase() === beforeDob){
        nome = (nome + " " + beforeDob).replace(/\s+/g, " ").trim();
      }
    }
  }

  // Valor e Qtd
  const mValor = blockText.match(/R\$\s*[0-9.]+,[0-9]{2}/) || blockText.match(/R\$\s*\d+[.,]\d{2}/);
  const valor = parseCurrencyBR(mValor ? mValor[0] : "");
  const mQtd = blockText.match(/(\d+(?:[.,]\d+)*)\s+R\$/);
  const qtd = parseQty(mQtd ? mQtd[1] : "1");

  // Fonte (GEAP/CNEN)
  const mFonte = blockText.match(/\b(GEAP|CNEN|SIASS)\b/i);
  const fonte = mFonte ? mFonte[1].toUpperCase() : "";

  // Exame/descrição: texto após a fonte
  let exame = "";
  if (fonte){
    const idx = blockText.toUpperCase().indexOf(fonte);
    if (idx >= 0){
      let tail = blockText.slice(idx + fonte.length);
      tail = tail.replace(/^[\s\-:]+/, "");
      // corta lixo comum do relatório
      tail = tail.split(/\bem\s+edi[cç][aã]o\b|\bAlterar\b|\bRegistro\s+ANS\b/i)[0];
      // remove data final duplicada
      tail = tail.replace(/\b\d{2}\/\d{2}\/\d{4}\b\s*$/g, "");
      exame = tail.replace(/\s+/g, " ").trim();
    }
  }

  // Situação (quando aparece no texto)
  let situacao = "";
  const low = normalizeStr(blockText);
  if (low.includes("em edicao")) situacao = "Em edição";
  else if (low.includes("cancel")) situacao = "Cancelada";
  else if (low.includes("devol")) situacao = "Devolvida";

  // Se não tiver guia e nem valor, ignora
  if (!guia && !valor && !nome) return null;

  return {
    id: makeId(),
    remessa: "",
    guia,
    documento: guia,
    nome,
    exame,
    descricao: "",
    qtd,
    valor,
    status: "",
    situacaoSadt: situacao,
    data,
    fonte,
    raw: { portalLines: lines }
  };
}

function parsePortalReport(lines){
  const groups = groupPortalRecords(lines);
  const out = [];
  for (const g of groups){
    const row = parsePortalRecord(g);
    if (row) out.push(row);
  }
  return out;
}

/** =========================
 *  Estado
 *  ========================= */
let state = {
  rows: [],
  sadt: [],
  remessaFilter: null,
  q: "",
  lastSavedISO: null
};

let lastImportMetaMain = null;
let lastImportMetaSadt = null;

function rowFingerprint(r){
  return [
    onlyDigits(r?.guia),
    normalizeStr(r?.remessa),
    normalizeStr(r?.nome),
    normalizeStr(r?.exame),
    normalizeStr(r?.descricao),
    String(Number(r?.qtd) || 0),
    String(Number(r?.valor) || 0)
  ].join("|");
}

function mergeRows(existing, imported){
  const set = new Set((existing || []).map(rowFingerprint));
  let added = 0;
  for (const r of (imported || [])){
    const fp = rowFingerprint(r);
    if (set.has(fp)) continue;
    set.add(fp);
    existing.push(r);
    added++;
  }
  return added;
}

function sadtFingerprint(s){
  return [onlyDigits(s?.guia), normalizeStr(s?.status), normalizeStr(s?.situacao)].join("|");
}

function mergeSadt(existing, imported){
  const set = new Set((existing || []).map(sadtFingerprint));
  let added = 0;
  for (const s of (imported || [])){
    const fp = sadtFingerprint(s);
    if (set.has(fp)) continue;
    set.add(fp);
    existing.push(s);
    added++;
  }
  return added;
}

/** =========================
 *  Parsing - GUIAS (principal)
 *  ========================= */
function parseMainText(text){
  // Normaliza casos em que o portal "gruda" o começo do SADT no fim da linha da GUIA
  const rawLines = splitIntoLines(normalizeMixedPaste(text));
  const lines = rawLines
    .map(l => String(l ?? "").replace(/\u00A0/g, " "))
    .filter(l => l.trim().length);

  if (!lines.length) return [];

  const delim = detectDelimiterFromLines(lines);

  // Caso especial: relatório do portal colado como “texto alinhado” (múltiplas linhas por item).
  // Aqui não existe TAB/CSV e o item pode ocupar várias linhas antes do próximo bloco.
  if (!delim && looksLikePortalReport(lines)){
    lastImportMetaMain = {
      kind: "main-portal",
      lineCount: lines.length,
      delimiter: "(portal-text)",
      headerIdx: -1,
      sample: (lines[0] || "").slice(0, 120)
    };
    return parsePortalReport(lines);
  }

  // Header pode estar na 1ª linha, mas às vezes o usuário cola só dados.
  let headerIdx = -1;
  let headers = null;
  for (let i=0; i<Math.min(5, lines.length); i++){
    const parts = splitLine(lines[i], delim);
    if (looksLikeHeaderRow(parts)){
      headerIdx = i;
      headers = parts;
      break;
    }
  }

  const startIdx = headerIdx >= 0 ? (headerIdx + 1) : 0;
  const headerMap = headers ? buildHeaderMap(headers) : null;

  lastImportMetaMain = {
    kind: "main",
    lineCount: lines.length,
    delimiter: delim || "(auto/espacos)",
    headerIdx,
    sample: (lines[0] || "").slice(0, 120)
  };

  const rows = [];

  for (let i=startIdx; i<lines.length; i++){
    const rawLine = lines[i];
    // Se o usuário colar GUIAS + SADT junto, não deixa o SADT virar linha de guia
    if (isSadtLine(rawLine)) continue;
    const parts = splitLine(rawLine, delim);
    if (!parts.length) continue;

    const joined = parts.join(" ").trim();
    if (!joined) continue;

    // Extrai campos
    let guiaRaw = "", documentoRaw = "", remessaRaw = "", nome = "", descricao = "", exame = "", qtdRaw = "", valorRaw = "", fonte = "", data = "", situacao = "";

    if (headers && headerMap){
      const g = headerMap.guiaIdx >= 0 ? parts[headerMap.guiaIdx] : "";
      const r = headerMap.remessaIdx >= 0 ? parts[headerMap.remessaIdx] : "";
      const d = headerMap.docIdx >= 0 ? parts[headerMap.docIdx] : "";
      const n = headerMap.nomeIdx >= 0 ? parts[headerMap.nomeIdx] : "";
      const desc = headerMap.descricaoIdx >= 0 ? parts[headerMap.descricaoIdx] : "";
      const ex = headerMap.exameIdx >= 0 ? parts[headerMap.exameIdx] : "";
      const qv = headerMap.qtdIdx >= 0 ? parts[headerMap.qtdIdx] : "";
      const vv = headerMap.valorIdx >= 0 ? parts[headerMap.valorIdx] : "";
      const fv = headerMap.fonteIdx >= 0 ? parts[headerMap.fonteIdx] : "";
      const dv = headerMap.dataIdx >= 0 ? parts[headerMap.dataIdx] : "";
      const sv = headerMap.situacaoIdx >= 0 ? parts[headerMap.situacaoIdx] : "";

      guiaRaw = (g ?? "").trim();
      remessaRaw = (r ?? "").trim();
      documentoRaw = (d ?? "").trim();
      nome = (n ?? "").trim();
      descricao = (desc ?? "").trim();
      exame = (ex ?? "").trim();
      qtdRaw = (qv ?? "").trim();
      valorRaw = (vv ?? "").trim();
      fonte = (fv ?? "").trim();
      data = (dv ?? "").trim();
      situacao = (sv ?? "").trim();
    } else {
      const inf = inferMainRowFromParts(parts, rawLine);
      guiaRaw = (inf.guia ?? "").trim();
      remessaRaw = (inf.remessa ?? "").trim();
      documentoRaw = (inf.documento ?? "").trim();
      nome = (inf.nome ?? "").trim();
      descricao = (inf.descricao ?? "").trim();
      exame = (inf.exame ?? "").trim();
      qtdRaw = (inf.qtd ?? "").trim();
      valorRaw = (inf.valor ?? "").trim();
      fonte = (inf.fonte ?? "").trim();
      data = (inf.data ?? "").trim();
      situacao = (inf.situacao ?? "").trim();
    }

    // Fallbacks por regex (quando colagem vier “mista”)
    if (!guiaRaw){
      guiaRaw = extractLongDigits(rawLine, 8);
    }
    if (!valorRaw){
      // pega a menor moeda da linha
      const nums = [];
      for (const p of parts){
        const v = parseCurrencyBR(p);
        if (v > 0) nums.push(v);
      }
      if (nums.length) valorRaw = String(Math.min(...nums));
    }

    const guia = onlyDigits(guiaRaw);
    const documento = onlyDigits(documentoRaw);
    const remessa = onlyDigits(remessaRaw) || remessaRaw;
    const qtd = parseQty(qtdRaw || "1");
    const valor = parseCurrencyBR(valorRaw);

    const guiaFinal = guia || documento;
    // Se não achar nada relevante, ignora
    if (!guiaFinal && !nome && !valor) continue;

    rows.push({
      id: makeId(),
      remessa: remessa || "",
      guia: guiaFinal || "",
      documento: documento || "",
      nome,
      exame,
      descricao,
      qtd,
      valor,
      status: "",
      situacaoSadt: situacao,
      data,
      fonte,
      raw: { rawLine, parts }
    });
  }

  // Fallback extremo: às vezes o portal cola “tudo em uma linha só”.
  // Nesse caso, tentamos quebrar por padrão "<guia> Remessa:" e importar ao menos as guias.
  if (!rows.length){
    const full = String(text||"").replace(/\u00A0/g, " ");
    const re = /(?:^|\s)(\d[0-9\s.\-\/]{6,}\d)(?=\s+Remessa:)/g;
    const ms = Array.from(full.matchAll(re));
    if (ms.length){
      const starts = ms.map(m => (m.index ?? 0) + (m[0].length - m[1].length));
      for (let k=0; k<starts.length; k++){
        const seg = full.slice(starts[k], starts[k+1] ?? full.length).trim();
        if (!seg) continue;
        const parts = splitLine(seg, delim);
        const inf = inferMainRowFromParts(parts, seg);

        const guiaRaw = (inf.guia ?? "").trim() || extractLongDigits(seg, 8);
        const guia = onlyDigits(guiaRaw);
        const valor = parseCurrencyBR(inf.valor ?? "");
        const qtd = parseQty(inf.qtd || "1");
        const nome = String(inf.nome ?? "").trim();

        if (!guia && !nome && !valor) continue;

        rows.push({
          id: makeId(),
          remessa: onlyDigits(inf.remessa ?? "") || String(inf.remessa ?? "").trim(),
          guia: guia || "",
          documento: "",
          nome,
          exame: String(inf.exame ?? "").trim(),
          descricao: String(inf.descricao ?? "").trim(),
          qtd,
          valor,
          status: "",
          situacaoSadt: "",
          data: String(inf.data ?? "").trim(),
          fonte: String(inf.fonte ?? "").trim(),
          raw: { rawLine: seg, parts }
        });
      }
    }
  }
  return rows;
}

/** =========================
 *  Parsing - SADT / STATUS
 *  ========================= */
function parseSadtText(text){
  const rawLines = splitIntoLines(normalizeMixedPaste(text));
  const lines = rawLines
    .map(l => String(l ?? "").replace(/\u00A0/g, " "))
    .filter(l => l.trim().length);

  if (!lines.length) return [];

  const delim = detectDelimiterFromLines(lines);

  lastImportMetaSadt = {
    kind: "sadt",
    lineCount: lines.length,
    delimiter: delim || "(auto/espacos)",
    headerIdx: -1,
    sample: (lines[0] || "").slice(0, 120)
  };
  const out = [];

  for (const rawLine of lines){
    const parts = splitLine(rawLine, delim);

    const guia = extractLongDigits(parts[1] ?? parts[0] ?? "", 8) || onlyDigits(parts[1] ?? parts[0] ?? "");
    const guiaFallback = guia || extractLongDigits(rawLine, 8);
    if (!guiaFallback) continue;

    const rawLower = normalizeStr(rawLine);

    // Status robusto: aceita lista simples de guias (um por linha) para “conferir pago”
    let status = "";
    if (rawLower.includes("pago")) status = "Pago";
    else if (rawLower.includes("auditoria")) status = "Em Auditoria";
    else if (rawLower.includes("devol") || rawLower.includes("cancel")) status = "Devolvida/Cancelada";
    else {
      const last = (parts[parts.length-1] ?? "").trim();
      const secondLast = (parts[parts.length-2] ?? "").trim();
      // Se for só número (lista), assume Pago
      const isJustNumber = normalizeStr(rawLine).replace(/\s+/g, " ").match(/^\d{8,}$/);
      status = isJustNumber ? "Pago" : (last || "");
      // Se o “último” for situação e o penúltimo for vazio, tenta usar o penúltimo
      if (!status && secondLast) status = secondLast;
    }

    const situacao = (parts[parts.length-2] ?? "").trim();

    out.push({
      id: makeId(),
      guia: guiaFallback,
      status,
      situacao,
      nome: (parts[3] ?? "").trim(),
      remessa: onlyDigits(parts[6] ?? "") || "",
      raw: { rawLine, parts }
    });
  }
  return out;
}

/** =========================
 *  Aplicar SADT nas GUIAS
 *  ========================= */
function applySadt(){
  const idx = new Map();
  for (const s of state.sadt){
    const g = onlyDigits(s.guia);
    if (!g) continue;
    if (!idx.has(g)) idx.set(g, []);
    idx.get(g).push(s);
  }

  let matched = 0;

  for (const r of state.rows){
    const g = onlyDigits(r.guia);
    if (!g) continue;
    // se o usuário travou manualmente o status, não sobrescreve
    if (r.statusManual) continue;
    const hits = idx.get(g);
    if (!hits || !hits.length) continue;

    const domStatus = dominantStatus(hits.map(h => h.status));
    r.status = domStatus;

    matched++;

    const sit = [...hits].reverse().find(h => (h.situacao||"").trim())?.situacao || "";
    r.situacaoSadt = sit || r.situacaoSadt;
  }

  return matched;
}

/** =========================
 *  Filtros
 *  ========================= */
function getFilteredRows(){
  let rows = [...state.rows];

  if (state.remessaFilter){
    rows = rows.filter(r => String(r.remessa||"") === String(state.remessaFilter));
  }

  const q = normalizeStr(state.q);
  if (q){
    rows = rows.filter(r => {
      const hay = [
        r.remessa, r.guia, r.documento, r.nome, r.exame, r.descricao,
        r.status, r.situacaoSadt, r.data, r.fonte
      ].map(x => String(x ?? "")).join(" | ").toLowerCase();
      return hay.includes(q);
    });
  }
  return rows;
}

/** =========================
 *  Cálculos
 *  ========================= */
function compute(){
  const rows = getFilteredRows();

  let bruto = 0, pago = 0;
  let cPago=0, cAud=0, cDev=0, cOut=0;

  const byRemessa = new Map();

  for (const r of rows){
    const v = Number(r.valor) || 0;
    bruto += v;

    const st = normalizeStr(r.status);
    const isPago = st.includes("pago");
    if (isPago) pago += v;

    if (st.includes("pago")) cPago++;
    else if (st.includes("auditoria")) cAud++;
    else if (st.includes("devol") || st.includes("cancel")) cDev++;
    else if (r.status && r.status.trim()) cOut++;
    else cOut++;

    const key = r.remessa || "—";
    if (!byRemessa.has(key)){
      byRemessa.set(key, { remessa:key, bruto:0, pago:0, rows:0, statuses:[] });
    }
    const agg = byRemessa.get(key);
    agg.bruto += v;
    if (isPago) agg.pago += v;
    agg.rows++;
    if (r.status) agg.statuses.push(r.status);
  }

  const saldo = bruto - pago;
  const remessas = [...byRemessa.values()]
    .sort((a,b) => (a.remessa||"").localeCompare(b.remessa||"", "pt-BR", {numeric:true}));

  return { bruto, pago, saldo, remessas, counts:{cPago,cAud,cDev,cOut}, shownRows: rows.length };
}

/** =========================
 *  Render
 *  ========================= */
function escapeHtml(s){
  return String(s ?? "")
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#039;");
}

function render(){
  const { bruto, pago, saldo, remessas, counts, shownRows } = compute();

  $("#kpiBruto").textContent = fmtMoneyBR(bruto);
  $("#kpiPago").textContent = fmtMoneyBR(pago);
  $("#kpiSaldo").textContent = fmtMoneyBR(saldo);

  $("#tagPago").textContent = `Pago: ${counts.cPago}`;
  $("#tagAuditoria").textContent = `Em Auditoria: ${counts.cAud}`;
  $("#tagDevolvida").textContent = `Devolvida/Cancelada: ${counts.cDev}`;
  $("#tagOutros").textContent = `Outros: ${counts.cOut}`;

  $("#countRows").textContent = String(shownRows);
  $("#countRemessas").textContent = String(new Set(state.rows.map(r => r.remessa || "—")).size);

  $("#remessaFilterLabel").textContent = state.remessaFilter ? String(state.remessaFilter) : "—";

  // Remessas
  const tbR = $("#tblRemessas tbody");
  tbR.innerHTML = "";
  for (const r of remessas){
    const saldoR = r.bruto - r.pago;
    const dom = dominantStatus(r.statuses);
    const cls = statusTagClass(dom);
    const dotCls = cls === "good" ? "good" : cls === "warn" ? "warn" : cls === "bad" ? "bad" : "";

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>
        <span class="remessa-pill clickable" data-remessa="${escapeHtml(r.remessa)}" title="Filtrar por esta remessa">
          <span class="dot ${dotCls}"></span>
          <span class="mono">${escapeHtml(r.remessa)}</span>
        </span>
      </td>
      <td class="right mono">${fmtMoneyBR(r.bruto)}</td>
      <td class="right mono">${fmtMoneyBR(r.pago)}</td>
      <td class="right mono">${fmtMoneyBR(saldoR)}</td>
      <td><span class="tag ${cls}">${escapeHtml(dom)}</span></td>
      <td class="right mono">${r.rows}</td>
    `;
    tbR.appendChild(tr);
  }

  tbR.querySelectorAll("[data-remessa]").forEach(el => {
    el.addEventListener("click", () => {
      state.remessaFilter = el.getAttribute("data-remessa");
      render();
      save();
    });
  });

  // Rows
  const tb = $("#tblRows tbody");
  tb.innerHTML = "";
  const rows = getFilteredRows();

  for (const r of rows){
    const stCls = statusTagClass(r.status);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><div class="editable mono" contenteditable="true" data-id="${r.id}" data-k="remessa">${escapeHtml(r.remessa)}</div></td>
      <td><div class="editable mono" contenteditable="true" data-id="${r.id}" data-k="guia">${escapeHtml(r.guia)}</div></td>
      <td><div class="editable mono" contenteditable="true" data-id="${r.id}" data-k="documento">${escapeHtml(r.documento)}</div></td>
      <td><div class="editable" contenteditable="true" data-id="${r.id}" data-k="nome">${escapeHtml(r.nome)}</div></td>
      <td><div class="editable" contenteditable="true" data-id="${r.id}" data-k="exame">${escapeHtml(r.exame)}</div></td>
      <td><div class="editable" contenteditable="true" data-id="${r.id}" data-k="descricao">${escapeHtml(r.descricao)}</div></td>
      <td class="right"><div class="editable mono right" contenteditable="true" data-id="${r.id}" data-k="qtd">${escapeHtml(String(r.qtd ?? ""))}</div></td>
      <td class="right"><div class="editable mono right" contenteditable="true" data-id="${r.id}" data-k="valor">${escapeHtml(fmtMoneyBR(r.valor))}</div></td>
      <td><div class="editable" contenteditable="true" data-id="${r.id}" data-k="status"><span class="tag ${stCls}">${escapeHtml(r.status || "—")}</span></div></td>
      <td><div class="editable" contenteditable="true" data-id="${r.id}" data-k="situacaoSadt">${escapeHtml(r.situacaoSadt)}</div></td>
      <td><div class="editable mono" contenteditable="true" data-id="${r.id}" data-k="data">${escapeHtml(r.data)}</div></td>
      <td><div class="editable" contenteditable="true" data-id="${r.id}" data-k="fonte">${escapeHtml(r.fonte)}</div></td>
    `;
    tb.appendChild(tr);
  }

  tb.querySelectorAll(".editable[contenteditable='true']").forEach(el => {
    el.addEventListener("blur", () => {
      const id = el.getAttribute("data-id");
      const k = el.getAttribute("data-k");
      const row = state.rows.find(x => x.id === id);
      if (!row) return;

      let val = el.textContent ?? "";
      val = val.replace(/\u00A0/g, " ").trim();

      if (k === "valor"){
        row.valor = parseCurrencyBR(val);
        el.textContent = fmtMoneyBR(row.valor);
      } else if (k === "qtd"){
        row.qtd = parseQty(val);
        el.textContent = String(row.qtd);
      } else if (k === "status"){
        const txt = val;
        const cleaned = (txt === "—" ? "" : txt).trim();
        row.status = cleaned;
        row.statusManual = Boolean(cleaned);
      } else {
        row[k] = val;
      }

      save();
      render();
    });
  });

  $("#lastSaved").textContent = state.lastSavedISO ? fmtDateBR(state.lastSavedISO) : "—";
}

/** =========================
 *  Modal
 *  ========================= */
let modalMode = "main";

function openModal(mode){
  modalMode = mode;
  const title = mode === "main" ? "Colar GUIAS (tabela principal)" : "Colar SADT / Status (Pago, Auditoria, Devolvida...)";
  const sub = mode === "main"
    ? "Cole aqui a tabela com colunas (ex.: Nº Guia, Remessa, Nome, Exame/Nomenclatura, Valor...)."
    : "Cole aqui a lista no formato SADT (ex.: 12 - SP / SADT ... Situação ... Status).";

  $("#modalTitle").textContent = title;
  $("#modalSub").textContent = sub;

  $("#modalText").value = "";
  $("#modalHint").innerHTML = mode === "main"
    ? `<strong>Importação GUIAS:</strong> aceita TAB do Excel, CSV e colagem direta do portal. O sistema tenta identificar campos-chave (Guia/Documento, Remessa, Nome, Exame, Valor).`
    : `<strong>Importação SADT:</strong> faz match por <strong>Nº Guia</strong>. Se o status for <strong>Pago</strong>, o valor correspondente entra em Total Pago e reduz o saldo.`;

  $("#modalBackdrop").style.display = "flex";
  setTimeout(() => $("#modalText").focus(), 30);
}
function closeModal(){
  $("#modalBackdrop").style.display = "none";
}

$("#modalClose").addEventListener("click", closeModal);
$("#modalClear").addEventListener("click", () => $("#modalText").value = "");
$("#modalBackdrop").addEventListener("click", (e) => {
  if (e.target === $("#modalBackdrop")) closeModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("#modalBackdrop").style.display === "flex") closeModal();
});

$("#modalImport").addEventListener("click", () => {
  const text = $("#modalText").value || "";
  if (!text.trim()){
    closeModal();
    return;
  }

  // Importação não pode “sumir” por causa de filtro ativo
  state.remessaFilter = null;
  state.q = "";
  $("#q").value = "";

  let toastMsg = "";

  if (modalMode === "main"){
    const split = splitMixedPaste(text);
    const importedMain = split.mainText.trim() ? parseMainText(split.mainText) : [];
    const addedMain = mergeRows(state.rows, importedMain);

    let importedSadt = [];
    let addedSadt = 0;
    if (split.sadtText.trim()){
      importedSadt = parseSadtText(split.sadtText);
      addedSadt = mergeSadt(state.sadt, importedSadt);
    }

    const matched = (state.sadt.length || importedSadt.length) ? applySadt() : 0;

    toastMsg = (importedMain.length || importedSadt.length)
      ? `Importado: GUIAS ${importedMain.length} (novas: ${addedMain}) | SADT ${importedSadt.length} (novos: ${addedSadt}) | Guias carimbadas: ${matched}.`
      : `Nada importado. Linhas detectadas: ${split.counts.mainLines + split.counts.sadtLines} (GUIAS: ${split.counts.mainLines}, SADT: ${split.counts.sadtLines}). `
        + `GUIAS→ Delimitador: ${lastImportMetaMain?.delimiter ?? "—"}. Ex: ${lastImportMetaMain?.sample ?? ""} | `
        + `SADT→ Delimitador: ${lastImportMetaSadt?.delimiter ?? "—"}. Ex: ${lastImportMetaSadt?.sample ?? ""}`;
  } else {
    const split = splitMixedPaste(text);

    let importedSadt = [];
    if (split.sadtText.trim()){
      importedSadt = parseSadtText(split.sadtText);
    } else if (pasteSeemsLikeSadt(split.mainText)){
      // Lista simples (apenas números) ou status sem o marcador "SP / SADT"
      importedSadt = parseSadtText(split.mainText);
    }
    const addedSadt = mergeSadt(state.sadt, importedSadt);

    // Se o usuário colar GUIAS junto no modal SADT, também importa as GUIAS (sem atrapalhar)
    const importedMain = split.mainText.trim() ? parseMainText(split.mainText) : [];
    const addedMain = mergeRows(state.rows, importedMain);

    const matched = applySadt();
    toastMsg = (importedSadt.length || importedMain.length)
      ? `Importado: SADT ${importedSadt.length} (novos: ${addedSadt}) | GUIAS ${importedMain.length} (novas: ${addedMain}) | Guias carimbadas: ${matched}.`
      : `Nada importado no SADT. Linhas detectadas: ${split.counts.mainLines + split.counts.sadtLines}. Delimitador: ${lastImportMetaSadt?.delimiter ?? "—"}. Ex: ${lastImportMetaSadt?.sample ?? ""}`;
  }

  save();
  render();
  showToast(toastMsg);
  closeModal();
});

/** =========================
 *  Storage / JSON
 *  ========================= */
function save(){
  state.lastSavedISO = nowISO();
  const payload = {
    rows: state.rows,
    sadt: state.sadt,
    remessaFilter: state.remessaFilter,
    q: state.q,
    lastSavedISO: state.lastSavedISO
  };
  localStorage.setItem(LS_KEY, JSON.stringify(payload));
}
function load(){
  const raw = localStorage.getItem(LS_KEY);
  if (!raw) return;
  try{
    const obj = JSON.parse(raw);
    state.rows = Array.isArray(obj.rows) ? obj.rows : [];
    state.sadt = Array.isArray(obj.sadt) ? obj.sadt : [];
    state.remessaFilter = obj.remessaFilter ?? null;
    state.q = obj.q ?? "";
    state.lastSavedISO = obj.lastSavedISO ?? null;
    $("#q").value = state.q || "";
  }catch{
    // ignore
  }
}

$("#btnExport").addEventListener("click", () => {
  const payload = {
    exportedAt: nowISO(),
    rows: state.rows,
    sadt: state.sadt
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type:"application/json"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `guias_remessas_${new Date().toISOString().slice(0,10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
});

$("#fileImport").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try{
    const text = await file.text();
    const obj = JSON.parse(text);
    if (Array.isArray(obj.rows)) state.rows = obj.rows;
    if (Array.isArray(obj.sadt)) state.sadt = obj.sadt;
    state.remessaFilter = null;
    state.q = "";
    $("#q").value = "";
    applySadt();
    save();
    render();
  }catch{
    alert("JSON inválido ou arquivo não suportado.");
  } finally {
    e.target.value = "";
  }
});

$("#btnClear").addEventListener("click", () => {
  if (!confirm("Limpar tudo? Isso apagará os dados do navegador (LocalStorage).")) return;
  state.rows = [];
  state.sadt = [];
  state.remessaFilter = null;
  state.q = "";
  state.lastSavedISO = null;
  localStorage.removeItem(LS_KEY);
  $("#q").value = "";
  render();
});

$("#btnPasteMain").addEventListener("click", () => openModal("main"));
$("#btnPasteSadt").addEventListener("click", () => openModal("sadt"));

$("#filterAll").addEventListener("click", () => {
  state.remessaFilter = null;
  save();
  render();
});

let tSearch = null;
$("#q").addEventListener("input", (e) => {
  clearTimeout(tSearch);
  tSearch = setTimeout(() => {
    state.q = e.target.value || "";
    save();
    render();
  }, 120);
});

/** Boot */
load();
render();
