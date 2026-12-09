/* ============================================================
   BANER - Gerenciamento e exibicao de banners dinamicos
   Colecao: bannersPublicos
   ============================================================ */

var BANER_COLECAO = 'bannersPublicos';
var banerLista = [];
var banerEditandoId = null;
var banerItens = [];
var banerCarregado = false;
var banerTimers = {};
var BANER_CURTIDAS_COLECAO = 'bannersCurtidas';
var BANER_CURTIDAS_KEY = 'farn_banner_curtidas_v1';
var banerCurtidas = {};
var banerCurtidasUnsub = null;

function banerEscapar(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
}

function banerRef() {
    return (typeof dbFirestore !== 'undefined' && dbFirestore) ? dbFirestore : null;
}

function banerNovoId() {
    return 'bnr-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
}

function banerNumerico(v, fallback) {
    var n = parseFloat(v);
    return isFinite(n) ? n : fallback;
}

/* ============================================================
   CURTIDAS DO BANNER
   Colecao: bannersCurtidas (1 documento por item de banner)
   Chave do documento: <idDoBanner>__<idDoItem>
   ============================================================ */

function banerLikeKey(bannerId, itemId) {
    return String(bannerId || 'banner') + '__' + String(itemId || 'item');
}

function banerCurtidasLocais() {
    try {
        var raw = localStorage.getItem(BANER_CURTIDAS_KEY);
        var arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
}

function banerSalvarCurtidasLocais(arr) {
    try { localStorage.setItem(BANER_CURTIDAS_KEY, JSON.stringify(arr)); } catch (e) {}
}

function banerCurtiuLocal(key) {
    return banerCurtidasLocais().indexOf(key) >= 0;
}

function banerTotalCurtidas(key) {
    var c = banerCurtidas[key];
    return c ? banerNumerico(c.total, 0) : 0;
}

function banerTotalCurtidasBanner(bannerId) {
    var total = 0;
    Object.keys(banerCurtidas).forEach(function (k) {
        var c = banerCurtidas[k];
        if (c && String(c.bannerId) === String(bannerId)) total += banerNumerico(c.total, 0);
    });
    return total;
}

function banerCarregarCurtidas(db) {
    if (banerCurtidasUnsub || !db) return;
    try {
        banerCurtidasUnsub = db.collection(BANER_CURTIDAS_COLECAO).onSnapshot(function (snap) {
            banerCurtidas = {};
            if (snap && typeof snap.forEach === 'function') {
                snap.forEach(function (d) {
                    var dados = d.data() || {};
                    banerCurtidas[d.id] = {
                        total: banerNumerico(dados.total, 0),
                        bannerId: dados.bannerId || '',
                        itemId: dados.itemId || ''
                    };
                });
            }
            banerAtualizarContadores();
            if (document.getElementById('baner-lista')) banerRenderLista();
        }, function (e) {
            console.error('Erro ao acompanhar curtidas:', e);
        });
    } catch (e) {
        console.error('Erro ao carregar curtidas:', e);
    }
}

function banerInjetarEstiloCurtidas() {
    if (document.getElementById('farn-baner-like-style')) return;
    var st = document.createElement('style');
    st.id = 'farn-baner-like-style';
    st.textContent = [
        '.landing-banner-like{position:absolute;right:14px;bottom:14px;z-index:4;display:inline-flex;align-items:center;gap:7px;border:1px solid rgba(255,255,255,.35);background:rgba(15,23,42,.5);color:#fff;border-radius:999px;padding:7px 13px;font-size:13px;font-weight:700;cursor:pointer;backdrop-filter:blur(6px);transition:background .2s ease,transform .15s ease,color .2s ease;line-height:1;font-family:inherit;}',
        '.landing-banner-like:hover{background:rgba(15,23,42,.72);transform:translateY(-1px);}',
        '.landing-banner-like i{font-size:14px;}',
        '.landing-banner-like.curtido{color:#fecdd3;}',
        '.landing-banner-like.curtido i{color:#fb7185;}',
        '.landing-banner-like:disabled{opacity:.7;cursor:default;transform:none;}',
        '.landing-banner-like-count{min-width:14px;text-align:center;}',
        '@media (max-width:768px){.landing-banner-like{right:10px;bottom:10px;padding:6px 11px;font-size:12px;}}'
    ].join('');
    (document.head || document.documentElement).appendChild(st);
}

function banerAtualizarLike(rot) {
    var btn = rot ? rot.querySelector('.landing-banner-like') : null;
    if (!btn) return;
    var slide = rot.querySelector('.landing-banner-slide.active');
    var key = slide ? (slide.dataset.likeKey || '') : '';
    rot.dataset.likeKey = key;
    var total = key ? banerTotalCurtidas(key) : 0;
    var curtiu = key ? banerCurtiuLocal(key) : false;
    btn.classList.toggle('curtido', curtiu);
    btn.title = curtiu ? 'Remover curtida' : 'Curtir este banner';
    btn.setAttribute('aria-pressed', curtiu ? 'true' : 'false');
    var num = btn.querySelector('.landing-banner-like-count');
    if (num) num.textContent = total;
    var icone = btn.querySelector('i');
    if (icone) icone.className = curtiu ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
}

function banerAtualizarContadores() {
    document.querySelectorAll('.landing-banner-rotator').forEach(function (rot) {
        if (rot.querySelector('.landing-banner-like')) banerAtualizarLike(rot);
    });
}

function banerCriarLike(rot) {
    if (!rot || rot.querySelector('.landing-banner-like')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'landing-banner-like';
    btn.innerHTML = '<i class="fa-regular fa-heart"></i><span class="landing-banner-like-count">0</span>';
    btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        banerCurtir(rot);
    });
    rot.appendChild(btn);
    banerAtualizarLike(rot);
}

async function banerCurtir(rot) {
    var key = rot ? rot.dataset.likeKey : '';
    if (!key) return;
    var db = banerRef();
    if (!db) return;
    var slide = rot.querySelector('.landing-banner-slide.active');
    var bannerId = slide ? (slide.dataset.bannerId || '') : '';
    var itemId = slide ? (slide.dataset.itemId || '') : '';
    var btn = rot.querySelector('.landing-banner-like');
    var locais = banerCurtidasLocais();
    var curtiu = locais.indexOf(key) >= 0;
    var delta = curtiu ? -1 : 1;
    if (btn) btn.disabled = true;
    try {
        var ref = db.collection(BANER_CURTIDAS_COLECAO).doc(key);
        var snap = await ref.get();
        var atual = (snap && snap.exists && snap.data()) ? snap.data() : {};
        var total = Math.max(0, banerNumerico(atual.total, 0) + delta);
        await ref.set({
            bannerId: bannerId || atual.bannerId || '',
            itemId: itemId || atual.itemId || '',
            total: total,
            atualizadoEm: new Date().toISOString()
        }, { merge: true });
        banerCurtidas[key] = {
            total: total,
            bannerId: bannerId || atual.bannerId || '',
            itemId: itemId || atual.itemId || ''
        };
        if (curtiu) locais = locais.filter(function (k) { return k !== key; });
        else locais.push(key);
        banerSalvarCurtidasLocais(locais);
        banerAtualizarLike(rot);
        if (document.getElementById('baner-lista')) banerRenderLista();
    } catch (e) {
        alert('Não foi possível registrar a curtida: ' + (e && e.message ? e.message : 'erro desconhecido'));
    } finally {
        if (btn) btn.disabled = false;
    }
}

function banerItemVazio(tipo) {
    return {
        id: banerNovoId(),
        tipo: tipo || 'imagem',
        titulo: '',
        texto: '',
        subtitulo: '',
        url: '',
        arquivoUrl: '',
        arquivoNome: '',
        link: '',
        corFundo: '#123e78',
        corTexto: '#ffffff',
        duracao: 0
    };
}

function banerAbrirSeletorItem(tipo) {
    var input = document.getElementById('baner-arquivo-input');
    if (!input) {
        input = document.createElement('input');
        input.type = 'file';
        input.id = 'baner-arquivo-input';
        input.style.display = 'none';
        input.addEventListener('change', banerArquivoSelecionado);
        document.body.appendChild(input);
    }
    input.accept = tipo === 'video' ? 'video/*' : 'image/*';
    input.dataset.tipo = tipo;
    input.dataset.itemId = '';
    input.value = '';
    input.click();
}

function banerTrocarArquivo(itemId, tipo) {
    var input = document.getElementById('baner-arquivo-input');
    if (!input) {
        input = document.createElement('input');
        input.type = 'file';
        input.id = 'baner-arquivo-input';
        input.style.display = 'none';
        input.addEventListener('change', banerArquivoSelecionado);
        document.body.appendChild(input);
    }
    input.accept = tipo === 'video' ? 'video/*' : 'image/*';
    input.dataset.tipo = tipo;
    input.dataset.itemId = itemId;
    input.value = '';
    input.click();
}

async function banerArquivoSelecionado(ev) {
    var input = ev.target;
    var file = input.files && input.files[0];
    if (!file) return;
    if (typeof FarnArquivo === 'undefined' || !FarnArquivo.upload) {
        alert('Envio de arquivo indisponível. Use a opção de link.');
        return;
    }
    var tipo = input.dataset.tipo || 'imagem';
    var itemId = input.dataset.itemId || '';
    var anterior = document.getElementById('baner-btn-salvar') ? document.getElementById('baner-btn-salvar').innerHTML : '';
    try {
        if (document.getElementById('baner-btn-salvar')) document.getElementById('baner-btn-salvar').disabled = true;
        var extensao = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
        var caminho = 'banners/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + extensao;
        var url = await FarnArquivo.upload(caminho, file, file.type || (tipo === 'video' ? 'video/mp4' : 'image/jpeg'));
        if (itemId) {
            var item = banerItens.filter(function (x) { return x.id === itemId; })[0];
            if (item) { item.arquivoUrl = url; item.url = ''; item.arquivoNome = file.name; item.tipo = tipo; }
        } else {
            var novo = banerItemVazio(tipo);
            novo.arquivoUrl = url;
            novo.arquivoNome = file.name;
            novo.titulo = file.name.replace(/\.[^.]+$/, '');
            banerItens.push(novo);
        }
        banerRenderItens();
    } catch (e) {
        alert('Não foi possível enviar o arquivo: ' + (e && e.message ? e.message : 'erro desconhecido'));
    } finally {
        var btn = document.getElementById('baner-btn-salvar');
        if (btn) { btn.disabled = false; btn.innerHTML = anterior || '<i class="fa-solid fa-floppy-disk"></i> Salvar banner'; }
    }
}

function banerAddItem(tipo) {
    banerItens.push(banerItemVazio(tipo));
    banerRenderItens();
}

function banerRemoverItem(id) {
    banerItens = banerItens.filter(function (x) { return x.id !== id; });
    banerRenderItens();
}

function banerMoverItem(id, delta) {
    var i = banerItens.findIndex(function (x) { return x.id === id; });
    var j = i + delta;
    if (i < 0 || j < 0 || j >= banerItens.length) return;
    var tmp = banerItens[i];
    banerItens[i] = banerItens[j];
    banerItens[j] = tmp;
    banerRenderItens();
}

function banerAtualizarItem(id, campo, valor) {
    var item = banerItens.filter(function (x) { return x.id === id; })[0];
    if (item) item[campo] = valor;
}

function banerRenderItens() {
    var list = document.getElementById('baner-itens-lista');
    if (!list) return;
    if (!banerItens.length) {
        list.innerHTML = '<div style="font-size:12px;color:#64748b;padding:8px">Nenhum item adicionado. Use os botões acima.</div>';
        return;
    }
    list.innerHTML = banerItens.map(function (item, idx) {
        var i = banerEscapar(item.id);
        var tipo = item.tipo;
        var fields = '';
        if (tipo === 'texto') {
            fields = '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">' +
                '<div><label style="font-size:11px;color:#475569">Título</label><input class="config-input" style="width:100%" value="' + banerEscapar(item.titulo) + '" oninput="banerAtualizarItem(\'' + i + '\',\'titulo\',this.value)"></div>' +
                '<div><label style="font-size:11px;color:#475569">Subtítulo</label><input class="config-input" style="width:100%" value="' + banerEscapar(item.subtitulo) + '" oninput="banerAtualizarItem(\'' + i + '\',\'subtitulo\',this.value)"></div>' +
                '</div>' +
                '<div style="margin-top:8px"><label style="font-size:11px;color:#475569">Texto</label><textarea class="config-input" style="width:100%;min-height:64px" oninput="banerAtualizarItem(\'' + i + '\',\'texto\',this.value)">' + banerEscapar(item.texto) + '</textarea></div>' +
                '<div style="display:grid;grid-template-columns:110px 110px 1fr;gap:8px;margin-top:8px">' +
                '<div><label style="font-size:11px;color:#475569">Cor do fundo</label><input type="color" style="width:100%;height:36px" value="' + banerEscapar(item.corFundo || '#123e78') + '" oninput="banerAtualizarItem(\'' + i + '\',\'corFundo\',this.value)"></div>' +
                '<div><label style="font-size:11px;color:#475569">Cor do texto</label><input type="color" style="width:100%;height:36px" value="' + banerEscapar(item.corTexto || '#ffffff') + '" oninput="banerAtualizarItem(\'' + i + '\',\'corTexto\',this.value)"></div>' +
                '<div><label style="font-size:11px;color:#475569">Link (opcional)</label><input class="config-input" style="width:100%" value="' + banerEscapar(item.link) + '" oninput="banerAtualizarItem(\'' + i + '\',\'link\',this.value)"></div>' +
                '</div>';
        } else {
            fields = '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">' +
                '<div><label style="font-size:11px;color:#475569">Link/URL do ' + (tipo === 'video' ? 'vídeo' : 'imagem') + '</label><input class="config-input" style="width:100%" placeholder="https://..." value="' + banerEscapar(item.url) + '" oninput="banerAtualizarItem(\'' + i + '\',\'url\',this.value);banerAtualizarItem(\'' + i + '\',\'arquivoUrl\',\'\')"></div>' +
                '<div><label style="font-size:11px;color:#475569">Legenda (opcional)</label><input class="config-input" style="width:100%" value="' + banerEscapar(item.titulo) + '" oninput="banerAtualizarItem(\'' + i + '\',\'titulo\',this.value)"></div>' +
                '</div>' +
                '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px">' +
                '<button type="button" class="btn-outline btn-sm" onclick="banerTrocarArquivo(\'' + i + '\',\'' + tipo + '\')"><i class="fa-solid fa-upload"></i> ' + (item.arquivoUrl ? 'Trocar arquivo' : 'Anexar arquivo') + '</button>' +
                (item.arquivoUrl ? '<span style="font-size:11px;color:#059669;max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + banerEscapar(item.arquivoNome || item.arquivoUrl) + '</span>' : '') +
                '<input class="config-input" style="flex:1;min-width:180px" placeholder="Link de destino ao clicar (opcional)" value="' + banerEscapar(item.link) + '" oninput="banerAtualizarItem(\'' + i + '\',\'link\',this.value)">' +
                '</div>';
        }
        var mini = '';
        if (tipo === 'imagem' && (item.url || item.arquivoUrl)) mini = '<img src="' + banerEscapar(item.url || item.arquivoUrl) + '" style="width:44px;height:44px;object-fit:cover;border-radius:8px">';
        else if (tipo === 'video') mini = '<i class="fa-solid fa-video" style="font-size:22px;color:#4f46e5"></i>';
        else mini = '<i class="fa-solid fa-font" style="font-size:22px;color:#0f766e"></i>';
        return '<div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px;background:#fff">' +
            '<div style="display:flex;align-items:center;gap:10px">' + mini +
            '<div style="font-size:12px;font-weight:700;color:#1e293b;flex:1">' + (tipo === 'imagem' ? 'Imagem' : tipo === 'video' ? 'Vídeo' : 'Texto') + ' ' + (idx + 1) + '</div>' +
            '<button type="button" class="btn-outline btn-sm" title="Acima" onclick="banerMoverItem(\'' + i + '\',-1)"><i class="fa-solid fa-arrow-up"></i></button>' +
            '<button type="button" class="btn-outline btn-sm" title="Abaixo" onclick="banerMoverItem(\'' + i + '\',1)"><i class="fa-solid fa-arrow-down"></i></button>' +
            '<button type="button" class="btn-outline btn-sm" style="color:#dc2626" title="Remover" onclick="banerRemoverItem(\'' + i + '\')"><i class="fa-solid fa-trash"></i></button>' +
            '</div>' + fields + '</div>';
    }).join('');
}

function banerPaginaChange() {
    var sel = document.getElementById('baner-pagina');
    var wrap = document.getElementById('baner-pagina-custom-wrap');
    if (wrap) wrap.style.display = (sel && sel.value === 'custom') ? '' : 'none';
}

function banerLimparForm() {
    banerEditandoId = null;
    banerItens = [];
    var ids = ['baner-nome', 'baner-pagina-custom', 'baner-intervalo', 'baner-largura', 'baner-altura', 'baner-edit-id'];
    ids.forEach(function (id) { var el = document.getElementById(id); if (el) el.value = ''; });
    var pag = document.getElementById('baner-pagina'); if (pag) pag.value = 'index';
    var ef = document.getElementById('baner-efeito'); if (ef) ef.value = 'fade';
    var al = document.getElementById('baner-alinhamento'); if (al) al.value = 'center';
    var ativo = document.getElementById('baner-ativo'); if (ativo) ativo.checked = true;
    var auto = document.getElementById('baner-autoplay'); if (auto) auto.checked = true;
    var ind = document.getElementById('baner-indicadores'); if (ind) ind.checked = true;
    var int = document.getElementById('baner-intervalo'); if (int) int.value = '5';
    var lar = document.getElementById('baner-largura'); if (lar) lar.value = '100%';
    var alt = document.getElementById('baner-altura'); if (alt) alt.value = '198px';
    var cancelar = document.getElementById('baner-btn-cancelar'); if (cancelar) cancelar.style.display = 'none';
    var salvar = document.getElementById('baner-btn-salvar'); if (salvar) salvar.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Salvar banner';
    banerPaginaChange();
    banerRenderItens();
}

function banerFormPreencher(b) {
    banerEditandoId = b._id || b.id;
    banerItens = JSON.parse(JSON.stringify(b.itens || []));
    function set(id, v) { var el = document.getElementById(id); if (el) el.value = v == null ? '' : v; }
    set('baner-nome', b.nome);
    set('baner-pagina', b.pagina || 'index');
    set('baner-pagina-custom', b.paginaCustom || '');
    set('baner-efeito', b.efeito || 'fade');
    set('baner-intervalo', b.intervalo || 5);
    set('baner-largura', b.largura || '100%');
    set('baner-altura', b.altura || '198px');
    set('baner-alinhamento', b.alinhamento || 'center');
    set('baner-edit-id', banerEditandoId);
    var ativo = document.getElementById('baner-ativo'); if (ativo) ativo.checked = b.ativo !== false;
    var auto = document.getElementById('baner-autoplay'); if (auto) auto.checked = b.autoplay !== false;
    var ind = document.getElementById('baner-indicadores'); if (ind) ind.checked = b.indicadores !== false;
    var cancelar = document.getElementById('baner-btn-cancelar'); if (cancelar) cancelar.style.display = '';
    var salvar = document.getElementById('baner-btn-salvar'); if (salvar) salvar.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Atualizar banner';
    banerPaginaChange();
    banerRenderItens();
    var section = document.getElementById('admin-baner');
    if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

var banerUnsub = null;
function banerCarregar() {
    var db = banerRef();
    if (!db) { banerRenderLista(); return; }
    banerInjetarEstiloCurtidas();
    banerCarregarCurtidas(db);
    /* Uma unica inscricao: o FarnDB avisa quando a colecao chega do servidor
       e a cada mudanca. Assim o banner aparece/atualiza sem precisar
       recarregar a pagina uma segunda vez. */
    if (banerUnsub) return;
    function aplicar(snap) {
        var docs = [];
        if (snap && typeof snap.forEach === 'function') snap.forEach(function (d) { docs.push(Object.assign({ _id: d.id }, d.data() || {})); });
        banerLista = (docs || []).sort(function (a, b) { return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'); });
        banerRenderLista();
        banerMontarPublicos();
    }
    try {
        banerUnsub = db.collection(BANER_COLECAO).onSnapshot(aplicar, function (e) {
            console.error('Erro ao acompanhar banners:', e);
            banerRenderLista();
        });
    } catch (e) {
        console.error('Erro ao carregar banners:', e);
        banerRenderLista();
    }
}

function banerRenderLista() {
    var list = document.getElementById('baner-lista');
    if (!list) return;
    var count = document.getElementById('baner-count');
    if (count) count.textContent = banerLista.length + ' banner(s)';
    if (!banerLista.length) {
        list.innerHTML = '<div style="font-size:13px;color:#64748b;padding:14px;text-align:center">Nenhum banner criado.</div>';
        return;
    }
    list.innerHTML = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px">' + banerLista.map(function (b) {
        var id = banerEscapar(b._id || b.id);
        var pagina = b.pagina === 'custom' ? (b.paginaCustom || 'personalizado') : (b.pagina || 'index');
        var itens = (b.itens || []).length;
        var status = b.ativo === false ? '<span style="font-size:10px;background:#fee2e2;color:#991b1b;border-radius:99px;padding:2px 7px">Inativo</span>' : '<span style="font-size:10px;background:#dcfce7;color:#166534;border-radius:99px;padding:2px 7px">Ativo</span>';
        var curtidas = banerTotalCurtidasBanner(b._id || b.id);
        return '<div style="border:1px solid #e2e8f0;border-radius:12px;padding:14px;background:#fff;box-shadow:0 4px 12px rgba(15,23,42,.04)">' +
            '<div style="display:flex;align-items:flex-start;gap:8px;margin-bottom:8px">' +
            '<i class="fa-solid fa-images" style="color:#4f46e5;margin-top:2px"></i>' +
            '<div style="flex:1"><div style="font-size:14px;font-weight:800;color:#0f172a">' + banerEscapar(b.nome) + '</div>' +
            '<div style="font-size:11px;color:#64748b;margin-top:3px">Página: ' + banerEscapar(pagina) + ' · ' + itens + ' item(ns) · ' + banerEscapar(b.efeito || 'fade') + '</div>' +
            '<div style="font-size:11px;color:#be123c;margin-top:3px"><i class="fa-solid fa-heart"></i> ' + curtidas + ' curtida(s)</div></div>' + status + '</div>' +
            '<div style="display:flex;gap:8px;margin-top:12px">' +
            '<button type="button" class="btn-primary btn-sm" onclick="banerEditar(\'' + id + '\')"><i class="fa-solid fa-pen"></i> Editar</button>' +
            '<button type="button" class="btn-outline btn-sm" style="color:#dc2626" onclick="banerExcluir(\'' + id + '\')"><i class="fa-solid fa-trash"></i> Excluir</button>' +
            '</div></div>';
    }).join('') + '</div>';
}

function banerEditar(id) {
    var b = banerLista.filter(function (x) { return String(x._id || x.id) === String(id); })[0];
    if (!b) return;
    banerFormPreencher(b);
}

async function banerExcluir(id) {
    var b = banerLista.filter(function (x) { return String(x._id || x.id) === String(id); })[0];
    if (!b) return;
    if (!confirm('Excluir o banner "' + b.nome + '"?')) return;
    var db = banerRef();
    if (!db) return;
    try {
        await db.collection(BANER_COLECAO).doc(id).delete();
        if (banerEditandoId === id) banerLimparForm();
        await banerCarregar();
    } catch (e) {
        alert('Não foi possível excluir: ' + (e && e.message ? e.message : 'erro desconhecido'));
    }
}

async function banerSalvar() {
    var db = banerRef();
    if (!db) { alert('Banco de dados não disponível.'); return; }
    var nome = (document.getElementById('baner-nome').value || '').trim();
    if (!nome) { alert('Informe o nome do banner.'); return; }
    if (!banerItens.length) { alert('Adicione ao menos um item (imagem, vídeo ou texto).'); return; }
    var paginaSel = document.getElementById('baner-pagina');
    var pagina = paginaSel ? paginaSel.value : 'index';
    var paginaCustom = (document.getElementById('baner-pagina-custom').value || '').trim();
    if (pagina === 'custom' && !paginaCustom) { alert('Informe o nome da página personalizada.'); return; }
    var intervalo = banerNumerico(document.getElementById('baner-intervalo').value, 5);
    if (intervalo < 2) intervalo = 2;
    var dados = {
        nome: nome,
        pagina: pagina,
        paginaCustom: paginaCustom,
        efeito: document.getElementById('baner-efeito').value || 'fade',
        intervalo: intervalo,
        largura: (document.getElementById('baner-largura').value || '100%').trim(),
        altura: (document.getElementById('baner-altura').value || '198px').trim(),
        alinhamento: document.getElementById('baner-alinhamento').value || 'center',
        ativo: document.getElementById('baner-ativo').checked,
        autoplay: document.getElementById('baner-autoplay').checked,
        indicadores: document.getElementById('baner-indicadores').checked,
        itens: banerItens.map(function (it) {
            return {
                id: it.id, tipo: it.tipo, titulo: it.titulo || '', texto: it.texto || '', subtitulo: it.subtitulo || '',
                url: it.url || '', arquivoUrl: it.arquivoUrl || '', arquivoNome: it.arquivoNome || '',
                link: it.link || '', corFundo: it.corFundo || '#123e78', corTexto: it.corTexto || '#ffffff'
            };
        }),
        atualizadoEm: new Date().toISOString()
    };
    var btn = document.getElementById('baner-btn-salvar');
    if (btn) btn.disabled = true;
    try {
        if (banerEditandoId) {
            await db.collection(BANER_COLECAO).doc(banerEditandoId).update(dados);
        } else {
            dados.criadoEm = new Date().toISOString();
            await db.collection(BANER_COLECAO).doc(banerNovoId()).set(dados);
        }
        banerLimparForm();
        await banerCarregar();
    } catch (e) {
        alert('Não foi possível salvar: ' + (e && e.message ? e.message : 'erro desconhecido'));
    } finally {
        if (btn) btn.disabled = false;
    }
}

function banerInicializar() {
    if (!document.getElementById('admin-baner')) return;
    banerPaginaChange();
    banerRenderItens();
    banerCarregar();
}

/* ============================================================
   EXIBICAO PUBLICA
   ============================================================ */

function banerChavePagina() {
    var p = (location.pathname || '').split('/').pop().toLowerCase();
    if (!p || p === '' || p === 'index.html') return 'index';
    return p.replace(/\.html$/, '');
}

function banerCriarNo(section, banner) {
    var mount = document.createElement('div');
    mount.className = 'farn-banner-mount'; mount.dataset.banerPublico = '1';
    mount.dataset.bannerId = banner._id || banner.id || '';
    mount.style.width = banner.largura || '100%';
    mount.style.margin = '0 auto';
    var rot = document.createElement('div');
    rot.className = 'landing-banner-rotator';
    rot.style.minHeight = banner.altura || '198px';
    rot.dataset.efeito = banner.efeito || 'fade';
    var alinhamento = banner.alinhamento || 'center';
    var justificar = alinhamento === 'left' ? 'flex-start' : alinhamento === 'right' ? 'flex-end' : 'center';
    var itens = (banner.itens || []).filter(function (it) { return it && (it.url || it.arquivoUrl || it.texto || it.titulo); });
    if (!itens.length) return;
    itens.forEach(function (it, idx) {
        var slide = document.createElement('div');
        slide.className = 'landing-banner-slide' + (idx === 0 ? ' active' : '');
        slide.style.justifyContent = justificar;
        slide.dataset.likeKey = banerLikeKey(it._bannerId, it._itemId || it.id);
        slide.dataset.bannerId = it._bannerId || '';
        slide.dataset.itemId = it._itemId || it.id || '';
        var media = it.url || it.arquivoUrl;
        var inner;
        if (it.tipo === 'video' && media) {
            inner = document.createElement('video');
            inner.src = media; inner.autoplay = true; inner.muted = true; inner.loop = true;
            inner.playsInline = true; inner.setAttribute('playsinline', ''); inner.controls = false;
        } else if (it.tipo === 'imagem' && media) {
            inner = document.createElement('img');
            inner.src = media; inner.alt = it.titulo || 'Banner';
        } else {
            inner = document.createElement('div');
            inner.className = 'landing-banner-texto';
            inner.style.background = 'linear-gradient(135deg,' + (it.corFundo || '#123e78') + ',#2563eb 55%,#0f766e)';
            inner.style.color = it.corTexto || '#ffffff';
            inner.innerHTML = '<div><div style="font-size:clamp(20px,2.8vw,36px);font-weight:800;line-height:1.2">' + banerEscapar(it.titulo || it.texto || '') + '</div>' +
                (it.subtitulo || (it.titulo && it.texto) ? '<small>' + banerEscapar(it.subtitulo || it.texto) + '</small>' : '') + '</div>';
        }
        if (it.link) {
            var a = document.createElement('a');
            a.className = 'landing-banner-link';
            a.href = it.link;
            a.appendChild(inner);
            slide.appendChild(a);
        } else slide.appendChild(inner);
        if (it.titulo && (it.url || it.arquivoUrl)) {
            var cap = document.createElement('div');
            cap.className = 'landing-banner-caption';
            cap.textContent = it.titulo;
            slide.appendChild(cap);
        }
        rot.appendChild(slide);
    });
    if (itens.length > 1) {
        if (banner.indicadores !== false) {
            var dots = document.createElement('div');
            dots.className = 'landing-banner-dots';
            itens.forEach(function (_, i) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = i === 0 ? 'active' : '';
                b.addEventListener('click', function () { banerMostrar(rot, i); });
                dots.appendChild(b);
            });
            rot.appendChild(dots);
            var prev = document.createElement('button');
            prev.type = 'button'; prev.className = 'landing-banner-nav prev'; prev.innerHTML = '&#10094;';
            prev.addEventListener('click', function () { banerAvancar(rot, -1); });
            var next = document.createElement('button');
            next.type = 'button'; next.className = 'landing-banner-nav next'; next.innerHTML = '&#10095;';
            next.addEventListener('click', function () { banerAvancar(rot, 1); });
            rot.appendChild(prev); rot.appendChild(next);
        }
        if (banner.autoplay !== false) {
            var timerKey = rot.dataset.bannerId || (section.id || 'banner');
            banerTimers[timerKey] = setInterval(function () { banerAvancar(rot, 1); }, (banner.intervalo || 5) * 1000);
        }
    }
    banerCriarLike(rot);
    mount.appendChild(rot);
    section.insertBefore(mount, section.firstChild);
}

function banerMostrar(rot, idx) {
    var slides = Array.prototype.slice.call(rot.querySelectorAll('.landing-banner-slide'));
    if (!slides.length) return;
    var atual = 0;
    slides.forEach(function (s, i) { if (s.classList.contains('active')) atual = i; });
    var novo = (idx + slides.length) % slides.length;
    if (novo === atual) return;
    slides[atual].classList.remove('active');
    slides[novo].classList.add('active');
    var dots = Array.prototype.slice.call(rot.querySelectorAll('.landing-banner-dots button'));
    dots.forEach(function (d, i) { d.classList.toggle('active', i === novo); });
    var videos = rot.querySelectorAll('video');
    videos.forEach(function (v) { try { if (!slides[novo].contains(v)) v.pause(); else v.play().catch(function () {}); } catch (e) {} });
    banerAtualizarLike(rot);
}

function banerAvancar(rot, delta) {
    var slides = Array.prototype.slice.call(rot.querySelectorAll('.landing-banner-slide'));
    var atual = slides.findIndex(function (s) { return s.classList.contains('active'); });
    banerMostrar(rot, atual + delta);
}

async function banerMontarPublicos() {
    // evitar duplicacao ao recarregar
    Object.keys(banerTimers).forEach(function (k) { clearInterval(banerTimers[k]); delete banerTimers[k]; });
    document.querySelectorAll('.farn-banner-mount[data-baner-publico="1"]').forEach(function(el){ el.remove(); });
    var rot0 = document.getElementById('landing-banner-rotator'); if (rot0) { rot0.style.display=''; rot0.classList.add('landing-banner-empty'); if(!rot0.querySelector('.landing-banner-fallback')) rot0.innerHTML='<div class="landing-banner-fallback"><span class="landing-eyebrow" style="color:#93c5fd">FARN</span><h3 style="margin:6px 0 0;color:#fff;font-size:clamp(18px,2.4vw,28px)">Formação com disciplina, técnica e compromisso.</h3></div>'; }
    var pagina = banerChavePagina();
    var candidatos = banerLista.filter(function (b) {
        if (b.ativo === false) return false;
        var p = b.pagina || 'index';
        return p === pagina || (p === 'custom' && b.paginaCustom && b.paginaCustom.toLowerCase() === pagina);
    });
    if (!candidatos.length) return;
    var alvo = null;
    var rot = document.getElementById('landing-banner-rotator');
    if (pagina === 'index' && rot) {
        alvo = rot.parentNode;
        var fallback = rot.querySelector('.landing-banner-fallback');
        if (fallback) fallback.remove();
        rot.classList.remove('landing-banner-empty');
        var mount = document.createElement('div');
        mount.className = 'farn-banner-mount'; mount.dataset.banerPublico = '1';
        mount.dataset.bannerId = candidatos.map(function (b) { return b._id || b.id || ''; }).join('-');
        mount.style.width = candidatos[0].largura || '100%';
        mount.style.margin = '0 auto';
        var cfg = candidatos[0];
        var inner = document.createElement('div');
        inner.className = 'landing-banner-rotator';
        inner.style.minHeight = cfg.altura || '198px';
        inner.dataset.efeito = cfg.efeito || 'fade';
        var justificar = (cfg.alinhamento || 'center') === 'left' ? 'flex-start' : (cfg.alinhamento || 'center') === 'right' ? 'flex-end' : 'center';
        /* Junta os itens de todos os banners ativos da pagina em um unico
           rotator, para que mais de um banner cadastrado tambem alterne. */
        var itens = [];
        candidatos.forEach(function (b) {
            (b.itens || []).forEach(function (it) {
                if (it && (it.url || it.arquivoUrl || it.texto || it.titulo)) {
                    var copia = Object.assign({}, it);
                    copia._bannerId = b._id || b.id || '';
                    copia._itemId = it.id || ('item-' + itens.length);
                    itens.push(copia);
                }
            });
        });
        itens.forEach(function (it, idx) {
            var slide = document.createElement('div');
            slide.className = 'landing-banner-slide' + (idx === 0 ? ' active' : '');
            slide.style.justifyContent = justificar;
            slide.dataset.likeKey = banerLikeKey(it._bannerId, it._itemId);
            slide.dataset.bannerId = it._bannerId || '';
            slide.dataset.itemId = it._itemId || '';
            var media = it.url || it.arquivoUrl;
            var el;
            if (it.tipo === 'video' && media) {
                el = document.createElement('video'); el.src = media; el.autoplay = true; el.muted = true; el.loop = true; el.playsInline = true; el.setAttribute('playsinline', '');
            } else if (it.tipo === 'imagem' && media) {
                el = document.createElement('img'); el.src = media; el.alt = it.titulo || 'Banner';
            } else {
                el = document.createElement('div'); el.className = 'landing-banner-texto';
                el.style.background = 'linear-gradient(135deg,' + (it.corFundo || '#123e78') + ',#2563eb 55%,#0f766e)';
                el.style.color = it.corTexto || '#ffffff';
                el.innerHTML = '<div><div style="font-size:clamp(20px,2.8vw,36px);font-weight:800;line-height:1.2">' + banerEscapar(it.titulo || it.texto || '') + '</div>' + (it.subtitulo || (it.titulo && it.texto) ? '<small>' + banerEscapar(it.subtitulo || it.texto) + '</small>' : '') + '</div>';
            }
            if (it.link) { var a = document.createElement('a'); a.className = 'landing-banner-link'; a.href = it.link; a.appendChild(el); slide.appendChild(a); } else slide.appendChild(el);
            if (it.titulo && (it.url || it.arquivoUrl)) { var cap = document.createElement('div'); cap.className = 'landing-banner-caption'; cap.textContent = it.titulo; slide.appendChild(cap); }
            inner.appendChild(slide);
        });
        if (itens.length > 1) {
            if (cfg.indicadores !== false) {
                var dots = document.createElement('div'); dots.className = 'landing-banner-dots';
                itens.forEach(function (_, i) { var b = document.createElement('button'); b.type = 'button'; b.className = i === 0 ? 'active' : ''; b.addEventListener('click', function () { banerMostrar(inner, i); }); dots.appendChild(b); });
                inner.appendChild(dots);
                var prev = document.createElement('button'); prev.type = 'button'; prev.className = 'landing-banner-nav prev'; prev.innerHTML = '&#10094;'; prev.addEventListener('click', function () { banerAvancar(inner, -1); });
                var next = document.createElement('button'); next.type = 'button'; next.className = 'landing-banner-nav next'; next.innerHTML = '&#10095;'; next.addEventListener('click', function () { banerAvancar(inner, 1); });
                inner.appendChild(prev); inner.appendChild(next);
            }
            if (cfg.autoplay !== false) banerTimers['index'] = setInterval(function () { banerAvancar(inner, 1); }, (cfg.intervalo || 5) * 1000);
        }
        banerCriarLike(inner);
        mount.appendChild(inner);
        alvo.insertBefore(mount, rot);
        rot.style.display = 'none';
        return;
    }
    if (pagina === 'noticias') alvo = document.querySelector('.news-hero') || document.querySelector('main') || document.body;
    else if (pagina === 'atelie') alvo = document.querySelector('.hero') || document.querySelector('main') || document.body;
    else if (pagina === 'consultar-regularidade') alvo = document.querySelector('.cr-main') || document.body;
    else alvo = document.querySelector('main') || document.body;
    if (!alvo) return;
    /* Mesmo comportamento do index: um unico rotator com os itens de todos
       os banners ativos da pagina. */
    var cfgPagina = Object.assign({}, candidatos[0]);
    var itensPagina = [];
    candidatos.forEach(function (b) {
        (b.itens || []).forEach(function (it) {
            if (it && (it.url || it.arquivoUrl || it.texto || it.titulo)) {
                var copia = Object.assign({}, it);
                copia._bannerId = b._id || b.id || '';
                copia._itemId = it.id || ('item-' + itensPagina.length);
                itensPagina.push(copia);
            }
        });
    });
    cfgPagina.itens = itensPagina;
    banerCriarNo(alvo, cfgPagina);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
        if (document.getElementById('admin-baner')) banerInicializar();
        else if (banerRef()) banerCarregar();
    });
} else {
    if (document.getElementById('admin-baner')) banerInicializar();
    else if (banerRef()) banerCarregar();
}
