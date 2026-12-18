/* FARN - Assinatura Digital (portal do indivíduo)
   Uso: FARN_ASSINATURA_PORTAL.montar({ container, cpf, nome, perfil })
   - Lista documentos recebidos e enviados pelo CPF;
   - Assina documentos pendentes com PIN;
   - Envia documento para a instituicao (sentido usuario -> instituicao),
     tambem com PIN;
   - Todo documento gerado recebe codigo unico consultavel no index.
*/
(function (global) {
  'use strict';
  var API = (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
    ? 'http://localhost:8787' : '';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); }
  function soDigitos(v) { return String(v == null ? '' : v).replace(/\D/g, ''); }
  function fmtData(iso) {
    if (!iso) return '-';
    try { var d = new Date(iso); if (isNaN(d.getTime())) return String(iso); return d.toLocaleString('pt-BR', { timeZone: 'America/Recife' }); }
    catch (e) { return String(iso); }
  }
  function badge(status) {
    var s = String(status || '').toUpperCase();
    if (s === 'ASSINADO') return '<span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:800;background:#dcfce7;color:#166534">ASSINADO</span>';
    if (s === 'PENDENTE') return '<span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:800;background:#fef3c7;color:#92400e">PENDENTE</span>';
    if (s === 'ENVIADO') return '<span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:800;background:#e0e7ff;color:#3730a3">ENVIADO</span>';
    if (s === 'PARCIALMENTE_ASSINADO' || s === 'AGUARDANDO_ASSINATURAS') return '<span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:800;background:#dbeafe;color:#1e40af">' + esc(s.replace(/_/g,' ')) + '</span>';
    if (s === 'CANCELADO' || s === 'RECUSADO' || s === 'EXPIRADO') return '<span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:800;background:#fee2e2;color:#991b1b">' + esc(s) + '</span>';
    return '<span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:800;background:#f1f5f9;color:#475569">' + esc(s || '-') + '</span>';
  }
  function linkValidar(codigo, rotulo) {
    return '<a class="fap-btn fap-btn-sec" href="' + esc((API || '') + '/?validar=' + encodeURIComponent(codigo)) + '" target="_blank" rel="noopener"><i class="fa-solid fa-circle-check"></i> ' + esc(rotulo || 'Validar') + '</a>';
  }

  function css() {
    if (document.getElementById('farn-assinatura-portal-css')) return;
    var st = document.createElement('style');
    st.id = 'farn-assinatura-portal-css';
    st.textContent = ''
      + '.fap-wrap{display:grid;gap:14px}'
      + '.fap-card{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px;box-shadow:0 4px 14px rgba(15,23,42,.04)}'
      + '.fap-title{margin:0 0 6px;font-size:18px;color:#0f172a;display:flex;align-items:center;gap:8px}'
      + '.fap-muted{color:#64748b;font-size:13px;line-height:1.55;margin:0}'
      + '.fap-list{display:grid;gap:12px}'
      + '.fap-doc{border:1px solid #e2e8f0;border-radius:12px;padding:14px;background:#fbfdff}'
      + '.fap-doc.fap-enviado{background:#f7f8ff;border-color:#c7d2fe}'
      + '.fap-doc-top{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap}'
      + '.fap-doc h4{margin:0;font-size:15px;color:#0f172a}'
      + '.fap-meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin-top:10px}'
      + '.fap-kv{background:#fff;border:1px solid #edf2f7;border-radius:10px;padding:8px 10px}'
      + '.fap-kv span{display:block;font-size:11px;color:#64748b;margin-bottom:3px}'
      + '.fap-kv b{display:block;font-size:13px;color:#0f172a;word-break:break-word}'
      + '.fap-codigo{font:12px/1.5 Consolas,monospace;background:#0f172a;color:#a7f3d0;padding:8px 10px;border-radius:8px;word-break:break-all;margin-top:8px}'
      + '.fap-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}'
      + '.fap-btn{border:0;border-radius:10px;padding:10px 14px;font-size:13px;font-weight:800;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;gap:6px}'
      + '.fap-btn-primary{background:#1e5aa8;color:#fff}.fap-btn-primary:hover{background:#174a8b}'
      + '.fap-btn-sec{background:#e8eef7;color:#163a63}.fap-btn-sec:hover{background:#dbe7f5}'
      + '.fap-btn:disabled{opacity:.6;cursor:not-allowed}'
      + '.fap-msg{margin-top:10px;padding:10px 12px;border-radius:10px;font-size:13px;line-height:1.5}'
      + '.fap-msg.info{background:#eff6ff;color:#1e40af;border:1px solid #bfdbfe}'
      + '.fap-msg.err{background:#fef2f2;color:#991b1b;border:1px solid #fecaca}'
      + '.fap-msg.ok{background:#ecfdf5;color:#166534;border:1px solid #bbf7d0}'
      + '.fap-empty{padding:18px;border:1px dashed #cbd5e1;border-radius:12px;color:#64748b;background:#f8fafc;font-size:13px}'
      + '.fap-modal-bg{position:fixed;inset:0;background:rgba(15,23,42,.55);display:none;align-items:center;justify-content:center;z-index:9999;padding:16px}'
      + '.fap-modal-bg.aberto{display:flex}'
      + '.fap-modal{width:min(560px,100%);max-height:90vh;overflow:auto;background:#fff;border-radius:16px;padding:18px;border:1px solid #dbe5f0;box-shadow:0 20px 50px rgba(0,0,0,.25)}'
      + '.fap-modal h3{margin:0 0 6px;font-size:20px;color:#123d73}'
      + '.fap-label{display:block;font-size:13px;font-weight:700;margin:10px 0 6px;color:#334155}'
      + '.fap-input,.fap-select{width:100%;padding:12px 14px;border:1px solid #cfd9e5;border-radius:10px;font-size:15px;box-sizing:border-box;background:#fff}'
      + '.fap-file{display:block;padding:12px;border:2px dashed #cbd5e1;border-radius:10px;background:#f8fafc;color:#475569;font-size:13px;cursor:pointer}'
      + '.fap-check{display:flex;gap:10px;align-items:flex-start;font-size:13px;color:#334155;line-height:1.5;margin-top:12px}'
      + '.fap-check input{margin-top:3px}'
      + '.fap-pos-bg{position:fixed;inset:0;background:rgba(15,23,42,.6);display:none;align-items:center;justify-content:center;z-index:10001;padding:16px}'
      + '.fap-pos-bg.aberto{display:flex}'
      + '.fap-pos-modal{width:min(980px,100%);max-height:94vh;overflow:auto;background:#fff;border-radius:16px;padding:16px;box-shadow:0 20px 50px rgba(0,0,0,.3)}'
      + '.fap-pos-modal h3{margin:0 0 4px;font-size:18px;color:#123d73}'
      + '.fap-pos-palco{position:relative;display:block;max-width:100%;border:1px solid #cbd5e1;background:#f8fafc;overflow:auto;touch-action:none;text-align:center;padding:8px}'
      + '.fap-pos-canvas{display:block;max-width:100%}'
      + '.fap-pos-caixa{position:absolute;box-sizing:border-box;border:2px dashed #1e5aa8;background:rgba(30,90,168,.12);border-radius:4px;cursor:move;touch-action:none;box-shadow:0 0 0 1px rgba(255,255,255,.8);z-index:3}'
      + '.fap-pos-caixa span{position:absolute;left:4px;top:2px;font-size:9px;font-weight:800;color:#123d73;background:rgba(255,255,255,.85);padding:1px 4px;border-radius:3px;white-space:nowrap}'
      + '.fap-pos-alca{position:absolute;right:-7px;bottom:-7px;width:14px;height:14px;background:#1e5aa8;border:2px solid #fff;border-radius:3px;cursor:nwse-resize;touch-action:none}'
      + '.fap-pos-barra{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}'
      + '.fap-pos-mini{width:36px;height:34px;border:1px solid #cfd9e5;background:#e8eef7;color:#163a63;border-radius:8px;font-size:18px;font-weight:800;cursor:pointer}'
      + '.fap-pos-carga{padding:40px;text-align:center;color:#64748b;font-size:13px}'
      + '.fap-pos-status{margin:6px 0 2px;font-size:12px;color:#64748b;min-height:16px}'
      + '.fap-pos-status.err{color:#b91c1c}.fap-pos-status.ok{color:#166534}'
      + '.fap-pos-pagina{height:34px;border:1px solid #cfd9e5;border-radius:8px;background:#fff;color:#163a63;padding:0 8px}';
    document.head.appendChild(st);
  }

  function api(path, opts) {
    opts = opts || {};
    return fetch(API + path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, opts))
      .then(async function (r) {
        var t = await r.text();
        var j = null; try { j = JSON.parse(t); } catch (e) { j = { ok:false, erro: t || ('HTTP ' + r.status) }; }
        if (!r.ok) throw new Error((j && (j.erro || j.error)) || ('Erro HTTP ' + r.status));
        return j;
      });
  }

  function arquivoBase64(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () {
        var s = String(fr.result || '');
        var i = s.indexOf(',');
        resolve(i >= 0 ? s.slice(i + 1) : s);
      };
      fr.onerror = function () { reject(new Error('Falha ao ler o PDF.')); };
      fr.readAsDataURL(file);
    });
  }

  function base64Bytes(b64) {
    var bin = atob(String(b64 || ''));
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  function carregarPdfJs() {
    if (window.pdfjsLib) {
      if (!window.pdfjsLib.GlobalWorkerOptions) window.pdfjsLib.GlobalWorkerOptions = {};
      if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'js/pdf/pdf.worker.min.js';
      }
      return Promise.resolve(true);
    }
    if (window.__farnPdfJsPromise) return window.__farnPdfJsPromise;
    window.__farnPdfJsPromise = new Promise(function (resolve) {
      var urls = [
        'pdf.min.js',
        'js/pdf/pdf.min.js',
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
        'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js'
      ];
      var i = 0;
      function tentar() {
        if (i >= urls.length) { resolve(false); return; }
        var src = urls[i++];
        var s = document.createElement('script');
        s.src = src;
        s.onload = function () {
          if (!window.pdfjsLib) { tentar(); return; }
          if (!window.pdfjsLib.GlobalWorkerOptions) window.pdfjsLib.GlobalWorkerOptions = {};
          // worker local (mesma origem), com fallback para CDN se o arquivo local nao existir
          if (src.indexOf('js/pdf/') === 0) window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'js/pdf/pdf.worker.min.js';
          else if (src.indexOf('cdnjs') >= 0) window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
          else if (src.indexOf('jsdelivr') >= 0) window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
          else window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';
          resolve(true);
        };
        s.onerror = tentar;
        document.head.appendChild(s);
      }
      tentar();
    });
    return window.__farnPdfJsPromise;
  }



  function montar(opts) {
    css();
    var container = typeof opts.container === 'string' ? document.getElementById(opts.container) : opts.container;
    if (!container) return;
    var estado = {
      cpf: soDigitos(opts.cpf || ''),
      nome: String(opts.nome || ''),
      perfil: String(opts.perfil || ''),
      docs: []
    };

    container.innerHTML = ''
      + '<div class="fap-wrap">'
      + '  <div class="fap-card">'
      + '    <h2 class="fap-title"><i class="fa-solid fa-file-signature" style="color:#1e5aa8"></i> Assinatura Digital</h2>'
      + '    <p class="fap-muted">Aqui você recebe documentos para assinar, envia documentos para a instituição e consulta a autenticidade por código (Lei 14.063/2020). Cada assinatura registra autoria, data/hora, dispositivo e hash SHA-256.</p>'
      + '    <div style="margin-top:10px"><button type="button" class="fap-btn fap-btn-sec" id="fap-btn-alterar-pin"><i class="fa-solid fa-key"></i> Alterar PIN</button></div>'
      + '    <div id="fap-status-cadastro" style="margin-top:10px"></div>'
      + '  </div>'
      + '  <div class="fap-card">'
      + '    <div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px">'
      + '      <div><h3 style="margin:0;font-size:16px;color:#0f172a">Meus documentos</h3><div class="fap-muted" style="margin-top:4px">Pendentes aparecem primeiro. Documentos enviados também aparecem com o código de consulta.</div></div>'
      + '      <div class="fap-actions" style="margin-top:0">'
      + '        <button type="button" class="fap-btn fap-btn-sec" id="fap-btn-enviar"><i class="fa-solid fa-paper-plane"></i> Enviar documento</button>'
      + '        <button type="button" class="fap-btn fap-btn-sec" id="fap-btn-atualizar"><i class="fa-solid fa-rotate"></i> Atualizar</button>'
      + '      </div>'
      + '    </div>'
      + '    <div id="fap-msg"></div>'
      + '    <div id="fap-lista" class="fap-list"><div class="fap-empty">Carregando documentos...</div></div>'
      + '  </div>'
      + '</div>'
      + '<div class="fap-modal-bg" id="fap-modal">'
      + '  <div class="fap-modal" role="dialog" aria-modal="true">'
      + '    <h3>Assinar documento</h3>'
      + '    <p class="fap-muted" id="fap-modal-doc">Documento</p>'
      + '    <div id="fap-modal-msg"></div>'
      + '    <label class="fap-label" for="fap-pin">PIN de assinatura</label>'
      + '    <input id="fap-pin" class="fap-input" type="password" inputmode="numeric" autocomplete="off" placeholder="Digite seu PIN">'
      + '    <label class="fap-check"><input type="checkbox" id="fap-confirmo"> <span>Declaro que li o documento e concordo em assinar eletronicamente, com validade jurídica nos termos da Lei 14.063/2020, vinculando minha assinatura ao hash SHA-256 e à trilha de auditoria.</span></label>'
      + '    <div class="fap-actions" style="margin-top:16px">'
      + '      <button type="button" class="fap-btn fap-btn-primary" id="fap-btn-confirmar">Assinar com PIN</button>'
      + '      <button type="button" class="fap-btn fap-btn-sec" id="fap-btn-cancelar">Cancelar</button>'
      + '    </div>'
      + '  </div>'
      + '</div>'
      + '<div class="fap-modal-bg" id="fap-modal-enviar">'
      + '  <div class="fap-modal" role="dialog" aria-modal="true">'
      + '    <h3>Assinar ou enviar documento</h3>'
      + '    <p class="fap-muted" id="fap-env-intro">Escolha o modo de assinatura.</p>'
      + '    <div id="fap-enviar-msg"></div>'
      + '    <label class="fap-label" for="fap-env-modo">Modo de assinatura</label>'
      + '    <select id="fap-env-modo" class="fap-select">'
      + '      <option value="INSTITUICAO">Enviar para a instituição assinar</option>'
      + '      <option value="PROPRIO">Assinar eu mesmo (responsabilidade própria)</option>'
      + '    </select>'
      + '    <label class="fap-label" for="fap-env-titulo">Título do documento</label>'
      + '    <input id="fap-env-titulo" class="fap-input" placeholder="Ex.: Requerimento de matrícula - Turma BA01">'
      + '    <label class="fap-label" for="fap-env-tipo">Tipo</label>'
      + '    <select id="fap-env-tipo" class="fap-select">'
      + '      <option value="OUTRO">Outro</option><option value="REQUERIMENTO">Requerimento</option>'
      + '      <option value="DECLARACAO">Declaração</option><option value="TERMO">Termo</option>'
      + '      <option value="CERTIFICADO">Certificado</option>'
      + '    </select>'
      + '    <label class="fap-label" for="fap-env-descricao">Descrição (opcional)</label>'
      + '    <input id="fap-env-descricao" class="fap-input" placeholder="Observação">'
      + '    <label class="fap-label">PDF original</label>'
      + '    <label class="fap-file" for="fap-env-pdf"><i class="fa-solid fa-file-pdf" style="color:#dc2626;margin-right:6px"></i> <span id="fap-env-pdf-nome">Selecione o PDF</span><input id="fap-env-pdf" type="file" accept="application/pdf,.pdf" style="display:none"></label>'
      + '    <label class="fap-label" for="fap-env-pin">PIN de assinatura</label>'
      + '    <input id="fap-env-pin" class="fap-input" type="password" inputmode="numeric" autocomplete="off" placeholder="Digite seu PIN">'
      + '    <label class="fap-check"><input type="checkbox" id="fap-env-confirmo"> <span id="fap-env-declaracao-texto">Declaro que o PDF enviado é verdadeiro e autorizo a instituição a assiná-lo eletronicamente.</span></label>'
      + '    <div class="fap-actions" style="margin-top:16px">'
      + '      <button type="button" class="fap-btn fap-btn-primary" id="fap-btn-enviar-confirmar"><span id="fap-btn-enviar-rotulo">Enviar com PIN</span></button>'
      + '      <button type="button" class="fap-btn fap-btn-sec" id="fap-btn-enviar-cancelar">Cancelar</button>'
      + '    </div>'
      + '  </div>'
      + '</div>'
      + '<div class="fap-modal-bg" id="fap-modal-alterar-pin">'
      + '  <div class="fap-modal" role="dialog" aria-modal="true">'
      + '    <h3>Alterar PIN de assinatura</h3>'
      + '    <p class="fap-muted">Um código será enviado para o e-mail do seu cadastro. Informe o código, o novo PIN e a confirmação. O PIN antigo deixará de valer imediatamente.</p>'
      + '    <div id="fap-alterar-pin-msg"></div>'
      + '    <button type="button" class="fap-btn fap-btn-sec" id="fap-alterar-pin-enviar-codigo"><i class="fa-solid fa-envelope"></i> Enviar código por e-mail</button>'
      + '    <label class="fap-label" for="fap-alterar-codigo">Código recebido</label>'
      + '    <input id="fap-alterar-codigo" class="fap-input" inputmode="numeric" autocomplete="one-time-code" placeholder="Digite o código do e-mail">'
      + '    <label class="fap-label" for="fap-alterar-novo">Novo PIN (6 dígitos)</label>'
      + '    <input id="fap-alterar-novo" class="fap-input" type="password" inputmode="numeric" autocomplete="new-password" placeholder="Novo PIN">'
      + '    <label class="fap-label" for="fap-alterar-confirmar">Confirmar novo PIN</label>'
      + '    <input id="fap-alterar-confirmar" class="fap-input" type="password" inputmode="numeric" autocomplete="new-password" placeholder="Repita o novo PIN">'
      + '    <div class="fap-actions" style="margin-top:16px">'
      + '      <button type="button" class="fap-btn fap-btn-primary" id="fap-alterar-pin-salvar">Alterar PIN</button>'
      + '      <button type="button" class="fap-btn fap-btn-sec" id="fap-alterar-pin-cancelar">Cancelar</button>'
      + '    </div>'
      + '  </div>'
      + '</div>'
      + '<div class="fap-modal-bg fap-pos-bg" id="fap-pos-bg">'
      + '  <div class="fap-pos-modal">'
      + '    <h3>Posicionar carimbo no documento</h3>'
      + '    <p class="fap-muted">Arraste o carimbo para onde quiser. Use a alça no canto ou os botões <b>-</b> e <b>+</b> para ajustar o tamanho. Escolha a orientação e a página, depois confirme.</p>'
      + '    <div id="fap-pos-status" class="fap-pos-status"></div>'
      + '    <div id="fap-pos-msg"></div>'
      + '    <div class="fap-pos-palco" id="fap-pos-palco"><div class="fap-pos-carga">Carregando documento...</div></div>'
      + '    <div class="fap-pos-barra">'
      + '      <label class="fap-muted" for="fap-pos-pagina">Página:</label>'
      + '      <select class="fap-pos-pagina" id="fap-pos-pagina"><option value="1">1</option></select>'
      + '      <a id="fap-pos-abrir" class="fap-btn fap-btn-sec" href="#" target="_blank" rel="noopener" style="display:none"><i class="fa-solid fa-up-right-from-square"></i> Abrir PDF em nova aba</a>'
      + '      <button type="button" class="fap-pos-mini" id="fap-pos-menos" title="Diminuir">-</button>'
      + '      <button type="button" class="fap-pos-mini" id="fap-pos-mais" title="Aumentar">+</button>'
      + '      <button type="button" class="fap-btn fap-btn-sec" id="fap-pos-centro">Centralizar</button>'
      + '      <button type="button" class="fap-btn fap-btn-sec fap-pos-ori" id="fap-pos-orientacao" title="Alternar orientação do carimbo">Horizontal</button>'
      + '      <button type="button" class="fap-btn fap-btn-sec" id="fap-pos-padrao">Tamanho padrão (7×2 cm)</button>'
      + '      <span id="fap-pos-tamanho" class="fap-muted"></span>'
      + '    </div>'
      + '    <div class="fap-pos-barra" style="margin-top:8px;justify-content:flex-end">'
      + '      <button type="button" class="fap-btn fap-btn-primary" id="fap-pos-confirmar"><i class="fa-solid fa-check"></i> Confirmar posição</button>'
      + '      <button type="button" class="fap-btn fap-btn-sec" id="fap-pos-cancelar">Cancelar</button>'
      + '    </div>'
      + '  </div>'
      + '</div>';
    var msg = container.querySelector('#fap-msg');
    var lista = container.querySelector('#fap-lista');
    var modal = container.querySelector('#fap-modal');
    var modalEnviar = container.querySelector('#fap-modal-enviar');
    var modalAlterarPin = container.querySelector('#fap-modal-alterar-pin');
    var docAtual = null;

    function setMsg(html) { msg.innerHTML = html || ''; }
    function setModalMsg(html) { container.querySelector('#fap-modal-msg').innerHTML = html || ''; }
    function setEnviarMsg(html) { container.querySelector('#fap-enviar-msg').innerHTML = html || ''; }
    function setAlterarPinMsg(html) { container.querySelector('#fap-alterar-pin-msg').innerHTML = html || ''; }

    function abrirAlterarPin() {
      container.querySelector('#fap-alterar-codigo').value = '';
      container.querySelector('#fap-alterar-novo').value = '';
      container.querySelector('#fap-alterar-confirmar').value = '';
      setAlterarPinMsg('');
      modalAlterarPin.classList.add('aberto');
      setTimeout(function () { var c = container.querySelector('#fap-alterar-codigo'); if (c) c.focus(); }, 50);
    }
    function fecharAlterarPin() { modalAlterarPin.classList.remove('aberto'); }

    var palcoPos = container.querySelector('#fap-pos-palco');
    var bgPos = container.querySelector('#fap-pos-bg');
    var posCtx = null;

    function setPosMsg(html) { container.querySelector('#fap-pos-msg').innerHTML = html || ''; }
    function proporcaoPos() {
      // carimbo padr?o 7cm (largura) x 2cm (altura) na horizontal
      return (posCtx && posCtx.orientacao === 'vertical') ? (7 / 2) : (2 / 7);
    }
    function atualizarRotuloPos() {
      if (!posCtx) return;
      var wCm = (posCtx.caixa.offsetWidth / posCtx.screenScale) / (72 / 2.54);
      var hCm = (posCtx.caixa.offsetHeight / posCtx.screenScale) / (72 / 2.54);
      var ori = posCtx.orientacao === 'vertical' ? 'Vertical' : 'Horizontal';
      var el = container.querySelector('#fap-pos-tamanho');
      if (el) el.textContent = 'Tamanho: ' + wCm.toFixed(1) + ' ? ' + hCm.toFixed(1) + ' cm (' + ori + ')';
      var btnOri = container.querySelector('#fap-pos-orientacao');
      if (btnOri) btnOri.textContent = ori;
    }
    function definirTamanhoPos(px) {
      if (!posCtx) return;
      var min = 40 * posCtx.screenScale;
      var max = Math.max(min, posCtx.canvas.clientWidth - 4);
      var w = Math.min(Math.max(px, min), max);
      var h = w * proporcaoPos();
      if (h > posCtx.canvas.clientHeight - 4) {
        h = Math.max(min, posCtx.canvas.clientHeight - 4);
        w = h / proporcaoPos();
      }
      posCtx.caixa.style.width = w + 'px';
      posCtx.caixa.style.height = h + 'px';
      var x = posCtx.caixa.offsetLeft, y = posCtx.caixa.offsetTop;
      if (x + w > posCtx.canvas.clientWidth) posCtx.caixa.style.left = Math.max(0, posCtx.canvas.clientWidth - w) + 'px';
      if (y + h > posCtx.canvas.clientHeight) posCtx.caixa.style.top = Math.max(0, posCtx.canvas.clientHeight - h) + 'px';
      atualizarRotuloPos();
    }
    function centralizarPos() {
      if (!posCtx) return;
      posCtx.caixa.style.left = Math.round((posCtx.canvas.clientWidth - posCtx.caixa.offsetWidth) / 2) + 'px';
      posCtx.caixa.style.top = Math.round((posCtx.canvas.clientHeight - posCtx.caixa.offsetHeight) / 2) + 'px';
    }
    function definirOrientacao(ori) {
      if (!posCtx) return;
      posCtx.orientacao = (ori === 'vertical') ? 'vertical' : 'horizontal';
      var base = Math.max(posCtx.caixa.offsetWidth, posCtx.caixa.offsetHeight);
      definirTamanhoPos(base);
      centralizarPos();
    }
    function alternarOrientacao() {
      if (!posCtx) return;
      definirOrientacao(posCtx.orientacao === 'vertical' ? 'horizontal' : 'vertical');
    }
    function ligarArrastarPos() {
      var caixa = posCtx.caixa;
      var modo = null, sx = 0, sy = 0, ix = 0, iy = 0, iw = 0;
      function inicio(e, tipo) {
        e.preventDefault(); e.stopPropagation();
        modo = tipo; sx = e.clientX; sy = e.clientY;
        ix = caixa.offsetLeft; iy = caixa.offsetTop; iw = caixa.offsetWidth;
        try { caixa.setPointerCapture(e.pointerId); } catch (err) {}
      }
      function movimento(e) {
        if (!modo || !posCtx) return;
        var dx = e.clientX - sx, dy = e.clientY - sy;
        if (modo === 'mover') {
          caixa.style.left = Math.min(Math.max(0, ix + dx), posCtx.canvas.clientWidth - caixa.offsetWidth) + 'px';
          caixa.style.top = Math.min(Math.max(0, iy + dy), posCtx.canvas.clientHeight - caixa.offsetHeight) + 'px';
        } else {
          definirTamanhoPos(iw + dx);
        }
      }
      function fim() { modo = null; }
      caixa.addEventListener('pointerdown', function (e) {
        if (!e.target.classList.contains('fap-pos-alca')) inicio(e, 'mover');
      });
      caixa.querySelector('.fap-pos-alca').addEventListener('pointerdown', function (e) { inicio(e, 'redim'); });
      posCtx.onMove = movimento; posCtx.onUp = fim;
      palcoPos.addEventListener('pointermove', movimento);
      palcoPos.addEventListener('pointerup', fim);
      palcoPos.addEventListener('pointercancel', fim);
    }
    function dataUrlParaUint8(dataUrl) {
      var m = String(dataUrl || '').match(/^data:[^;]+;base64,(.+)$/);
      var b64 = m ? m[1] : String(dataUrl || '');
      var bin = atob(b64);
      var out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    async function obterBytesFonte(fonte) {
      if (typeof fonte === 'string') {
        if (/^data:/i.test(fonte)) return dataUrlParaUint8(fonte);
        // arquivoBase64() devolve base64 puro (sem prefixo data:). Detecta e decodifica.
        if (fonte.length > 128 && /^[A-Za-z0-9+/=\r\n]+$/.test(fonte)) {
          return base64Bytes(fonte.replace(/\s/g, ''));
        }
        var r = await fetch(fonte, { credentials: 'include' });
        if (!r.ok) throw new Error('HTTP ' + r.status + ' ao carregar o documento');
        return new Uint8Array(await r.arrayBuffer());
      }
      if (fonte instanceof ArrayBuffer) return new Uint8Array(fonte);
      if (ArrayBuffer.isView(fonte)) return new Uint8Array(fonte.buffer.slice(fonte.byteOffset, fonte.byteOffset + fonte.byteLength));
      throw new Error('Fonte de documento inválida.');
    }
    function fonteParaDisplayUrl(fonte, bytes) {
      try {
        var b = bytes || null;
        if (!b && typeof fonte === 'string') {
          if (/^data:/i.test(fonte)) b = dataUrlParaUint8(fonte);
          else if (fonte.length > 128 && /^[A-Za-z0-9+/=\r\n]+$/.test(fonte)) b = base64Bytes(fonte.replace(/\s/g, ''));
        }
        if (b) {
          var blob = new Blob([b], { type: 'application/pdf' });
          return { url: URL.createObjectURL(blob), blobUrl: true };
        }
        if (typeof fonte === 'string' && fonte) return { url: fonte, blobUrl: false };
      } catch (e) {}
      return { url: '', blobUrl: false };
    }
    function setarStatusPos(texto, tipo) {
      var el = container.querySelector('#fap-pos-status');
      if (!el) return;
      el.className = 'fap-pos-status' + (tipo ? ' ' + tipo : '');
      el.textContent = texto || '';
    }
    function removerListenersPos() {
      if (!posCtx || !posCtx.onMove) return;
      palcoPos.removeEventListener('pointermove', posCtx.onMove);
      palcoPos.removeEventListener('pointerup', posCtx.onUp);
      palcoPos.removeEventListener('pointercancel', posCtx.onUp);
      posCtx.onMove = null; posCtx.onUp = null;
    }
    function criarCaixaPos() {
      var caixa = document.createElement('div');
      caixa.className = 'fap-pos-caixa';
      caixa.innerHTML = '<span>Carimbo</span><div class="fap-pos-alca"></div>';
      return caixa;
    }
    async function prepararPreviewPos(fonte) {
      palcoPos.innerHTML = '<div class="fap-pos-carga">Carregando documento...</div>';
      setarStatusPos('Lendo o arquivo...');
      var bytes = null;
      try { bytes = await obterBytesFonte(fonte); } catch (e) { bytes = null; console.warn('[assinatura] bytes preview:', e); }
      if (bytes && bytes.length) setarStatusPos('PDF recebido: ' + Math.round(bytes.length / 1024) + ' KB. Preparando página...');
      var display = fonteParaDisplayUrl(fonte, bytes);
      var displayUrl = display.url;
      var abrir = container.querySelector('#fap-pos-abrir');
      if (abrir && displayUrl) { abrir.href = displayUrl; abrir.style.display = 'inline-flex'; }
      var sel = container.querySelector('#fap-pos-pagina');
      if (sel) sel.innerHTML = '<option value="1">1</option>';

      var ok = await carregarPdfJs();
      if (ok && bytes) {
        var pdf = null;
        try {
          pdf = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
        } catch (e1) {
          console.warn('[assinatura] pdf.js com worker falhou, tentando sem worker:', e1);
          try {
            pdf = await window.pdfjsLib.getDocument({ data: bytes.slice(0), disableWorker: true }).promise;
          } catch (e2) {
            console.warn('[assinatura] falha pdf.js preview:', e2);
            pdf = null;
          }
        }
        if (pdf) {
          var paginas = pdf.numPages || 1;
          if (sel) {
            sel.innerHTML = '';
            for (var pi = 1; pi <= paginas; pi++) {
              var op = document.createElement('option');
              op.value = String(pi); op.textContent = String(pi);
              sel.appendChild(op);
            }
          }
          posCtx = {
            canvas: null, caixa: null, screenScale: 1,
            pdfWidth: 595, pdfHeight: 842,
            orientacao: 'horizontal', blobUrl: display.blobUrl ? displayUrl : '',
            pdf: pdf, paginas: paginas, pagina: 1, displayUrl: displayUrl
          };
          posCtx.renderPagina = async function (n) {
            if (!posCtx || !posCtx.pdf) return;
            removerListenersPos();
            var pagina = Math.min(Math.max(1, parseInt(n, 10) || 1), posCtx.paginas);
            posCtx.pagina = pagina;
            var page = await posCtx.pdf.getPage(pagina);
            var base = page.getViewport({ scale: 1 });
            var larguraAlvo = Math.max(320, Math.min(((palcoPos.clientWidth || container.clientWidth || 760) - 24), 920));
            var scale = Math.min(1.8, Math.max(0.3, larguraAlvo / base.width));
            var vp = page.getViewport({ scale: scale });
            var canvas = document.createElement('canvas');
            canvas.className = 'fap-pos-canvas';
            canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
            canvas.style.width = canvas.width + 'px'; canvas.style.height = canvas.height + 'px';
            await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
            palcoPos.innerHTML = '';
            palcoPos.appendChild(canvas);
            var caixa = criarCaixaPos();
            palcoPos.appendChild(caixa);
            posCtx.canvas = canvas; posCtx.caixa = caixa;
            posCtx.screenScale = scale; posCtx.pdfWidth = base.width; posCtx.pdfHeight = base.height;
            definirTamanhoPos(198.4 * scale);
            centralizarPos();
            ligarArrastarPos();
            if (sel) sel.value = String(pagina);
            setarStatusPos('Página ' + pagina + ' de ' + paginas + ' - PDF renderizado (' + Math.round(bytes.length / 1024) + ' KB)', 'ok');
          };
          await posCtx.renderPagina(1);
          return;
        }
      }

      // Fallback: visualizador nativo do navegador, com carimbo sobreposto.
      var pw = 595, ph = 842;
      var larguraAlvo2 = Math.max(320, Math.min(((palcoPos.clientWidth || container.clientWidth || 760) - 24), 920));
      var sc = larguraAlvo2 / pw;
      var w = Math.floor(pw * sc), h = Math.floor(ph * sc);
      palcoPos.innerHTML = '';
      var wrap = document.createElement('div');
      wrap.className = 'fap-pos-canvas';
      wrap.style.cssText = 'position:relative;display:inline-block;width:' + w + 'px;height:' + h + 'px;max-width:100%;background:#fff;overflow:hidden;';
      if (displayUrl) {
        var iframe = document.createElement('iframe');
        iframe.src = displayUrl + '#page=1&toolbar=0&navpanes=0&scrollbar=0&view=FitH';
        iframe.title = 'Prévia do documento';
        iframe.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;background:#fff;';
        wrap.appendChild(iframe);
      } else {
        var vazio = document.createElement('div');
        vazio.style.cssText = 'padding:24px;color:#64748b;font-size:13px';
        vazio.textContent = 'Não foi possível carregar o PDF para prévia neste navegador.';
        wrap.appendChild(vazio);
      }
      var overlay = document.createElement('div');
      overlay.style.cssText = 'position:absolute;inset:0;z-index:2;background:transparent;';
      wrap.appendChild(overlay);
      palcoPos.appendChild(wrap);
      var caixaFb = criarCaixaPos();
      caixaFb.style.zIndex = '3';
      wrap.appendChild(caixaFb);
      setarStatusPos('Prévia nativa do PDF. Se não aparecer, use "Abrir PDF em nova aba". Posicione o carimbo e confirme.', 'err');
      posCtx = {
        canvas: wrap, caixa: caixaFb, screenScale: sc, pdfWidth: pw, pdfHeight: ph,
        orientacao: 'horizontal', blobUrl: display.blobUrl ? displayUrl : '',
        pdf: null, paginas: 1, pagina: 1, displayUrl: displayUrl
      };
      posCtx.renderPagina = async function (n) {
        if (!posCtx || !iframe) return;
        posCtx.pagina = Math.min(Math.max(1, parseInt(n, 10) || 1), 1);
        iframe.src = displayUrl + '#page=' + posCtx.pagina + '&toolbar=0&navpanes=0&scrollbar=0&view=FitH';
      };
      definirTamanhoPos(198.4 * sc);
      centralizarPos();
      ligarArrastarPos();
    }
    function posicaoEscolhida() {
      var s = posCtx.screenScale;
      var largura = posCtx.caixa.offsetWidth / s;
      var altura = posCtx.caixa.offsetHeight / s;
      var x = posCtx.caixa.offsetLeft / s;
      var yTopo = posCtx.caixa.offsetTop / s;
      return {
        x: Math.round(Math.max(0, x) * 10) / 10,
        y: Math.round(Math.max(0, posCtx.pdfHeight - yTopo - altura) * 10) / 10,
        largura: Math.round(largura * 10) / 10,
        altura: Math.round(altura * 10) / 10,
        pagina: posCtx.pagina || 1,
        orientacao: posCtx.orientacao || 'horizontal'
      };
    }
    function abrirPosicionamento(fonte) {
      return new Promise(function (resolve) {
        setPosMsg('');
        setarStatusPos('Abrindo documento...');
        bgPos.classList.add('aberto');
        var resolvido = false;
        function fechar(valor) {
          if (resolvido) return;
          resolvido = true;
          bgPos.classList.remove('aberto');
          removerListenersPos();
          if (posCtx && posCtx.pdf && posCtx.pdf.destroy) {
            try { posCtx.pdf.destroy(); } catch (e) {}
          }
          if (posCtx && posCtx.blobUrl) {
            try { URL.revokeObjectURL(posCtx.blobUrl); } catch (e) {}
          }
          var abrir = container.querySelector('#fap-pos-abrir');
          if (abrir) { abrir.style.display = 'none'; abrir.href = '#'; }
          var sel = container.querySelector('#fap-pos-pagina');
          if (sel) sel.onchange = null;
          posCtx = null;
          resolve(valor);
        }
        container.querySelector('#fap-pos-cancelar').onclick = function () { fechar(null); };
        container.querySelector('#fap-pos-confirmar').onclick = function () {
          if (!posCtx) { fechar(null); return; }
          fechar(posicaoEscolhida());
        };
        container.querySelector('#fap-pos-menos').onclick = function () { if (posCtx) definirTamanhoPos(posCtx.caixa.offsetWidth * 0.85); };
        container.querySelector('#fap-pos-mais').onclick = function () { if (posCtx) definirTamanhoPos(posCtx.caixa.offsetWidth * 1.15); };
        container.querySelector('#fap-pos-centro').onclick = centralizarPos;
        container.querySelector('#fap-pos-padrao').onclick = function () { if (posCtx) { definirOrientacao('horizontal'); definirTamanhoPos(198.4 * posCtx.screenScale); centralizarPos(); } };
        var btnOri = container.querySelector('#fap-pos-orientacao');
        if (btnOri) btnOri.onclick = function () { alternarOrientacao(); };
        var selPag = container.querySelector('#fap-pos-pagina');
        if (selPag) selPag.onchange = function () {
          if (posCtx && posCtx.renderPagina) {
            posCtx.renderPagina(this.value).catch(function (e) {
              setarStatusPos('Falha ao abrir a página: ' + (e && e.message ? e.message : e), 'err');
            });
          }
        };
        bgPos.onclick = function (e) { if (e.target === bgPos) fechar(null); };
        prepararPreviewPos(fonte).catch(function (e) {
          setarStatusPos('Falha ao preparar a prévia: ' + (e && e.message ? e.message : e), 'err');
        });
      });
    }
    async function enviarCodigoPin() {
      var btn = container.querySelector('#fap-alterar-pin-enviar-codigo');
      btn.disabled = true; btn.textContent = 'Enviando...';
      setAlterarPinMsg('<div class="fap-msg info">Enviando código para o e-mail cadastrado...</div>');
      try {
        await api('/api/assinatura/cadastro/otp/enviar', {
          method: 'POST',
          body: JSON.stringify({
            cpf: estado.cpf,
            finalidade: 'ALTERAR_PIN',
            origem: 'PORTAL_' + (estado.perfil || 'USUARIO')
          })
        });
        setAlterarPinMsg('<div class="fap-msg ok">Código enviado. Confira o e-mail do seu cadastro (e o spam/lixo eletrônico). Ele expira em alguns minutos.</div>');
      } catch (e) {
        setAlterarPinMsg('<div class="fap-msg err">' + esc(e.message || 'Falha ao enviar o código.') + '</div>');
      } finally {
        btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-envelope"></i> Enviar código por e-mail';
      }
    }

    async function salvarNovoPin() {
      var codigo = String(container.querySelector('#fap-alterar-codigo').value || '').trim();
      var novo = String(container.querySelector('#fap-alterar-novo').value || '').trim();
      var confirmar = String(container.querySelector('#fap-alterar-confirmar').value || '').trim();
      if (!codigo) { setAlterarPinMsg('<div class="fap-msg err">Informe o código recebido por e-mail.</div>'); return; }
      if (!/^\d{6}$/.test(novo)) { setAlterarPinMsg('<div class="fap-msg err">O novo PIN deve ter 6 dígitos.</div>'); return; }
      if (novo !== confirmar) { setAlterarPinMsg('<div class="fap-msg err">A confirmação do novo PIN não confere.</div>'); return; }
      var btn = container.querySelector('#fap-alterar-pin-salvar');
      btn.disabled = true; btn.textContent = 'Alterando...';
      setAlterarPinMsg('<div class="fap-msg info">Validando o código e atualizando o PIN...</div>');
      try {
        var j = await api('/api/assinatura/cadastro/pin/alterar', {
          method: 'POST',
          body: JSON.stringify({
            cpf: estado.cpf,
            pin: novo,
            pinConfirmacao: confirmar,
            codigo: codigo,
            origem: 'PORTAL_' + (estado.perfil || 'USUARIO')
          })
        });
        setAlterarPinMsg('<div class="fap-msg ok"><b>PIN alterado com sucesso.</b> ' + esc((j && j.mensagem) || 'Use o novo PIN para assinar e enviar documentos.') + '</div>');
        container.querySelector('#fap-alterar-codigo').value = '';
        container.querySelector('#fap-alterar-novo').value = '';
        container.querySelector('#fap-alterar-confirmar').value = '';
        setTimeout(function () { fecharAlterarPin(); carregarStatusCadastro(); }, 1800);
      } catch (e) {
        setAlterarPinMsg('<div class="fap-msg err">' + esc(e.message || 'Falha ao alterar o PIN.') + '</div>');
      } finally {
        btn.disabled = false; btn.textContent = 'Alterar PIN';
      }
    }
    function abrirModal(doc) {
      docAtual = doc;
      container.querySelector('#fap-modal-doc').innerHTML = '<b>' + esc(doc.titulo || 'Documento') + '</b><br>Código: ' + esc(doc.codigo_validacao || '-') + ' · Tipo: ' + esc(doc.tipo_documento || '-');
      container.querySelector('#fap-pin').value = '';
      container.querySelector('#fap-confirmo').checked = false;
      setModalMsg('');
      modal.classList.add('aberto');
      setTimeout(function(){ var p = container.querySelector('#fap-pin'); if (p) p.focus(); }, 50);
    }
    function fecharModal() { modal.classList.remove('aberto'); docAtual = null; }
    function atualizarModo() {
      var modo = container.querySelector('#fap-env-modo').value;
      var proprio = modo === 'PROPRIO';
      container.querySelector('#fap-env-intro').textContent = proprio
        ? 'Você assina agora com seu PIN e se responsabiliza pela declaração. O PDF recebe carimbo, QR, hash SHA-256 e fica consultável por código único no site, sem depender da instituição.'
        : 'O PDF será enviado à instituição (Coordenação/Administrativo), que assinará no portal dela. O código único é gerado automaticamente.';
      container.querySelector('#fap-env-declaracao-texto').innerHTML = proprio
        ? 'Declaro que li o documento, que as informações são verdadeiras e <b>assino eletronicamente por mim mesmo</b>, assumindo a responsabilidade jurídica nos termos da Lei 14.063/2020.'
        : 'Declaro que o PDF enviado é verdadeiro e autorizo a instituição a assiná-lo eletronicamente, com validade jurídica nos termos da Lei 14.063/2020.';
      container.querySelector('#fap-btn-enviar-rotulo').textContent = proprio ? 'Assinar agora com PIN' : 'Enviar com PIN';
    }
    function abrirEnviar() {
      container.querySelector('#fap-env-titulo').value = '';
      container.querySelector('#fap-env-descricao').value = '';
      container.querySelector('#fap-env-pdf').value = '';
      container.querySelector('#fap-env-pdf-nome').textContent = 'Selecione o PDF';
      container.querySelector('#fap-env-pin').value = '';
      container.querySelector('#fap-env-confirmo').checked = false;
      setEnviarMsg('');
      atualizarModo();
      modalEnviar.classList.add('aberto');
      setTimeout(function(){ var t = container.querySelector('#fap-env-titulo'); if (t) t.focus(); }, 50);
    }
    function fecharEnviar() { modalEnviar.classList.remove('aberto'); }

    async function carregarStatusCadastro() {
      var alvo = container.querySelector('#fap-status-cadastro');
      try {
        var j = await api('/api/assinatura/cadastro/status?cpf=' + encodeURIComponent(estado.cpf));
        if (j && j.ativo) {
          alvo.innerHTML = '<div class="fap-msg ok" style="margin:0">Cadastro de assinatura: <b>ATIVO</b>. Você já pode assinar e enviar documentos com seu PIN.</div>';
        } else {
          var link = API + '/api/arquivo/assinatura/assinatura-cadastro.html?cpf=' + encodeURIComponent(estado.cpf) + '&nome=' + encodeURIComponent(estado.nome || '') + '&perfil=' + encodeURIComponent(estado.perfil || '') + '&next=' + encodeURIComponent(location.pathname.split('/').pop() || 'index.html');
          alvo.innerHTML = '<div class="fap-msg err" style="margin:0">Cadastro de assinatura: <b>NÃO ATIVO</b>. Cadastre sua assinatura para assinar ou enviar documentos. <a href="' + esc(link) + '" style="font-weight:800;color:#991b1b">Cadastrar agora</a></div>';
        }
      } catch (e) {
        alvo.innerHTML = '<div class="fap-msg info" style="margin:0">Não foi possível confirmar o status do cadastro de assinatura agora.</div>';
      }
    }

    function render() {
      if (!estado.docs.length) {
        lista.innerHTML = '<div class="fap-empty">Nenhum documento encontrado. Use <b>Enviar documento</b> para encaminhar um PDF à instituição.</div>';
        return;
      }
      lista.innerHTML = estado.docs.map(function (doc) {
        var pendente = String(doc.signatario_status || '').toUpperCase() === 'PENDENTE';
        var assinado = String(doc.signatario_status || '').toUpperCase() === 'ASSINADO';
        var enviado = !!doc.enviadoPorMim;
        var auto = String(doc.origem_fluxo || '').toUpperCase() === 'USUARIO_PARA_PROPRIO';
        var statusGeral = String(doc.status || '').toUpperCase();
        var podeAssinar = pendente && !['CANCELADO','EXPIRADO','RECUSADO'].includes(statusGeral);
        var acoes = '';
        if (podeAssinar) {
          acoes += '<button type="button" class="fap-btn fap-btn-primary" data-assinar="' + esc(doc.id) + '"><i class="fa-solid fa-pen-nib"></i> Assinar documento</button>';
        }
        if (doc.codigo_validacao) acoes += linkValidar(doc.codigo_validacao, 'Consultar autenticidade');
        if (assinado || statusGeral === 'ASSINADO' || statusGeral === 'PARCIALMENTE_ASSINADO') {
          acoes += '<a class="fap-btn fap-btn-sec" href="' + esc((API || '') + '/api/assinatura/publico/baixar?codigo=' + encodeURIComponent(doc.codigo_validacao || '')) + '" target="_blank" rel="noopener"><i class="fa-solid fa-file-pdf"></i> Ver PDF</a>';
        }
        // Excluir: pr?prios (responsabilidade pr?pria) mesmo j? assinados; enviados/pendentes n?o assinados tamb?m.
        var podeExcluir = auto || (!assinado && (enviado || podeAssinar));
        if (podeExcluir) {
          acoes += '<button type="button" class="fap-btn fap-btn-sec" data-excluir="' + esc(doc.id) + '" style="border-color:#fecaca;color:#b91c1c;background:#fff5f5"><i class="fa-solid fa-trash"></i> Excluir</button>';
        }
        return '<div class="fap-doc' + (enviado ? ' fap-enviado' : '') + '">'
          + '<div class="fap-doc-top">'
          + '  <div><h4>' + esc(doc.titulo || 'Documento') + '</h4><div class="fap-muted" style="margin-top:4px">' + esc(doc.tipo_documento || 'Documento') + (doc.curso_nome ? ' · ' + esc(doc.curso_nome) : '') + '</div></div>'
          + '  <div style="display:flex;gap:6px;flex-wrap:wrap">' + badge(enviado ? 'ENVIADO' : doc.signatario_status) + badge(doc.status) + '</div>'
          + '</div>'
          + '<div class="fap-meta">'
          + '  <div class="fap-kv"><span>Código único de autenticidade</span><b>' + esc(doc.codigo_validacao || '-') + '</b></div>'
          + '  <div class="fap-kv"><span>' + (enviado ? 'Destinatário' : 'Seu papel') + '</span><b>' + esc(enviado ? 'Instituição' : (auto ? 'TITULAR (autoassinado)' : (doc.papel || '-'))) + '</b></div>'
          + '  <div class="fap-kv"><span>Criado em</span><b>' + esc(fmtData(doc.criado_em)) + '</b></div>'
          + '  <div class="fap-kv"><span>' + (enviado ? 'Assinatura da instituição' : 'Assinado em') + '</span><b>' + esc(fmtData(doc.assinado_em || doc.concluido_em)) + '</b></div>'
          + (doc.turma_nome ? '  <div class="fap-kv"><span>Turma</span><b>' + esc(doc.turma_nome) + '</b></div>' : '')
          + '</div>'
          + (acoes ? '<div class="fap-actions">' + acoes + '</div>' : '')
          + '</div>';
      }).join('');

      lista.querySelectorAll('[data-assinar]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-assinar');
          var doc = estado.docs.find(function (d) { return String(d.id) === String(id); });
          if (doc) abrirModal(doc);
        });
      });
      lista.querySelectorAll('[data-excluir]').forEach(function (btn) {
        btn.addEventListener('click', async function () {
          var id = btn.getAttribute('data-excluir');
          var doc = estado.docs.find(function (d) { return String(d.id) === String(id); });
          if (!doc) return;
          var msgConfirm = 'Excluir este documento da lista?\n\n' + (doc.titulo || 'Documento');
          if (String(doc.origem_fluxo || '').toUpperCase() === 'USUARIO_PARA_PROPRIO' && (String(doc.status || '').toUpperCase() === 'ASSINADO' || String(doc.signatario_status || '').toUpperCase() === 'ASSINADO')) {
            msgConfirm += '\n\nEste documento foi assinado por responsabilidade pr?pria. A exclus?o remove o registro e o arquivo assinado.';
          }
          msgConfirm += '\n\nEsta a??o n?o pode ser desfeita.';
          var ok = confirm(msgConfirm);
          if (!ok) return;
          btn.disabled = true;
          btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Excluindo...';
          try {
            await api('/api/assinatura/portal/documentos/excluir', {
              method: 'POST',
              body: JSON.stringify({ documentoId: id, cpf: estado.cpf, perfil: estado.perfil })
            });
            setMsg('<div class="fap-msg ok">Documento exclu?do.</div>');
            await carregar();
          } catch (e) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-trash"></i> Excluir';
            setMsg('<div class="fap-msg err">' + esc(e.message || 'Falha ao excluir documento.') + '</div>');
          }
        });
      });
    }

    async function carregar() {
      if (!estado.cpf || estado.cpf.length !== 11) {
        lista.innerHTML = '<div class="fap-empty">CPF do usuário não encontrado na sessão. Faça login novamente.</div>';
        return;
      }
      setMsg('<div class="fap-msg info">Carregando documentos...</div>');
      try {
        var q = '?cpf=' + encodeURIComponent(estado.cpf);
        var resultados = await Promise.all([
          api('/api/assinatura/portal/documentos' + q),
          api('/api/assinatura/portal/enviados' + q)
        ]);
        var mapa = {};
        ((resultados[1] && resultados[1].documentos) || []).forEach(function (d) {
          d.enviadoPorMim = true; mapa[d.id] = d;
        });
        ((resultados[0] && resultados[0].documentos) || []).forEach(function (d) {
          if (!mapa[d.id]) mapa[d.id] = d;
        });
        estado.docs = Object.keys(mapa).map(function (k) { return mapa[k]; });
        estado.docs.sort(function (a, b) {
          var pa = String(a.signatario_status || '').toUpperCase() === 'PENDENTE' ? 0 : 1;
          var pb = String(b.signatario_status || '').toUpperCase() === 'PENDENTE' ? 0 : 1;
          if (pa !== pb) return pa - pb;
          return String(b.criado_em || '').localeCompare(String(a.criado_em || ''));
        });
        setMsg('');
        render();
      } catch (e) {
        setMsg('<div class="fap-msg err">Não foi possível carregar os documentos. ' + esc(e.message || e) + '</div>');
        lista.innerHTML = '<div class="fap-empty">Falha ao carregar.</div>';
      }
    }

    function urlPdfDocumento(doc) {
      if (!doc) return '';
      if (doc.codigo_validacao) {
        return (API || '') + '/api/assinatura/publico/baixar?codigo=' + encodeURIComponent(doc.codigo_validacao);
      }
      if (doc.id) {
        return (API || '') + '/api/assinatura/documentos/' + encodeURIComponent(doc.id) + '/arquivo?cpf=' + encodeURIComponent(estado.cpf || '');
      }
      return '';
    }

    async function confirmarAssinatura() {
      if (!docAtual) return;
      var pin = String(container.querySelector('#fap-pin').value || '').trim();
      var ok = container.querySelector('#fap-confirmo').checked;
      if (!pin) { setModalMsg('<div class="fap-msg err">Informe seu PIN de assinatura.</div>'); return; }
      if (!ok) { setModalMsg('<div class="fap-msg err">Confirme a declara??o de concord?ncia para assinar.</div>'); return; }
      var btn = container.querySelector('#fap-btn-confirmar');
      btn.disabled = true; btn.textContent = 'Posicionando...';
      setModalMsg('');
      try {
        var fonte = urlPdfDocumento(docAtual);
        var posicao = await abrirPosicionamento(fonte || null);
        if (!posicao) {
          setModalMsg('<div class="fap-msg info">Posicionamento cancelado. O documento n?o foi assinado.</div>');
          return;
        }
        btn.disabled = true; btn.textContent = 'Assinando...';
        setModalMsg('<div class="fap-msg info">Validando PIN e registrando assinatura...</div>');
        var j = await api('/api/assinatura/documentos/assinar', {
          method: 'POST',
          body: JSON.stringify({
            documentoId: docAtual.id,
            cpf: estado.cpf,
            pin: pin,
            nome: estado.nome,
            origem: 'PORTAL_' + (estado.perfil || 'USUARIO'),
            carimboPosicao: posicao
          })
        });
        var codigo = (j && j.codigoValidacao) || (docAtual && docAtual.codigo_validacao) || '';
        setModalMsg('<div class="fap-msg ok"><b>Documento assinado com sucesso.</b> C?digo ?nico: ' + esc(codigo)
          + '<div class="fap-codigo">' + esc(codigo) + '</div>'
          + '<div class="fap-actions" style="margin-top:10px">' + linkValidar(codigo, 'Consultar autenticidade no site') + '</div></div>');
        setTimeout(function () { fecharModal(); carregar(); carregarStatusCadastro(); }, 1400);
      } catch (e) {
        setModalMsg('<div class="fap-msg err">' + esc(e.message || 'Falha ao assinar.') + '</div>');
      } finally {
        btn.disabled = false; btn.textContent = 'Assinar com PIN';
      }
    }

    async function confirmarEnvio() {
      var titulo = String(container.querySelector('#fap-env-titulo').value || '').trim();
      var file = container.querySelector('#fap-env-pdf').files && container.querySelector('#fap-env-pdf').files[0];
      var pin = String(container.querySelector('#fap-env-pin').value || '').trim();
      var ok = container.querySelector('#fap-env-confirmo').checked;
      var proprio = container.querySelector('#fap-env-modo').value === 'PROPRIO';
      var endpoint = proprio ? '/api/assinatura/portal/autoassinatura' : '/api/assinatura/portal/documentos';
      if (!titulo) { setEnviarMsg('<div class="fap-msg err">Informe o t?tulo do documento.</div>'); return; }
      if (!file || !/\.pdf$/i.test(file.name)) { setEnviarMsg('<div class="fap-msg err">Selecione um arquivo PDF.</div>'); return; }
      if (!pin) { setEnviarMsg('<div class="fap-msg err">Informe seu PIN de assinatura.</div>'); return; }
      if (!ok) { setEnviarMsg('<div class="fap-msg err">' + (proprio ? 'Confirme a autodeclara??o para assinar.' : 'Confirme a declara??o para enviar.') + '</div>'); return; }
      var btn = container.querySelector('#fap-btn-enviar-confirmar');
      btn.disabled = true; btn.textContent = 'Preparando...';
      setEnviarMsg('<div class="fap-msg info">Lendo o documento...</div>');
      try {
        var b64 = await arquivoBase64(file);
        // Sempre posicionar o carimbo antes de enviar/assinar (arrastar, vertical/horizontal, tamanho).
        btn.disabled = true; btn.textContent = 'Posicionando...';
        setEnviarMsg('<div class="fap-msg info">Posicione o carimbo no documento e confirme para continuar.</div>');
        var posicao = await abrirPosicionamento('data:application/pdf;base64,' + b64);
        if (!posicao) {
          setEnviarMsg('<div class="fap-msg info">Posicionamento cancelado. O documento n?o foi enviado/assinado.</div>');
          btn.disabled = false; btn.textContent = proprio ? 'Assinar agora com PIN' : 'Enviar com PIN';
          return;
        }
        btn.disabled = true; btn.textContent = proprio ? 'Assinando...' : 'Enviando...';
        setEnviarMsg('<div class="fap-msg info">' + (proprio ? 'Validando PIN, assinando e registrando a autoria...' : 'Validando PIN, posicionando o carimbo e registrando o documento...') + '</div>');
        if (proprio) {
          endpoint += (endpoint.indexOf('?') >= 0 ? '&' : '?') + 'carimboPosicao=' + encodeURIComponent(JSON.stringify(posicao));
        }
        var j = await api(endpoint, {
          method: 'POST',
          body: JSON.stringify({
            cpf: estado.cpf,
            pin: pin,
            perfil: estado.perfil,
            titulo: titulo,
            tipoDocumento: container.querySelector('#fap-env-tipo').value,
            descricao: container.querySelector('#fap-env-descricao').value.trim(),
            titularNome: estado.nome,
            instituicaoNome: 'Instituicao FARN',
            nomeArquivo: file.name,
            pdfBase64: b64,
            origem: 'PORTAL_' + (estado.perfil || 'USUARIO') + (proprio ? '_AUTOASSINATURA' : ''),
            carimboPosicao: posicao
          })
        });
        var codigo = (j && j.codigoValidacao) || '';
        var acoes = linkValidar(codigo, 'Consultar autenticidade no site');
        if (proprio) {
          acoes += '<a class="fap-btn fap-btn-sec" href="' + esc((API || '') + '/api/assinatura/publico/baixar?codigo=' + encodeURIComponent(codigo)) + '" target="_blank" rel="noopener"><i class="fa-solid fa-file-pdf"></i> Ver PDF assinado</a>';
        }
        setEnviarMsg('<div class="fap-msg ok"><b>' + (proprio ? 'Documento autoassinado por voc?. Voc? ? o respons?vel pela assinatura.' : 'Documento enviado ? institui??o.') + '</b> C?digo ?nico: ' + esc(codigo)
          + '<div class="fap-codigo">' + esc(codigo) + '</div>'
          + '<div class="fap-actions" style="margin-top:10px">' + acoes + '</div></div>');
        setTimeout(function () { fecharEnviar(); carregar(); }, 1800);
      } catch (e) {
        setEnviarMsg('<div class="fap-msg err">' + esc(e.message || 'Falha ao assinar/enviar.') + '</div>');
      } finally {
        btn.disabled = false; btn.textContent = proprio ? 'Assinar agora com PIN' : 'Enviar com PIN';
      }
    }

    container.querySelector('#fap-btn-atualizar').addEventListener('click', function () { carregar(); carregarStatusCadastro(); });
    container.querySelector('#fap-btn-enviar').addEventListener('click', abrirEnviar);
    container.querySelector('#fap-env-modo').addEventListener('change', atualizarModo);
    container.querySelector('#fap-btn-cancelar').addEventListener('click', fecharModal);
    container.querySelector('#fap-btn-confirmar').addEventListener('click', confirmarAssinatura);
    container.querySelector('#fap-btn-enviar-cancelar').addEventListener('click', fecharEnviar);
    container.querySelector('#fap-btn-enviar-confirmar').addEventListener('click', confirmarEnvio);
    container.querySelector('#fap-btn-alterar-pin').addEventListener('click', abrirAlterarPin);
    container.querySelector('#fap-alterar-pin-enviar-codigo').addEventListener('click', enviarCodigoPin);
    container.querySelector('#fap-alterar-pin-salvar').addEventListener('click', salvarNovoPin);
    container.querySelector('#fap-alterar-pin-cancelar').addEventListener('click', fecharAlterarPin);
    container.querySelector('#fap-alterar-confirmar').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); salvarNovoPin(); } });
    modal.addEventListener('click', function (e) { if (e.target === modal) fecharModal(); });
    modalEnviar.addEventListener('click', function (e) { if (e.target === modalEnviar) fecharEnviar(); });
    modalAlterarPin.addEventListener('click', function (e) { if (e.target === modalAlterarPin) fecharAlterarPin(); });
    container.querySelector('#fap-pin').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); confirmarAssinatura(); } });
    container.querySelector('#fap-env-pin').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); confirmarEnvio(); } });
    container.querySelector('#fap-env-pdf').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      container.querySelector('#fap-env-pdf-nome').textContent = f ? f.name + ' (' + Math.round(f.size / 1024) + ' KB)' : 'Selecione o PDF';
    });

    carregarStatusCadastro();
    carregar();
    return { recarregar: function(){ carregar(); carregarStatusCadastro(); } };
  }

  global.FARN_ASSINATURA_PORTAL = { montar: montar };
})(window);
