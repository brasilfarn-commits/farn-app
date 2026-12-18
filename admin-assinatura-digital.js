/* FARN - Admin: Enviar documento para assinatura digital
   Global: adminAssinaturaInicializar()
*/
(function (global) {
  'use strict';
  var API = (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
    ? 'http://localhost:8787' : '';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); }
  function digitos(v) { return String(v == null ? '' : v).replace(/\D/g, ''); }

  function tokenApi() {
    try {
      var c = JSON.parse(localStorage.getItem('farn_api_config') || '{}') || {};
      return String(c.token || '');
    } catch (e) { return ''; }
  }

  function css() {
    if (document.getElementById('farn-admin-assinatura-css')) return;
    var st = document.createElement('style');
    st.id = 'farn-admin-assinatura-css';
    st.textContent = ''
      + '.faad-wrap{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(260px,.8fr);gap:16px}'
      + '@media(max-width:900px){.faad-wrap{grid-template-columns:1fr}}'
      + '.faad-card{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px;box-shadow:0 4px 14px rgba(15,23,42,.04)}'
      + '.faad-card h3{margin:0 0 6px;font-size:16px;color:#0f172a}'
      + '.faad-muted{font-size:12px;color:#64748b;line-height:1.6;margin:0 0 12px}'
      + '.faad-label{display:block;font-size:11px;font-weight:800;color:#475569;margin:10px 0 5px}'
      + '.faad-input,.faad-select{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #cbd5e1;border-radius:9px;font-size:13px;background:#fff}'
      + '.faad-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}'
      + '@media(max-width:640px){.faad-grid{grid-template-columns:1fr}}'
      + '.faad-linha{display:grid;grid-template-columns:1.4fr 1.1fr 1fr 90px 40px;gap:8px;align-items:end;margin-bottom:8px}'
      + '@media(max-width:760px){.faad-linha{grid-template-columns:1fr 1fr}}'
      + '.faad-linha button{height:38px}'
      + '.faad-btn{border:0;border-radius:9px;padding:10px 14px;font-size:12px;font-weight:800;cursor:pointer}'
      + '.faad-btn-primary{background:#1e5aa8;color:#fff}.faad-btn-primary:hover{background:#174a8b}'
      + '.faad-btn-sec{background:#e8eef7;color:#163a63}.faad-btn-sec:hover{background:#dbe7f5}'
      + '.faad-btn-danger{background:#fee2e2;color:#991b1b}'
      + '.faad-btn:disabled{opacity:.6;cursor:not-allowed}'
      + '.faad-msg{margin-top:12px;padding:11px 12px;border-radius:10px;font-size:12px;line-height:1.6}'
      + '.faad-msg.info{background:#eff6ff;color:#1e40af;border:1px solid #bfdbfe}'
      + '.faad-msg.err{background:#fef2f2;color:#991b1b;border:1px solid #fecaca}'
      + '.faad-msg.ok{background:#ecfdf5;color:#166534;border:1px solid #bbf7d0}'
      + '.faad-check{display:flex;gap:8px;align-items:center;font-size:12px;color:#334155;margin-top:6px}'
      + '.faad-file{display:block;padding:12px;border:2px dashed #cbd5e1;border-radius:10px;background:#f8fafc;color:#475569;font-size:12px;cursor:pointer}'
      + '.faad-codigo{font:12px/1.5 Consolas,monospace;background:#0f172a;color:#a7f3d0;padding:10px;border-radius:8px;word-break:break-all;margin-top:8px}'
      + '.faad-rec{border:1px solid #e2e8f0;border-radius:10px;padding:10px;margin-bottom:8px;background:#fbfdff}'
      + '.faad-rec-top{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}'
      + '.faad-rec h4{margin:0;font-size:13px;color:#0f172a}'
      + '.faad-rec small{font-size:11px;color:#64748b}'
      + '.faad-codigo2{font:11px/1.4 Consolas,monospace;color:#a7f3d0;background:#0f172a;padding:6px 8px;border-radius:6px;word-break:break-all;margin-top:6px}'
      + '.faad-mini{padding:6px 10px;font-size:11px;border-radius:7px;border:0;cursor:pointer;font-weight:800;text-decoration:none;display:inline-flex;align-items:center;gap:5px}'
      + '.faad-pin-bg{position:fixed;inset:0;background:rgba(15,23,42,.55);display:none;align-items:center;justify-content:center;z-index:10000;padding:16px}'
      + '.faad-pin-bg.aberto{display:flex}'
      + '.faad-pin-modal{width:min(460px,100%);background:#fff;border-radius:14px;padding:18px;box-shadow:0 20px 50px rgba(0,0,0,.25)}'
      + '.faad-pin-modal h3{margin:0 0 6px;font-size:17px;color:#123d73}';
    document.head.appendChild(st);
  }

  function api(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    var tk = tokenApi();
    if (tk) headers['X-Farn-Token'] = tk;
    return fetch(API + path, Object.assign({ headers: headers }, opts)).then(async function (r) {
      var t = await r.text(); var j = null;
      try { j = JSON.parse(t); } catch (e) { j = { ok:false, erro: t || ('HTTP ' + r.status) }; }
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

  function linhaSignatario(i, s) {
    s = s || {};
    return '<div class="faad-linha" data-linha="' + i + '">'
      + '<div><label class="faad-label">Nome</label><input class="faad-input faad-sig-nome" value="' + esc(s.nome || '') + '" placeholder="Nome completo"></div>'
      + '<div><label class="faad-label">CPF</label><input class="faad-input faad-sig-cpf" value="' + esc(s.cpf || '') + '" placeholder="000.000.000-00"></div>'
      + '<div><label class="faad-label">Papel</label><select class="faad-select faad-sig-papel">'
      + ['TITULAR','ALUNO','FORMADO','DOCENTE','COORDENACAO','DIRETOR_ENSINO','ADMINISTRATIVO','TESTEMUNHA','INSTITUICAO'].map(function (p) {
          return '<option value="' + p + '"' + ((s.papel || 'TITULAR') === p ? ' selected' : '') + '>' + p + '</option>';
        }).join('')
      + '</select></div>'
      + '<div><label class="faad-label">Ordem</label><input class="faad-input faad-sig-ordem" type="number" min="1" value="' + esc(s.ordem || (i + 1)) + '"></div>'
      + '<button type="button" class="faad-btn faad-btn-danger" onclick="this.closest(\'.faad-linha\').remove()" title="Remover"><i class="fa-solid fa-trash"></i></button>'
      + '</div>';
  }

  var inicializado = false;

  function inicializar() {
    css();
    var box = document.getElementById('admin-assinatura-box');
    if (!box || inicializado) return;
    inicializado = true;

    box.innerHTML = '<div class="faad-wrap">'
      + '<div class="faad-card">'
      + '  <h3><i class="fa-solid fa-file-signature" style="color:#1e5aa8;margin-right:8px"></i> Enviar documento para assinatura</h3>'
      + '  <p class="faad-muted">O PDF original é enviado ao servidor, recebe um código de validação e fica disponível para o indivíduo assinar com PIN no portal dele.</p>'
      + '  <label class="faad-label">Título do documento</label>'
      + '  <input id="faad-titulo" class="faad-input" placeholder="Ex.: Certificado de conclusão - Turma BA01">'
      + '  <div class="faad-grid">'
      + '    <div><label class="faad-label">Tipo</label><select id="faad-tipo" class="faad-select">'
      + '      <option value="CERTIFICADO">Certificado</option><option value="DECLARACAO">Declaração</option>'
      + '      <option value="TERMO">Termo</option><option value="CONTRATO">Contrato</option><option value="OUTRO">Outro</option>'
      + '    </select></div>'
      + '    <div><label class="faad-label">Código de validação (opcional)</label><input id="faad-codigo" class="faad-input" placeholder="Deixe em branco para gerar"></div>'
      + '  </div>'
      + '  <label class="faad-label">Descrição (opcional)</label>'
      + '  <input id="faad-descricao" class="faad-input" placeholder="Observação interna ou pública">'
      + '  <div class="faad-grid">'
      + '    <div><label class="faad-label">Curso (opcional)</label><input id="faad-curso" class="faad-input" placeholder="Nome do curso"></div>'
      + '    <div><label class="faad-label">Turma (opcional)</label><input id="faad-turma" class="faad-input" placeholder="Ex.: BA01"></div>'
      + '  </div>'
      + '  <div class="faad-grid">'
      + '    <div><label class="faad-label">Titular / aluno</label><input id="faad-titular-nome" class="faad-input" placeholder="Nome completo"></div>'
      + '    <div><label class="faad-label">CPF do titular</label><input id="faad-titular-cpf" class="faad-input" placeholder="000.000.000-00"></div>'
      + '  </div>'
      + '  <label class="faad-label">Matrícula (opcional)</label>'
      + '  <input id="faad-matricula" class="faad-input" placeholder="Matrícula/credencial">'
      + '  <label class="faad-label">PDF original</label>'
      + '  <label class="faad-file" for="faad-pdf"><i class="fa-solid fa-file-pdf" style="color:#dc2626;margin-right:6px"></i> <span id="faad-pdf-nome">Selecione o PDF</span><input id="faad-pdf" type="file" accept="application/pdf,.pdf" style="display:none"></label>'
      + '  <div id="faad-msg"></div>'
      + '</div>'
      + '<div style="display:grid;gap:16px">'
      + '  <div class="faad-card">'
      + '    <h3>Signatários</h3>'
      + '    <p class="faad-muted">Inclua quem deve assinar. O titular também pode ser signatário.</p>'
      + '    <div id="faad-signatarios"></div>'
      + '    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">'
      + '      <button type="button" class="faad-btn faad-btn-sec" onclick="faadAdicionarSignatario()"><i class="fa-solid fa-plus" style="margin-right:5px"></i> Adicionar</button>'
      + '      <button type="button" class="faad-btn faad-btn-sec" onclick="faadUsarTitular()"><i class="fa-solid fa-user" style="margin-right:5px"></i> Usar titular</button>'
      + '    </div>'
      + '  </div>'
      + '  <div class="faad-card">'
      + '    <h3>Recebidos para assinatura</h3>'
      + '    <p class="faad-muted">Documentos enviados por alunos, formados, docentes ou coordenação para a instituição assinar.</p>'
      + '    <button type="button" class="faad-btn faad-btn-sec" id="faad-rec-atualizar"><i class="fa-solid fa-rotate" style="margin-right:5px"></i> Atualizar</button>'
      + '    <div id="faad-recebidos" style="margin-top:10px"><div class="faad-msg info">Carregando...</div></div>'
      + '  </div>'
      + '  <div class="faad-card">'
      + '    <h3>Enviar</h3>'
      + '    <p class="faad-muted">Confira o PDF e os signatários antes de enviar.</p>'
      + '    <label class="faad-check"><input type="checkbox" id="faad-confirmo"> <span>Confirmo que o PDF e os signatários estão corretos.</span></label>'
      + '    <button type="button" class="faad-btn faad-btn-primary" id="faad-enviar" style="width:100%;margin-top:12px"><i class="fa-solid fa-paper-plane" style="margin-right:6px"></i> ENVIAR PARA ASSINATURA</button>'
      + '    <div id="faad-resultado"></div>'
      + '  </div>'
      + '</div>'
      + '</div>'
      + '<div id="faad-pin-bg" class="faad-pin-bg">'
      + '  <div class="faad-pin-modal">'
      + '    <h3>Assinar documento recebido</h3>'
      + '    <p class="faad-muted" id="faad-pin-doc">Documento</p>'
      + '    <div id="faad-pin-msg"></div>'
      + '    <label class="faad-label" for="faad-pin">PIN de assinatura</label>'
      + '    <input id="faad-pin" class="faad-input" type="password" inputmode="numeric" autocomplete="off" placeholder="Digite o PIN institucional">'
      + '    <div style="display:flex;gap:8px;margin-top:14px">'
      + '      <button type="button" class="faad-btn faad-btn-primary" id="faad-pin-ok">Assinar com PIN</button>'
      + '      <button type="button" class="faad-btn faad-btn-sec" id="faad-pin-cancel">Cancelar</button>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    var lista = box.querySelector('#faad-signatarios');
    var contador = 0;
    global.faadAdicionarSignatario = function (s) { lista.insertAdjacentHTML('beforeend', linhaSignatario(contador++, s)); };
    global.faadUsarTitular = function () {
      var nome = box.querySelector('#faad-titular-nome').value.trim();
      var cpf = box.querySelector('#faad-titular-cpf').value.trim();
      if (!nome || digitos(cpf).length !== 11) { setMsg(' Informe nome e CPF do titular antes de adicionar.', 'err'); return; }
      global.faadAdicionarSignatario({ nome: nome, cpf: cpf, papel: 'TITULAR', ordem: contador + 1 });
      setMsg('Titular adicionado como signatário.', 'ok');
    };
    function setMsg(texto, tipo) {
      box.querySelector('#faad-msg').innerHTML = texto ? '<div class="faad-msg ' + (tipo || 'info') + '">' + esc(texto) + '</div>' : '';
    }
    function setResultado(html) { box.querySelector('#faad-resultado').innerHTML = html || ''; }
    function fmtData(iso) {
      if (!iso) return '-';
      try { var d = new Date(iso); return isNaN(d.getTime()) ? String(iso) : d.toLocaleString('pt-BR', { timeZone: 'America/Recife' }); }
      catch (e) { return String(iso); }
    }
    function cpfInstituicao() {
      var u = (typeof currentUserData !== 'undefined' && currentUserData) ? currentUserData : null;
      var admin = '';
      try { admin = (typeof ADMIN_CPF !== 'undefined') ? ADMIN_CPF : ''; } catch (e) {}
      return digitos((u && u.cpf) || admin);
    }
    function setPinMsg(html) { box.querySelector('#faad-pin-msg').innerHTML = html || ''; }
    var docRecAtual = null;

    async function carregarRecebidos() {
      var el = box.querySelector('#faad-recebidos');
      var cpf = cpfInstituicao();
      if (!cpf) { el.innerHTML = '<div class="faad-msg info">CPF institucional não encontrado na sessão.</div>'; return; }
      try {
        var j = await api('/api/assinatura/portal/documentos?cpf=' + encodeURIComponent(cpf));
        var docs = (j && j.documentos) || [];
        if (!docs.length) { el.innerHTML = '<div class="faad-msg info">Nenhum documento recebido para assinatura.</div>'; return; }
        el.innerHTML = docs.map(function (d) {
          var pendente = String(d.signatario_status || '').toUpperCase() === 'PENDENTE';
          var assinado = String(d.signatario_status || '').toUpperCase() === 'ASSINADO';
          var statusGeral = String(d.status || '').toUpperCase();
          var auto = String(d.origem_fluxo || '').toUpperCase() === 'USUARIO_PARA_PROPRIO';
          var enviado = !!d.enviadoPorMim;
          var codigo = d.codigo_validacao || '';
          var podeExcluir = auto || (!assinado && (enviado || pendente));
          return '<div class="faad-rec">'
            + '<div class="faad-rec-top"><h4>' + esc(d.titulo || 'Documento') + '</h4><small>' + esc(String(d.status || '').replace(/_/g, ' ')) + '</small></div>'
            + '<small>' + esc(d.tipo_documento || '') + (d.pessoa_titular_nome ? ' ? Titular: ' + esc(d.pessoa_titular_nome) : '') + ' ? ' + esc(fmtData(d.criado_em)) + '</small>'
            + '<div class="faad-codigo2">' + esc(codigo || '-') + '</div>'
            + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">'
            + (pendente ? '<button type="button" class="faad-mini faad-btn-primary" data-rec-assinar="' + esc(d.id) + '"><i class="fa-solid fa-pen-nib"></i> Assinar</button>' : '')
            + (codigo ? '<a class="faad-mini faad-btn-sec" style="text-decoration:none" href="' + esc((API||'') + '/transparencia-seguranca.html?codigo=' + encodeURIComponent(codigo)) + '" target="_blank" rel="noopener">Consultar autenticidade</a>' : '')
            + (podeExcluir ? '<button type="button" class="faad-mini faad-btn-danger" data-rec-excluir="' + esc(d.id) + '"><i class="fa-solid fa-trash"></i> Excluir</button>' : '')
            + '</div></div>';
        }).join('');
        el.querySelectorAll('[data-rec-assinar]').forEach(function (b) {
          b.addEventListener('click', function () {
            var id = b.getAttribute('data-rec-assinar');
            var d = docs.find(function (x) { return String(x.id) === String(id); });
            docRecAtual = d || null;
            box.querySelector('#faad-pin-doc').innerHTML = d ? ('<b>' + esc(d.titulo || 'Documento') + '</b><br>Código único: ' + esc(d.codigo_validacao || '-')) : 'Documento';
            box.querySelector('#faad-pin').value = '';
            setPinMsg('');
            box.querySelector('#faad-pin-bg').classList.add('aberto');
            setTimeout(function () { box.querySelector('#faad-pin').focus(); }, 50);
          });
        });
        el.querySelectorAll('[data-rec-excluir]').forEach(function (b) {
          b.addEventListener('click', async function () {
            var id = b.getAttribute('data-rec-excluir');
            var d = docs.find(function (x) { return String(x.id) === String(id); });
            if (!d) return;
            var msgConfirm = 'Excluir este documento da lista?\n\n' + (d.titulo || 'Documento');
            if (String(d.origem_fluxo || '').toUpperCase() === 'USUARIO_PARA_PROPRIO' && (String(d.status || '').toUpperCase() === 'ASSINADO' || String(d.signatario_status || '').toUpperCase() === 'ASSINADO')) {
              msgConfirm += '\n\nEste documento foi assinado por responsabilidade própria. A exclusão remove o registro e o arquivo assinado.';
            }
            msgConfirm += '\n\nEsta ação não pode ser desfeita.';
            if (!confirm(msgConfirm)) return;
            b.disabled = true;
            b.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Excluindo...';
            try {
              await api('/api/assinatura/portal/documentos/excluir', {
                method: 'POST',
                body: JSON.stringify({ documentoId: id, cpf: cpfInstituicao(), perfil: 'ADMIN' })
              });
              await carregarRecebidos();
            } catch (e) {
              alert('Falha ao excluir: ' + (e.message || e));
              b.disabled = false;
              b.innerHTML = '<i class="fa-solid fa-trash"></i> Excluir';
            }
          });
        });
      } catch (e) {
        el.innerHTML = '<div class="faad-msg err">Falha ao carregar: ' + esc(e.message || e) + '</div>';
      }
    }

    async function confirmarPin() {
      if (!docRecAtual) return;
      var pin = String(box.querySelector('#faad-pin').value || '').trim();
      if (!pin) { setPinMsg('<div class="faad-msg err">Informe o PIN de assinatura.</div>'); return; }
      var btn = box.querySelector('#faad-pin-ok');
      btn.disabled = true; btn.textContent = 'Assinando...';
      setPinMsg('<div class="faad-msg info">Validando PIN e assinando...</div>');
      try {
        var j = await api('/api/assinatura/documentos/assinar', {
          method: 'POST',
          body: JSON.stringify({ documentoId: docRecAtual.id, cpf: cpfInstituicao(), pin: pin, nome: (typeof currentUserData !== 'undefined' && currentUserData && (currentUserData.nome || currentUserData.nomeCompleto)) || docRecAtual.pessoa_titular_nome || '', origem: 'ADMIN' })
        });
        var codigo = (j && j.codigoValidacao) || (docRecAtual && docRecAtual.codigo_validacao) || '';
          setPinMsg('<div class="faad-msg ok"><b>Assinado com sucesso.</b> Código único: ' + esc(codigo)
          + '<div class="faad-codigo">' + esc(codigo) + '</div>'
          + '<a class="faad-btn faad-btn-sec" style="text-decoration:none;margin-top:8px" href="' + esc((API||'') + '/transparencia-seguranca.html?codigo=' + encodeURIComponent(codigo)) + '" target="_blank" rel="noopener">Consultar autenticidade no site</a></div>');
        setTimeout(function () { box.querySelector('#faad-pin-bg').classList.remove('aberto'); docRecAtual = null; carregarRecebidos(); }, 1600);
      } catch (e) {
        setPinMsg('<div class="faad-msg err">' + esc(e.message || 'Falha ao assinar.') + '</div>');
      } finally {
        btn.disabled = false; btn.textContent = 'Assinar com PIN';
      }
    }

    box.querySelector('#faad-pdf').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      box.querySelector('#faad-pdf-nome').textContent = f ? f.name + ' (' + Math.round(f.size / 1024) + ' KB)' : 'Selecione o PDF';
    });

    global.faadAdicionarSignatario();

    box.querySelector('#faad-enviar').addEventListener('click', async function () {
      var btn = this;
      var titulo = box.querySelector('#faad-titulo').value.trim();
      var file = box.querySelector('#faad-pdf').files && box.querySelector('#faad-pdf').files[0];
      var confirmo = box.querySelector('#faad-confirmo').checked;
      if (!titulo) { setMsg('Informe o título do documento.', 'err'); return; }
      if (!file || !/\.pdf$/i.test(file.name)) { setMsg('Selecione um arquivo PDF.', 'err'); return; }
      if (!confirmo) { setMsg('Confirme que o PDF e os signatários estão corretos.', 'err'); return; }

      var signatarios = [];
      var erroNome = false;
      lista.querySelectorAll('.faad-linha').forEach(function (linha, i) {
        var nome = linha.querySelector('.faad-sig-nome').value.trim();
        var cpf = digitos(linha.querySelector('.faad-sig-cpf').value);
        var papel = linha.querySelector('.faad-sig-papel').value;
        var ordem = Number(linha.querySelector('.faad-sig-ordem').value || (i + 1));
        if (nome || cpf) {
          if (!nome) { erroNome = true; return; }
          signatarios.push({ nome: nome, cpf: cpf, papel: papel, ordem: ordem });
        }
      });
      if (erroNome) { setMsg('Informe o nome completo de cada signatário.', 'err'); return; }
      if (!signatarios.length) { setMsg('Informe ao menos 1 signatário.', 'err'); return; }

      btn.disabled = true; btn.textContent = 'Enviando...';
      setMsg('Enviando documento e gerando código de validação...', 'info');
      setResultado('');
      try {
        var b64 = await arquivoBase64(file);
        var codigoInformado = box.querySelector('#faad-codigo').value.trim();
        var body = {
          titulo: titulo,
          tipoDocumento: box.querySelector('#faad-tipo').value,
          descricao: box.querySelector('#faad-descricao').value.trim(),
          cursoNome: box.querySelector('#faad-curso').value.trim(),
          turmaNome: box.querySelector('#faad-turma').value.trim(),
          titularNome: box.querySelector('#faad-titular-nome').value.trim(),
          titularCpf: digitos(box.querySelector('#faad-titular-cpf').value),
          matricula: box.querySelector('#faad-matricula').value.trim(),
          nomeArquivo: file.name,
          pdfBase64: b64,
          signatarios: signatarios,
          origemFluxo: 'INSTITUICAO_PARA_USUARIO',
          portalOrigem: 'ADMIN',
          criadoPorNome: (typeof currentUserData !== 'undefined' && currentUserData && (currentUserData.nome || currentUserData.nomeCompleto)) || 'Administrador',
          criadoPorCpf: digitos(((typeof currentUserData !== 'undefined' && currentUserData) || {}).cpf || '')
        };
        if (codigoInformado) body.codigoValidacao = codigoInformado;
        var j = await api('/api/assinatura/documentos', { method: 'POST', body: JSON.stringify(body) });
        var codigo = (j && (j.codigoValidacao || j.codigo_validacao)) || codigoInformado || '';
        setMsg('Documento enviado com sucesso.', 'ok');
        setResultado('<div class="faad-msg ok">Código de validação gerado. O documento já aparece para os signatários no portal.</div>'
          + '<div class="faad-codigo">' + esc(codigo) + '</div>'
          + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">'
          + '  <a class="faad-btn faad-btn-sec" style="text-decoration:none" href="' + esc((API||'') + '/transparencia-seguranca.html?codigo=' + encodeURIComponent(codigo)) + '" target="_blank" rel="noopener">Validar publicamente</a>'
          + '  <a class="faad-btn faad-btn-sec" style="text-decoration:none" href="' + esc(API + '/api/assinatura/publico/baixar?codigo=' + encodeURIComponent(codigo)) + '" target="_blank" rel="noopener">Ver PDF original</a>'
          + '</div>');
      } catch (e) {
        setMsg('Falha ao enviar: ' + (e.message || e), 'err');
      } finally {
        btn.disabled = false; btn.textContent = 'ENVIAR PARA ASSINATURA';
      }
    });

    box.querySelector('#faad-rec-atualizar').addEventListener('click', carregarRecebidos);
    box.querySelector('#faad-pin-ok').addEventListener('click', confirmarPin);
    box.querySelector('#faad-pin-cancel').addEventListener('click', function () {
      box.querySelector('#faad-pin-bg').classList.remove('aberto'); docRecAtual = null;
    });
    box.querySelector('#faad-pin').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); confirmarPin(); }
    });
    box.querySelector('#faad-pin-bg').addEventListener('click', function (e) {
      if (e.target === box.querySelector('#faad-pin-bg')) { this.classList.remove('aberto'); docRecAtual = null; }
    });
    carregarRecebidos();
  }

  global.adminAssinaturaInicializar = inicializar;
  global.FARN_ADMIN_ASSINATURA = { inicializar: inicializar };
})(window);
