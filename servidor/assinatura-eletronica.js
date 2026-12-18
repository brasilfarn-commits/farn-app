/* =====================================================================
   FARN - ASSINATURA ELETRONICA AVANCADA (modulo do servidor)
   Lei 14.063/2020 (avancada) + MP 2.200-2/2001
   Evidencias tecnicas alinhadas a eIDAS / ESIGN Act (integridade,
   autoria, trilha de auditoria, timestamp, nao repudio por evidencias).

   Dependencias (instalar no Ubuntu, dentro de farn-app/servidor ou farn-app):
     npm i pdf-lib qrcode bcryptjs nodemailer

   Integracao no servidor.js (ANTES do bloco de site estatico / 404):
     const Assinatura = require('./assinatura-eletronica');
     Assinatura.init(db, { DIR_ARQUIVOS, DIR_DADOS, DIR_SITE, TOKEN });
     ...
     if (await Assinatura.handle(req, res, url, p)) return;

   Observacao legal (importante):
   - Este modulo implementa ASSINATURA ELETRONICA AVANCADA (art. 4, II,
     Lei 14.063/2020): identificacao do signatario, vinculacao ao ato,
     controle exclusivo (PIN hash + OTP), trilha auditavel e detecÃƒÂ§ÃƒÂ£o
     de adulteracao (SHA-256).
   - Assinatura QUALIFICADA exigiria certificado ICP-Brasil.
   - Validade internacional depende de prova de integridade/autoria/
     trilha (este modulo fornece) e das politicas operacionais.
   ===================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

let PDFDocument, StandardFonts, rgb, degrees;
let QRCode;
let bcrypt;

function carregarDependencias() {
  const erros = [];
  try { ({ PDFDocument, StandardFonts, rgb, degrees } = require('pdf-lib')); } catch (e) { erros.push('pdf-lib'); }
  try { QRCode = require('qrcode'); } catch (e) { erros.push('qrcode'); }
  try { bcrypt = require('bcryptjs'); } catch (e) { erros.push('bcryptjs'); }
  return erros;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Farn-Token',
  'Access-Control-Max-Age': '86400'
};

let db = null;
// CPF institucional que recebe documentos enviados pelo indivíduo.
// Pode ser trocado no Ubuntu com: export FARN_CPF_INSTITUICAO=00000000000
const CPF_INSTITUICAO_PADRAO = process.env.FARN_CPF_INSTITUICAO || '05004959471';

let cfg = {
  DIR_ARQUIVOS: '',
  DIR_DADOS: '',
  DIR_SITE: '',
  TOKEN: '',
  BASE_PUBLICA: process.env.FARN_BASE_PUBLICA || 'https://www.bsbrasil.com',
  OTP_MINUTOS: Number(process.env.FARN_OTP_MINUTOS || 15),
  PIN_MAX_TENTATIVAS: Number(process.env.FARN_PIN_MAX_TENTATIVAS || 5),
  PIN_BLOQUEIO_MINUTOS: Number(process.env.FARN_PIN_BLOQUEIO_MINUTOS || 15)
};

let sql = {};

function init(database, options) {
  db = database;
  cfg = Object.assign(cfg, options || {});
  carregarDependencias();
  migrar();
  prepararSql();
  console.log('[assinatura] modulo carregado');
}

function migrar() {
  const arq = path.join(__dirname, 'sql', '001_assinatura_eletronica.sql');
  if (!fs.existsSync(arq)) {
    console.warn('[assinatura] SQL nao encontrado:', arq);
    return;
  }
  const ddl = fs.readFileSync(arq, 'utf8');
  // Executa bloco a bloco (node:sqlite exec suporta multiplos statements)
  db.exec(ddl);
}

function prepararSql() {
  sql.usuarioPorCpf = db.prepare('SELECT * FROM assinaturas_usuarios WHERE cpf = ?');
  sql.usuarioPorId = db.prepare('SELECT * FROM assinaturas_usuarios WHERE id = ?');
  sql.upsertUsuario = null; // montado dinamicamente
  sql.inserirUsuario = db.prepare(`INSERT INTO assinaturas_usuarios (
    id, pessoa_tipo, pessoa_id, nome_completo, cpf, email, email_normalizado, telefone,
    assinatura_imagem_path, assinatura_imagem_sha256, assinatura_mime, assinatura_largura, assinatura_altura,
    pin_hash, pin_algoritmo, pin_atualizado_em, pin_tentativas_falhas, pin_bloqueado_ate,
    identidade_confirmada, identidade_metodo, identidade_confirmada_em, identidade_confirmada_ip, identidade_confirmada_user_agent,
    aceite_termos, aceite_regimento, aceite_politica, aceite_responsabilidade,
    aceite_versao_regimento, aceite_versao_termo, aceite_versao_politica,
    aceite_em, aceite_ip, aceite_user_agent, aceite_hash_documento,
    status, criado_em, atualizado_em
  ) VALUES (
    @id,@pessoa_tipo,@pessoa_id,@nome_completo,@cpf,@email,@email_normalizado,@telefone,
    @assinatura_imagem_path,@assinatura_imagem_sha256,@assinatura_mime,@assinatura_largura,@assinatura_altura,
    @pin_hash,@pin_algoritmo,@pin_atualizado_em,@pin_tentativas_falhas,@pin_bloqueado_ate,
    @identidade_confirmada,@identidade_metodo,@identidade_confirmada_em,@identidade_confirmada_ip,@identidade_confirmada_user_agent,
    @aceite_termos,@aceite_regimento,@aceite_politica,@aceite_responsabilidade,
    @aceite_versao_regimento,@aceite_versao_termo,@aceite_versao_politica,
    @aceite_em,@aceite_ip,@aceite_user_agent,@aceite_hash_documento,
    @status,@criado_em,@atualizado_em
  )`);
  sql.atualizarUsuario = db.prepare(`UPDATE assinaturas_usuarios SET
    pessoa_tipo=@pessoa_tipo, pessoa_id=@pessoa_id, nome_completo=@nome_completo, email=@email, email_normalizado=@email_normalizado, telefone=@telefone,
    assinatura_imagem_path=@assinatura_imagem_path, assinatura_imagem_sha256=@assinatura_imagem_sha256, assinatura_mime=@assinatura_mime,
    assinatura_largura=@assinatura_largura, assinatura_altura=@assinatura_altura,
    pin_hash=@pin_hash, pin_algoritmo=@pin_algoritmo, pin_atualizado_em=@pin_atualizado_em, pin_tentativas_falhas=0, pin_bloqueado_ate=NULL,
    identidade_confirmada=@identidade_confirmada, identidade_metodo=@identidade_metodo, identidade_confirmada_em=@identidade_confirmada_em,
    identidade_confirmada_ip=@identidade_confirmada_ip, identidade_confirmada_user_agent=@identidade_confirmada_user_agent,
    aceite_termos=@aceite_termos, aceite_regimento=@aceite_regimento, aceite_politica=@aceite_politica, aceite_responsabilidade=@aceite_responsabilidade,
    aceite_versao_regimento=@aceite_versao_regimento, aceite_versao_termo=@aceite_versao_termo, aceite_versao_politica=@aceite_versao_politica,
    aceite_em=@aceite_em, aceite_ip=@aceite_ip, aceite_user_agent=@aceite_user_agent, aceite_hash_documento=@aceite_hash_documento,
    status=@status, atualizado_em=@atualizado_em
    WHERE cpf=@cpf`);
  sql.atualizarPinFalha = db.prepare('UPDATE assinaturas_usuarios SET pin_tentativas_falhas=@tentativas, pin_bloqueado_ate=@bloqueado_ate, atualizado_em=@atualizado_em WHERE cpf=@cpf');
  sql.resetarPinFalhas = db.prepare('UPDATE assinaturas_usuarios SET pin_tentativas_falhas=0, pin_bloqueado_ate=NULL, atualizado_em=@atualizado_em WHERE cpf=@cpf');
  sql.atualizarPin = db.prepare('UPDATE assinaturas_usuarios SET pin_hash=@pin_hash, pin_algoritmo=@pin_algoritmo, pin_atualizado_em=@pin_atualizado_em, pin_tentativas_falhas=0, pin_bloqueado_ate=NULL, atualizado_em=@atualizado_em WHERE cpf=@cpf');

  sql.inserirOtp = db.prepare(`INSERT INTO assinaturas_otps
    (id, cpf, email, codigo_hash, finalidade, expira_em, usado_em, tentativas, max_tentativas, ip_publico, user_agent, criado_em)
    VALUES (@id,@cpf,@email,@codigo_hash,@finalidade,@expira_em,NULL,0,@max_tentativas,@ip_publico,@user_agent,@criado_em)`);
  sql.buscarOtpValido = db.prepare(`SELECT * FROM assinaturas_otps
    WHERE cpf=? AND finalidade=? AND usado_em IS NULL AND expira_em >= ?
    ORDER BY criado_em DESC LIMIT 1`);
  sql.marcarOtpUsado = db.prepare('UPDATE assinaturas_otps SET usado_em=? WHERE id=?');
  sql.incrementarOtpTentativa = db.prepare('UPDATE assinaturas_otps SET tentativas = tentativas + 1 WHERE id=?');

  sql.inserirAceite = db.prepare(`INSERT INTO assinaturas_aceites
    (id, assinatura_usuario_id, cpf, tipo, versao, conteudo_hash_sha256, aceite, aceito_em, ip_publico, user_agent, dispositivo, origem, metadados_json)
    VALUES (@id,@assinatura_usuario_id,@cpf,@tipo,@versao,@conteudo_hash_sha256,@aceite,@aceito_em,@ip_publico,@user_agent,@dispositivo,@origem,@metadados_json)`);

  sql.inserirDocumento = db.prepare(`INSERT INTO documentos_eletronicos (
    id,codigo_validacao,tipo_documento,titulo,descricao,origem_fluxo,portal_origem,status,
    pessoa_titular_tipo,pessoa_titular_id,pessoa_titular_nome,pessoa_titular_cpf,
    curso_id,curso_nome,turma_id,turma_nome,matricula,
    arquivo_original_path,arquivo_original_nome,arquivo_original_sha256,arquivo_original_bytes,
    arquivo_assinado_path,arquivo_assinado_nome,arquivo_assinado_sha256,arquivo_assinado_bytes,
    mime_type,qr_code_conteudo,qr_code_imagem_path,hash_manifesto_sha256,manifesto_json,url_validacao_publica,
    criado_por_tipo,criado_por_id,criado_por_nome,criado_por_cpf,
    criado_em,atualizado_em,concluido_em,expira_em,cancelado_em,cancelado_motivo,registro_hash_sha256,versao
  ) VALUES (
    @id,@codigo_validacao,@tipo_documento,@titulo,@descricao,@origem_fluxo,@portal_origem,@status,
    @pessoa_titular_tipo,@pessoa_titular_id,@pessoa_titular_nome,@pessoa_titular_cpf,
    @curso_id,@curso_nome,@turma_id,@turma_nome,@matricula,
    @arquivo_original_path,@arquivo_original_nome,@arquivo_original_sha256,@arquivo_original_bytes,
    @arquivo_assinado_path,@arquivo_assinado_nome,@arquivo_assinado_sha256,@arquivo_assinado_bytes,
    @mime_type,@qr_code_conteudo,@qr_code_imagem_path,@hash_manifesto_sha256,@manifesto_json,@url_validacao_publica,
    @criado_por_tipo,@criado_por_id,@criado_por_nome,@criado_por_cpf,
    @criado_em,@atualizado_em,@concluido_em,@expira_em,@cancelado_em,@cancelado_motivo,@registro_hash_sha256,@versao
  )`);

  sql.docPorId = db.prepare('SELECT * FROM documentos_eletronicos WHERE id = ?');
  sql.docPorCodigo = db.prepare('SELECT * FROM documentos_eletronicos WHERE codigo_validacao = ?');
  sql.docPorHash = db.prepare(`SELECT * FROM documentos_eletronicos
    WHERE arquivo_original_sha256 = ? OR arquivo_assinado_sha256 = ? OR hash_manifesto_sha256 = ?
    ORDER BY atualizado_em DESC LIMIT 1`);
  sql.atualizarDocumentoArquivo = db.prepare(`UPDATE documentos_eletronicos SET
    status=@status, arquivo_assinado_path=@arquivo_assinado_path, arquivo_assinado_nome=@arquivo_assinado_nome,
    arquivo_assinado_sha256=@arquivo_assinado_sha256, arquivo_assinado_bytes=@arquivo_assinado_bytes,
    qr_code_conteudo=@qr_code_conteudo, qr_code_imagem_path=@qr_code_imagem_path,
    hash_manifesto_sha256=@hash_manifesto_sha256, manifesto_json=@manifesto_json,
    url_validacao_publica=@url_validacao_publica, atualizado_em=@atualizado_em,
    concluido_em=@concluido_em, registro_hash_sha256=@registro_hash_sha256, versao=versao+1
    WHERE id=@id`);

  sql.inserirSignatario = db.prepare(`INSERT INTO documentos_signatarios (
    id,documento_id,assinatura_usuario_id,ordem,obrigatorio,papel,nome_completo,cpf,email,
    status,solicitado_em,visualizado_em,assinado_em,recusado_em,recusa_motivo,
    metodo_assinatura,ip_publico,user_agent,dispositivo,dispositivo_fingerprint,
    timestamp_utc,timestamp_local,timestamp_ntp_fonte,timestamp_ntp_ok,
    hash_documento_no_ato,hash_assinatura_imagem,hash_registro_assinatura,pin_validado_em,otp_validado_em,
    carimbo_texto,carimbo_pagina,carimbo_posicao_json,certificado_ou_recibo,criado_em,atualizado_em
  ) VALUES (
    @id,@documento_id,@assinatura_usuario_id,@ordem,@obrigatorio,@papel,@nome_completo,@cpf,@email,
    @status,@solicitado_em,@visualizado_em,@assinado_em,@recusado_em,@recusa_motivo,
    @metodo_assinatura,@ip_publico,@user_agent,@dispositivo,@dispositivo_fingerprint,
    @timestamp_utc,@timestamp_local,@timestamp_ntp_fonte,@timestamp_ntp_ok,
    @hash_documento_no_ato,@hash_assinatura_imagem,@hash_registro_assinatura,@pin_validado_em,@otp_validado_em,
    @carimbo_texto,@carimbo_pagina,@carimbo_posicao_json,@certificado_ou_recibo,@criado_em,@atualizado_em
  )`);
  sql.signatariosDoDocumento = db.prepare('SELECT * FROM documentos_signatarios WHERE documento_id = ? ORDER BY ordem ASC, criado_em ASC');
  sql.signatarioPendente = db.prepare(`SELECT * FROM documentos_signatarios
    WHERE documento_id = ? AND cpf = ? AND status = 'PENDENTE' ORDER BY ordem ASC LIMIT 1`);
  sql.atualizarNomeSignatario = db.prepare(`UPDATE documentos_signatarios
    SET nome_completo=@nome_completo, atualizado_em=@atualizado_em
    WHERE id=@id AND TRIM(COALESCE(nome_completo,''))=''`);
  sql.assinarSignatario = db.prepare(`UPDATE documentos_signatarios SET
    assinatura_usuario_id=@assinatura_usuario_id,status='ASSINADO',assinado_em=@assinado_em,
    metodo_assinatura=@metodo_assinatura,ip_publico=@ip_publico,user_agent=@user_agent,
    dispositivo=@dispositivo,dispositivo_fingerprint=@dispositivo_fingerprint,
    timestamp_utc=@timestamp_utc,timestamp_local=@timestamp_local,
    timestamp_ntp_fonte=@timestamp_ntp_fonte,timestamp_ntp_ok=@timestamp_ntp_ok,
    hash_documento_no_ato=@hash_documento_no_ato,hash_assinatura_imagem=@hash_assinatura_imagem,
    hash_registro_assinatura=@hash_registro_assinatura,pin_validado_em=@pin_validado_em,
    carimbo_texto=@carimbo_texto,carimbo_pagina=@carimbo_pagina,carimbo_posicao_json=@carimbo_posicao_json,
    certificado_ou_recibo=@certificado_ou_recibo,atualizado_em=@atualizado_em
    WHERE id=@id AND status='PENDENTE'`);

  sql.inserirAuditoria = db.prepare(`INSERT INTO logs_auditoria (
    id,sequencia,entidade_tipo,entidade_id,documento_id,acao,resultado,
    ator_tipo,ator_id,ator_nome,ator_cpf,ip_publico,user_agent,dispositivo,origem,
    timestamp_utc,timestamp_local_cliente,timestamp_servidor_ntp,ntp_sincronizado,ntp_fonte,
    hash_sha256_arquivo,hash_evento_sha256,hash_anterior_sha256,detalhes_json,criado_em
  ) VALUES (
    @id,@sequencia,@entidade_tipo,@entidade_id,@documento_id,@acao,@resultado,
    @ator_tipo,@ator_id,@ator_nome,@ator_cpf,@ip_publico,@user_agent,@dispositivo,@origem,
    @timestamp_utc,@timestamp_local_cliente,@timestamp_servidor_ntp,@ntp_sincronizado,@ntp_fonte,
    @hash_sha256_arquivo,@hash_evento_sha256,@hash_anterior_sha256,@detalhes_json,@criado_em
  )`);
  sql.ultimoHashAuditoria = db.prepare('SELECT hash_evento_sha256 FROM logs_auditoria ORDER BY rowid DESC LIMIT 1');
}
/* ---------- util ---------- */
function agoraISO() { return new Date().toISOString(); }
function novoId(prefixo) { return (prefixo || 'id') + '_' + Date.now().toString(36) + '_' + crypto.randomBytes(6).toString('hex'); }
function soDigitos(v) { return String(v || '').replace(/\D/g, ''); }
function normalizarEmail(v) { return String(v || '').trim().toLowerCase(); }
function sha256Buffer(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function sha256Texto(txt) { return sha256Buffer(Buffer.from(String(txt), 'utf8')); }
function sha256Arquivo(abs) { return sha256Buffer(fs.readFileSync(abs)); }
function canonico(obj) {
  // JSON canÃƒÂ´nico simples (chaves ordenadas) para hash de evidÃƒÂªncia
  if (obj === null || obj === undefined) return 'null';
  if (Array.isArray(obj)) return '[' + obj.map(canonico).join(',') + ']';
  if (typeof obj === 'object') {
    const keys = Object.keys(obj).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + canonico(obj[k])).join(',') + '}';
  }
  return JSON.stringify(obj);
}
function hashCanonico(obj) { return sha256Texto(canonico(obj)); }
function mascararCpf(cpf) {
  const d = soDigitos(cpf);
  if (d.length !== 11) return '***.***.***-**';
  return `***.${d.slice(3,6)}.${d.slice(6,9)}-**`;
}
function formatarCpf(cpf) {
  const d = soDigitos(cpf);
  if (d.length !== 11) return cpf || '';
  return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
}
function json(res, body, status) {
  res.writeHead(status || 200, Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, CORS));
  res.end(JSON.stringify(body));
}
async function lerCorpo(req, limiteBytes) {
  const limite = limiteBytes || 30 * 1024 * 1024; // 30MB (PDF base64)
  return await new Promise((resolve, reject) => {
    let s = '';
    req.on('data', c => { s += c; if (s.length > limite) { req.destroy(); reject(new Error('Corpo muito grande')); } });
    req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch (e) { reject(new Error('JSON invalido')); } });
    req.on('error', reject);
  });
}
function ipDoReq(req) {
  const xf = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return xf || req.socket?.remoteAddress || '';
}
function dispositivoDoReq(req) {
  const ua = String(req.headers['user-agent'] || '');
  if (/mobile|android|iphone|ipad/i.test(ua)) return 'MOBILE';
  if (/windows|linux|macintosh/i.test(ua)) return 'DESKTOP';
  return 'DESCONHECIDO';
}
function garantirDir(abs) { fs.mkdirSync(abs, { recursive: true }); return abs; }
function basePublica(req) {
  if (cfg.BASE_PUBLICA) return cfg.BASE_PUBLICA.replace(/\/$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'www.bsbrasil.com');
  return proto + '://' + host;
}
function agoraLocalBR() {
  // representaÃƒÂ§ÃƒÂ£o legÃƒÂ­vel; evidÃƒÂªncia principal ÃƒÂ© UTC + NTP
  try {
    return new Date().toLocaleString('pt-BR', { timeZone: 'America/Recife', hour12: false });
  } catch (e) {
    return new Date().toLocaleString('pt-BR', { hour12: false });
  }
}

function obterNtp() {
  // No Ubuntu, timedatectl/chronyc mostram sincronizaÃƒÂ§ÃƒÂ£o. NÃƒÂ£o falhar se ausente.
  const info = { fonte: null, sincronizado: null, servidorHora: agoraISO(), detalhe: null };
  try {
    const out = execFileSync('timedatectl', ['show', '-p', 'NTPSynchronized', '--value'], { encoding: 'utf8', timeout: 1500 }).trim();
    if (out === 'yes' || out === 'no') {
      info.fonte = 'timedatectl';
      info.sincronizado = out === 'yes' ? 1 : 0;
      return info;
    }
  } catch (e) { /* ignora */ }
  try {
    const out = execFileSync('chronyc', ['tracking'], { encoding: 'utf8', timeout: 1500 });
    if (/Leap status\s*:\s*Normal/i.test(out)) {
      info.fonte = 'chronyc';
      info.sincronizado = 1;
      info.detalhe = (out.match(/Reference ID\s*:\s*(.+)/i) || [])[1] || null;
      return info;
    }
  } catch (e) { /* ignora */ }
  // Windows/dev: sem NTP do sistema, mas mantÃƒÂ©m UTC do servidor.
  info.fonte = 'servidor_local';
  info.sincronizado = null;
  return info;
}

function auditar(evt) {
  const agora = agoraISO();
  const ntp = obterNtp();
  const anterior = sql.ultimoHashAuditoria.get();
  const hashAnterior = anterior ? anterior.hash_evento_sha256 : null;
  const base = {
    id: novoId('aud'),
    sequencia: null,
    entidade_tipo: evt.entidade_tipo || 'SISTEMA',
    entidade_id: evt.entidade_id || null,
    documento_id: evt.documento_id || null,
    acao: evt.acao || 'EVENTO',
    resultado: evt.resultado || 'OK',
    ator_tipo: evt.ator_tipo || null,
    ator_id: evt.ator_id || null,
    ator_nome: evt.ator_nome || null,
    ator_cpf: evt.ator_cpf ? soDigitos(evt.ator_cpf) : null,
    ip_publico: evt.ip_publico || null,
    user_agent: evt.user_agent || null,
    dispositivo: evt.dispositivo || null,
    origem: evt.origem || 'WEB',
    timestamp_utc: agora,
    timestamp_local_cliente: evt.timestamp_local_cliente || null,
    timestamp_servidor_ntp: ntp.servidorHora,
    ntp_sincronizado: ntp.sincronizado,
    ntp_fonte: ntp.fonte,
    hash_sha256_arquivo: evt.hash_sha256_arquivo || null,
    hash_anterior_sha256: hashAnterior,
    detalhes_json: evt.detalhes ? JSON.stringify(evt.detalhes) : null,
    criado_em: agora
  };
  base.hash_evento_sha256 = hashCanonico({
    entidade_tipo: base.entidade_tipo, entidade_id: base.entidade_id, documento_id: base.documento_id,
    acao: base.acao, resultado: base.resultado, ator_cpf: base.ator_cpf,
    ip_publico: base.ip_publico, timestamp_utc: base.timestamp_utc,
    hash_sha256_arquivo: base.hash_sha256_arquivo, hash_anterior_sha256: base.hash_anterior_sha256,
    detalhes: evt.detalhes || null
  });
  sql.inserirAuditoria.run(base);
  return base;
}

function lerPdfBufferDeBody(body) {
  // aceita: { pdfBase64 } | { arquivoBase64 } | { base64 } | { conteudoBase64 }
  const b64 = body.pdfBase64 || body.arquivoBase64 || body.base64 || body.conteudoBase64;
  if (!b64) return null;
  const limpo = String(b64).replace(/^data:application\/pdf;base64,/, '').replace(/\s+/g, '');
  return Buffer.from(limpo, 'base64');
}

function salvarArquivoBuffer(subpasta, nome, buf) {
  const dir = garantirDir(path.join(cfg.DIR_ARQUIVOS, subpasta));
  const seguro = String(nome || 'arquivo').replace(/[^a-zA-Z0-9._-]/g, '_');
  const final = Date.now() + '_' + seguro;
  const abs = path.join(dir, final);
  fs.writeFileSync(abs, buf);
  const rel = path.relative(cfg.DIR_ARQUIVOS, abs).replace(/\\/g, '/');
  return { abs, rel, bytes: buf.length, sha256: sha256Buffer(buf), nome: final };
}
/* ---------- OTP (e-mail/codigo) ---------- */
function gerarCodigoOtp() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

async function enviarOtpPorEmail(destino, codigo, finalidade) {
  // Producao: SMTP real via nodemailer.
  // Desenvolvimento: defina FARN_OTP_DEV=1 para devolver o codigo na resposta.
  const dev = process.env.FARN_OTP_DEV === '1';
  const minutos = Number(cfg.OTP_MINUTOS || 15);
  const rotuloFinalidade = ({
    CADASTRO_ASSINATURA: 'Cadastro de assinatura eletronica',
    ASSINATURA_DOCUMENTO: 'Assinatura de documento',
    ALTERAR_PIN: 'Alteracao do PIN de assinatura'
  })[finalidade] || finalidade;
  const assunto = 'FARN - Codigo de confirmacao - ' + rotuloFinalidade;
  const texto = [
    'Seu codigo de confirmacao FARN: ' + codigo,
    '',
    'Finalidade: ' + rotuloFinalidade,
    'Validade: ' + minutos + ' minutos.',
    '',
    'Se voce nao solicitou este codigo, ignore esta mensagem.'
  ].join('\n');
  const html = '<div style="font-family:Arial,sans-serif;line-height:1.5;color:#1f2937">'
    + '<h2 style="margin:0 0 8px;color:#0f3f7a">Codigo de confirmacao - FARN</h2>'
    + '<p>Seu codigo de confirmacao:</p>'
    + '<p style="font-size:32px;font-weight:800;letter-spacing:6px;color:#1e5aa8;margin:8px 0">' + codigo + '</p>'
    + '<p><strong>Finalidade:</strong> ' + String(rotuloFinalidade).replace(/[&<>]/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;'})[c]; }) + '</p>'
    + '<p><strong>Validade:</strong> ' + minutos + ' minutos.</p>'
    + '<p style="color:#6b7280;font-size:12px">Se voce nao solicitou este codigo, ignore esta mensagem.</p>'
    + '</div>';

  const host = process.env.FARN_SMTP_HOST;
  const user = process.env.FARN_SMTP_USER;
  const pass = process.env.FARN_SMTP_PASS;
  const from = process.env.FARN_SMTP_FROM || user || 'nao-responda@bsbrasil.com';
  const port = Number(process.env.FARN_SMTP_PORT || 587);
  const secure = String(process.env.FARN_SMTP_SECURE || '') === '1' || port === 465;

  if (host && user && pass) {
    let nodemailer;
    try {
      nodemailer = require('nodemailer');
    } catch (e) {
      console.error('[assinatura][OTP] nodemailer nao instalado. Rode: npm i nodemailer');
      if (dev) return { enviado: false, dev_codigo: codigo, erro: 'nodemailer nao instalado' };
      throw new Error('Servico de e-mail nao configurado no servidor (nodemailer ausente).');
    }

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
      tls: { rejectUnauthorized: process.env.FARN_SMTP_TLS_REJECT_UNAUTHORIZED !== '0' }
    });

    await transporter.sendMail({ from, to: destino, subject: assunto, text: texto, html });
    console.log('[assinatura][OTP] e-mail enviado para=' + destino + ' finalidade=' + finalidade);
    return { enviado: true, dev_codigo: dev ? codigo : undefined };
  }

  console.log('[assinatura][OTP] SMTP nao configurado. destino=' + destino
    + ' finalidade=' + finalidade + ' codigo=' + (dev ? codigo : '******'));
  if (dev) return { enviado: false, dev_codigo: codigo, aviso: 'SMTP nao configurado (modo dev)' };
  throw new Error('Envio de OTP por e-mail nao configurado. Defina FARN_SMTP_HOST, FARN_SMTP_USER e FARN_SMTP_PASS.');
}

async function criarOtp({ cpf, email, finalidade, ip, userAgent }) {
  const codigo = gerarCodigoOtp();
  const id = novoId('otp');
  const criado = agoraISO();
  const expira = new Date(Date.now() + cfg.OTP_MINUTOS * 60 * 1000).toISOString();
  sql.inserirOtp.run({
    id, cpf: soDigitos(cpf), email: normalizarEmail(email),
    codigo_hash: sha256Texto(codigo + '|' + soDigitos(cpf) + '|' + finalidade),
    finalidade, expira_em: expira, max_tentativas: 5,
    ip_publico: ip || null, user_agent: userAgent || null, criado_em: criado
  });
  const envio = await enviarOtpPorEmail(email, codigo, finalidade);
  return { id, expira_em: expira, envio };
}

function validarOtp({ cpf, email, codigo, finalidade }) {
  const agora = agoraISO();
  const otp = sql.buscarOtpValido.get(soDigitos(cpf), finalidade, agora);
  if (!otp) return { ok: false, erro: 'OTP invalido ou expirado.' };
  if (normalizarEmail(otp.email) !== normalizarEmail(email)) return { ok: false, erro: 'E-mail nao confere com o OTP.' };
  if (Number(otp.tentativas) >= Number(otp.max_tentativas)) return { ok: false, erro: 'OTP bloqueado por tentativas.' };
  const esperado = sha256Texto(String(codigo || '').trim() + '|' + soDigitos(cpf) + '|' + finalidade);
  if (esperado !== otp.codigo_hash) {
    sql.incrementarOtpTentativa.run(otp.id);
    return { ok: false, erro: 'Codigo OTP invalido.' };
  }
  sql.marcarOtpUsado.run(agora, otp.id);
  return { ok: true, otp_id: otp.id, validado_em: agora };
}

/* ---------- assinatura do usuÃƒÂ¡rio (cadastro) ---------- */
function validarPinFormato(pin) {
  return /^\d{6}$/.test(String(pin || ''));
}

function salvarPngAssinatura(cpf, dataUrl) {
  const m = String(dataUrl || '').match(/^data:image\/(png|jpeg);base64,(.+)$/);
  if (!m) throw new Error('Assinatura manuscrita invalida (esperado PNG base64).');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 500) throw new Error('Assinatura manuscrita muito pequena.');
  return salvarArquivoBuffer(path.join('assinaturas', 'usuarios', soDigitos(cpf)), 'assinatura.png', buf);
}

function estadoCadastro(cpf) {
  const u = sql.usuarioPorCpf.get(soDigitos(cpf));
  if (!u) return { cadastrado: false, ativo: false, status: 'NAO_CADASTRADO' };
  const ativo = u.status === 'ATIVO' && Number(u.identidade_confirmada) === 1 && Number(u.aceite_termos) === 1 && !!u.pin_hash && !!u.assinatura_imagem_path;
  return {
    cadastrado: true,
    ativo,
    status: u.status,
    nome: u.nome_completo,
    cpfMascarado: mascararCpf(u.cpf),
    identidadeConfirmada: !!Number(u.identidade_confirmada),
    aceiteEm: u.aceite_em,
    atualizadoEm: u.atualizado_em
  };
}

/* ---------- troca de PIN com codigo enviado por e-mail ---------- */
async function alterarPinComOtp(body, req) {
  exigirDependencias();
  const cpf = soDigitos(body.cpf);
  const pin = String(body.pin || body.novoPin || '').trim();
  const confirmacao = String(body.pinConfirmacao || body.confirmarPin || '').trim();
  const codigo = String(body.codigo || body.otpCodigo || '').trim();
  const origem = body.origem || 'PORTAL';

  if (cpf.length !== 11) throw new Error('CPF invalido.');
  if (!validarPinFormato(pin)) throw new Error('O novo PIN deve ter 6 digitos numericos.');
  if (pin !== confirmacao) throw new Error('A confirmacao do novo PIN nao confere.');
  if (!codigo) throw new Error('Informe o codigo enviado por e-mail.');

  const usuario = sql.usuarioPorCpf.get(cpf);
  if (!usuario || usuario.status !== 'ATIVO') throw new Error('Cadastro de assinatura nao ativo.');
  if (!usuario.email) throw new Error('Cadastro sem e-mail. Refaca o cadastro de assinatura.');

  // O codigo sempre e validado contra o e-mail que esta no cadastro.
  const otp = validarOtp({ cpf, email: usuario.email, codigo, finalidade: 'ALTERAR_PIN' });
  if (!otp.ok) throw new Error(otp.erro);

  const agora = agoraISO();
  const pinHash = await bcrypt.hash(pin, 12);
  sql.atualizarPin.run({
    cpf,
    pin_hash: pinHash,
    pin_algoritmo: 'bcrypt',
    pin_atualizado_em: agora,
    atualizado_em: agora
  });

  auditar({
    entidade_tipo: 'USUARIO_ASSINATURA', entidade_id: usuario.id,
    acao: 'PIN_ALTERADO_COM_OTP', resultado: 'OK',
    ator_tipo: usuario.pessoa_tipo, ator_id: usuario.pessoa_id,
    ator_nome: usuario.nome_completo, ator_cpf: cpf,
    ip_publico: ipDoReq(req), user_agent: String(req.headers['user-agent'] || ''),
    dispositivo: dispositivoDoReq(req), origem,
    detalhes: { otp_id: otp.otp_id, validado_em: otp.validado_em, pin_atualizado_em: agora }
  });

  return {
    ok: true,
    mensagem: 'PIN alterado com sucesso. Use o novo PIN para assinar e enviar documentos.',
    pinAtualizadoEm: agora
  };
}

async function cadastrarAssinatura(body, req) {
  const erros = carregarDependencias();
  if (erros.length) throw new Error('Dependencias ausentes: ' + erros.join(', ') + '. Instale com npm i pdf-lib qrcode bcryptjs');

  const nome = String(body.nomeCompleto || body.nome || '').trim();
  const cpf = soDigitos(body.cpf);
  const email = normalizarEmail(body.email);
  const telefone = String(body.telefone || '').trim() || null;
  const pessoaTipo = String(body.pessoaTipo || body.perfil || 'OUTRO').toUpperCase();
  const pessoaId = body.pessoaId ? String(body.pessoaId) : null;
  const pin = String(body.pin || '');
  const pinConfirmacao = String(body.pinConfirmacao || '');
  const otpCodigo = String(body.otpCodigo || body.codigoOtp || '').trim();
  const aceite = body.aceite || {};
  const assinaturaDataUrl = body.assinaturaImagem || body.assinaturaBase64 || body.canvasPngBase64;

  if (nome.length < 5) throw new Error('Nome completo obrigatorio.');
  if (cpf.length !== 11) throw new Error('CPF invalido.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('E-mail invalido.');
  if (!validarPinFormato(pin)) throw new Error('PIN deve ter 6 digitos numericos.');
  if (pin !== pinConfirmacao) throw new Error('Confirmacao do PIN nao confere.');
  if (!otpCodigo) throw new Error('Codigo OTP obrigatorio.');
  if (!aceite.termos || !aceite.regimento || !aceite.politica || !aceite.responsabilidade) {
    throw new Error('Todos os aceites obrigatorios devem ser marcados.');
  }
  if (!assinaturaDataUrl) throw new Error('Assinatura manuscrita obrigatoria.');

  const otp = validarOtp({ cpf, email, codigo: otpCodigo, finalidade: 'CADASTRO_ASSINATURA' });
  if (!otp.ok) throw new Error(otp.erro);

  const imagem = salvarPngAssinatura(cpf, assinaturaDataUrl);
  const pinHash = await bcrypt.hash(pin, 12);
  const agora = agoraISO();
  const ip = ipDoReq(req);
  const ua = String(req.headers['user-agent'] || '');
  const aceiteHash = hashCanonico({
    cpf, nome, email,
    regimento: !!aceite.regimento,
    termos: !!aceite.termos,
    politica: !!aceite.politica,
    responsabilidade: !!aceite.responsabilidade,
    versao_regimento: body.versaoRegimento || 'v1',
    versao_termo: body.versaoTermo || 'v1',
    versao_politica: body.versaoPolitica || 'v1'
  });

  const existente = sql.usuarioPorCpf.get(cpf);
  const registro = {
    id: existente ? existente.id : novoId('asu'),
    pessoa_tipo: pessoaTipo,
    pessoa_id: pessoaId,
    nome_completo: nome,
    cpf,
    email,
    email_normalizado: email,
    telefone,
    assinatura_imagem_path: imagem.rel,
    assinatura_imagem_sha256: imagem.sha256,
    assinatura_mime: 'image/png',
    assinatura_largura: Number(body.assinaturaLargura || 0) || null,
    assinatura_altura: Number(body.assinaturaAltura || 0) || null,
    pin_hash: pinHash,
    pin_algoritmo: 'bcrypt',
    pin_atualizado_em: agora,
    pin_tentativas_falhas: 0,
    pin_bloqueado_ate: null,
    identidade_confirmada: 1,
    identidade_metodo: 'CPF_EMAIL_OTP',
    identidade_confirmada_em: agora,
    identidade_confirmada_ip: ip,
    identidade_confirmada_user_agent: ua,
    aceite_termos: 1,
    aceite_regimento: 1,
    aceite_politica: 1,
    aceite_responsabilidade: 1,
    aceite_versao_regimento: body.versaoRegimento || 'v1',
    aceite_versao_termo: body.versaoTermo || 'v1',
    aceite_versao_politica: body.versaoPolitica || 'v1',
    aceite_em: agora,
    aceite_ip: ip,
    aceite_user_agent: ua,
    aceite_hash_documento: aceiteHash,
    status: 'ATIVO',
    criado_em: existente ? existente.criado_em : agora,
    atualizado_em: agora
  };

  if (existente) sql.atualizarUsuario.run(registro);
  else sql.inserirUsuario.run(registro);

  sql.inserirAceite.run({
    id: novoId('act'), assinatura_usuario_id: registro.id, cpf,
    tipo: 'PACOTE_CADASTRO', versao: body.versaoPolitica || 'v1',
    conteudo_hash_sha256: aceiteHash, aceite: 1, aceito_em: agora,
    ip_publico: ip, user_agent: ua, dispositivo: dispositivoDoReq(req),
    origem: body.origem || 'WEB', metadados_json: JSON.stringify({ pessoaTipo, pessoaId, otp_id: otp.otp_id })
  });

  auditar({
    entidade_tipo: 'ASSINATURA_USUARIO', entidade_id: registro.id,
    acao: existente ? 'ASSINATURA_ATUALIZADA' : 'ASSINATURA_CADASTRADA',
    resultado: 'OK', ator_tipo: pessoaTipo, ator_id: pessoaId, ator_nome: nome, ator_cpf: cpf,
    ip_publico: ip, user_agent: ua, dispositivo: dispositivoDoReq(req), origem: body.origem || 'WEB',
    hash_sha256_arquivo: imagem.sha256,
    detalhes: { email, identidade: 'CPF_EMAIL_OTP', aceiteHash }
  });

  return { ok: true, id: registro.id, status: 'ATIVO', cpfMascarado: mascararCpf(cpf), nome };
}
function exigirDependencias() {
  const faltando = carregarDependencias();
  if (faltando.length) {
    const err = new Error('Dependencias ausentes no servidor: ' + faltando.join(', ') + '. Execute: npm i pdf-lib qrcode bcryptjs');
    err.status = 500;
    throw err;
  }
}

/* ---------- criaÃƒÂ§ÃƒÂ£o de documento ---------- */
function codigoValidacao() {
  const ano = new Date().getFullYear();
  const rand = crypto.randomBytes(5).toString('hex').toUpperCase(); // 10 chars
  return `FARN-${ano}-${rand}`;
}

function normalizarSignatarios(lista, fallbackNome) {
  const arr = Array.isArray(lista) ? lista : [];
  if (!arr.length) throw new Error('Informe ao menos 1 signatario.');
  return arr.map((s, i) => {
    const cpf = soDigitos(s.cpf);
    const cadastro = cpf.length === 11 ? sql.usuarioPorCpf.get(cpf) : null;
    const nome = String(s.nomeCompleto || s.nome || (cadastro && cadastro.nome_completo) || fallbackNome || '').trim();
    if (!nome) throw new Error('Signatario sem nome (posicao ' + (i + 1) + (cpf ? ', CPF ' + mascararCpf(cpf) : '') + '). Atualize o nome completo no cadastro de assinatura deste CPF.');
    if (cpf.length !== 11) throw new Error('CPF invalido do signatario: ' + nome);
    return {
      id: novoId('dsg'),
      documento_id: null,
      assinatura_usuario_id: (sql.usuarioPorCpf.get(cpf) || {}).id || null,
      ordem: Number(s.ordem || (i + 1)),
      obrigatorio: s.obrigatorio === false ? 0 : 1,
      papel: String(s.papel || 'TITULAR').toUpperCase(),
      nome_completo: nome,
      cpf,
      email: s.email ? normalizarEmail(s.email) : null,
      status: 'PENDENTE',
      solicitado_em: agoraISO(),
      visualizado_em: null,
      assinado_em: null,
      recusado_em: null,
      recusa_motivo: null,
      metodo_assinatura: null,
      ip_publico: null,
      user_agent: null,
      dispositivo: null,
      dispositivo_fingerprint: null,
      timestamp_utc: null,
      timestamp_local: null,
      timestamp_ntp_fonte: null,
      timestamp_ntp_ok: null,
      hash_documento_no_ato: null,
      hash_assinatura_imagem: null,
      hash_registro_assinatura: null,
      pin_validado_em: null,
      otp_validado_em: null,
      carimbo_texto: null,
      carimbo_pagina: null,
      carimbo_posicao_json: null,
      certificado_ou_recibo: null,
      criado_em: agoraISO(),
      atualizado_em: agoraISO()
    };
  });
}

function criarDocumento(body, req) {
  exigirDependencias();
  const titulo = String(body.titulo || '').trim();
  const tipo = String(body.tipoDocumento || body.tipo || 'OUTRO').toUpperCase();
  const origem = String(body.origemFluxo || 'INSTITUICAO_PARA_USUARIO').toUpperCase();
  if (!titulo) throw new Error('Titulo obrigatorio.');
  if (!['INSTITUICAO_PARA_USUARIO', 'USUARIO_PARA_INSTITUICAO', 'USUARIO_PARA_PROPRIO'].includes(origem)) {
    throw new Error('origemFluxo invalida.');
  }

  const pdfBuf = lerPdfBufferDeBody(body);
  if (!pdfBuf || pdfBuf.length < 20) throw new Error('PDF obrigatorio (pdfBase64).');

  const signatarios = normalizarSignatarios(body.signatarios, body.titularNome);
  const id = novoId('doc');
  const codigo = String(body.codigoValidacao || codigoValidacao()).toUpperCase();
  const agora = agoraISO();
  const original = salvarArquivoBuffer(path.join('documentos', id), (body.nomeArquivo || 'documento-original.pdf'), pdfBuf);
  const urlValidacao = basePublica(req) + '/?validar=' + encodeURIComponent(codigo);

  const registro = {
    id,
    codigo_validacao: codigo,
    tipo_documento: tipo,
    titulo,
    descricao: body.descricao ? String(body.descricao) : null,
    origem_fluxo: origem,
    portal_origem: body.portalOrigem ? String(body.portalOrigem).toUpperCase() : null,
    status: 'AGUARDANDO_ASSINATURAS',
    pessoa_titular_tipo: body.titularTipo || null,
    pessoa_titular_id: body.titularId ? String(body.titularId) : null,
    pessoa_titular_nome: body.titularNome || null,
    pessoa_titular_cpf: body.titularCpf ? soDigitos(body.titularCpf) : null,
    curso_id: body.cursoId ? String(body.cursoId) : null,
    curso_nome: body.cursoNome || null,
    turma_id: body.turmaId ? String(body.turmaId) : null,
    turma_nome: body.turmaNome || null,
    matricula: body.matricula || null,
    arquivo_original_path: original.rel,
    arquivo_original_nome: body.nomeArquivo || 'documento-original.pdf',
    arquivo_original_sha256: original.sha256,
    arquivo_original_bytes: original.bytes,
    arquivo_assinado_path: original.rel, // inicial = original; atualizado a cada assinatura
    arquivo_assinado_nome: body.nomeArquivo || 'documento-original.pdf',
    arquivo_assinado_sha256: original.sha256,
    arquivo_assinado_bytes: original.bytes,
    mime_type: 'application/pdf',
    qr_code_conteudo: urlValidacao,
    qr_code_imagem_path: null,
    hash_manifesto_sha256: null,
    manifesto_json: null,
    url_validacao_publica: urlValidacao,
    criado_por_tipo: body.criadoPorTipo || null,
    criado_por_id: body.criadoPorId || null,
    criado_por_nome: body.criadoPorNome || null,
    criado_por_cpf: body.criadoPorCpf ? soDigitos(body.criadoPorCpf) : null,
    criado_em: agora,
    atualizado_em: agora,
    concluido_em: null,
    expira_em: body.expiraEm || null,
    cancelado_em: null,
    cancelado_motivo: null,
    registro_hash_sha256: null,
    versao: 1
  };
  registro.registro_hash_sha256 = hashCanonico({ id: registro.id, codigo: registro.codigo_validacao, original_sha256: registro.arquivo_original_sha256, criado_em: registro.criado_em });
  sql.inserirDocumento.run(registro);

  for (const s of signatarios) {
    s.documento_id = id;
    s.assinatura_usuario_id = (sql.usuarioPorCpf.get(s.cpf) || {}).id || null;
    s.solicitado_em = agora;
    s.criado_em = agora;
    s.atualizado_em = agora;
    sql.inserirSignatario.run(s);
  }

  auditar({
    entidade_tipo: 'DOCUMENTO', entidade_id: id, documento_id: id,
    acao: 'DOCUMENTO_CRIADO', resultado: 'OK',
    ator_tipo: registro.criado_por_tipo, ator_id: registro.criado_por_id,
    ator_nome: registro.criado_por_nome, ator_cpf: registro.criado_por_cpf,
    ip_publico: ipDoReq(req), user_agent: String(req.headers['user-agent'] || ''),
    dispositivo: dispositivoDoReq(req), origem: body.origem || 'WEB',
    hash_sha256_arquivo: original.sha256,
    detalhes: { codigo, tipo, origem, signatarios: signatarios.length }
  });

  return { ok: true, documentoId: id, codigoValidacao: codigo, urlValidacao, status: registro.status };
}
/* ---------- Portal do individuo: enviar documento para a instituicao ---------- */
async function verificarPinParaEnvio(usuario, pin, req, origem) {
  if (!validarPinFormato(pin)) throw new Error('PIN invalido. Digite os 6 numeros do seu PIN.');
  if (usuario.pin_bloqueado_ate && usuario.pin_bloqueado_ate > agoraISO()) {
    throw new Error('PIN bloqueado temporariamente. Tente apos ' + usuario.pin_bloqueado_ate);
  }
  const pinOk = await bcrypt.compare(String(pin), usuario.pin_hash);
  if (!pinOk) {
    const tentativas = Number(usuario.pin_tentativas_falhas || 0) + 1;
    const bloquear = tentativas >= cfg.PIN_MAX_TENTATIVAS;
    const bloqueadoAte = bloquear ? new Date(Date.now() + cfg.PIN_BLOQUEIO_MINUTOS * 60 * 1000).toISOString() : null;
    sql.atualizarPinFalha.run({
      cpf: usuario.cpf,
      tentativas: bloquear ? 0 : tentativas,
      bloqueado_ate: bloqueadoAte,
      atualizado_em: agoraISO()
    });
    auditar({
      entidade_tipo: 'USUARIO_ASSINATURA', entidade_id: usuario.id,
      acao: bloquear ? 'BLOQUEIO_PIN_ENVIO' : 'TENTATIVA_PIN_ENVIO_INVALIDA', resultado: 'NEGADO',
      ator_tipo: usuario.pessoa_tipo, ator_id: usuario.pessoa_id,
      ator_nome: usuario.nome_completo, ator_cpf: usuario.cpf,
      ip_publico: ipDoReq(req), user_agent: String(req.headers['user-agent'] || ''),
      dispositivo: dispositivoDoReq(req), origem,
      detalhes: { tentativas, bloqueadoAte }
    });
    throw new Error(bloquear ? 'PIN bloqueado por tentativas. Tente em alguns minutos.' : 'PIN incorreto.');
  }
  sql.resetarPinFalhas.run({ cpf: usuario.cpf, atualizado_em: agoraISO() });
}

async function criarDocumentoPortalUsuario(body, req) {
  exigirDependencias();
  const cpf = soDigitos(body.cpf);
  const pin = String(body.pin || '').trim();
  const perfil = String(body.perfil || 'USUARIO').toUpperCase();
  const origem = 'PORTAL_' + perfil;
  if (cpf.length !== 11) throw new Error('CPF invalido.');

  const usuario = sql.usuarioPorCpf.get(cpf);
  if (!usuario || usuario.status !== 'ATIVO' || !Number(usuario.identidade_confirmada)) {
    throw new Error('Cadastro de assinatura nao ativo. Cadastre sua assinatura antes de enviar documentos.');
  }
  await verificarPinParaEnvio(usuario, pin, req, origem);

  // O destinatario e sempre a instituicao (Coordenacao/Administrativo), nunca
  // um CPF escolhido livremente pelo remetente.
  const cpfInst = soDigitos(body.instituicaoCpf || CPF_INSTITUICAO_PADRAO);
  const inst = sql.usuarioPorCpf.get(cpfInst);
  if (!inst || inst.status !== 'ATIVO'
      || !['COORDENACAO', 'ADMINISTRATIVO'].includes(String(inst.pessoa_tipo || '').toUpperCase())) {
    throw new Error('Instituicao destinataria sem cadastro de assinatura ativo (Coordenacao/Administrativo).');
  }

  const titulo = String(body.titulo || '').trim();
  if (!titulo) throw new Error('Informe o titulo do documento.');
  const campoPdf = ['pdfBase64', 'arquivoBase64', 'base64', 'conteudoBase64'].find(k => !!body[k]);
  const pdfBuf = lerPdfBufferDeBody(body);
  if (!pdfBuf || pdfBuf.length < 20) throw new Error('PDF obrigatorio.');

  const nomeInst = String(inst.nome_completo || body.instituicaoNome || '').trim();
  if (!nomeInst) throw new Error('O cadastro de assinatura da instituicao esta sem nome. Atualize o cadastro da Coordenacao/Administrativo com o nome completo.');
  const signatarios = normalizarSignatarios([{
    nome: nomeInst,
    cpf: cpfInst,
    papel: 'INSTITUICAO',
    ordem: 1
  }]);

  const criado = criarDocumento({
    titulo,
    tipoDocumento: body.tipoDocumento || 'OUTRO',
    descricao: body.descricao,
    cursoNome: body.cursoNome,
    turmaNome: body.turmaNome,
    titularNome: body.titularNome || usuario.nome_completo,
    titularCpf: cpf,
    matricula: body.matricula,
    nomeArquivo: body.nomeArquivo || 'documento-enviado.pdf',
    pdfBase64: body[campoPdf],
    signatarios,
    origemFluxo: 'USUARIO_PARA_INSTITUICAO',
    portalOrigem: origem,
    criadoPorNome: usuario.nome_completo,
    criadoPorCpf: cpf,
    criadoPorTipo: usuario.pessoa_tipo,
    criadoPorId: usuario.pessoa_id,
    origem,
    ...(body.codigoValidacao ? { codigoValidacao: body.codigoValidacao } : {})
  }, req);

  auditar({
    entidade_tipo: 'DOCUMENTO', entidade_id: criado.documentoId, documento_id: criado.documentoId,
    acao: 'DOCUMENTO_ENVIADO_PORTAL_USUARIO', resultado: 'OK',
    ator_tipo: usuario.pessoa_tipo, ator_id: usuario.pessoa_id,
    ator_nome: usuario.nome_completo, ator_cpf: cpf,
    ip_publico: ipDoReq(req), user_agent: String(req.headers['user-agent'] || ''),
    dispositivo: dispositivoDoReq(req), origem,
    detalhes: { codigo: criado.codigoValidacao, titulo, destinatarioCpfMascarado: mascararCpf(cpfInst) }
  });

  return Object.assign({}, criado, {
    mensagem: 'Documento enviado. A instituicao podera assinar no portal dela.'
  });
}

/* ---------- Autoassinatura: o proprio individuo assina e se responsabiliza ---------- */
async function criarEAssinarProprio(body, req) {
  exigirDependencias();
  const cpf = soDigitos(body.cpf);
  const perfil = String(body.perfil || 'USUARIO').toUpperCase();
  const origem = 'PORTAL_' + perfil + '_AUTOASSINATURA';
  if (cpf.length !== 11) throw new Error('CPF invalido.');

  const usuario = sql.usuarioPorCpf.get(cpf);
  if (!usuario || usuario.status !== 'ATIVO' || !Number(usuario.identidade_confirmada)) {
    throw new Error('Cadastro de assinatura nao ativo. Cadastre sua assinatura para assinar documentos.');
  }

  const titulo = String(body.titulo || '').trim();
  if (!titulo) throw new Error('Informe o titulo do documento.');
  const campoPdf = ['pdfBase64', 'arquivoBase64', 'base64', 'conteudoBase64'].find(k => !!body[k]);
  const pdfBuf = lerPdfBufferDeBody(body);
  if (!pdfBuf || pdfBuf.length < 20) throw new Error('PDF obrigatorio.');

  const nomeTitular = String(usuario.nome_completo || body.titularNome || body.nome || '').trim();
  if (!nomeTitular) throw new Error('Seu cadastro de assinatura esta sem nome completo. Atualize o cadastro para assinar documentos.');
  const signatarios = normalizarSignatarios([{
    nome: nomeTitular,
    cpf,
    papel: 'TITULAR',
    ordem: 1
  }]);

  const criado = criarDocumento({
    titulo,
    tipoDocumento: body.tipoDocumento || 'DECLARACAO',
    descricao: body.descricao,
    cursoNome: body.cursoNome,
    turmaNome: body.turmaNome,
    titularNome: usuario.nome_completo,
    titularCpf: cpf,
    matricula: body.matricula,
    nomeArquivo: body.nomeArquivo || 'autoassinado.pdf',
    pdfBase64: body[campoPdf],
    signatarios,
    origemFluxo: 'USUARIO_PARA_PROPRIO',
    portalOrigem: origem,
    criadoPorNome: usuario.nome_completo,
    criadoPorCpf: cpf,
    criadoPorTipo: usuario.pessoa_tipo,
    criadoPorId: usuario.pessoa_id,
    origem,
    ...(body.codigoValidacao ? { codigoValidacao: body.codigoValidacao } : {})
  }, req);

  // Reaproveita o motor completo: PIN, carimbo, QR, manifesto, hash e auditoria.
  const assinado = await assinarDocumento({
    documentoId: criado.documentoId,
    cpf,
    pin: body.pin,
    otpCodigo: body.otpCodigo,
    timestampLocalCliente: body.timestampLocalCliente,
    carimboPosicao: body.carimboPosicao,
    origem
  }, req);

  auditar({
    entidade_tipo: 'DOCUMENTO', entidade_id: criado.documentoId, documento_id: criado.documentoId,
    acao: 'AUTOASSINATURA_USUARIO', resultado: 'OK',
    ator_tipo: usuario.pessoa_tipo, ator_id: usuario.pessoa_id,
    ator_nome: usuario.nome_completo, ator_cpf: cpf,
    ip_publico: ipDoReq(req), user_agent: String(req.headers['user-agent'] || ''),
    dispositivo: dispositivoDoReq(req), origem,
    hash_sha256_arquivo: assinado.hashDocumentoAssinado,
    detalhes: { codigo: criado.codigoValidacao, titulo, responsavel: usuario.nome_completo }
  });

  return Object.assign({}, assinado, {
    mensagem: 'Documento autoassinado. Voce e o responsavel pela assinatura.',
    documentoId: criado.documentoId,
    codigoValidacao: criado.codigoValidacao,
    urlValidacao: criado.urlValidacao
  });
}

/* ---------- PDF: carimbo estilo Gov.br + QR + manifesto ---------- */
function textoCarimbo({ nome, cpf, dataHoraUtc, dataHoraLocal, urlValidacao }) {
  return [
    'Documento assinado digitalmente',
    `${nome} - CPF ${formatarCpf(cpf)}`,
    `Data/Hora: ${dataHoraLocal} (${dataHoraUtc} UTC)`,
    `Verifique em: ${urlValidacao}`
  ].join('\n');
}

async function gerarQrPngBuffer(texto) {
  return await QRCode.toBuffer(String(texto), {
    type: 'png', errorCorrectionLevel: 'M', margin: 1, width: 220
  });
}

async function aplicarAssinaturaNoPdf({ pdfBuffer, signatario, assinaturaPngBuffer, codigoValidacao, urlValidacao, hashSha256Atual, dataHoraUtc, dataHoraLocal, carimboPosicao }) {
  const pdfDoc = await PDFDocument.load(pdfBuffer);
  const pages = pdfDoc.getPages();
  const pos = (carimboPosicao && typeof carimboPosicao === 'object') ? carimboPosicao : null;

  // Pagina escolhida no portal (1-based).
  let paginaNum = Number(pos && pos.pagina);
  if (!Number.isFinite(paginaNum) || paginaNum < 1) paginaNum = pages.length;
  paginaNum = Math.min(Math.max(Math.round(paginaNum), 1), pages.length);
  const page = pages[paginaNum - 1];

  const raw = page.getSize();
  const rot = page.getRotation().angle;

  const CM = 72 / 2.54;
  const BASE_W = Math.round(7 * CM);  // 7 cm
  const BASE_H = Math.round(2 * CM);  // 2 cm

  // Caixa recebida do portal: coordenadas da pagina COMO O USUARIO VIU,
  // com origem no canto inferior esquerdo da previa.
  let boxW = BASE_W;
  let boxH = BASE_H;
  let boxX = 28;
  let boxY = 28;
  if (pos) {
    const largura = Number(pos.largura);
    const altura = Number(pos.altura);
    const px = Number(pos.x);
    const py = Number(pos.y);
    if (Number.isFinite(largura) && largura > 0) boxW = largura;
    if (Number.isFinite(altura) && altura > 0) boxH = altura;
    if (Number.isFinite(px)) boxX = px;
    if (Number.isFinite(py)) boxY = py;
  }

  const visW = (rot === 90 || rot === 270) ? raw.height : raw.width;
  const visH = (rot === 90 || rot === 270) ? raw.width : raw.height;
  boxW = Math.min(Math.max(boxW, 20), Math.max(20, visW - 8));
  boxH = Math.min(Math.max(boxH, 20), Math.max(20, visH - 8));
  boxX = Math.min(Math.max(boxX, 4), Math.max(4, visW - boxW - 4));
  boxY = Math.min(Math.max(boxY, 4), Math.max(4, visH - boxH - 4));

  // Converte da previa para o espaco real da pagina PDF.
  let bx = boxX, by = boxY, bw = boxW, bh = boxH;
  if (rot === 90) {
    bx = raw.width - boxY - boxH; by = boxX; bw = boxH; bh = boxW;
  } else if (rot === 180) {
    bx = raw.width - boxX - boxW; by = raw.height - boxY - boxH; bw = boxW; bh = boxH;
  } else if (rot === 270) {
    bx = boxY; by = raw.height - boxX - boxW; bw = boxH; bh = boxW;
  }

  const visual = (pos && pos.orientacao === 'vertical') ? -90 : 0;
  let angRaw = ((rot + visual) % 360 + 360) % 360;

  // Carimbo desenhado em pagina temporaria horizontal (7x2cm) e incorporado.
  const stampDoc = await PDFDocument.create();
  const stamp = stampDoc.addPage([BASE_W, BASE_H]);
  const font = await stampDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await stampDoc.embedFont(StandardFonts.HelveticaBold);
  const png = await stampDoc.embedPng(assinaturaPngBuffer);
  const qrBuf = await gerarQrPngBuffer(urlValidacao);
  const qr = await stampDoc.embedPng(qrBuf);

  // Marca d'agua (logo)
  let wm = null;
  try {
    const wmCandidatos = [
      path.resolve(__dirname, '..', 'BSLOGO.png'),
      path.resolve(__dirname, '..', 'servidor', 'public', 'BSLOGO.png'),
      path.resolve(__dirname, 'BSLOGO.png'),
      path.resolve(process.cwd(), 'BSLOGO.png')
    ];
    for (const wp of wmCandidatos) {
      if (fs.existsSync(wp)) {
        wm = await stampDoc.embedPng(fs.readFileSync(wp));
        break;
      }
    }
  } catch (e) { wm = null; }

  const topo = BASE_H;

  // Fundo
  stamp.drawRectangle({
    x: 0, y: 0, width: BASE_W, height: BASE_H,
    borderWidth: 0.7, borderColor: rgb(0.15, 0.35, 0.6), color: rgb(0.975, 0.99, 1)
  });

  // Marca d'agua central
  if (wm) {
    const wmMaxH = BASE_H - 4;
    const wmMaxW = BASE_W - 70;
    const wmScale = Math.min(wmMaxW / wm.width, wmMaxH / wm.height);
    const wmW = wm.width * wmScale;
    const wmH = wm.height * wmScale;
    stamp.drawImage(wm, {
      x: (BASE_W - wmW) / 2,
      y: (BASE_H - wmH) / 2,
      width: wmW,
      height: wmH,
      opacity: 0.10
    });
  }

  // QR a direita
  const qrSize = 28;
  const qrX = BASE_W - qrSize - 3;
  const qrY = topo - qrSize - 5;
  stamp.drawImage(qr, { x: qrX, y: qrY, width: qrSize, height: qrSize });
  stamp.drawText('Validar', { x: qrX + 3, y: qrY - 5, size: 3.5, font, color: rgb(0.2, 0.2, 0.2) });

  // Assinatura manuscrita a esquerda
  const sigMaxW = 40;
  const sigMaxH = 14;
  const sigScale = Math.min(sigMaxW / png.width, sigMaxH / png.height, 1);
  const sigW = png.width * sigScale;
  const sigH = png.height * sigScale;
  stamp.drawImage(png, { x: 3, y: topo - sigH - 7, width: sigW, height: sigH });
  stamp.drawLine({
    start: { x: 3, y: topo - sigH - 9 },
    end: { x: 45, y: topo - sigH - 9 },
    thickness: 0.35, color: rgb(0.3, 0.3, 0.3)
  });
  stamp.drawText('Assinatura do signatario', {
    x: 3, y: topo - sigH - 14, size: 3.2, font,
    color: rgb(0.25, 0.25, 0.25), maxWidth: 44
  });

  // Texto do carimbo
  const carimbo = textoCarimbo({ nome: signatario.nome_completo, cpf: signatario.cpf, dataHoraUtc, dataHoraLocal, urlValidacao });
  const meioX = 48;
  const meioLargura = BASE_W - 84;
  stamp.drawText('ASSINATURA ELETRONICA', {
    x: meioX, y: topo - 7, size: 4.8, font: fontBold,
    color: rgb(0.1, 0.28, 0.55), maxWidth: meioLargura
  });
  const nomeLinha = String(signatario.nome_completo || '').trim() + ' - CPF ' + formatarCpf(signatario.cpf);
  const linhasCompactas = [
    nomeLinha,
    'Data: ' + dataHoraLocal,
    'Cod: ' + codigoValidacao
  ];
  let y = topo - 14;
  for (const linha of linhasCompactas) {
    const isNome = linha.indexOf('CPF') >= 0;
    stamp.drawText(linha, {
      x: meioX, y, size: isNome ? 3.8 : 3.6, font: isNome ? fontBold : font,
      color: rgb(0.1, 0.1, 0.1), maxWidth: meioLargura
    });
    y -= 6;
  }

  // Rodape tecnico
  const rodape = 'SHA-256: ' + String(hashSha256Atual || '').slice(0, 16) + '... | ' + codigoValidacao;
  stamp.drawText(rodape, {
    x: 3, y: 2, size: 3.2, font, color: rgb(0.25, 0.25, 0.25),
    maxWidth: BASE_W - 6
  });

  const stampBytes = await stampDoc.save({ useObjectStreams: false });
  const [embedded] = await pdfDoc.embedPdf(stampBytes, [0]);

  let xScale, yScale, drawX, drawY;
  if (angRaw === 90 || angRaw === 270) {
    xScale = bh / BASE_W;
    yScale = bw / BASE_H;
  } else {
    xScale = bw / BASE_W;
    yScale = bh / BASE_H;
  }
  if (angRaw === 0) { drawX = bx; drawY = by; }
  else if (angRaw === 90) { drawX = bx + bw; drawY = by; }
  else if (angRaw === 180) { drawX = bx + bw; drawY = by + bh; }
  else { drawX = bx; drawY = by + bh; }

  page.drawPage(embedded, { x: drawX, y: drawY, xScale, yScale, rotate: degrees(angRaw) });

  pdfDoc.setSubject('Documento com assinatura eletronica avancada - FARN');
  pdfDoc.setKeywords(['FARN', 'assinatura-eletronica', 'SHA-256', codigoValidacao]);
  pdfDoc.setProducer('FARN Assinatura Eletronica (pdf-lib)');
  pdfDoc.setCreator('FARN/BSBRASIL');
  pdfDoc.setModificationDate(new Date(dataHoraUtc));

  const out = await pdfDoc.save({ useObjectStreams: false });
  return {
    buffer: Buffer.from(out),
    carimboTexto: carimbo,
    carimboPagina: paginaNum,
    carimboPosicao: {
      x: boxX, y: boxY, w: boxW, h: boxH, page: paginaNum,
      orientacao: (pos && pos.orientacao === 'vertical') ? 'vertical' : 'horizontal'
    }
  };
}

/* ---------- aplicar assinatura (PIN) ---------- */
async function assinarDocumento(body, req) {
  exigirDependencias();
  const documentoId = String(body.documentoId || '').trim();
  const cpf = soDigitos(body.cpf);
  const pin = String(body.pin || '');
  const otpCodigo = String(body.otpCodigo || '').trim(); // opcional conforme polÃƒÂ­tica
  const origem = body.origem || 'WEB';
  if (!documentoId) throw new Error('documentoId obrigatorio.');
  if (cpf.length !== 11) throw new Error('CPF invalido.');
  if (!validarPinFormato(pin)) throw new Error('PIN invalido.');

  const usuario = sql.usuarioPorCpf.get(cpf);
  if (!usuario || usuario.status !== 'ATIVO') throw new Error('Usuario sem cadastro de assinatura ativa.');
  if (!Number(usuario.identidade_confirmada)) throw new Error('Identidade nao confirmada.');

  // bloqueio por tentativas
  if (usuario.pin_bloqueado_ate && usuario.pin_bloqueado_ate > agoraISO()) {
    throw new Error('PIN bloqueado temporariamente. Tente apos ' + usuario.pin_bloqueado_ate);
  }

  const pinOk = await bcrypt.compare(pin, usuario.pin_hash);
  if (!pinOk) {
    const tentativas = Number(usuario.pin_tentativas_falhas || 0) + 1;
    const bloquear = tentativas >= cfg.PIN_MAX_TENTATIVAS;
    const bloqueadoAte = bloquear ? new Date(Date.now() + cfg.PIN_BLOQUEIO_MINUTOS * 60 * 1000).toISOString() : null;
    sql.atualizarPinFalha.run({ cpf, tentativas: bloquear ? 0 : tentativas, bloqueado_ate: bloqueadoAte, atualizado_em: agoraISO() });
    auditar({
      entidade_tipo: 'SIGNATARIO', entidade_id: cpf, documento_id: documentoId,
      acao: bloquear ? 'BLOQUEIO_PIN' : 'TENTATIVA_PIN_INVALIDA', resultado: 'NEGADO',
      ator_tipo: usuario.pessoa_tipo, ator_id: usuario.pessoa_id, ator_nome: usuario.nome_completo, ator_cpf: cpf,
      ip_publico: ipDoReq(req), user_agent: String(req.headers['user-agent'] || ''), dispositivo: dispositivoDoReq(req), origem,
      detalhes: { tentativas, bloqueadoAte }
    });
    throw new Error(bloquear ? 'PIN bloqueado por tentativas. Tente em alguns minutos.' : 'PIN incorreto.');
  }
  sql.resetarPinFalhas.run({ cpf, atualizado_em: agoraISO() });

  // OTP opcional na assinatura (recomendado para operaÃƒÂ§ÃƒÂµes crÃƒÂ­ticas)
  let otpValidadoEm = null;
  if (otpCodigo) {
    const otp = validarOtp({ cpf, email: usuario.email, codigo: otpCodigo, finalidade: 'ASSINATURA_DOCUMENTO' });
    if (!otp.ok) throw new Error(otp.erro);
    otpValidadoEm = otp.validado_em;
  }

  const doc = sql.docPorId.get(documentoId);
  if (!doc) throw new Error('Documento nao encontrado.');
  if (['CANCELADO', 'EXPIRADO', 'RECUSADO'].includes(doc.status)) throw new Error('Documento nao pode ser assinado (status: ' + doc.status + ').');

  const signatario = sql.signatarioPendente.get(documentoId, cpf);
  if (!signatario) throw new Error('Nao ha assinatura pendente para este CPF neste documento.');

  const arquivoAtualAbs = path.join(cfg.DIR_ARQUIVOS, doc.arquivo_assinado_path || doc.arquivo_original_path);
  if (!fs.existsSync(arquivoAtualAbs)) throw new Error('Arquivo do documento nao encontrado no servidor.');
  const pdfAtual = fs.readFileSync(arquivoAtualAbs);
  const hashAtual = sha256Buffer(pdfAtual);

  const assinaturaImgAbs = path.join(cfg.DIR_ARQUIVOS, usuario.assinatura_imagem_path);
  if (!fs.existsSync(assinaturaImgAbs)) throw new Error('Imagem de assinatura do usuario nao encontrada.');
  const assinaturaPng = fs.readFileSync(assinaturaImgAbs);

  const ntp = obterNtp();
  const tsUtc = agoraISO();
  const tsLocal = String(body.timestampLocalCliente || agoraLocalBR());
  const urlValidacao = doc.url_validacao_publica || (basePublica(req) + '/?validar=' + encodeURIComponent(doc.codigo_validacao));

  const nomeCarimbo = String(usuario.nome_completo || signatario.nome_completo || body.nome || '').trim();
  if (!nomeCarimbo) throw new Error('Seu cadastro de assinatura esta sem nome completo. Atualize o cadastro para assinar documentos.');
  if (!String(signatario.nome_completo || '').trim()) {
    sql.atualizarNomeSignatario.run({ id: signatario.id, nome_completo: nomeCarimbo, atualizado_em: agoraISO() });
    signatario.nome_completo = nomeCarimbo;
  }
  const aplicado = await aplicarAssinaturaNoPdf({
    pdfBuffer: pdfAtual,
    signatario: { nome_completo: nomeCarimbo, cpf: usuario.cpf },
    assinaturaPngBuffer: assinaturaPng,
    codigoValidacao: doc.codigo_validacao,
    urlValidacao,
    hashSha256Atual: hashAtual, // hash do documento NO ATO (antes desta assinatura)
    dataHoraUtc: tsUtc,
    dataHoraLocal: tsLocal,
    carimboPosicao: body.carimboPosicao
  });

  const salvo = salvarArquivoBuffer(path.join('documentos', doc.id), `assinado-${soDigitos(cpf)}.pdf`, aplicado.buffer);
  const hashNovo = salvo.sha256;

  const carimboTexto = aplicado.carimboTexto;
  const registroAssinaturaHash = hashCanonico({
    documento_id: doc.id,
    codigo_validacao: doc.codigo_validacao,
    cpf: cpf,
    nome: usuario.nome_completo,
    papel: signatario.papel,
    timestamp_utc: tsUtc,
    hash_documento_no_ato: hashAtual,
    hash_documento_apos_assinatura: hashNovo,
    hash_assinatura_imagem: usuario.assinatura_imagem_sha256,
    ip: ipDoReq(req),
    user_agent: String(req.headers['user-agent'] || '')
  });

  sql.assinarSignatario.run({
    id: signatario.id,
    assinatura_usuario_id: usuario.id,
    assinado_em: tsUtc,
    metodo_assinatura: 'DESENHO_CANVAS_PIN' + (otpValidadoEm ? '_OTP' : ''),
    ip_publico: ipDoReq(req),
    user_agent: String(req.headers['user-agent'] || ''),
    dispositivo: dispositivoDoReq(req),
    dispositivo_fingerprint: sha256Texto(String(req.headers['user-agent'] || '') + '|' + ipDoReq(req)).slice(0, 32),
    timestamp_utc: tsUtc,
    timestamp_local: tsLocal,
    timestamp_ntp_fonte: ntp.fonte,
    timestamp_ntp_ok: ntp.sincronizado,
    hash_documento_no_ato: hashAtual,
    hash_assinatura_imagem: usuario.assinatura_imagem_sha256,
    hash_registro_assinatura: registroAssinaturaHash,
    pin_validado_em: tsUtc,
    carimbo_texto: carimboTexto,
    carimbo_pagina: aplicado.carimboPagina,
    carimbo_posicao_json: JSON.stringify(aplicado.carimboPosicao),
    certificado_ou_recibo: JSON.stringify({ codigo: doc.codigo_validacao, urlValidacao, hashNoAto: hashAtual, hashApos: hashNovo }),
    atualizado_em: tsUtc
  });

  // Recalcula status do documento (apos UPDATE, o signatario atual ja consta como ASSINADO)
  const todos = sql.signatariosDoDocumento.all(documentoId);
  const pendentesObrig = todos.filter(s => s.status === 'PENDENTE' && Number(s.obrigatorio) === 1);
  const statusFinal = pendentesObrig.length === 0 ? 'ASSINADO' : 'PARCIALMENTE_ASSINADO';
  const concluidoEm = statusFinal === 'ASSINADO' ? tsUtc : null;

  const manifesto = {
    versao: '1.0',
    tipo: 'MANIFESTO_ASSINATURAS_FARN',
    documento: {
      id: doc.id,
      codigoValidacao: doc.codigo_validacao,
      titulo: doc.titulo,
      tipoDocumento: doc.tipo_documento,
      origemFluxo: doc.origem_fluxo,
      titular: { nome: doc.pessoa_titular_nome, cpfMascarado: mascararCpf(doc.pessoa_titular_cpf) },
      hashOriginalSha256: doc.arquivo_original_sha256,
      hashAtualSha256: hashNovo
    },
    assinaturas: todos.map(s => ({
      nome: s.nome_completo,
      cpfMascarado: mascararCpf(s.cpf),
      papel: s.papel,
      status: s.id === signatario.id ? 'ASSINADO' : s.status,
      assinadoEm: s.id === signatario.id ? tsUtc : s.assinado_em,
      timestampUtc: s.id === signatario.id ? tsUtc : s.timestamp_utc,
      hashDocumentoNoAto: s.id === signatario.id ? hashAtual : s.hash_documento_no_ato,
      hashRegistroAssinatura: s.id === signatario.id ? registroAssinaturaHash : s.hash_registro_assinatura,
      metodo: s.id === signatario.id ? ('DESENHO_CANVAS_PIN' + (otpValidadoEm ? '_OTP' : '')) : s.metodo_assinatura
    })),
    geradoEmUtc: tsUtc,
    urlValidacao
  };
  const manifestoJson = JSON.stringify(manifesto);
  const manifestoHash = sha256Texto(manifestoJson);

  sql.atualizarDocumentoArquivo.run({
    id: doc.id,
    status: statusFinal,
    arquivo_assinado_path: salvo.rel,
    arquivo_assinado_nome: salvo.nome,
    arquivo_assinado_sha256: hashNovo,
    arquivo_assinado_bytes: salvo.bytes,
    qr_code_conteudo: urlValidacao,
    qr_code_imagem_path: doc.qr_code_imagem_path,
    hash_manifesto_sha256: manifestoHash,
    manifesto_json: manifestoJson,
    url_validacao_publica: urlValidacao,
    atualizado_em: tsUtc,
    concluido_em: concluidoEm,
    registro_hash_sha256: hashCanonico({ id: doc.id, codigo: doc.codigo_validacao, hashNovo, manifestoHash, statusFinal, tsUtc })
  });

  auditar({
    entidade_tipo: 'SIGNATARIO', entidade_id: signatario.id, documento_id: doc.id,
    acao: 'ASSINATURA_APLICADA', resultado: 'OK',
    ator_tipo: usuario.pessoa_tipo, ator_id: usuario.pessoa_id, ator_nome: usuario.nome_completo, ator_cpf: cpf,
    ip_publico: ipDoReq(req), user_agent: String(req.headers['user-agent'] || ''),
    dispositivo: dispositivoDoReq(req), origem,
    hash_sha256_arquivo: hashNovo,
    detalhes: { codigo: doc.codigo_validacao, statusFinal, hashNoAto: hashAtual, hashNovo, manifestoHash, registroAssinaturaHash }
  });

  if (statusFinal === 'ASSINADO') {
    auditar({
      entidade_tipo: 'DOCUMENTO', entidade_id: doc.id, documento_id: doc.id,
      acao: 'DOCUMENTO_CONCLUIDO', resultado: 'OK', ator_tipo: 'SISTEMA', origem: 'SISTEMA',
      hash_sha256_arquivo: hashNovo, detalhes: { codigo: doc.codigo_validacao, manifestoHash }
    });
  }

  return {
    ok: true,
    documentoId: doc.id,
    codigoValidacao: doc.codigo_validacao,
    status: statusFinal,
    hashDocumentoNoAto: hashAtual,
    hashDocumentoAssinado: hashNovo,
    hashManifesto: manifestoHash,
    registroAssinaturaHash,
    urlValidacao,
    assinadoEmUtc: tsUtc,
    arquivoAssinado: { nome: salvo.nome, bytes: salvo.bytes, sha256: hashNovo }
  };
}
/* ---------- validaÃƒÂ§ÃƒÂ£o pÃƒÂºblica ---------- */
function documentoPublico(doc, signatarios) {
  return {
    codigoValidacao: doc.codigo_validacao,
    status: doc.status,
    tipoDocumento: doc.tipo_documento,
    titulo: doc.titulo,
    descricao: doc.descricao,
    origemFluxo: doc.origem_fluxo,
    titular: {
      nome: doc.pessoa_titular_nome || null,
      cpfMascarado: mascararCpf(doc.pessoa_titular_cpf)
    },
    curso: doc.curso_nome || null,
    turma: doc.turma_nome || null,
    matricula: doc.matricula || null,
    criadoEm: doc.criado_em,
    concluidoEm: doc.concluido_em,
    hashOriginalSha256: doc.arquivo_original_sha256,
    hashAtualSha256: doc.arquivo_assinado_sha256,
    hashManifestoSha256: doc.hash_manifesto_sha256,
    urlValidacao: doc.url_validacao_publica,
    arquivoAssinadoDisponivel: !!doc.arquivo_assinado_path,
    signatarios: (signatarios || []).map(s => ({
      nome: s.nome_completo,
      cpfMascarado: mascararCpf(s.cpf),
      papel: s.papel,
      status: s.status,
      assinadoEmUtc: s.assinado_em,
      timestampUtc: s.timestamp_utc,
      hashDocumentoNoAto: s.hash_documento_no_ato,
      hashRegistroAssinatura: s.hash_registro_assinatura,
      metodo: s.metodo_assinatura
    }))
  };
}

function validarPorCodigo(codigo, req) {
  const doc = sql.docPorCodigo.get(String(codigo || '').trim().toUpperCase());
  if (!doc) {
    auditar({
      entidade_tipo: 'VALIDACAO_PUBLICA', acao: 'VALIDACAO_PUBLICA_CODIGO', resultado: 'NEGADO',
      ator_tipo: 'PUBLICO', ip_publico: ipDoReq(req), user_agent: String(req.headers['user-agent'] || ''),
      dispositivo: dispositivoDoReq(req), origem: 'WEB', detalhes: { codigo, motivo: 'NAO_ENCONTRADO' }
    });
    return { ok: false, encontrado: false, motivo: 'Documento nÃƒÂ£o encontrado para este cÃƒÂ³digo.' };
  }
  const signatarios = sql.signatariosDoDocumento.all(doc.id);
  auditar({
    entidade_tipo: 'VALIDACAO_PUBLICA', entidade_id: doc.id, documento_id: doc.id,
    acao: 'VALIDACAO_PUBLICA_CODIGO', resultado: 'OK', ator_tipo: 'PUBLICO',
    ip_publico: ipDoReq(req), user_agent: String(req.headers['user-agent'] || ''),
    dispositivo: dispositivoDoReq(req), origem: 'WEB',
    hash_sha256_arquivo: doc.arquivo_assinado_sha256, detalhes: { codigo: doc.codigo_validacao }
  });
  return { ok: true, encontrado: true, autentico: doc.status === 'ASSINADO' || doc.status === 'PARCIALMENTE_ASSINADO', documento: documentoPublico(doc, signatarios) };
}

async function validarPorUpload(body, req) {
  const pdfBuf = lerPdfBufferDeBody(body);
  if (!pdfBuf || pdfBuf.length < 20) throw new Error('Envie o PDF (pdfBase64).');
  const hash = sha256Buffer(pdfBuf);
  const doc = sql.docPorHash.get(hash, hash, hash);

  if (!doc) {
    auditar({
      entidade_tipo: 'VALIDACAO_PUBLICA', acao: 'VALIDACAO_PUBLICA_UPLOAD', resultado: 'NEGADO',
      ator_tipo: 'PUBLICO', ip_publico: ipDoReq(req), user_agent: String(req.headers['user-agent'] || ''),
      dispositivo: dispositivoDoReq(req), origem: 'WEB', hash_sha256_arquivo: hash,
      detalhes: { motivo: 'HASH_NAO_ENCONTRADO' }
    });
    return {
      ok: true, encontrado: false, integro: false,
      hashSha256: hash,
      motivo: 'Nenhum documento oficial com este hash foi encontrado. O arquivo pode ter sido adulterado ou nÃƒÂ£o pertence a esta instituiÃƒÂ§ÃƒÂ£o.'
    };
  }

  const signatarios = sql.signatariosDoDocumento.all(doc.id);
  const correspondeOriginal = hash === doc.arquivo_original_sha256;
  const correspondeAssinado = hash === doc.arquivo_assinado_sha256;
  const correspondeManifesto = hash === doc.hash_manifesto_sha256;
  auditar({
    entidade_tipo: 'VALIDACAO_PUBLICA', entidade_id: doc.id, documento_id: doc.id,
    acao: 'VALIDACAO_PUBLICA_UPLOAD', resultado: 'OK', ator_tipo: 'PUBLICO',
    ip_publico: ipDoReq(req), user_agent: String(req.headers['user-agent'] || ''),
    dispositivo: dispositivoDoReq(req), origem: 'WEB', hash_sha256_arquivo: hash,
    detalhes: { codigo: doc.codigo_validacao, correspondeOriginal, correspondeAssinado, correspondeManifesto }
  });
  return {
    ok: true, encontrado: true, integro: true,
    hashSha256: hash,
    correspondencia: { original: correspondeOriginal, assinado: correspondeAssinado, manifesto: correspondeManifesto },
    mensagem: correspondeAssinado
      ? 'Arquivo ÃƒÂ­ntegro: corresponde exatamente ÃƒÂ  via assinada oficial.'
      : (correspondeOriginal ? 'Arquivo ÃƒÂ­ntegro: corresponde ao PDF original (antes das assinaturas finais).'
        : 'Arquivo corresponde a registro oficial (manifesto).'),
    documento: documentoPublico(doc, signatarios)
  };
}
/* ---------- rotas HTTP ---------- */
async function handle(req, res, url, p) {
  try {
    // CORS preflight para /api/assinatura/*
    if (req.method === 'OPTIONS' && p.startsWith('/api/assinatura/')) {
      res.writeHead(204, CORS); res.end(); return true;
    }

    // --------- ROTAS PÃƒÅ¡BLICAS (sem token) ---------
    if (req.method === 'GET' && p === '/api/assinatura/publico/validar') {
      const codigo = url.searchParams.get('codigo') || url.searchParams.get('code') || '';
      if (!codigo) return json(res, { ok: false, erro: 'Informe o codigo.' }, 400), true;
      return json(res, validarPorCodigo(codigo, req)), true;
    }

    if (req.method === 'GET' && p === '/api/assinatura/publico/baixar') {
      const codigo = String(url.searchParams.get('codigo') || url.searchParams.get('code') || '').trim().toUpperCase();
      if (!codigo) return json(res, { ok: false, erro: 'Informe o codigo.' }, 400), true;
      const doc = sql.docPorCodigo.get(codigo);
      if (!doc) return json(res, { ok: false, erro: 'Documento nao encontrado.' }, 404), true;
      const abs = path.join(cfg.DIR_ARQUIVOS, doc.arquivo_assinado_path || doc.arquivo_original_path);
      if (!fs.existsSync(abs)) return json(res, { ok: false, erro: 'Arquivo nao encontrado.' }, 404), true;
      auditar({ entidade_tipo:'VALIDACAO_PUBLICA', entidade_id:doc.id, documento_id:doc.id, acao:'DOWNLOAD_PUBLICO_CODIGO', resultado:'OK', ator_tipo:'PUBLICO', ip_publico:ipDoReq(req), user_agent:String(req.headers['user-agent']||''), dispositivo:dispositivoDoReq(req), origem:'WEB', hash_sha256_arquivo:doc.arquivo_assinado_sha256, detalhes:{codigo} });
      const stat = fs.statSync(abs);
      const nomeArq = String(doc.arquivo_assinado_nome || ('FARN-' + doc.codigo_validacao + '.pdf')).replace(/[^a-zA-Z0-9._-]/g, '_');
      res.writeHead(200, { 'Content-Type':'application/pdf', 'Content-Length':stat.size, 'Content-Disposition':'inline; filename="' + nomeArq + '"', 'Access-Control-Allow-Origin':'*', 'Cache-Control':'no-store' });
      fs.createReadStream(abs).pipe(res);
      return true;
    }

    if (req.method === 'POST' && p === '/api/assinatura/publico/validar-upload') {
      const body = await lerCorpo(req, 40 * 1024 * 1024);
      const r = await validarPorUpload(body, req);
      return json(res, r), true;
    }

    if (req.method === 'GET' && p.startsWith('/api/assinatura/publico/documento/')) {
      // Download pÃƒÂºblico da via assinada APENAS quando hÃƒÂ¡ cÃƒÂ³digo vÃƒÂ¡lido (?codigo=)
      const id = decodeURIComponent(p.split('/').pop() || '');
      const codigo = String(url.searchParams.get('codigo') || '').toUpperCase();
      const doc = sql.docPorId.get(id);
      if (!doc || !codigo || doc.codigo_validacao !== codigo) return json(res, { ok: false, erro: 'NÃƒÂ£o autorizado.' }, 404), true;
      const abs = path.join(cfg.DIR_ARQUIVOS, doc.arquivo_assinado_path || doc.arquivo_original_path);
      if (!fs.existsSync(abs)) return json(res, { ok: false, erro: 'Arquivo nÃƒÂ£o encontrado.' }, 404), true;
      const stat = fs.statSync(abs);
      res.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Length': stat.size,
        'Content-Disposition': `inline; filename="${(doc.arquivo_assinado_nome || 'documento-assinado.pdf').replace(/[^a-zA-Z0-9._-]/g, '_')}"`,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store'
      });
      fs.createReadStream(abs).pipe(res);
      return true;
    }

    // --------- ROTAS AUTENTICADAS (token do servidor, como as demais /api) ---------
    if (!p.startsWith('/api/assinatura/')) return false;

    // Status do cadastro por CPF (para bloquear uso do sistema atÃƒÂ© cadastrar)
    // --------- PORTAL DO INDIVÍDUO (lista/consulta por CPF) ---------
    // Não exige token de API (o portal já controla acesso por login/sessão
    // e a assinatura em si exige PIN + cadastro ativo).
    if (req.method === 'GET' && p === '/api/assinatura/portal/documentos') {
      const cpf = soDigitos(url.searchParams.get('cpf') || '');
      if (cpf.length !== 11) return json(res, { ok: false, erro: 'CPF invalido.' }, 400), true;
      const docs = db.prepare(`
        SELECT d.id, d.codigo_validacao, d.tipo_documento, d.titulo, d.descricao,
               d.status, d.origem_fluxo, d.curso_nome, d.turma_nome, d.arquivo_original_nome,
               d.arquivo_assinado_nome, d.criado_em, d.concluido_em, d.url_validacao_publica,
               s.id AS signatario_id, s.nome_completo AS signatario_nome, s.papel,
               s.status AS signatario_status, s.obrigatorio, s.ordem, s.assinado_em,
               s.metodo_assinatura, s.hash_documento_no_ato
        FROM documentos_signatarios s
        JOIN documentos_eletronicos d ON d.id = s.documento_id
        WHERE s.cpf = ?
        ORDER BY CASE WHEN s.status = 'PENDENTE' THEN 0 ELSE 1 END,
                 COALESCE(d.criado_em, '') DESC
        LIMIT 200
      `).all(cpf);
      return json(res, { ok: true, documentos: docs }), true;
    }

    if (req.method === 'GET' && /^\/api\/assinatura\/portal\/documentos\/[^/]+$/.test(p)) {
      const id = decodeURIComponent(p.split('/').pop());
      const doc = sql.docPorId.get(id);
      if (!doc) return json(res, { ok: false, erro: 'Documento nao encontrado.' }, 404), true;
      const signatarios = sql.signatariosDoDocumento.all(id).map(s => ({
        id: s.id, nome: s.nome_completo, cpfMascarado: mascararCpf(s.cpf), papel: s.papel,
        status: s.status, obrigatorio: !!Number(s.obrigatorio), ordem: s.ordem,
        assinadoEm: s.assinado_em, metodo: s.metodo_assinatura
      }));
      return json(res, { ok: true, documento: {
        id: doc.id, codigoValidacao: doc.codigo_validacao, tipoDocumento: doc.tipo_documento,
        titulo: doc.titulo, descricao: doc.descricao, status: doc.status,
        cursoNome: doc.curso_nome, turmaNome: doc.turma_nome,
        titularNome: doc.pessoa_titular_nome, titularCpfMascarado: mascararCpf(doc.pessoa_titular_cpf),
        criadoEm: doc.criado_em, concluidoEm: doc.concluido_em,
        arquivoAssinadoDisponivel: !!doc.arquivo_assinado_path,
        urlValidacaoPublica: doc.url_validacao_publica,
        hashOriginalSha256: doc.arquivo_original_sha256,
        hashAtualSha256: doc.arquivo_assinado_sha256,
        signatarios
      } }), true;
    }

    // Documentos enviados pelo proprio CPF (sentido usuario -> instituicao)
    if (req.method === 'GET' && p === '/api/assinatura/portal/enviados') {
      const cpf = soDigitos(url.searchParams.get('cpf') || '');
      if (cpf.length !== 11) return json(res, { ok: false, erro: 'CPF invalido.' }, 400), true;
      const docs = db.prepare(`
        SELECT d.id, d.codigo_validacao, d.tipo_documento, d.titulo, d.descricao,
               d.status, d.curso_nome, d.turma_nome, d.arquivo_original_nome,
               d.arquivo_assinado_nome, d.criado_em, d.concluido_em,
               d.url_validacao_publica, d.origem_fluxo, d.pessoa_titular_nome,
               d.criado_por_nome
        FROM documentos_eletronicos d
        WHERE d.criado_por_cpf = ? AND d.origem_fluxo = 'USUARIO_PARA_INSTITUICAO'
        ORDER BY COALESCE(d.criado_em, '') DESC
        LIMIT 200
      `).all(cpf);
      return json(res, { ok: true, documentos: docs.map(function (d) {
        return Object.assign({}, d, { enviadoPorMim: true, signatario_status: d.status, papel: 'REMETENTE' });
      }) }), true;
    }

    // Excluir documento do portal (quem enviou ou o pr?prio signat?rio pendente)
    if (req.method === 'POST' && p === '/api/assinatura/portal/documentos/excluir') {
      const body = await lerCorpo(req);
      const cpf = soDigitos(body.cpf || url.searchParams.get('cpf') || '');
      const documentoId = String(body.documentoId || '').trim();
      if (cpf.length !== 11) return json(res, { ok: false, erro: 'CPF invalido.' }, 400), true;
      if (!documentoId) return json(res, { ok: false, erro: 'documentoId obrigatorio.' }, 400), true;

      const doc = sql.docPorId.get(documentoId);
      if (!doc) return json(res, { ok: false, erro: 'Documento nao encontrado.' }, 404), true;

      const signatarios = sql.signatariosDoDocumento.all(documentoId);
      const ehCriador = soDigitos(doc.criado_por_cpf) === cpf;
      const meu = signatarios.find(s => soDigitos(s.cpf) === cpf);
      if (!ehCriador && !meu) return json(res, { ok: false, erro: 'Sem permissao para excluir este documento.' }, 403), true;

      const alguemAssinou = signatarios.some(s => String(s.status || '').toUpperCase() === 'ASSINADO');
      const docAssinado = alguemAssinou || String(doc.status || '').toUpperCase() === 'ASSINADO' || String(doc.status || '').toUpperCase() === 'PARCIALMENTE_ASSINADO';
      const autoProprio = String(doc.origem_fluxo || '').toUpperCase() === 'USUARIO_PARA_PROPRIO';
      // Permite excluir documento assinado somente quando for "assinar por responsabilidade pr?pria" (autoassinado pelo pr?prio usu?rio).
      if (docAssinado && !autoProprio) {
        return json(res, { ok: false, erro: 'Documento ja assinado nao pode ser excluido.' }, 409), true;
      }
      if (autoProprio && !ehCriador && !meu) {
        return json(res, { ok: false, erro: 'Sem permissao para excluir este documento.' }, 403), true;
      }

      const apagarArquivos = [];
      for (const c of [doc.arquivo_original_path, doc.arquivo_assinado_path, doc.manifesto_path]) {
        if (c) apagarArquivos.push(path.join(cfg.DIR_ARQUIVOS, c));
      }

      auditar({
        entidade_tipo: 'DOCUMENTO', entidade_id: documentoId, documento_id: documentoId,
        acao: 'DOCUMENTO_EXCLUIDO_PORTAL', resultado: 'OK',
        ator_tipo: 'USUARIO', ator_cpf: cpf,
        ip_publico: ipDoReq(req), user_agent: String(req.headers['user-agent'] || ''),
        dispositivo: dispositivoDoReq(req), origem: body.origem || 'PORTAL',
        detalhes: { titulo: doc.titulo, codigo: doc.codigo_validacao }
      });

      try { db.prepare('DELETE FROM logs_auditoria WHERE documento_id = ?').run(documentoId); } catch (e) { /* compat: schema antigo */ }
      db.prepare('DELETE FROM documentos_signatarios WHERE documento_id = ?').run(documentoId);
      db.prepare('DELETE FROM documentos_eletronicos WHERE id = ?').run(documentoId);

      for (const abs of apagarArquivos) {
        try { if (abs && fs.existsSync(abs)) fs.unlinkSync(abs); } catch (e) { /* ignora */ }
      }

      return json(res, { ok: true, documentoId, mensagem: 'Documento excluido.' }), true;
    }

    // Enviar documento para a instituicao: sem token de API, mas exige
    // cadastro de assinatura ativo e PIN valido do remetente.
    if (req.method === 'POST' && p === '/api/assinatura/portal/documentos') {
      const body = await lerCorpo(req, 40 * 1024 * 1024);
      const r = await criarDocumentoPortalUsuario(body, req);
      return json(res, r, 201), true;
    }

    // Autoassinatura: o proprio CPF cria e assina no mesmo ato (exige PIN).
    if (req.method === 'POST' && p === '/api/assinatura/portal/autoassinatura') {
      const body = await lerCorpo(req, 40 * 1024 * 1024);
      const r = await criarEAssinarProprio(body, req);
      return json(res, r, 201), true;
    }

    if (req.method === 'GET' && p === '/api/assinatura/cadastro/status') {
      const cpf = soDigitos(url.searchParams.get('cpf') || '');
      if (cpf.length !== 11) return json(res, { ok: false, erro: 'CPF invalido.' }, 400), true;
      return json(res, { ok: true, ...estadoCadastro(cpf) }), true;
    }

    // Enviar OTP para cadastro/assinatura
    if (req.method === 'POST' && p === '/api/assinatura/cadastro/otp/enviar') {
      const body = await lerCorpo(req);
      const cpf = soDigitos(body.cpf);
      const finalidade = String(body.finalidade || 'CADASTRO_ASSINATURA').toUpperCase();
      let email = normalizarEmail(body.email);
      if (cpf.length !== 11) return json(res, { ok: false, erro: 'CPF invalido.' }, 400), true;

      // Na troca de PIN o destino e sempre o e-mail gravado no cadastro.
      if (finalidade === 'ALTERAR_PIN') {
        const u = sql.usuarioPorCpf.get(cpf);
        if (!u || u.status !== 'ATIVO') return json(res, { ok: false, erro: 'Cadastro de assinatura nao ativo.' }, 403), true;
        if (!u.email) return json(res, { ok: false, erro: 'Cadastro sem e-mail. Refaca o cadastro de assinatura.' }, 400), true;
        email = normalizarEmail(u.email);
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(res, { ok: false, erro: 'E-mail invalido.' }, 400), true;
      const r = await criarOtp({ cpf, email, finalidade, ip: ipDoReq(req), userAgent: String(req.headers['user-agent'] || '') });
      auditar({ entidade_tipo: 'OTP', entidade_id: r.id, acao: 'OTP_ENVIADO', resultado: 'OK', ator_tipo: body.pessoaTipo || 'USUARIO', ator_cpf: cpf, ip_publico: ipDoReq(req), user_agent: String(req.headers['user-agent'] || ''), origem: body.origem || 'WEB', detalhes: { finalidade, email } });
      return json(res, { ok: true, mensagem: finalidade === 'ALTERAR_PIN' ? 'Codigo enviado para o e-mail do seu cadastro. Confira a caixa de entrada e o spam/lixo eletronico.' : 'Codigo enviado. Confira a caixa de entrada e o spam/lixo eletronico.', expiraEm: r.expira_em, devCodigo: r.envio.dev_codigo }), true;
    }

    // Confirmar OTP (opcional: o cadastro jÃƒÂ¡ valida tambÃƒÂ©m)
    if (req.method === 'POST' && p === '/api/assinatura/cadastro/otp/validar') {
      const body = await lerCorpo(req);
      const finalidade = String(body.finalidade || 'CADASTRO_ASSINATURA').toUpperCase();
      let email = body.email;
      if (finalidade === 'ALTERAR_PIN') {
        const u = sql.usuarioPorCpf.get(soDigitos(body.cpf));
        if (!u || !u.email) return json(res, { ok: false, erro: 'Cadastro sem e-mail.' }, 400), true;
        email = u.email;
      }
      const r = validarOtp({ cpf: body.cpf, email, codigo: body.codigo || body.otpCodigo, finalidade });
      if (!r.ok) return json(res, { ok: false, erro: r.erro }, 400), true;
      return json(res, { ok: true, validadoEm: r.validado_em }), true;
    }

    // Trocar PIN com codigo enviado por e-mail (sem precisar refazer o cadastro).
    if (req.method === 'POST' && p === '/api/assinatura/cadastro/pin/alterar') {
      const body = await lerCorpo(req);
      const r = await alterarPinComOtp(body, req);
      return json(res, r), true;
    }

    // Cadastrar assinatura eletrÃƒÂ´nica (obrigatÃƒÂ³rio primeiro acesso)
    if (req.method === 'POST' && p === '/api/assinatura/cadastro') {
      const body = await lerCorpo(req, 15 * 1024 * 1024);
      const r = await cadastrarAssinatura(body, req);
      return json(res, r), true;
    }

    // Criar documento para assinatura (admin/coordenaÃƒÂ§ÃƒÂ£o/docente/sistema)
    if (req.method === 'POST' && p === '/api/assinatura/documentos') {
      const body = await lerCorpo(req, 40 * 1024 * 1024);
      const r = criarDocumento(body, req);
      return json(res, r, 201), true;
    }

    // Consultar documento (interno)
    if (req.method === 'GET' && /^\/api\/assinatura\/documentos\/[^/]+$/.test(p)) {
      const id = decodeURIComponent(p.split('/').pop());
      const doc = sql.docPorId.get(id);
      if (!doc) return json(res, { ok: false, erro: 'Documento nÃƒÂ£o encontrado.' }, 404), true;
      const signatarios = sql.signatariosDoDocumento.all(id);
      return json(res, { ok: true, documento: doc, signatarios }), true;
    }

    // Assinar documento com PIN
    if (req.method === 'POST' && p === '/api/assinatura/documentos/assinar') {
      const body = await lerCorpo(req, 2 * 1024 * 1024);
      const r = await assinarDocumento(body, req);
      return json(res, r), true;
    }

    // Download interno do PDF assinado (autenticado)
    if (req.method === 'GET' && /^\/api\/assinatura\/documentos\/[^/]+\/arquivo$/.test(p)) {
      const id = decodeURIComponent(p.split('/')[4]);
      const doc = sql.docPorId.get(id);
      if (!doc) return json(res, { ok: false, erro: 'Documento nÃƒÂ£o encontrado.' }, 404), true;
      const abs = path.join(cfg.DIR_ARQUIVOS, doc.arquivo_assinado_path || doc.arquivo_original_path);
      if (!fs.existsSync(abs)) return json(res, { ok: false, erro: 'Arquivo nÃƒÂ£o encontrado.' }, 404), true;
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="documento.pdf"', 'Access-Control-Allow-Origin': '*' });
      fs.createReadStream(abs).pipe(res);
      return true;
    }

    return false;
  } catch (e) {
    console.error('[assinatura]', e);
    return json(res, { ok: false, erro: e.message || String(e) }, e.status || 400), true;
  }
}

module.exports = { init, handle };

