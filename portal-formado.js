/* =====================================================================
   FARN - PORTAL DO FORMADO
   ---------------------------------------------------------------------
   Menu: Inicio, Meus Dados, Certificados e Blog.
   Certificados: apenas modelos/registros ligados a cursos/turmas com
   status CONCLUIDO em que o formado esta cadastrado.
   Blog: todas as noticias ativas publicadas na secao Blog do admin.
   ===================================================================== */
(function (global) {
    'use strict';

    var PF_CSS_IMPRESSAO = ''
        + '@page { size:A4 landscape; margin:0; }'
        + 'html,body { margin:0; padding:0; width:297mm; background:#fff; }'
        + '.pf-print-page { position:relative; display:block; width:297mm; height:209mm; background:#fff; overflow:hidden; font-size:0; line-height:0; page-break-inside:avoid; }'
        + '.pf-print-page:not(:last-child) { page-break-after:always; }'
        + '.pf-print-page .pf-cert-papel { position:relative; width:297mm; height:209mm; display:block; padding:0; margin:0; border:0; background:#fff; }'
        + '.pf-print-page .pf-cert-papel > img:not(.pf-cert-qr) { display:block; width:297mm; height:209mm; max-width:none; max-height:none; object-fit:fill; border:0; border-radius:0; }'
        + '.pf-print-page .pf-cert-papel > img.pf-cert-qr { position:absolute; right:calc(8.7% - 12px); bottom:calc(21.7% - 38px); width:8%; min-width:34px; max-width:64px; height:auto; border:1px solid #1c1917; border-radius:2px; background:#fff; padding:2px; box-sizing:border-box; }'
        + '.pf-print-page .pf-cert-mat { position:absolute; right:calc(1.5% + 20px); top:45%; transform:translate(50%,-50%) rotate(90deg); transform-origin:center; font-size:9px; font-weight:800; letter-spacing:1px; color:#1c1917; white-space:nowrap; }'
        + '.pf-print-page .pf-cert-texto { position:absolute; top:50%; left:50%; transform:translate(-50%, calc(-50% - 38px)); width:calc(72% + 76px); max-height:calc(99% - 5px); overflow:hidden; box-sizing:border-box; text-align:center; white-space:pre-wrap; font-size:18px !important; color:#0f172a; line-height:1.3; padding:10px; }'
        + '.pf-print-page .pf-cert-verso-papel { position:relative; width:297mm; height:209mm; margin:0; overflow:hidden; background:#fff; }'
        + '.pf-print-page .pf-cert-verso-papel > img.pf-cert-verso-img { display:block; width:297mm; height:209mm; max-width:none; max-height:none; object-fit:fill; border:0; border-radius:0; }'
        + '.pf-print-page .pf-cert-verso-papel > img.pf-cert-qr { position:absolute; right:calc(8.7% + 8px); bottom:calc(21.7% - 38px); width:8%; min-width:34px; max-width:64px; height:auto; border:1px solid #1c1917; border-radius:2px; background:#fff; padding:2px; box-sizing:border-box; }';

    var firebaseConfig = {
        apiKey: "AIzaSyCjKeFfSkQp9wPxsEytxr9Vrl9g_HmdfF0",
        authDomain: "farn-app.firebaseapp.com",
        databaseURL: "https://farn-app-default-rtdb.firebaseio.com",
        projectId: "farn-app",
        storageBucket: "farn-app.firebasestorage.app",
        messagingSenderId: "16254677061",
        appId: "1:16254677061:web:3d42c64edfe5cdbffcf32c"
    };
    if (window.firebase && firebase.apps && !firebase.apps.length) firebase.initializeApp(firebaseConfig);
    var dbFirestore = new FarnDB();
    global.dbFirestore = dbFirestore;

    var PF_CHAVE = 'formado_sessao';
    var pfUser = null;
    var pfCursos = [];
    var pfCertificados = [];
    var pfCertCountdowns = [];
    var pfCertCountdownTimer = null;

    function pfEsc(v) {
        return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function pfSoDigitos(v) { return String(v == null ? '' : v).replace(/\D/g, ''); }
    function pfFmtCpf(v) {
        v = pfSoDigitos(v);
        return v.length === 11 ? v.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : v;
    }
    function pfFormatCpf(el) {
        var v = pfSoDigitos(el.value).slice(0, 11);
        if (v.length > 9) v = v.replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/, '$1.$2.$3-$4');
        else if (v.length > 6) v = v.replace(/(\d{3})(\d{3})(\d{1,3})/, '$1.$2.$3');
        else if (v.length > 3) v = v.replace(/(\d{3})(\d{1,3})/, '$1.$2');
        el.value = v;
    }
    function pfNormalizar(v) {
        return String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    }
    function pfDataBr(v) {
        var s = String(v || '').trim();
        if (!s) return '';
        /* Data do input type=date (AAAA-MM-DD): converte sem passar por Date,
           para nao deslocar um dia por causa do fuso horario. */
        if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4);
        if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) return s.slice(0, 10);
        var d = new Date(s);
        if (isNaN(d.getTime())) return s.slice(0, 10);
        return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear();
    }
    function pfParseValidade(v) {
        var s = String(v == null ? '' : v).trim();
        if (!s) return null;
        if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
            var p = s.slice(0, 10).split('-');
            return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 23, 59, 59);
        }
        if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) {
            var pp = s.slice(0, 10).split('/');
            return new Date(Number(pp[2]), Number(pp[1]) - 1, Number(pp[0]), 23, 59, 59);
        }
        var d = new Date(s);
        return isNaN(d.getTime()) ? null : d;
    }
    function pfValidadeTexto(v) {
        var s = String(v == null ? '' : v).trim();
        if (!s) return '';
        var d = pfParseValidade(s);
        return d ? pfDataBr(s) : s;
    }
    function pfAtualizarCountdowns() {
        for (var k = 0; k < pfCertCountdowns.length; k++) {
            var c = pfCertCountdowns[k];
            if (!c.el || !c.el.isConnected) continue;
            var diff = c.target - Date.now();
            if (diff <= 0) { c.el.textContent = 'Validade expirada'; c.el.classList.add('pf-cd-expirado'); continue; }
            var dias = Math.floor(diff / 86400000);
            var horas = Math.floor((diff % 86400000) / 3600000);
            var mins = Math.floor((diff % 3600000) / 60000);
            var segs = Math.floor((diff % 60000) / 1000);
            c.el.textContent = 'Contagem regressiva: ' + (dias > 0 ? dias + 'd ' : '')
                + (horas < 10 ? '0' : '') + horas + ':'
                + (mins < 10 ? '0' : '') + mins + ':'
                + (segs < 10 ? '0' : '') + segs;
        }
    }
    function pfErro(msg) {
        var e = document.getElementById('pf-erro');
        if (e) { e.textContent = msg; e.style.display = 'block'; }
    }
    function pfCampo(rotulo, valor) {
        return '<div class="pf-campo"><span>' + pfEsc(rotulo) + '</span><b>' + (valor ? pfEsc(valor) : '—') + '</b></div>';
    }
    function pfCampoSe(rotulo, valor) {
        var v = String(valor == null ? '' : valor).trim();
        return v ? pfCampo(rotulo, v) : '';
    }
    function pfNome() { return (pfUser && (pfUser.nome || pfUser.nomeCompleto)) || 'Formado'; }
    function pfMatricula() {
        var m = (pfUser && (pfUser.matricula || pfUser.credencial)) || '';
        return m || ('FRM' + pfSoDigitos(pfUser && pfUser.cpf).slice(-5));
    }

    function pfAbrirMenu() {
        document.getElementById('pf-drawer').classList.add('aberto');
        document.getElementById('pf-overlay').classList.add('aberto');
    }
    function pfFecharMenu() {
        document.getElementById('pf-drawer').classList.remove('aberto');
        document.getElementById('pf-overlay').classList.remove('aberto');
    }
    function pfSetView(view) {
        ['inicio', 'dados', 'certificados', 'blog'].forEach(function (v) {
            var box = document.getElementById('pf-view-' + v);
            if (box) box.className = 'pf-view' + (v === view ? ' ativo' : '');
            var btn = document.getElementById('pf-menu-' + v);
            if (btn) btn.className = (v === view ? 'ativo' : '');
        });
        pfFecharMenu();
        if (view === 'dados') pfCarregarDados();
        if (view === 'certificados') pfCarregarCertificados();
        if (view === 'blog') pfIniciarBlog();
    }

    function pfFoto() {
        if (!pfUser) return null;
        var cpf = pfSoDigitos(pfUser.cpf), foto = null;
        try { foto = localStorage.getItem('farn_photo_' + cpf) || localStorage.getItem('foto3x4_' + cpf); } catch (e) {}
        return pfUser.foto3x4 || pfUser.photoDataUrl || pfUser.foto || pfUser.fotoUrl || foto || null;
    }
    function pfAplicarFoto() {
        var foto = pfFoto();
        var nomes = ['pf-foto-topo', 'pf-inicio-foto'];
        nomes.forEach(function (id) {
            var img = document.getElementById(id);
            if (!img) return;
            if (foto) { img.src = foto; img.style.display = ''; img.classList.remove('pf-sem-foto'); }
            else { img.classList.add('pf-sem-foto'); if (id !== 'pf-foto-topo') img.style.display = 'none'; }
        });
        ['pf-foto-topo-ampliar', 'pf-inicio-foto-ampliar'].forEach(function (id) {
            var b = document.getElementById(id);
            if (!b) return;
            b.style.display = foto ? '' : 'none';
            if (pfUser) b.setAttribute('data-cpf', pfSoDigitos(pfUser.cpf));
        });
    }
    /* Mostra no cartao inicial o icone cadastrado no curso do formado logado.
       Caminho relativo para funcionar no site e no tunel. */
    function pfAplicarIconeCurso() {
        var card = document.querySelector('#pf-view-inicio > .pf-card:first-child');
        if (!card) return;
        var id = String((pfUser && (pfUser._cursoId || pfUser.cursoId)) || '');
        if (!id) return;
        var url = '/api/arquivo/cursos/' + encodeURIComponent(id) + '/icone.jpg';
        var img = new Image();
        img.onload = function () {
            card.style.setProperty('background-image',
                'linear-gradient(100deg, rgba(17,24,39,.94) 0%, rgba(75,83,32,.84) 55%, rgba(212,175,55,.55) 100%), url("' + url + '")', 'important');
            card.style.setProperty('background-position', 'center, right center', 'important');
            card.style.setProperty('background-size', 'cover, contain', 'important');
            card.style.setProperty('background-repeat', 'no-repeat', 'important');
        };
        img.src = url;
    }

    function pfAtualizarCursos() {
        var box = document.getElementById('pf-inicio-cursos');
        if (!box) return;
        if (!pfCursos.length) {
            box.innerHTML = '<div class="pf-aviso">Nenhum curso concluído encontrado para o seu CPF.</div>';
            return;
        }
        box.innerHTML = pfCursos.map(function (c) {
            return '<div class="pf-item">'
                + '<h3><i class="fa-solid fa-award" style="color:#1e40af"></i> ' + pfEsc(c._cursoNome || 'Curso')
                + ' <span class="pf-badge">CONCLUÍDO</span></h3>'
                + '<div class="pf-grid">'
                + pfCampo('Turma', c._turma || '—')
                + pfCampo('Status da turma', c._turmaStatus || 'Concluído')
                + pfCampo('Situação', c.situacaoCurso || c.status || 'Formado')
                + pfCampo('Concluído em', pfDataBr(c.formadoEm))
                + '</div></div>';
        }).join('');
    }

    function pfMostrarApp() {
        document.getElementById('pf-tela-login').style.display = 'none';
        document.getElementById('pf-tela-app').style.display = 'block';
        var nome = pfNome();
        var el = document.getElementById('pf-nome-topo'); if (el) el.textContent = nome;
        el = document.getElementById('pf-matricula-topo'); if (el) el.textContent = 'Matrícula: ' + pfMatricula();
        el = document.getElementById('pf-nome-menu'); if (el) el.textContent = nome;
        el = document.getElementById('pf-turma-menu'); if (el) el.textContent = (pfCursos[0] && pfCursos[0]._turma) || '—';
        el = document.getElementById('pf-boas-vindas-nome'); if (el) el.textContent = nome.split(' ')[0];
        pfAtualizarCursos();
        pfAplicarFoto();
        pfAplicarIconeCurso();
        pfSetView('inicio');
    }

    function pfUsVal(chave) {
        var u = pfUser.uniforme || {};
        var s = pfUser.saude || {};
        if (/^uniforme/.test(chave)) {
            var k = chave.replace('uniforme', '');
            k = k.charAt(0).toLowerCase() + k.slice(1);
            return u[k] || pfUser[chave] || '';
        }
        var k2 = chave.replace('saude', '');
        k2 = k2.charAt(0).toLowerCase() + k2.slice(1);
        return s[k2] || pfUser[chave] || '';
    }
    function pfSimNaoSelectHtml(id, valor) {
        var v = String(valor == null ? '' : valor).trim().toLowerCase();
        return '<select id="' + id + '" class="config-input" style="width:100%">'
            + '<option value="">-</option>'
            + '<option value="Sim"' + (v === 'sim' ? ' selected' : '') + '>Sim</option>'
            + '<option value="Nao"' + (v === 'nao' || v === 'não' ? ' selected' : '') + '>Nao</option>'
            + '</select>';
    }
    function pfUsInput(id, rotulo, valor) {
        return '<div class="form-group"><label style="font-size:11px;font-weight:700;color:#475569;display:block;margin-bottom:4px">' + pfEsc(rotulo) + '</label>'
            + '<input id="' + id + '" class="config-input" style="width:100%" value="' + pfEsc(valor == null ? '' : valor) + '"></div>';
    }
    var pfUsLiberado = false;
    function pfUsSenhaConfere(senha) {
        var esperada = String((pfUser && pfUser.senha) || '');
        return esperada !== '' && String(senha) === esperada;
    }
    function pfAbrirEditarUniformeSaude() {
        if (!pfUser) return;
        pfUsLiberado = false;
        var form = document.getElementById('pf-us-form');
        if (!form) return;
        form.innerHTML = '<div style="padding:6px 0">'
            + '<p style="font-size:13px;color:#475569;margin:0 0 10px">Por segurança, confirme a senha do seu acesso para liberar a edição dos dados.</p>'
            + '<div class="form-group"><label style="font-size:11px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Senha</label>'
            + '<input type="password" id="pf-us-senha" class="config-input" style="width:100%" autocomplete="current-password" onkeydown="if(event.key===\'Enter\'){event.preventDefault();pfDesbloquearUsModal();}"></div>'
            + '<div id="pf-us-senha-erro" style="display:none;margin-top:8px;font-size:12px;color:#dc2626;font-weight:700">Senha incorreta. Tente novamente.</div>'
            + '<button type="button" class="pf-btn" style="width:100%;margin-top:10px" onclick="pfDesbloquearUsModal()"><i class="fa-solid fa-lock-open" style="margin-right:6px"></i> Confirmar senha</button>'
            + '</div>';
        var acoes = document.getElementById('pf-us-acoes');
        if (acoes) acoes.style.display = 'none';
        var ov = document.getElementById('pf-us-overlay');
        if (ov) ov.style.display = 'flex';
        var inp = document.getElementById('pf-us-senha');
        if (inp) { try { inp.focus(); } catch (e) {} }
    }
    function pfDesbloquearUsModal() {
        var inp = document.getElementById('pf-us-senha');
        if (!pfUsSenhaConfere(inp ? inp.value : '')) {
            var erro = document.getElementById('pf-us-senha-erro');
            if (erro) erro.style.display = 'block';
            if (inp) { inp.value = ''; try { inp.focus(); } catch (e) {} }
            return;
        }
        pfUsLiberado = true;
        pfUsRenderForm();
        var acoes = document.getElementById('pf-us-acoes');
        if (acoes) acoes.style.display = 'flex';
    }
    function pfUsRenderForm() {
        var form = document.getElementById('pf-us-form');
        if (!form) return;
        form.innerHTML = '<h3 style="font-size:13px;color:#1e293b;margin:0 0 8px"><i class="fa-solid fa-shirt" style="margin-right:6px;color:#7c3aed"></i>Uniforme</h3>'
            + '<div class="pf-grid">'
            + pfUsInput('pf-us-uniformeCamisa', 'Tamanho de camisa', pfUsVal('uniformeCamisa'))
            + pfUsInput('pf-us-uniformeCalca', 'Tamanho de calça OP', pfUsVal('uniformeCalca'))
            + pfUsInput('pf-us-uniformeGondola', 'Tamanho de gôndola OP', pfUsVal('uniformeGondola'))
            + pfUsInput('pf-us-uniformeBota', 'Tamanho de bota', pfUsVal('uniformeBota'))
            + pfUsInput('pf-us-uniformeDiametroCabeca', 'Diâmetro da cabeça', pfUsVal('uniformeDiametroCabeca'))
            + '</div>'
            + '<h3 style="font-size:13px;color:#1e293b;margin:12px 0 8px"><i class="fa-solid fa-heart-pulse" style="margin-right:6px;color:#dc2626"></i>Saúde</h3>'
            + '<div class="pf-grid">'
            + '<div class="form-group"><label style="font-size:11px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Hipertensão</label>' + pfSimNaoSelectHtml('pf-us-saudeHipertensao', pfUsVal('saudeHipertensao')) + '</div>'
            + '<div class="form-group"><label style="font-size:11px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Diabete</label>' + pfSimNaoSelectHtml('pf-us-saudeDiabete', pfUsVal('saudeDiabete')) + '</div>'
            + '<div class="form-group"><label style="font-size:11px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Atípico</label>' + pfSimNaoSelectHtml('pf-us-saudeAtipico', pfUsVal('saudeAtipico')) + '</div>'
            + '<div class="form-group"><label style="font-size:11px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Fuma</label>' + pfSimNaoSelectHtml('pf-us-saudeFuma', pfUsVal('saudeFuma')) + '</div>'
            + '<div class="form-group"><label style="font-size:11px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Bebida alco.</label>' + pfSimNaoSelectHtml('pf-us-saudeBebidaAlco', pfUsVal('saudeBebidaAlco')) + '</div>'
            + '<div class="form-group"><label style="font-size:11px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Entorpecentes</label>' + pfSimNaoSelectHtml('pf-us-saudeEntorpecentes', pfUsVal('saudeEntorpecentes')) + '</div>'
            + pfUsInput('pf-us-saudeAltura', 'Altura (m)', pfUsVal('saudeAltura'))
            + pfUsInput('pf-us-saudePeso', 'Peso (kg)', pfUsVal('saudePeso'))
            + pfUsInput('pf-us-saudeFatorRh', 'Fator RH', pfUsVal('saudeFatorRh'))
            + '</div>';
    }
    function pfFecharUsModal(ev) {
        if (ev && ev.target !== document.getElementById('pf-us-overlay')) return;
        pfUsLiberado = false;
        var form = document.getElementById('pf-us-form');
        if (form) form.innerHTML = '';
        var ov = document.getElementById('pf-us-overlay');
        if (ov) ov.style.display = 'none';
    }
    async function pfSalvarUsModal() {
        if (!pfUser) return;
        if (!pfUsLiberado) { alert('Confirme sua senha para editar os dados.'); return; }
        var cursoId = (pfCursos[0] && (pfCursos[0]._cursoId || pfCursos[0].cursoId)) || pfUser._cursoId || pfUser.cursoId;
        var docId = pfUser._docId;
        if (!cursoId || !docId) { alert('Não foi possível identificar seu cadastro.'); return; }
        var uniforme = {
            camisa: (document.getElementById('pf-us-uniformeCamisa') || {}).value || '',
            calca: (document.getElementById('pf-us-uniformeCalca') || {}).value || '',
            gondola: (document.getElementById('pf-us-uniformeGondola') || {}).value || '',
            bota: (document.getElementById('pf-us-uniformeBota') || {}).value || '',
            diametroCabeca: (document.getElementById('pf-us-uniformeDiametroCabeca') || {}).value || ''
        };
        var saude = {
            hipertensao: (document.getElementById('pf-us-saudeHipertensao') || {}).value || '',
            diabete: (document.getElementById('pf-us-saudeDiabete') || {}).value || '',
            atipico: (document.getElementById('pf-us-saudeAtipico') || {}).value || '',
            fuma: (document.getElementById('pf-us-saudeFuma') || {}).value || '',
            bebidaAlco: (document.getElementById('pf-us-saudeBebidaAlco') || {}).value || '',
            entorpecentes: (document.getElementById('pf-us-saudeEntorpecentes') || {}).value || '',
            altura: (document.getElementById('pf-us-saudeAltura') || {}).value || '',
            peso: (document.getElementById('pf-us-saudePeso') || {}).value || '',
            fatorRh: (document.getElementById('pf-us-saudeFatorRh') || {}).value || ''
        };
        try {
            await dbFirestore.collection('cursosCadastro').doc(cursoId).collection('individuos').doc(docId).update({
                uniforme: uniforme,
                saude: saude,
                uniformeCamisa: uniforme.camisa,
                uniformeCalca: uniforme.calca,
                uniformeGondola: uniforme.gondola,
                uniformeBota: uniforme.bota,
                uniformeDiametroCabeca: uniforme.diametroCabeca,
                saudeHipertensao: saude.hipertensao,
                saudeDiabete: saude.diabete,
                saudeAtipico: saude.atipico,
                saudeFuma: saude.fuma,
                saudeBebidaAlco: saude.bebidaAlco,
                saudeEntorpecentes: saude.entorpecentes,
                saudeAltura: saude.altura,
                saudePeso: saude.peso,
                saudeFatorRh: saude.fatorRh,
                atualizadoEm: new Date().toISOString()
            });
            Object.assign(pfUser, { uniforme: uniforme, saude: saude });
            ['Camisa','Calca','Gondola','Bota','DiametroCabeca'].forEach(function (k) { pfUser['uniforme' + k] = uniforme[k.charAt(0).toLowerCase() + k.slice(1)]; });
            ['Hipertensao','Diabete','Atipico','Fuma','BebidaAlco','Entorpecentes','Altura','Peso','FatorRh'].forEach(function (k) { pfUser['saude' + k] = saude[k.charAt(0).toLowerCase() + k.slice(1)] || ''; });
            try { localStorage.setItem(PF_CHAVE, JSON.stringify(pfUser)); } catch (e) {}
            pfFecharUsModal();
            pfCarregarDados();
            alert('Dados salvos com sucesso.');
        } catch (e) {
            alert('Erro ao salvar: ' + e.message);
        }
    }

    function pfCarregarDados() {
        if (!pfUser) return;
        var box = document.getElementById('pf-dados');
        if (!box) return;
        var curso = pfCursos[0] || {};
        function u(v) { return (pfUser.uniforme && pfUser.uniforme[v]) || pfUser['uniforme' + v.charAt(0).toUpperCase() + v.slice(1)] || pfUser[v] || ''; }
        function s(v) { return (pfUser.saude && pfUser.saude[v]) || pfUser['saude' + v.charAt(0).toUpperCase() + v.slice(1)] || pfUser[v] || ''; }
        box.innerHTML = pfCampo('Nome completo', pfNome())
            + pfCampo('CPF', pfFmtCpf(pfUser.cpf))
            + pfCampo('Matrícula / Credencial', pfMatricula())
            + pfCampo('Curso concluído', curso._cursoNome)
            + pfCampo('Turma', curso._turma)
            + pfCampo('Projeto', curso._projeto)
            + pfCampo('Concluído em', pfDataBr(pfUser.formadoEm || curso.formadoEm))
            + pfCampo('E-mail', pfUser.email)
            + pfCampo('WhatsApp', pfUser.whatsapp)
            + '<div style="grid-column:1/-1;margin-top:12px;padding:10px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc">'
            + '<h3 style="font-size:13px;color:#1e293b;margin:0 0 8px"><i class="fa-solid fa-shirt" style="margin-right:6px;color:#7c3aed"></i>Dados de uniforme</h3>'
            + '<div class="pf-grid">'
            + pfCampo('Camisa', u('camisa') || 'Não informado')
            + pfCampo('Calça OP', u('calca') || 'Não informado')
            + pfCampo('Gôndola OP', u('gondola') || 'Não informado')
            + pfCampo('Bota', u('bota') || 'Não informado')
            + pfCampo('Diâmetro cabeça', u('diametroCabeca') || 'Não informado')
            + '</div>'
            + '<h3 style="font-size:13px;color:#1e293b;margin:12px 0 8px"><i class="fa-solid fa-heart-pulse" style="margin-right:6px;color:#dc2626"></i>Dados de saúde</h3>'
            + '<div class="pf-grid">'
            + pfCampo('Hipertensão', s('hipertensao') || 'Não informado')
            + pfCampo('Diabete', s('diabete') || 'Não informado')
            + pfCampo('Atípico', s('atipico') || 'Não informado')
            + pfCampo('Fuma', s('fuma') || 'Não informado')
            + pfCampo('Bebida alco.', s('bebidaAlco') || 'Não informado')
            + pfCampo('Entorpecentes', s('entorpecentes') || 'Não informado')
            + pfCampo('Altura (m)', s('altura') || 'Não informado')
            + pfCampo('Peso (kg)', s('peso') || 'Não informado')
            + pfCampo('Fator RH', s('fatorRh') || 'Não informado')
            + '</div>'
            + '<button type="button" class="pf-btn" style="margin-top:10px" onclick="pfAbrirEditarUniformeSaude()"><i class="fa-solid fa-pen" style="margin-right:5px"></i> Editar dados de uniforme e saúde</button>'
            + '</div>';
    }

    /* ---------- CERTIFICADOS ---------- */
    function pfCertVisivel(r) {
        if (r.exibirFormado === false) return false;
        var portais = r.portais;
        if (Array.isArray(portais)) return portais.indexOf('formado') !== -1;
        if (portais && typeof portais === 'object') return !!portais.formado;
        return true;
    }

    async function pfCarregarCertificados() {
        var box = document.getElementById('pf-lista-certificados');
        if (!box) return;
        if (!pfUser || !pfCursos.length) {
            box.innerHTML = '<div class="pf-aviso">Entre novamente para ver seus certificados.</div>';
            return;
        }
        box.innerHTML = '<div class="pf-aviso">Carregando certificados...</div>';
        var ids = pfCursos.map(function (c) { return c._cursoId || c.cursoId; }).filter(Boolean);
        var nomes = pfCursos.map(function (c) { return pfNormalizar(c._cursoNome); }).filter(Boolean);
        var out = [];
        try {
            var snap = await dbFirestore.collection('certificados').get();
            snap.forEach(function (d) {
                var r = Object.assign({}, d.data() || {}, { _id: d.id, _origem: 'modelo' });
                if (!pfCertVisivel(r)) return;
                var cid = String(r.cursoId || '');
                var nome = pfNormalizar(r.curso);
                var ligado = (cid && ids.indexOf(cid) !== -1);
                if (!ligado) {
                    ligado = nomes.some(function (n) {
                        return n && nome && (nome === n || nome.indexOf(n) !== -1 || n.indexOf(nome) !== -1);
                    });
                }
                if (ligado) out.push(r);
            });
        } catch (e) { console.warn('Formado: falha ao ler modelos de certificado', e); }

        for (var i = 0; i < ids.length; i++) {
            try {
                var s = await dbFirestore.collection('cursosCadastro').doc(ids[i]).collection('certificados').get();
                s.forEach(function (d) {
                    var r = Object.assign({}, d.data() || {}, { _id: d.id, _origem: 'curso', _cursoId: ids[i] });
                    if (r.ativo === false) return;
                    out.push(r);
                });
            } catch (e) { console.warn('Formado: falha ao ler certificados do curso ' + ids[i], e); }
        }

        var vistos = {};
        out = out.filter(function (r) {
            var k = r._origem + '|' + r._id + '|' + (r._cursoId || '');
            if (vistos[k]) return false;
            vistos[k] = 1;
            return true;
        });
        out.sort(function (a, b) {
            return String(b.atualizadoEm || b.criadoEm || '').localeCompare(String(a.atualizadoEm || a.criadoEm || ''));
        });
        pfCertificados = out;
        pfRenderCertificados();
    }

    function pfRenderCertificados() {
        var box = document.getElementById('pf-lista-certificados');
        if (!box) return;
        if (!pfCertificados.length) {
            box.innerHTML = '<div class="pf-aviso">Nenhum certificado cadastrado para os seus cursos concluídos.</div>';
            return;
        }
        box.innerHTML = pfCertificados.map(function (r, i) {
            var inst = r.instituicao || {};
            var resumo = pfPersonalizar(r.declaracao || '').replace(/\s+/g, ' ').trim();
            var target = pfParseValidade(r.validade);
            var cdId = 'pf-cd-' + i;
            var cdHtml = target
                ? '<div class="pf-countdown" id="' + cdId + '"></div>'
                : '';
            return '<div class="pf-item">'
                + '<h3><i class="fa-solid fa-award" style="color:#1e40af"></i> ' + pfEsc(r.curso || r.nome || 'Certificado')
                + ' <span class="pf-badge">CURSO CONCLUÍDO</span></h3>'
                + '<div class="pf-grid">'
                + pfCampo('Instituição', inst.nomeFantasia || inst.razaoSocial)
                + pfCampoSe('Validade', pfValidadeTexto(r.validade))
                + pfCampo('Atualizado em', pfDataBr(r.atualizadoEm || r.criadoEm))
                + pfCampo('Origem', r._origem === 'curso' ? 'Certificado do curso' : 'Modelo administrativo')
                + '</div>'
                + cdHtml
                + (resumo ? '<p>' + pfEsc(resumo.slice(0, 260)) + (resumo.length > 260 ? '...' : '') + '</p>' : '')
                + '<button type="button" class="pf-btn" onclick="pfAbrirCertificado(' + i + ')"><i class="fa-solid fa-eye" style="margin-right:5px"></i> Visualizar</button>'
                + '</div>';
        }).join('');

        pfCertCountdowns = [];
        pfCertificados.forEach(function (r, i) {
            var t = pfParseValidade(r.validade);
            if (!t) return;
            var el = document.getElementById('pf-cd-' + i);
            if (el) pfCertCountdowns.push({ el: el, target: t.getTime() });
        });
        pfAtualizarCountdowns();
        if (pfCertCountdownTimer) clearInterval(pfCertCountdownTimer);
        if (pfCertCountdowns.length) pfCertCountdownTimer = setInterval(pfAtualizarCountdowns, 1000);
    }

    /* Usa a mesma regra do Cadastro de Curso (formado-acesso.js) para que a
       declaracao exibida no portal seja identica a pre-via do administrador. */
    function pfPersonalizar(txt) {
        var curso = pfCursos[0] || {};
        if (typeof farnDeclaracaoPersonalizar !== 'function') return String(txt || '');
        return farnDeclaracaoPersonalizar(txt, pfUser, {
            curso: {
                _cursoNome: curso._cursoNome,
                _cursoPrevisao: curso._cursoPrevisao,
                _turma: curso._turma,
                _projeto: curso._projeto
            },
            turma: curso._turmaDados || {},
            turmaCert: curso._certTurmaDados || {}
        });
    }

    function pfAjustarFonteDeclaracao(alvo, base) {
        if (!alvo) return;
        var tam = base || 10;
        alvo.style.fontSize = tam + 'px';
        if (!alvo.clientHeight) return;
        for (var k = 0; k < 14 && alvo.scrollHeight > alvo.clientHeight; k++) {
            var ratio = alvo.clientHeight / alvo.scrollHeight;
            tam = Math.max(7, tam * ratio - 0.2);
            alvo.style.fontSize = tam.toFixed(1) + 'px';
        }
    }

    function pfResetarPreviewCertificado() {
        var modal = document.querySelector('.pf-cert-modal');
        if (modal) modal.classList.remove('pf-modo-impressao');
        var btn = document.getElementById('pf-cert-preview-btn');
        if (btn) btn.innerHTML = '<i class="fa-solid fa-print" style="margin-right:6px"></i> Visualizar Impressão';
    }

    function pfAlternarPreviewImpressao() {
        var modal = document.querySelector('.pf-cert-modal');
        if (!modal) return;
        var ativo = !modal.classList.contains('pf-modo-impressao');
        if (ativo) modal.classList.add('pf-modo-impressao');
        else modal.classList.remove('pf-modo-impressao');
        var btn = document.getElementById('pf-cert-preview-btn');
        if (btn) btn.innerHTML = ativo
            ? '<i class="fa-solid fa-rotate-left" style="margin-right:6px"></i> Voltar'
            : '<i class="fa-solid fa-print" style="margin-right:6px"></i> Visualizar Impressão';
        modal.scrollTop = 0;
        var alvo = document.getElementById('pf-cert-texto');
        if (alvo) pfAjustarFonteDeclaracao(alvo, ativo ? 18 : 10);
    }

    function pfPrintLimpar(folha) {
        var clone = folha.cloneNode(true);
        var txt = clone.querySelector('.pf-cert-texto');
        if (txt) { txt.style.fontSize = ''; txt.style.removeProperty('font-size'); }
        return clone.innerHTML;
    }

    function pfImprimirCertificado() {
        var folha = document.getElementById('pf-cert-folha');
        var papelVerso = document.querySelector('.pf-cert-verso-papel');
        if (!folha && !papelVerso) return;

        var html = '<!doctype html><html><head><meta charset="utf-8"><title>Certificado</title>'
            + '<style>' + PF_CSS_IMPRESSAO + '</style></head><body>'
            + (folha ? '<div class="pf-print-page">' + pfPrintLimpar(folha) + '</div>' : '')
            + (papelVerso ? '<div class="pf-print-page">' + papelVerso.outerHTML + '</div>' : '')
            + '</body></html>';

        var frame = document.createElement('iframe');
        frame.setAttribute('aria-hidden', 'true');
        frame.style.position = 'fixed';
        frame.style.right = '0';
        frame.style.bottom = '0';
        frame.style.width = '0';
        frame.style.height = '0';
        frame.style.border = '0';
        document.body.appendChild(frame);

        var impresso = false;
        function imprimir() {
            if (impresso) return;
            impresso = true;
            try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (e) { console.error(e); }
            setTimeout(function () { if (frame.parentNode) frame.parentNode.removeChild(frame); }, 5000);
        }

        frame.onload = function () {
            var doc = frame.contentDocument;
            var imgs = doc ? doc.images : [];
            var total = imgs.length;
            if (!total) { imprimir(); return; }
            var pronto = 0;
            function done() { pronto++; if (pronto >= total) imprimir(); }
            for (var i = 0; i < imgs.length; i++) { imgs[i].onload = done; imgs[i].onerror = done; }
            setTimeout(imprimir, 2500);
        };
        frame.srcdoc = html;
    }

    window.addEventListener('beforeprint', function () {
        var ov = document.getElementById('pf-cert-overlay');
        if (ov && ov.style.display === 'flex') document.body.classList.add('pf-imprimindo');
    });
    window.addEventListener('afterprint', function () { document.body.classList.remove('pf-imprimindo'); });

    function pfAbrirCertificado(i) {
        var r = pfCertificados[i];
        if (!r) return;
        pfResetarPreviewCertificado();
        var titulo = document.getElementById('pf-cert-titulo');
        if (titulo) titulo.textContent = r.curso || r.nome || 'Certificado';
        var papel = r.papel || r.frente || '';
        var mat = pfMatricula();
        var qrUrl = mat && mat !== '---'
            ? 'https://api.qrserver.com/v1/create-qr-code/?data=' + encodeURIComponent(mat) + '&size=160x160&margin=2'
            : '';
        var qrHtml = qrUrl ? '<img src="' + pfEsc(qrUrl) + '" alt="QR Code" class="pf-cert-qr">' : '';
        var moldura = document.getElementById('pf-cert-papel');
        if (moldura) {
            moldura.innerHTML = papel
                ? '<img src="' + pfEsc(papel) + '" alt="Papel do certificado">'
                  + qrHtml
                  + (mat && mat !== '---' ? '<div class="pf-cert-mat">' + pfEsc(mat) + '</div>' : '')
                : '<div class="pf-aviso">Este certificado ainda não possui papel anexado.</div>';
        }
        var verso = document.getElementById('pf-cert-verso');
        if (verso) {
            var papelVerso = r.papelVerso || r.verso || r.papel_verso || '';
            var folha = document.getElementById('pf-cert-folha');
            if (folha) folha.classList.toggle('pf-com-verso', !!papelVerso);
            var versoAspect = '297 / 210';
            var versoClasse = ' pf-verso-paisagem';
            var lblVerso = document.getElementById('pf-cert-verso-label');
            if (lblVerso) {
                lblVerso.style.display = papelVerso ? '' : 'none';
                lblVerso.textContent = papelVerso ? 'Página 2 — Verso (A4 paisagem)' : '';
            }
            verso.innerHTML = papelVerso
                ? '<div class="pf-cert-verso-titulo">VERSO (A4)</div>'
                  + '<div class="pf-cert-verso-papel' + versoClasse + '" style="--pf-aspect:' + versoAspect + '">'
                  + '<img src="' + pfEsc(papelVerso) + '" alt="Papel verso do certificado" class="pf-cert-verso-img">'
                  + qrHtml
                  + '</div>'
                : '';
        }
        var inst = r.instituicao || {};
        var texto = pfPersonalizar(r.declaracao || '');
        var rodape = [inst.nomeFantasia || inst.razaoSocial, inst.cnpj ? ('CNPJ: ' + inst.cnpj) : '']
            .filter(Boolean).join(' | ');
        var alvo = document.getElementById('pf-cert-texto');
        if (alvo) alvo.textContent = (texto || 'Sem declaração cadastrada.') + (rodape ? '\n\n' + rodape : '');
        var ov = document.getElementById('pf-cert-overlay');
        if (ov) { ov.style.display = 'flex'; ov.querySelector('.pf-cert-modal').scrollTop = 0; }
        if (alvo) pfAjustarFonteDeclaracao(alvo, 10);
    }

    function pfFecharCertificado(ev) {
        var ov = document.getElementById('pf-cert-overlay');
        if (!ov) return;
        if (ev && ev.target !== ov) return;
        ov.style.display = 'none';
        document.body.classList.remove('pf-imprimindo');
        pfResetarPreviewCertificado();
    }

    /* ---------- BLOG ---------- */
    function pfIniciarBlog() {
        if (window.FarnNoticias && typeof dbFirestore !== 'undefined') {
            FarnNoticias.render('pf-lista-noticias', 'todos', {
                compact: true,
                emptyText: 'Nenhuma notícia publicada ainda.'
            });
        } else {
            setTimeout(pfIniciarBlog, 400);
        }
    }

    /* ---------- SESSAO ---------- */
    function pfEncerrar(msg) {
        pfUser = null;
        pfCursos = [];
        pfCertificados = [];
        try { localStorage.removeItem(PF_CHAVE); } catch (e) {}
        document.getElementById('pf-tela-app').style.display = 'none';
        document.getElementById('pf-tela-login').style.display = 'flex';
        pfErro(msg);
    }

    async function pfValidarSessao() {
        if (!pfUser || !pfUser.senha || typeof farnFormadoLocalizar !== 'function') return;
        try {
            var ainda = await farnFormadoLocalizar(dbFirestore, pfUser.cpf, pfUser.senha);
            if (!ainda) {
                pfEncerrar('Seu acesso foi encerrado: não há curso/turma CONCLUÍDO vinculado ao seu CPF.');
                return;
            }
            pfUser = ainda;
            pfCursos = await farnFormadoListarCursos(dbFirestore, pfUser.cpf, pfUser.senha, {});
            try { localStorage.setItem(PF_CHAVE, JSON.stringify(ainda)); } catch (e) {}
            pfAtualizarCursos();
            pfAplicarFoto();
            pfAplicarIconeCurso();
        } catch (e) { console.warn('Validação da sessão do formado:', e); }
    }

    async function pfLogin(ev) {
        if (ev) ev.preventDefault();
        var cpf = pfSoDigitos((document.getElementById('pf-cpf') || {}).value);
        var senha = (document.getElementById('pf-senha') || {}).value || '';
        var erro = document.getElementById('pf-erro'); if (erro) erro.style.display = 'none';
        var btn = document.getElementById('pf-btn-login');
        if (cpf.length !== 11 || !senha) { pfErro('Informe CPF e senha.'); return false; }
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Entrando...'; }
        try {
            if (global.farnManutencao && await global.farnManutencao.ativo(dbFirestore, 'formado')) {
                pfErro('Portal do formado em manutenção. Tente novamente mais tarde.');
                return false;
            }
            if (typeof farnFormadoLocalizar !== 'function') throw new Error('Regra de acesso indisponível.');
            var formado = await farnFormadoLocalizar(dbFirestore, cpf, senha);
            if (!formado) {
                pfErro('CPF/senha inválidos ou nenhum curso/turma CONCLUÍDO encontrado para este CPF.');
            } else {
                pfUser = formado;
                pfCursos = await farnFormadoListarCursos(dbFirestore, cpf, senha, {});
                try { localStorage.setItem(PF_CHAVE, JSON.stringify(formado)); } catch (e) {}
                pfMostrarApp();
            }
        } catch (e) {
            console.error('Login do formado:', e);
            pfErro('Falha de conexão. Tente novamente.');
        }
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-right-to-bracket" style="margin-right:6px"></i> Entrar'; }
        return false;
    }

    function pfLogout() {
        pfUser = null;
        pfCursos = [];
        try { localStorage.removeItem(PF_CHAVE); } catch (e) {}
        location.href = 'index.html';
    }

    global.pfAbrirMenu = pfAbrirMenu;
    global.pfFecharMenu = pfFecharMenu;
    global.pfSetView = pfSetView;
    global.pfFormatCpf = pfFormatCpf;
    global.pfLogin = pfLogin;
    global.pfLogout = pfLogout;
    global.pfAbrirCertificado = pfAbrirCertificado;
    global.pfFecharCertificado = pfFecharCertificado;
    global.pfAlternarPreviewImpressao = pfAlternarPreviewImpressao;
    global.pfImprimirCertificado = pfImprimirCertificado;
    global.pfAbrirEditarUniformeSaude = pfAbrirEditarUniformeSaude;
    global.pfFecharUsModal = pfFecharUsModal;
    global.pfDesbloquearUsModal = pfDesbloquearUsModal;
    global.pfSalvarUsModal = pfSalvarUsModal;

    window.addEventListener('DOMContentLoaded', async function () {
        if (global.farnManutencao && await global.farnManutencao.proteger(dbFirestore, 'formado', [PF_CHAVE])) return;
        var salvo = null;
        try { salvo = JSON.parse(localStorage.getItem(PF_CHAVE) || 'null'); } catch (e) {}
        if (!salvo || !salvo.cpf) return;
        pfUser = salvo;
        (async function () {
            try {
                pfCursos = await farnFormadoListarCursos(dbFirestore, pfUser.cpf, pfUser.senha, {});
                if (pfCursos.length) {
                    pfUser = Object.assign({}, pfUser, pfCursos[0]);
                    try { localStorage.setItem(PF_CHAVE, JSON.stringify(pfUser)); } catch (e) {}
                }
            } catch (e) { console.warn('Erro ao carregar cursos do formado:', e); }
            pfMostrarApp();
            pfValidarSessao();
        })();
    });
})(window);
