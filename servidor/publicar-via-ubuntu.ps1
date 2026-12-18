# =====================================================================
#  FARN - preparar publicacao enviando arquivos para o Ubuntu
# ---------------------------------------------------------------------
#  O sudo -S via pipe falha neste servidor, mas o sudo interativo
#  funciona. Por isso a etapa final usa ssh -t (terminal remoto):
#  o sudo pede a senha normalmente no proprio PowerShell.
# =====================================================================
param(
    [string]$Destino = 'brandserv16041984@192.168.1.6',
    [int]$Porta = 22,
    [string]$PastaPublic = '/opt/farn/servidor/public',
    [string]$PastaRemota = '/opt/farn'
)

$ErrorActionPreference = 'Stop'
$origem = Split-Path -Parent $PSScriptRoot
$tmpRemoto = '/tmp/farn-publicar'

$arquivos = @(
    'aluno-acesso.js',
    'apontamentos-adm.js',
    'app.js',
    'admin-assinatura-digital.js',
    'assinatura-portal.js',
    'BSLOGO.png',
    'servidor/assinatura-eletronica.js',
    'cadastro-cursos.js',
    'cadastro-cursos-nucleo.js',
    'campos-pessoa-comuns.js',
    'coordenacao.js',
    'ficha-geral-compartilhar.js',
    'index.html',
    'transparencia-seguranca.html',
    'jsQR.min.js',
    'js/pdf/pdf.min.js',
    'js/pdf/pdf.worker.min.js',
    'noticias.html',
    'portal-aluno.html',
    'portal-docente.html',
    'portal-docente.js',
    'portal-coordenacao.html',
    'portal-coordenacao.js',
    'portal-curso.html',
    'portal-curso.js',
    'portal-formado.html',
    'portal-formado.js',
    'portal-permissoes.js',
    'service-worker.js',
    'style.css'
)

$sshArgs = @('-p', "$Porta", '-o', 'StrictHostKeyChecking=no', $Destino)
# -t aloca um TTY remoto; sem isso o sudo recusa pedir a senha
# ("sudo: A terminal is required to authenticate").
$sshArgsTty = @('-t', '-p', "$Porta", '-o', 'StrictHostKeyChecking=no', $Destino)

Write-Host '======================================================'
Write-Host ' FARN - preparando publicacao no Ubuntu'
Write-Host " Destino final: $PastaPublic"
Write-Host '======================================================'

# A pasta /tmp/farn-publicar ja existe apos a primeira publicacao. Evita
# abrir uma conexao SSH extra so para cria-la (e pedir mais uma senha).
# Se o servidor foi reinstalado, crie manualmente: mkdir -p /tmp/farn-publicar

$caminhos = @()
foreach ($nome in $arquivos) {
    $caminho = Join-Path $origem $nome
    if (!(Test-Path $caminho)) { throw "Arquivo nao encontrado: $nome" }
    Write-Host "-> $nome"
    $caminhos += $caminho
}

Write-Host 'Enviando arquivos por SCP (digite a senha SSH)...'
$argsLista = @('-P', "$Porta", '-o', 'StrictHostKeyChecking=no') + $caminhos + @("$Destino`:$tmpRemoto/")
& scp @argsLista
if ($LASTEXITCODE -ne 0) { throw 'Falha ao enviar arquivos.' }

Write-Host ''
Write-Host 'Aplicando arquivos no servidor...'
Write-Host 'Digite a senha SSH e, quando pedir, a senha sudo.'
& ssh @sshArgsTty "sudo cp $tmpRemoto/* $PastaPublic/ && sudo mkdir -p $PastaPublic/js/pdf && sudo cp $tmpRemoto/pdf.min.js $tmpRemoto/pdf.worker.min.js $PastaPublic/js/pdf/ && sudo cp $tmpRemoto/assinatura-eletronica.js $PastaRemota/servidor/assinatura-eletronica.js && sudo cp $tmpRemoto/BSLOGO.png $PastaRemota/BSLOGO.png && sudo cp $tmpRemoto/BSLOGO.png $PastaRemota/servidor/BSLOGO.png && sudo rm -f $PastaPublic/assinatura-eletronica.js $PastaPublic/portal-usuario.html && node --check $PastaRemota/servidor/assinatura-eletronica.js && sudo systemctl restart farn-server && sleep 3 && echo '--- Verificacao ---' && grep -c 'Apontamento' $PastaPublic/portal-aluno.html && grep -c 'DOCENTE' $PastaPublic/index.html && grep -c 'doc-rel-mensal-modal' $PastaPublic/index.html && grep -c 'Apontar Docente' $PastaPublic/portal-docente.html && grep -c 'landingLoginCoordenacao' $PastaPublic/app.js && grep -c 'doc-form-painel' $PastaPublic/portal-coordenacao.html && grep -c 'coordenacao.js' $PastaPublic/portal-coordenacao.html && grep -c 'fap-pos-orientacao' $PastaPublic/assinatura-portal.js && grep -c 'assinatura-portal.js?v=' $PastaPublic/portal-docente.html && grep -c 'paginaNum' $PastaRemota/servidor/assinatura-eletronica.js && ls -l $PastaPublic/portal-docente.html $PastaPublic/portal-docente.js $PastaPublic/portal-coordenacao.html $PastaPublic/portal-coordenacao.js $PastaPublic/portal-formado.html $PastaPublic/portal-formado.js $PastaPublic/portal-aluno.html $PastaPublic/assinatura-portal.js $PastaPublic/campos-pessoa-comuns.js $PastaPublic/apontamentos-adm.js $PastaPublic/pdf.min.js $PastaPublic/pdf.worker.min.js $PastaRemota/servidor/assinatura-eletronica.js $PastaPublic/BSLOGO.png"
if ($LASTEXITCODE -ne 0) { throw 'Falha ao aplicar arquivos no servidor.' }
Write-Host 'Deploy concluido. Reabra o portal no celular.'
