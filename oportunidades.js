(function(){
  if (typeof firebase === 'undefined') return;

  var db = new FarnDB('https://location-anthropology-martial-fares.trycloudflare.com');
  var storage = null;
  try { if (firebase.storage) storage = firebase.storage(); } catch(e) {}
  var _pendingFile = null;

  function oppComprimirImagem(file){
    return new Promise(function(resolve, reject){
      try {
        var reader = new FileReader();
        reader.onload = function(e){
          var img = new Image();
          img.onload = function(){
            try {
              var maxLado = 1600;
              var largura = img.width || maxLado;
              var altura = img.height || maxLado;
              var escala = Math.min(1, maxLado / Math.max(largura, altura));
              var w = Math.max(1, Math.round(largura * escala));
              var h = Math.max(1, Math.round(altura * escala));
              var qualidade = 0.8;
              var dataUrl = '';
              for (var i = 0; i < 8; i++){
                var canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                var ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0, w, h);
                dataUrl = canvas.toDataURL('image/jpeg', qualidade);
                if (dataUrl.length <= 900000) break;
                qualidade = Math.max(0.4, qualidade - 0.07);
                w = Math.max(500, Math.round(w * 0.9));
                h = Math.max(400, Math.round(h * 0.9));
              }
              resolve(dataUrl);
            } catch(err){ reject(err); }
          };
          img.onerror = function(){ reject(new Error('Não foi possível ler a imagem.')); };
          img.src = e.target.result;
        };
        reader.onerror = function(){ reject(new Error('Falha ao ler arquivo.')); };
        reader.readAsDataURL(file);
      } catch(err){ reject(err); }
    });
  }

  function oppDataUrlParaBlob(dataUrl){
    try {
      var arr = dataUrl.split(',');
      var mime = arr[0].match(/:(.*?);/)[1];
      var bstr = atob(arr[1]);
      var n = bstr.length;
      var u8arr = new Uint8Array(n);
      for (var i = 0; i < n; i++) u8arr[i] = bstr.charCodeAt(i);
      return new Blob([u8arr], { type: mime });
    } catch(e){
      return fetch(dataUrl).then(function(r){ return r.blob(); });
    }
  }

  window.oportunidadesAdminInicializar = function(){
    carregarLista();
  };

  function carregarLista(){
    var lista = document.getElementById('oportunidade-lista');
    if (!lista) return;
    lista.innerHTML = '<div style="text-align:center;padding:30px;color:#94a3b8"><i class="fa-solid fa-spinner fa-spin" style="font-size:18px"></i><p style="margin-top:8px;font-size:13px">Carregando oportunidades...</p></div>';
    db.collection('oportunidades').orderBy('createdAt','desc').get().then(function(snap){
      if (snap.empty){
        lista.innerHTML = '<div style="text-align:center;padding:30px;color:#94a3b8"><i class="fa-solid fa-briefcase" style="font-size:28px"></i><p style="margin-top:8px;font-size:13px">Nenhuma oportunidade cadastrada.</p></div>';
        return;
      }
      var html = '<div style="display:flex;flex-direction:column;gap:10px">';
      snap.forEach(function(doc){
        var d = doc.data();
        var portais = [];
        if (d.exibirAluno) portais.push('Aluno');
        if (d.exibirFormado) portais.push('Formado');
        if (d.exibirDocente) portais.push('Docente');
        var ativo = d.ativo !== false;
        html += '<div style="display:flex;gap:14px;align-items:center;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;flex-wrap:wrap">' +
          '<div style="width:110px;height:64px;border-radius:10px;background:#f8fafc;overflow:hidden;flex-shrink:0;display:flex;align-items:center;justify-content:center;border:1px solid #e2e8f0">' +
            (d.imagem ? '<img src="'+escAttr(d.imagem)+'" style="width:100%;height:100%;object-fit:cover">' : '<i class="fa-solid fa-image" style="color:#cbd5e1;font-size:18px"></i>') +
          '</div>' +
          '<div style="flex:1;min-width:240px;display:flex;flex-direction:column;gap:4px">' +
            '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">' +
              '<div style="font-weight:700;color:#0f172a;font-size:15px">'+esc(d.nome)+'</div>' +
              '<span style="display:inline-flex;align-items:center;padding:4px 9px;border-radius:999px;font-size:10px;font-weight:800;letter-spacing:.4px;text-transform:uppercase;'+(ativo?'background:#f0fdf4;color:#166534;border:1px solid #bbf7d0':'background:#f8fafc;color:#64748b;border:1px solid #e2e8f0')+'">'+(ativo?'Ativo':'Inativo')+'</span>' +
            '</div>' +
            '<div style="font-size:11px;color:#64748b">Exibir em: '+(portais.length?portais.join(', '):'Nenhum')+'</div>' +
            (d.link ? '<div style="font-size:11px;color:#2563eb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:420px">'+esc(d.link)+'</div>' : '<div style="font-size:11px;color:#94a3b8">Sem link</div>') +
          '</div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">' +
            '<button class="btn-outline btn-sm" onclick="oportunidadeVisualizar(\''+doc.id+'\')"><i class="fa-solid fa-eye"></i> Visualizar</button>' +
            '<button class="btn-outline btn-sm" onclick="oportunidadeEditar(\''+doc.id+'\')"><i class="fa-solid fa-pen"></i> Editar</button>' +
            '<button class="btn-outline btn-sm" onclick="oportunidadeAlternarStatus(\''+doc.id+'\', '+(ativo?'false':'true')+')"><i class="fa-solid '+(ativo?'fa-toggle-off':'fa-toggle-on')+'"></i> '+(ativo?'Inativar':'Ativar')+'</button>' +
            '<button class="btn-outline btn-sm" style="color:#dc2626;border-color:#fecaca" onclick="oportunidadeExcluir(\''+doc.id+'\')"><i class="fa-solid fa-trash"></i> Excluir</button>' +
          '</div>' +
        '</div>';
      });
      html += '</div>';
      lista.innerHTML = html;
    }).catch(function(e){
      console.error(e);
      lista.innerHTML = '<div style="text-align:center;padding:30px;color:#dc2626"><i class="fa-solid fa-triangle-exclamation"></i><p style="margin-top:8px;font-size:13px">Erro ao carregar.</p></div>';
    });
  }

  function escAttr(s){ return esc(s).replace(/"/g,'&quot;'); }

  function esc(s){ return String(s||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }

  function bindImagemPreview(){
    var fileInput = document.getElementById('oportunidade-img-file');
    if (!fileInput) return;
    if (fileInput.dataset.bound) return;
    fileInput.dataset.bound = '1';
    fileInput.onchange = function(){
      var img = document.getElementById('oportunidade-img-preview');
      var ph = document.getElementById('oportunidade-img-placeholder');
      var file = fileInput.files[0];
      if (!file){ return; }
      if (file.size > 5*1024*1024){
        alert('Imagem muito grande. Tamanho máximo: 5MB');
        fileInput.value = '';
        return;
      }
      var reader = new FileReader();
      reader.onload = function(e){
        if (!img || !ph) return;
        img.src = e.target.result;
        img.style.display = 'block';
        ph.style.display = 'none';
        img.dataset.url = '';
      };
      reader.readAsDataURL(file);
    };
  }

  function initFileInput(){
    var fileInput = document.getElementById('oportunidade-img-file');
    if (!fileInput) return;
    if (fileInput.dataset.oppBound) return;
    fileInput.dataset.oppBound = '1';
    fileInput.onchange = function(){
      var img = document.getElementById('oportunidade-img-preview');
      var ph = document.getElementById('oportunidade-img-placeholder');
      var file = fileInput.files && fileInput.files[0];
      if (!file){
        _pendingFile = null;
        return;
      }
      if (file.size > 10*1024*1024){
        alert('Imagem muito grande. Tamanho máximo: 10MB');
        fileInput.value = '';
        _pendingFile = null;
        return;
      }
      _pendingFile = file;
      try {
        var reader = new FileReader();
        reader.onload = function(e){
          if (!img || !ph) return;
          img.src = e.target.result;
          img.style.display = 'block';
          ph.style.display = 'none';
        };
        reader.readAsDataURL(file);
      } catch(err){
        console.error(err);
      }
    };
  }

  window.oportunidadeAbrirForm = function(id){
    document.getElementById('oportunidade-id').value = id||'';
    document.getElementById('oportunidade-form-titulo').textContent = id ? 'Editar anúncio de oportunidade' : 'Criar anúncio de oportunidade';
    document.getElementById('oportunidade-nome').value = '';
    document.getElementById('oportunidade-descricao').value = '';
    document.getElementById('oportunidade-link').value = '';
    document.getElementById('oportunidade-port-aluno').checked = false;
    document.getElementById('oportunidade-port-formado').checked = false;
    document.getElementById('oportunidade-port-docente').checked = false;
    document.getElementById('oportunidade-ativo').checked = true;
    var fileInput = document.getElementById('oportunidade-img-file');
    if (fileInput) fileInput.value = '';
    _pendingFile = null;
    var img = document.getElementById('oportunidade-img-preview');
    var ph = document.getElementById('oportunidade-img-placeholder');
    if (img){ img.src = ''; img.style.display = 'none'; img.dataset.url = ''; }
    if (ph){ ph.style.display = 'inline'; }
    initFileInput();
    document.getElementById('oportunidade-modal').classList.remove('hidden');
    if (id){
      db.collection('oportunidades').doc(id).get().then(function(doc){
        if (!doc.exists) return;
        var d = doc.data();
        document.getElementById('oportunidade-nome').value = d.nome||'';
        document.getElementById('oportunidade-descricao').value = d.descricao||'';
        document.getElementById('oportunidade-link').value = d.link||'';
        document.getElementById('oportunidade-port-aluno').checked = !!d.exibirAluno;
        document.getElementById('oportunidade-port-formado').checked = !!d.exibirFormado;
        document.getElementById('oportunidade-port-docente').checked = !!d.exibirDocente;
        document.getElementById('oportunidade-ativo').checked = d.ativo!==false;
        if (d.imagem){
          img.src = d.imagem; img.style.display = 'block';
          ph.style.display = 'none';
          img.dataset.url = d.imagem;
        }
      });
    }
  };

  window.oportunidadeFecharForm = function(){
    document.getElementById('oportunidade-modal').classList.add('hidden');
  };

  window.oportunidadeRemoverImagem = function(){
    var img = document.getElementById('oportunidade-img-preview');
    var ph = document.getElementById('oportunidade-img-placeholder');
    var file = document.getElementById('oportunidade-img-file');
    if (img){ img.src = ''; img.style.display = 'none'; img.dataset.url = ''; }
    if (ph){ ph.style.display = 'inline'; }
    if (file) file.value = '';
    _pendingFile = null;
  };

  window.oportunidadeEditar = function(id){
    oportunidadeAbrirForm(id);
  };

  window.oportunidadeExcluir = function(id){
    if (!confirm('Excluir esta oportunidade?')) return;
    db.collection('oportunidades').doc(id).delete().then(function(){
      carregarLista();
    }).catch(function(e){ alert('Erro ao excluir'); console.error(e); });
  };

  window.oportunidadeAlternarStatus = function(id, valor){
    db.collection('oportunidades').doc(id).update({
      ativo: valor,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }).then(function(){
      carregarLista();
    }).catch(function(e){
      console.error(e);
      alert('Erro ao alterar status');
    });
  };

  window.oportunidadeVisualizar = function(id){
    db.collection('oportunidades').doc(id).get().then(function(doc){
      if (!doc.exists) return;
      var d = doc.data();
      var modal = document.getElementById('oportunidade-view-modal');
      document.getElementById('oportunidade-view-nome').textContent = d.nome || '';
      document.getElementById('oportunidade-view-desc').textContent = d.descricao || '';
      var imgWrap = document.getElementById('oportunidade-view-img-wrap');
      var img = document.getElementById('oportunidade-view-img');
      if (d.imagem){
        img.src = d.imagem;
        imgWrap.style.display = 'block';
      } else {
        img.src = '';
        imgWrap.style.display = 'none';
      }
      var link = document.getElementById('oportunidade-view-link');
      var linkVazio = document.getElementById('oportunidade-view-link-vazio');
      if (d.link){
        link.href = d.link;
        link.textContent = d.link;
        link.style.display = 'inline';
        linkVazio.style.display = 'none';
      } else {
        link.href = '#';
        link.textContent = '';
        link.style.display = 'none';
        linkVazio.style.display = 'block';
      }
      document.getElementById('oportunidade-view-aluno').style.display = d.exibirAluno ? 'inline-flex' : 'none';
      document.getElementById('oportunidade-view-formado').style.display = d.exibirFormado ? 'inline-flex' : 'none';
      document.getElementById('oportunidade-view-docente').style.display = d.exibirDocente ? 'inline-flex' : 'none';
      var status = document.getElementById('oportunidade-view-status');
      var ativo = d.ativo !== false;
      status.textContent = ativo ? 'ATIVO' : 'INATIVO';
      status.style.background = ativo ? '#f0fdf4' : '#f8fafc';
      status.style.color = ativo ? '#166534' : '#475569';
      status.style.border = ativo ? '1px solid #bbf7d0' : '1px solid #e2e8f0';
      modal.classList.remove('hidden');
    });
  };

  window.oportunidadeFecharVisualizar = function(){
    document.getElementById('oportunidade-view-modal').classList.add('hidden');
  };

  function subirComTimeout(dataUrl, ms){
    return new Promise(function(resolve){
      var feito = false;
      var tarefa = null;
      var timer = setTimeout(function(){
        if (feito) return;
        feito = true;
        try { if (tarefa && tarefa.cancel) tarefa.cancel(); } catch(e){}
        console.warn('Upload Storage estourou o tempo; usando base64.');
        resolve('');
      }, ms);
      function ok(valor){ if (feito) return; feito = true; clearTimeout(timer); resolve(valor); }
      function falha(){ ok(''); }
      try {
        var blob = oppDataUrlParaBlob(dataUrl);
        Promise.resolve(blob).then(function(b){
          var ref = storage.ref().child('oportunidades/' + Date.now() + '_' + Math.random().toString(36).substr(2,8) + '.jpg');
          tarefa = ref.put(b, { contentType: 'image/jpeg' });
          tarefa.then(function(snapshot){
            snapshot.ref.getDownloadURL().then(function(url){ ok(url); }, falha);
          }, falha);
        }).catch(falha);
      } catch(e){ falha(); }
    });
  }

  async function uploadImagem(file){
    if (!file) return '';
    var dataUrl = await oppComprimirImagem(file);
    /* Preferencia: servidor proprio (Ubuntu). */
    if (typeof FarnArquivo !== 'undefined' && FarnArquivo.disponivel()){
      var caminho = 'oportunidades/' + Date.now() + '_' + Math.random().toString(36).substr(2,8) + '.jpg';
      var urlPropria = await FarnArquivo.uploadDataUrl(caminho, dataUrl);
      if (urlPropria) return urlPropria;
    }
    if (!storage && typeof firebase !== 'undefined' && firebase.storage){
      try { storage = firebase.storage(); } catch(e) {}
    }
    if (storage){
      var url = await subirComTimeout(dataUrl, 12000);
      if (url) return url;
    }
    return dataUrl;
  }

  window.oportunidadeSalvar = async function(){
    try {
      var id = document.getElementById('oportunidade-id').value;
      var nome = document.getElementById('oportunidade-nome').value.trim();
      var descricao = document.getElementById('oportunidade-descricao').value.trim();
      var link = document.getElementById('oportunidade-link').value.trim();
      var exibirAluno = document.getElementById('oportunidade-port-aluno').checked;
      var exibirFormado = document.getElementById('oportunidade-port-formado').checked;
      var exibirDocente = document.getElementById('oportunidade-port-docente').checked;
      var ativo = document.getElementById('oportunidade-ativo').checked;
      var fileInput = document.getElementById('oportunidade-img-file');
      var file = _pendingFile || (fileInput && fileInput.files && fileInput.files.length ? fileInput.files[0] : null);
      var img = document.getElementById('oportunidade-img-preview');
      if (!nome){ alert('Informe o nome'); return; }
      if (!descricao){ alert('Informe a descrição'); return; }
      if (!exibirAluno && !exibirFormado && !exibirDocente){ alert('Selecione pelo menos um portal'); return; }
      var btns = document.querySelectorAll('#oportunidade-modal .btn-primary');
      btns.forEach(function(b){ b.disabled = true; b.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Salvando...'; });
      var imagem = (img && img.dataset.url) ? img.dataset.url : '';
      if (file){
        imagem = await uploadImagem(file);
      }
      var dados = {
        nome: nome,
        descricao: descricao,
        link: link,
        imagem: imagem || '',
        exibirAluno: exibirAluno,
        exibirFormado: exibirFormado,
        exibirDocente: exibirDocente,
        ativo: ativo,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      };
      if (id){
        await db.collection('oportunidades').doc(id).update(dados);
      } else {
        dados.createdAt = firebase.firestore.FieldValue.serverTimestamp();
        await db.collection('oportunidades').add(dados);
      }
      var modal = document.getElementById('oportunidade-modal');
      if (modal) modal.classList.add('hidden');
      _pendingFile = null;
      if (fileInput) fileInput.value = '';
      carregarLista();
      alert('Oportunidade salva com sucesso!');
      btns.forEach(function(b){ b.disabled = false; b.innerHTML = '<i class="fa-solid fa-check"></i> Salvar'; });
    } catch(e){
      console.error('Erro ao salvar oportunidade:', e);
      alert('Erro ao salvar: ' + (e && e.message ? e.message : ''));
      var btns2 = document.querySelectorAll('#oportunidade-modal .btn-primary');
      btns2.forEach(function(b){ b.disabled = false; b.innerHTML = '<i class="fa-solid fa-check"></i> Salvar'; });
    }
  };
})();
