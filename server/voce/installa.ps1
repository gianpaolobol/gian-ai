# Installazione su Windows (Gigabyte). Richiede Git, Python 3.11 e ffmpeg.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$commit = '74a1d147b17a8c3092dd5430504bd83ef6c7eb23'
function Verifica { if ($LASTEXITCODE -ne 0) { throw 'Installazione interrotta: vedi il messaggio qui sopra.' } }

if (-not (Test-Path OpenVoice)) { git clone https://github.com/myshell-ai/OpenVoice OpenVoice; Verifica }
git -C OpenVoice checkout --quiet $commit; Verifica
py -3.11 -m venv .venv; Verifica
# torch per scheda Nvidia; la versione è fissata in requirements.txt e non va aggiornata
.\.venv\Scripts\python -m pip install torch==2.9.1 --index-url https://download.pytorch.org/whl/cu126; Verifica
.\.venv\Scripts\python -m pip install -r requirements.txt; Verifica
.\.venv\Scripts\python prepara.py modelli; Verifica
Write-Host 'Fatto. Ora: .\.venv\Scripts\python prepara.py profilo "percorso\della\registrazione.m4a"'
