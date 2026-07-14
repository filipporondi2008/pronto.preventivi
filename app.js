// Storage adapter: uses the host storage when available, otherwise browser localStorage.
if (!window.storage) {
  window.storage = {
    async get(key) {
      const value = localStorage.getItem(key);
      return value === null ? null : { value };
    },
    async set(key, value) {
      localStorage.setItem(key, String(value));
      return { key, value: String(value) };
    },
    async delete(key) {
      localStorage.removeItem(key);
    }
  };
}

async function prossimoNumeroDoc(){
  const anno = new Date().getFullYear();
  let contatori = {};
  try{
    const r = await window.storage.get('contatore-preventivi');
    contatori = r ? JSON.parse(r.value) : {};
  }catch(e){ contatori = {}; }
  const attuale = (contatori[anno] || 0) + 1;
  contatori[anno] = attuale;
  try{
    await window.storage.set('contatore-preventivi', JSON.stringify(contatori));
  }catch(e){ console.error('Errore salvataggio contatore', e); }
  return `N. ${anno}-${String(attuale).padStart(3,'0')}`;
}

async function ultimoNumeroDoc(){
  // solo per mostrare qualcosa all'apertura, senza consumare un numero
  const anno = new Date().getFullYear();
  try{
    const r = await window.storage.get('contatore-preventivi');
    const contatori = r ? JSON.parse(r.value) : {};
    const attuale = contatori[anno] || 0;
    return attuale > 0 ? `N. ${anno}-${String(attuale).padStart(3,'0')} (ultimo emesso)` : 'N. — (genera per assegnare)';
  }catch(e){
    return 'N. — (genera per assegnare)';
  }
}
ultimoNumeroDoc().then(t => document.getElementById('docnum').textContent = t);

// ---------- PROFILO TECNICO (persistente) ----------
let profilo = { ragioneSociale:'', piva:'', telefono:'', email:'', regime:'forfettario', ricaricoDefault: 30,
  coefficienteRedditivita: 86, impostaSostitutiva: 15, inpsPercent: 24, aliquotaOrdinariaStimata: 35 };
let prezzoModificatoManualmente = false;

async function caricaProfilo(){
  try{
    const r = await window.storage.get('profilo-tecnico');
    if(r) profilo = { ...profilo, ...JSON.parse(r.value) };
  }catch(e){ /* nessun profilo salvato ancora */ }
  document.getElementById('pRagioneSociale').value = profilo.ragioneSociale || '';
  document.getElementById('pPiva').value = profilo.piva || '';
  document.getElementById('pTelefono').value = profilo.telefono || '';
  document.getElementById('pEmail').value = profilo.email || '';
  document.getElementById('pRegime').value = profilo.regime || 'forfettario';
  document.getElementById('pRicarico').value = profilo.ricaricoDefault ?? 30;
  renderMittente();
}

let salvaProfiloTimeout = null;
function salvaProfilo(){
  profilo = {
    ...profilo,
    ragioneSociale: document.getElementById('pRagioneSociale').value.trim(),
    piva: document.getElementById('pPiva').value.trim(),
    telefono: document.getElementById('pTelefono').value.trim(),
    email: document.getElementById('pEmail').value.trim(),
    regime: document.getElementById('pRegime').value,
    ricaricoDefault: parseFloat(document.getElementById('pRicarico').value) || 0
  };
  renderMittente();
  clearTimeout(salvaProfiloTimeout);
  salvaProfiloTimeout = setTimeout(persistiProfilo, 600);
}

async function persistiProfilo(){
  try{
    await window.storage.set('profilo-tecnico', JSON.stringify(profilo));
  }catch(e){
    console.error('Errore salvataggio profilo', e);
  }
}

function renderMittente(){
  const box = document.getElementById('mittente');
  if(!profilo.ragioneSociale && !profilo.piva){
    box.innerHTML = '';
    return;
  }
  box.innerHTML = `
    <div class="nome">${profilo.ragioneSociale || ''}</div>
    ${profilo.piva ? `P.IVA ${profilo.piva}<br>` : ''}
    ${profilo.telefono ? `${profilo.telefono}` : ''}${profilo.telefono && profilo.email ? ' · ' : ''}${profilo.email || ''}
  `;
}

// ---------- LISTINO PERSONALE (persistente) ----------
let listino = [];
let editingListinoId = null; // id della voce del listino attualmente in modifica, se presente
const preventivoCorrente = {
  id: 'prev-' + Date.now(),
  stato: 'bozza',
  cliente: { id:null, nome:'', tipo:'privato', telefono:'', email:'', indirizzo:'', codiceFiscalePiva:'', luogoIntervento:'' },
  intervento: { ristrutturazione:true },
  righe: [],
  macchinari: [],
  manodopera: [
    { id:'installatore-1', ruolo:'Primo installatore', ore:16, tariffaVendita:35, costoOrario:0 },
    { id:'installatore-2', ruolo:'Secondo installatore', ore:0, tariffaVendita:0, costoOrario:0 }
  ],
  note: '',
  calcoli: null,
  updatedAt: new Date().toISOString()
};
let righe = preventivoCorrente.righe; // alias temporaneo per mantenere compatibile la UI attuale

async function caricaListino(){
  try{
    const r = await window.storage.get('listino-materiali');
    listino = r ? JSON.parse(r.value) : [];
  }catch(e){
    listino = [];
  }
  if(listino.length === 0){
    // primi esempi utili: voci generiche comuni a quasi ogni lavoro + qualche esempio elettrico
    listino = [
      {id:'g1', nome:'Sopralluogo', unita:'cad', prezzo:30, costo:0},
      {id:'g2', nome:'Materiale di consumo (nastro, fascette, tasselli)', unita:'cad', prezzo:15, costo:8},
      {id:'g3', nome:'Smaltimento materiali di risulta', unita:'cad', prezzo:20, costo:10},
      {id:'g4', nome:'Trasferta/uscita', unita:'cad', prezzo:25, costo:0},
      {id:'m1', nome:'Cavo FG16 3x2,5mm', unita:'m', prezzo:2.40, costo:1.60},
      {id:'m2', nome:'Differenziale Bticino', unita:'pz', prezzo:45, costo:30},
      {id:'m3', nome:'Quadro elettrico da incasso 24 moduli', unita:'pz', prezzo:68, costo:48},
      {id:'m4a', nome:'Canalina completa 65x50 (tubo di rame, filo elettrico, condensa)', unita:'m', prezzo:10.50, costo:8},
      {id:'m4b', nome:'Canalina completa 90x50 (tubo di rame, filo elettrico, condensa)', unita:'m', prezzo:10.50, costo:8},
      {id:'m4c', nome:'Canalina completa 125x50 (tubo di rame, filo elettrico, condensa)', unita:'m', prezzo:10.50, costo:8},
      {id:'m5', nome:'Base per unità esterna', unita:'pz', prezzo:35, costo:22},
      {id:'m6', nome:'Staffe di fissaggio unità esterna', unita:'pz', prezzo:28, costo:18},
      {id:'s1', nome:'Installazione mono standard', unita:'cad', prezzo:150, costo:0},
      {id:'s1b', nome:'Installazione dual standard', unita:'cad', prezzo:250, costo:0},
      {id:'s1c', nome:'Installazione trial standard', unita:'cad', prezzo:350, costo:0},
      {id:'s3', nome:'Installazione con predisposizione mono standard', unita:'cad', prezzo:100, costo:0},
      {id:'s4', nome:'Installazione con predisposizione dual standard', unita:'cad', prezzo:180, costo:0},
      {id:'s5', nome:'Installazione con predisposizione trial standard', unita:'cad', prezzo:260, costo:0},
      {id:'s6', nome:'Lavaggio tubi', unita:'cad', prezzo:50, costo:0},
      {id:'s7', nome:'Giunte tubi di rame', unita:'m', prezzo:4, costo:0},
      {id:'s8', nome:'Giunte cavi elettrici', unita:'m', prezzo:3, costo:0},
      {id:'s9', nome:'Nuova linea elettrica', unita:'m', prezzo:6, costo:0},
      {id:'s10a', nome:'Ricarica gas R32', unita:'kg', prezzo:18, costo:12},
      {id:'s10b', nome:'Ricarica gas R410', unita:'kg', prezzo:22, costo:15},
      {id:'s11', nome:'Montaggio staffe', unita:'cad', prezzo:30, costo:0},
      {id:'s12', nome:'Montaggio basi', unita:'cad', prezzo:30, costo:0},
      {id:'s13', nome:'Montaggio piedini', unita:'cad', prezzo:20, costo:0}
    ];
    await salvaListino();
  }
  renderListino();
  renderSelVoce();
}

async function salvaListino(){
  try{
    await window.storage.set('listino-materiali', JSON.stringify(listino));
  }catch(e){
    console.error('Errore salvataggio listino', e);
  }
}

function renderListino(){
  const box = document.getElementById('listinoTable');
  box.innerHTML = listino.map(item => {
    if(item.id === editingListinoId){
      const costoAttuale = item.costo ?? item.prezzo;
      return `
      <div class="list-row edit-row">
        <input type="text" class="edit-input nome-input" id="editNome-${item.id}" value="${item.nome}">
        <select class="edit-input" id="editUnita-${item.id}">
          <option value="pz" ${item.unita==='pz'?'selected':''}>pz</option>
          <option value="m" ${item.unita==='m'?'selected':''}>m</option>
          <option value="ora" ${item.unita==='ora'?'selected':''}>ora</option>
          <option value="cad" ${item.unita==='cad'?'selected':''}>cad</option>
        </select>
        <input type="number" step="0.01" class="edit-input num-input" id="editCosto-${item.id}" value="${costoAttuale.toFixed(2)}" title="Prezzo acquisto">
        <input type="number" step="0.01" class="edit-input num-input" id="editPrezzo-${item.id}" value="${item.prezzo.toFixed(2)}" title="Prezzo vendita">
        <button onclick="salvaModificaListino('${item.id}')" title="Salva">✓</button>
        <button onclick="annullaModificaListino()" title="Annulla">✕</button>
      </div>`;
    }
    const costo = item.costo ?? item.prezzo;
    const ricarico = costo > 0 ? (((item.prezzo - costo) / costo) * 100).toFixed(0) : '—';
    return `
    <div class="list-row">
      <span class="nome">${item.nome}</span>
      <span class="dettaglio">costo €${costo.toFixed(2)} → vendita €${item.prezzo.toFixed(2)} (+${ricarico}%)</span>
      <button onclick="iniziaModificaListino('${item.id}')" title="Modifica">✎</button>
      <button onclick="rimuoviListino('${item.id}')" title="Rimuovi dal listino">×</button>
    </div>
  `;
  }).join('');
}

function iniziaModificaListino(id){
  editingListinoId = id;
  renderListino();
}

function annullaModificaListino(){
  editingListinoId = null;
  renderListino();
}

async function salvaModificaListino(id){
  const nome = document.getElementById(`editNome-${id}`).value.trim();
  const unita = document.getElementById(`editUnita-${id}`).value;
  const costo = parseFloat(document.getElementById(`editCosto-${id}`).value);
  const prezzo = parseFloat(document.getElementById(`editPrezzo-${id}`).value);
  if(!nome || isNaN(prezzo) || prezzo < 0) return;
  const item = listino.find(i => i.id === id);
  if(!item) return;
  item.nome = nome;
  item.unita = unita;
  item.costo = isNaN(costo) ? prezzo : costo;
  item.prezzo = prezzo;
  editingListinoId = null;
  await salvaListino();
  renderListino();
  renderSelVoce();
}

function renderSelVoce(){
  const sel = document.getElementById('selVoce');
  sel.innerHTML = listino.map(item =>
    `<option value="${item.id}">${item.nome} (€${item.prezzo.toFixed(2)}/${item.unita})</option>`
  ).join('');
  aggiornaWizardInstallazione();
  renderWizardProcedure();
  renderWizardGas();
  renderWizardFissaggio();
}

function autoCalcolaPrezzoVendita(){
  if(prezzoModificatoManualmente) return; // l'installatore ha già scritto un prezzo suo, non lo tocco
  const costo = parseFloat(document.getElementById('nuovoCosto').value);
  if(isNaN(costo)) return;
  const ricarico = profilo.ricaricoDefault ?? 30;
  const prezzoCalcolato = costo * (1 + ricarico / 100);
  document.getElementById('nuovoPrezzo').value = prezzoCalcolato.toFixed(2);
}

async function aggiungiListino(){
  const nome = document.getElementById('nuovoNome').value.trim();
  const unita = document.getElementById('nuovaUnita').value;
  const prezzo = parseFloat(document.getElementById('nuovoPrezzo').value);
  const costoInput = document.getElementById('nuovoCosto').value;
  const costo = costoInput === '' ? prezzo : parseFloat(costoInput); // se non specificato, margine 0 di default (prudente)
  if(!nome || isNaN(prezzo) || prezzo < 0) return;
  listino.push({id:'m'+Date.now(), nome, unita, prezzo, costo: isNaN(costo) ? prezzo : costo});
  await salvaListino();
  renderListino();
  renderSelVoce();
  document.getElementById('nuovoNome').value = '';
  document.getElementById('nuovoPrezzo').value = '';
  document.getElementById('nuovoCosto').value = '';
  prezzoModificatoManualmente = false;
}

async function rimuoviListino(id){
  listino = listino.filter(i => i.id !== id);
  await salvaListino();
  renderListino();
  renderSelVoce();
}

// ---------- CLIENTI (persistenti e riutilizzabili) ----------
let clienti = [];
let clienteSelezionatoId = null;

async function caricaClienti(){
  try{
    const r = await window.storage.get('archivio-clienti');
    clienti = r ? JSON.parse(r.value) : [];
  }catch(e){
    clienti = [];
  }
  renderClienti();
  renderClienteSelect();
}

async function salvaClientiStorage(){
  try{
    await window.storage.set('archivio-clienti', JSON.stringify(clienti));
  }catch(e){
    console.error('Errore salvataggio clienti', e);
  }
}

function leggiClienteDaForm(){
  return {
    id: clienteSelezionatoId,
    nome: document.getElementById('client').value.trim(),
    tipo: document.getElementById('tipoCliente').value,
    telefono: document.getElementById('clienteTelefono').value.trim(),
    email: document.getElementById('clienteEmail').value.trim(),
    indirizzo: document.getElementById('clienteIndirizzo').value.trim(),
    codiceFiscalePiva: document.getElementById('clientePivaCf').value.trim(),
    luogoIntervento: document.getElementById('luogoIntervento').value.trim()
  };
}

function compilaClienteForm(cliente){
  clienteSelezionatoId = cliente?.id || null;
  document.getElementById('client').value = cliente?.nome || '';
  document.getElementById('tipoCliente').value = cliente?.tipo || 'privato';
  document.getElementById('clienteTelefono').value = cliente?.telefono || '';
  document.getElementById('clienteEmail').value = cliente?.email || '';
  document.getElementById('clienteIndirizzo').value = cliente?.indirizzo || '';
  document.getElementById('clientePivaCf').value = cliente?.codiceFiscalePiva || '';
  document.getElementById('luogoIntervento').value = cliente?.luogoIntervento || cliente?.indirizzo || '';
  document.getElementById('clienteSalvato').value = clienteSelezionatoId || '';
  updateFiscal();
}

function pulisciClienteForm(){
  compilaClienteForm(null);
}

function onClienteFormChange(){
  sincronizzaPreventivoCorrenteDaUI();
  renderValidazione(validaPreventivo(preventivoCorrente, preventivoCorrente.calcoli || calcolaMotoreEconomico(preventivoCorrente, profilo)));
}

function renderClienteSelect(){
  const sel = document.getElementById('clienteSalvato');
  if(!sel) return;
  const ordinati = [...clienti].sort((a,b) => a.nome.localeCompare(b.nome, 'it'));
  sel.innerHTML = '<option value="">— Nuovo cliente / nessuna selezione —</option>' + ordinati.map(c =>
    `<option value="${c.id}">${c.nome}${c.telefono ? ' — ' + c.telefono : ''}</option>`
  ).join('');
  sel.value = clienteSelezionatoId || '';
}

function selezionaClienteSalvato(id){
  if(!id){ pulisciClienteForm(); return; }
  const cliente = clienti.find(c => c.id === id);
  if(cliente) compilaClienteForm(cliente);
}

async function salvaClienteDalPreventivo(){
  const dati = leggiClienteDaForm();
  if(!dati.nome){
    alert('Inserisci almeno il nome o la ragione sociale del cliente.');
    return;
  }
  if(dati.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dati.email)){
    alert('Controlla l’indirizzo email del cliente.');
    return;
  }
  if(clienteSelezionatoId){
    const idx = clienti.findIndex(c => c.id === clienteSelezionatoId);
    if(idx >= 0) clienti[idx] = { ...clienti[idx], ...dati, updatedAt:new Date().toISOString() };
  }else{
    dati.id = 'cli-' + Date.now();
    dati.createdAt = new Date().toISOString();
    dati.updatedAt = dati.createdAt;
    clienti.unshift(dati);
    clienteSelezionatoId = dati.id;
  }
  await salvaClientiStorage();
  renderClienti();
  renderClienteSelect();
  compilaClienteForm(clienti.find(c => c.id === clienteSelezionatoId));
  alert('Cliente salvato.');
}

function renderClienti(){
  const box = document.getElementById('clientiTable');
  if(!box) return;
  if(clienti.length === 0){
    box.innerHTML = '<p class="hint" style="padding:12px;">Nessun cliente salvato ancora.</p>';
    return;
  }
  box.innerHTML = [...clienti].sort((a,b) => a.nome.localeCompare(b.nome, 'it')).map(c => `
    <div class="customer-card">
      <div class="customer-card-head">
        <span class="customer-card-name" onclick="usaClientePerPreventivo('${c.id}')">${c.nome}</span>
        <button onclick="usaClientePerPreventivo('${c.id}')" title="Usa nel preventivo">↗</button>
        <button class="elimina" onclick="eliminaCliente('${c.id}')" title="Elimina">×</button>
      </div>
      <div class="customer-card-meta">
        ${c.tipo === 'azienda' ? 'Azienda / P.IVA' : 'Privato'}
        ${c.telefono ? ' · ' + c.telefono : ''}${c.email ? ' · ' + c.email : ''}<br>
        ${c.indirizzo || 'Indirizzo non inserito'}${c.luogoIntervento && c.luogoIntervento !== c.indirizzo ? ' · Intervento: ' + c.luogoIntervento : ''}
      </div>
    </div>`).join('');
}

function usaClientePerPreventivo(id){
  const cliente = clienti.find(c => c.id === id);
  if(!cliente) return;
  compilaClienteForm(cliente);
  mostraScheda('preventivo');
}

function nuovoClienteDaArchivio(){
  pulisciClienteForm();
  mostraScheda('preventivo');
  document.getElementById('client').focus();
}

async function eliminaCliente(id){
  const usato = archivio.some(a => a.preventivo?.cliente?.id === id);
  const messaggio = usato
    ? 'Questo cliente è già collegato a preventivi salvati. Verrà eliminato dall’archivio clienti, ma i vecchi preventivi conserveranno i suoi dati. Continuare?'
    : 'Eliminare questo cliente dall’archivio?';
  if(!confirm(messaggio)) return;
  clienti = clienti.filter(c => c.id !== id);
  if(clienteSelezionatoId === id) pulisciClienteForm();
  await salvaClientiStorage();
  renderClienti();
  renderClienteSelect();
}

// ---------- ARCHIVIO PREVENTIVI (persistente) ----------
let archivio = [];
let editingArchivioId = null;

async function caricaArchivio(){
  try{
    const r = await window.storage.get('archivio-preventivi');
    archivio = r ? JSON.parse(r.value) : [];
  }catch(e){
    archivio = [];
  }
}

async function salvaArchivioStorage(){
  try{
    await window.storage.set('archivio-preventivi', JSON.stringify(archivio));
  }catch(e){
    console.error('Errore salvataggio archivio', e);
  }
}

function copiaPreventivoCorrente(){
  sincronizzaPreventivoCorrenteDaUI();
  return JSON.parse(JSON.stringify(preventivoCorrente));
}

function trovaIndiceArchivioPerPreventivo(){
  return archivio.findIndex(a => a.preventivo?.id === preventivoCorrente.id);
}

async function salvaBozza(){
  const snapshot = copiaPreventivoCorrente();
  snapshot.stato = 'bozza';
  preventivoCorrente.stato = 'bozza';
  const cliente = snapshot.cliente?.nome?.trim() || 'Cliente non indicato';
  const f = calcolaFiscale();
  const indice = trovaIndiceArchivioPerPreventivo();
  const record = {
    id: indice >= 0 ? archivio[indice].id : 'a'+Date.now(),
    nome: `${cliente} — Bozza`,
    cliente,
    numeroDoc: document.getElementById('docnum').textContent || 'N. —',
    data: new Date().toLocaleDateString('it-IT'),
    updatedAt: new Date().toISOString(),
    stato: 'bozza',
    totale: f.totaleFattura,
    testo: document.getElementById('output').innerText.trim(),
    preventivo: snapshot
  };
  if(indice >= 0) archivio[indice] = {...archivio[indice], ...record};
  else archivio.unshift(record);
  await salvaArchivioStorage();
  alert(indice >= 0 ? 'Bozza aggiornata.' : 'Bozza salvata.');
}

async function salvaInArchivio(){
  const output = document.getElementById('output');
  const testo = output.innerText.trim();
  if(!testo || output.querySelector('.placeholder-text')){
    alert('Genera prima un preventivo, poi salvalo come pronto. Per un lavoro incompleto usa “Salva bozza”.');
    return;
  }
  sincronizzaPreventivoCorrenteDaUI();
  preventivoCorrente.stato = 'pronto';
  const cliente = preventivoCorrente.cliente.nome || 'Cliente';
  const numeroDoc = document.getElementById('docnum').textContent;
  const f = calcolaFiscale();
  const indice = trovaIndiceArchivioPerPreventivo();
  const record = {
    id: indice >= 0 ? archivio[indice].id : 'a'+Date.now(),
    nome: `${cliente} — ${numeroDoc}`,
    cliente,
    numeroDoc,
    data: new Date().toLocaleDateString('it-IT'),
    updatedAt: new Date().toISOString(),
    stato: 'pronto',
    totale: f.totaleFattura,
    testo,
    preventivo: JSON.parse(JSON.stringify(preventivoCorrente))
  };
  if(indice >= 0) archivio[indice] = {...archivio[indice], ...record};
  else archivio.unshift(record);
  await salvaArchivioStorage();
  alert(indice >= 0 ? 'Preventivo aggiornato in archivio.' : 'Preventivo salvato in archivio.');
}

function renderArchivio(){
  const box = document.getElementById('archivioTable');
  if(archivio.length === 0){
    box.innerHTML = '<p class="hint" style="padding:12px;">Nessun preventivo salvato ancora.</p>';
    return;
  }
  box.innerHTML = archivio.map(a => {
    if(a.id === editingArchivioId){
      return `
      <div class="archivio-row">
        <input type="text" class="edit-input nome-input" id="editArchNome-${a.id}" value="${a.nome}">
        <button onclick="salvaRinominaArchivio('${a.id}')" title="Salva">✓</button>
        <button onclick="annullaRinominaArchivio()" title="Annulla">✕</button>
      </div>`;
    }
    const stato = a.stato || a.preventivo?.stato || 'pronto';
    return `
    <div class="archivio-row">
      <span class="nome" onclick="apriArchivio('${a.id}')" title="Apri e continua a modificare">${a.nome}<span class="archivio-status ${stato}">${stato}</span></span>
      <span class="meta">${a.data} · € ${(a.totale || 0).toFixed(2)}</span>
      <button onclick="duplicaArchivio('${a.id}')" title="Duplica">⧉</button>
      <button onclick="iniziaRinominaArchivio('${a.id}')" title="Rinomina">✎</button>
      <button class="elimina" onclick="eliminaArchivio('${a.id}')" title="Elimina">×</button>
    </div>`;
  }).join('');
}

function iniziaRinominaArchivio(id){
  editingArchivioId = id;
  renderArchivio();
}

function annullaRinominaArchivio(){
  editingArchivioId = null;
  renderArchivio();
}

async function salvaRinominaArchivio(id){
  const nuovoNome = document.getElementById(`editArchNome-${id}`).value.trim();
  const item = archivio.find(a => a.id === id);
  if(item && nuovoNome) item.nome = nuovoNome;
  editingArchivioId = null;
  await salvaArchivioStorage();
  renderArchivio();
}

async function eliminaArchivio(id){
  archivio = archivio.filter(a => a.id !== id);
  await salvaArchivioStorage();
  renderArchivio();
}

function applicaPreventivoAllaUI(dati, opzioni = {}){
  if(!dati) return;
  const copia = JSON.parse(JSON.stringify(dati));
  Object.keys(preventivoCorrente).forEach(k => delete preventivoCorrente[k]);
  Object.assign(preventivoCorrente, copia);
  preventivoCorrente.id = opzioni.nuovoId ? 'prev-' + Date.now() : (copia.id || 'prev-' + Date.now());
  preventivoCorrente.stato = opzioni.nuovoId ? 'bozza' : (copia.stato || 'bozza');
  preventivoCorrente.updatedAt = new Date().toISOString();

  righe = Array.isArray(preventivoCorrente.righe) ? preventivoCorrente.righe : [];
  macchineScelte = Array.isArray(preventivoCorrente.macchinari) ? preventivoCorrente.macchinari : [];
  preventivoCorrente.righe = righe;
  preventivoCorrente.macchinari = macchineScelte;

  const c = preventivoCorrente.cliente || {};
  clienteSelezionatoId = c.id || null;
  document.getElementById('clienteSalvato').value = clienteSelezionatoId || '';
  document.getElementById('client').value = c.nome || '';
  document.getElementById('tipoCliente').value = c.tipo || 'privato';
  document.getElementById('clienteTelefono').value = c.telefono || '';
  document.getElementById('clienteEmail').value = c.email || '';
  document.getElementById('clienteIndirizzo').value = c.indirizzo || '';
  document.getElementById('clientePivaCf').value = c.codiceFiscalePiva || '';
  document.getElementById('luogoIntervento').value = c.luogoIntervento || '';
  document.getElementById('ristrutturazione').value = preventivoCorrente.intervento?.ristrutturazione === false ? 'no' : 'si';

  const operatori = preventivoCorrente.manodopera || [];
  const primo = operatori[0] || {};
  const secondo = operatori[1] || {};
  document.getElementById('oreLavoro').value = primo.ore ?? 0;
  document.getElementById('tariffaOraria').value = primo.tariffaVendita ?? 0;
  document.getElementById('oreSecondoInstallatore').value = secondo.ore ?? 0;
  document.getElementById('tariffaSecondoInstallatore').value = secondo.tariffaVendita ?? 0;
  document.getElementById('notes').value = preventivoCorrente.note || '';

  renderRighe();
  renderMacchineScelte();
  updateFiscal();
}

function apriArchivio(id){
  const item = archivio.find(a => a.id === id);
  if(!item) return;
  if(item.preventivo) applicaPreventivoAllaUI(item.preventivo);
  document.getElementById('output').textContent = item.testo || '';
  if(!item.testo){
    document.getElementById('output').innerHTML = '<span class="placeholder-text">Bozza ripristinata. Continua la compilazione e genera il preventivo quando è pronto.</span>';
  }
  document.getElementById('docnum').textContent = item.numeroDoc || 'N. — (bozza)';
  document.getElementById('stamp').classList.toggle('show', !!item.testo && item.stato !== 'bozza');
  mostraScheda('preventivo');
}

function duplicaArchivio(id){
  const item = archivio.find(a => a.id === id);
  if(!item?.preventivo) return;
  applicaPreventivoAllaUI(item.preventivo, {nuovoId:true});
  document.getElementById('docnum').textContent = 'N. — (genera per assegnare)';
  document.getElementById('output').innerHTML = '<span class="placeholder-text">Preventivo duplicato come nuova bozza. Modifica i dati e genera un nuovo documento.</span>';
  document.getElementById('stamp').classList.remove('show');
  mostraScheda('preventivo');
}

function nuovoPreventivo(){
  if((righe.length || macchineScelte.length || document.getElementById('client').value.trim()) && !confirm('Creare un nuovo preventivo? Le modifiche non salvate andranno perse.')) return;
  const nuovo = {
    id:'prev-' + Date.now(), stato:'bozza',
    cliente:{id:null,nome:'',tipo:'privato',telefono:'',email:'',indirizzo:'',codiceFiscalePiva:'',luogoIntervento:''},
    intervento:{ristrutturazione:true}, righe:[], macchinari:[],
    manodopera:[
      {id:'installatore-1',ruolo:'Primo installatore',ore:16,tariffaVendita:35,costoOrario:0},
      {id:'installatore-2',ruolo:'Secondo installatore',ore:0,tariffaVendita:0,costoOrario:0}
    ], note:'', calcoli:null, updatedAt:new Date().toISOString()
  };
  applicaPreventivoAllaUI(nuovo);
  document.getElementById('docnum').textContent = 'N. — (genera per assegnare)';
  document.getElementById('output').innerHTML = '<span class="placeholder-text">Il preventivo generato apparirà qui.</span>';
  document.getElementById('stamp').classList.remove('show');
}

// ---------- MACCHINARI (bozza — sezione separata da materiali/manodopera) ----------

const MARCHE_MACCHINARI = ['Samsung', 'Hisense', 'Daikin'];
let macchinari = [];
let editingMacchinarioId = null;

async function caricaMacchinari(){
  try{
    const r = await window.storage.get('macchinari');
    macchinari = r ? JSON.parse(r.value) : [];
  }catch(e){
    macchinari = [];
  }

  // Migrazione dei cataloghi creati nelle versioni precedenti.
  macchinari = macchinari.map(m => ({
    ...m,
    codiceProdotto: m.codiceProdotto || '',
    gruppoCompatibilita: m.gruppoCompatibilita || '',
    compatibilitaVerificata: Boolean(m.compatibilitaVerificata)
  }));

  // Modelli dimostrativi — prezzi e compatibilità devono essere verificati dall'installatore.
  const SEED_MACCHINARI = {
    Samsung: {
      interna: [
        { modello:'WindFree Première+', potenza:'9000' },
        { modello:'WindFree Elite S2', potenza:'9000' }
      ],
      esterna: [
        { modello:'Unità esterna Dual (codice da verificare col fornitore)', potenza:'18000' },
        { modello:'Unità esterna Trial (codice da verificare col fornitore)', potenza:'21000' }
      ]
    },
    Daikin: {
      interna: [
        { modello:'Emura 3', potenza:'9000' },
        { modello:'Perfera All Seasons', potenza:'9000' }
      ],
      esterna: [
        { modello:'2MXM68A9 (Dual)', potenza:'18000' }
      ]
    },
    Hisense: {
      interna: [
        { modello:'Energy Pro X', potenza:'9000' },
        { modello:'Hi Comfort', potenza:'9000' }
      ],
      esterna: [
        { modello:'2AMW42U4RGC (Dual)', potenza:'14000' },
        { modello:'3AMW62U4RJC (Trial)', potenza:'21000' }
      ]
    }
  };

  // Per ogni marca E tipo (interna/esterna) separati: se manca, aggiunge i suoi di partenza — automaticamente, senza pulsante.
  let aggiunti = false;
  Object.keys(SEED_MACCHINARI).forEach(marca => {
    ['interna', 'esterna'].forEach(tipo => {
      const haGiaModelli = macchinari.some(m => m.marca === marca && (m.tipo || 'interna') === tipo);
      if(!haGiaModelli){
        SEED_MACCHINARI[marca][tipo].forEach((s, idx) => {
          macchinari.push({ id:'macseed'+marca+tipo+idx, marca, tipo, modello:s.modello, potenza:s.potenza, prezzoListino:0, sconto:0, codiceProdotto:'', gruppoCompatibilita:'', compatibilitaVerificata:false });
        });
        aggiunti = true;
      }
    });
  });
  if(aggiunti){
    await salvaMacchinari();
  }

  renderMacchinari();
}

async function salvaMacchinari(){
  try{
    await window.storage.set('macchinari', JSON.stringify(macchinari));
  }catch(e){
    console.error('Errore salvataggio macchinari', e);
  }
}

function renderMacchinari(){
  const box = document.getElementById('macchinariTable');
  const ricarico = profilo.ricaricoDefault ?? 30;
  let html = '';
  MARCHE_MACCHINARI.forEach(marca => {
    html += `<div class="marca-header">${marca}</div>`;
    const modelliMarca = macchinari.filter(m => m.marca === marca);
    if(modelliMarca.length === 0){
      html += `<div class="marca-vuota">Nessun modello ancora aggiunto</div>`;
      return;
    }
    ['interna', 'esterna'].forEach(tipo => {
      const modelli = modelliMarca.filter(m => (m.tipo || 'interna') === tipo);
      if(modelli.length === 0) return;
      html += `<div class="marca-vuota" style="font-style:normal;color:#9FB0C9;">${tipo === 'interna' ? 'Unità interne' : 'Unità esterne'}</div>`;
      modelli.forEach(m => {
        if(m.id === editingMacchinarioId){
          html += `
          <div class="list-row edit-row">
            <input type="text" class="edit-input nome-input" id="editMacModello-${m.id}" value="${m.modello}">
            <input type="text" class="edit-input" id="editMacCodice-${m.id}" value="${m.codiceProdotto || ''}" placeholder="Codice" title="Codice prodotto">
            <input type="text" class="edit-input" id="editMacGruppo-${m.id}" value="${m.gruppoCompatibilita || ''}" placeholder="Gruppo" title="Gruppo compatibilità">
            <select class="edit-input" id="editMacVerificata-${m.id}" title="Compatibilità verificata">
              <option value="no" ${!m.compatibilitaVerificata?'selected':''}>Da verificare</option>
              <option value="si" ${m.compatibilitaVerificata?'selected':''}>Verificata</option>
            </select>
            <select class="edit-input" id="editMacTipo-${m.id}">
              <option value="interna" ${m.tipo!=='esterna'?'selected':''}>Interna</option>
              <option value="esterna" ${m.tipo==='esterna'?'selected':''}>Esterna</option>
            </select>
            <select class="edit-input" id="editMacPotenza-${m.id}">
              <option value="7000" ${m.potenza==='7000'?'selected':''}>7000</option>
              <option value="9000" ${m.potenza==='9000'?'selected':''}>9000</option>
              <option value="12000" ${m.potenza==='12000'?'selected':''}>12000</option>
              <option value="14000" ${m.potenza==='14000'?'selected':''}>14000</option>
              <option value="18000" ${m.potenza==='18000'?'selected':''}>18000</option>
              <option value="21000" ${m.potenza==='21000'?'selected':''}>21000</option>
              <option value="24000" ${m.potenza==='24000'?'selected':''}>24000</option>
            </select>
            <input type="number" step="0.01" class="edit-input num-input" id="editMacListino-${m.id}" value="${m.prezzoListino.toFixed(2)}" title="Prezzo listino pubblico">
            <input type="number" step="1" class="edit-input num-input" id="editMacSconto-${m.id}" value="${m.sconto}" title="Sconto fornitore %">
            <button onclick="salvaModificaMacchinario('${m.id}')" title="Salva">✓</button>
            <button onclick="annullaModificaMacchinario()" title="Annulla">✕</button>
          </div>`;
          return;
        }
        const costo = m.prezzoListino * (1 - m.sconto / 100);
        const prezzoVendita = costo * (1 + ricarico / 100);
        const prezzoTesto = m.prezzoListino > 0
          ? `listino €${m.prezzoListino.toFixed(2)} − ${m.sconto}% = costo €${costo.toFixed(2)} → vendita €${prezzoVendita.toFixed(2)}`
          : `prezzo da inserire`;
        html += `
        <div class="list-row">
          <span class="nome">${m.modello} <span class="wizard-unit">(${m.potenza} BTU)</span><br><span class="wizard-unit technical-meta">${m.codiceProdotto ? `cod. ${m.codiceProdotto}` : 'codice non inserito'} · ${m.gruppoCompatibilita ? `gruppo ${m.gruppoCompatibilita}` : 'gruppo non assegnato'} ${m.compatibilitaVerificata ? '✓' : '⚠'}</span></span>
          <span class="dettaglio">${prezzoTesto}</span>
          <button onclick="iniziaModificaMacchinario('${m.id}')" title="Modifica">✎</button>
          <button onclick="rimuoviMacchinario('${m.id}')" title="Rimuovi">×</button>
        </div>`;
      });
    });
  });
  box.innerHTML = html;
}

async function aggiungiMacchinario(){
  const marca = document.getElementById('nuovaMarca').value;
  const tipo = document.getElementById('nuovoTipo').value;
  const modello = document.getElementById('nuovoModello').value.trim();
  const codiceProdotto = document.getElementById('nuovoCodiceProdotto').value.trim();
  const gruppoCompatibilita = document.getElementById('nuovoGruppoCompatibilita').value.trim().toUpperCase();
  const compatibilitaVerificata = document.getElementById('nuovaCompatibilitaVerificata').value === 'si';
  const potenza = document.getElementById('nuovaPotenza').value;
  const prezzoInput = document.getElementById('nuovoPrezzoListino').value;
  const prezzoListino = prezzoInput === '' ? 0 : parseFloat(prezzoInput);
  const sconto = parseFloat(document.getElementById('nuovoScontoMacchina').value) || 0;
  if(!modello || isNaN(prezzoListino) || prezzoListino < 0) return;
  macchinari.push({ id:'mac'+Date.now(), marca, tipo, modello, codiceProdotto, gruppoCompatibilita, compatibilitaVerificata, potenza, prezzoListino, sconto });
  await salvaMacchinari();
  renderMacchinari();
  document.getElementById('nuovoModello').value = '';
  document.getElementById('nuovoCodiceProdotto').value = '';
  document.getElementById('nuovoGruppoCompatibilita').value = '';
  document.getElementById('nuovaCompatibilitaVerificata').value = 'no';
  document.getElementById('nuovoPrezzoListino').value = '';
  document.getElementById('nuovoScontoMacchina').value = '';
}

function iniziaModificaMacchinario(id){
  editingMacchinarioId = id;
  renderMacchinari();
}

function annullaModificaMacchinario(){
  editingMacchinarioId = null;
  renderMacchinari();
}

async function salvaModificaMacchinario(id){
  const modello = document.getElementById(`editMacModello-${id}`).value.trim();
  const codiceProdotto = document.getElementById(`editMacCodice-${id}`).value.trim();
  const gruppoCompatibilita = document.getElementById(`editMacGruppo-${id}`).value.trim().toUpperCase();
  const compatibilitaVerificata = document.getElementById(`editMacVerificata-${id}`).value === 'si';
  const tipo = document.getElementById(`editMacTipo-${id}`).value;
  const potenza = document.getElementById(`editMacPotenza-${id}`).value;
  const prezzoListino = parseFloat(document.getElementById(`editMacListino-${id}`).value);
  const sconto = parseFloat(document.getElementById(`editMacSconto-${id}`).value) || 0;
  if(!modello || isNaN(prezzoListino)) return;
  const item = macchinari.find(m => m.id === id);
  if(item){
    item.modello = modello;
    item.codiceProdotto = codiceProdotto;
    item.gruppoCompatibilita = gruppoCompatibilita;
    item.compatibilitaVerificata = compatibilitaVerificata;
    item.tipo = tipo;
    item.potenza = potenza;
    item.prezzoListino = prezzoListino;
    item.sconto = sconto;
  }
  editingMacchinarioId = null;
  await salvaMacchinari();
  renderMacchinari();
}

async function rimuoviMacchinario(id){
  macchinari = macchinari.filter(m => m.id !== id);
  await salvaMacchinari();
  renderMacchinari();
}

// ---------- MACCHINE SCELTE PER QUESTO PREVENTIVO ----------
let macchineScelte = preventivoCorrente.macchinari; // alias temporaneo per mantenere compatibile la UI attuale
let editingMacchinaRigaId = null;

function renderSelMacchina(){
  const sel = document.getElementById('selMacchina');
  const ricarico = profilo.ricaricoDefault ?? 30;
  const cfg = identificaConfigurazioneDaRighe(preventivoCorrente);
  const marcaPresente = macchineScelte[0]?.marca || null;
  let disponibili = macchinari.filter(m => m.prezzoListino > 0);

  // Nei sistemi split le unità dello stesso preventivo devono appartenere alla stessa marca.
  if(marcaPresente) disponibili = disponibili.filter(m => m.marca === marcaPresente);

  if(disponibili.length === 0){
    sel.innerHTML = '<option value="">Nessun modello compatibile con prezzo disponibile</option>';
    return;
  }
  sel.innerHTML = disponibili.map(m => {
    const costo = m.prezzoListino * (1 - m.sconto / 100);
    const prezzoVendita = costo * (1 + ricarico / 100);
    const tipo = (m.tipo === 'esterna') ? 'esterna' : 'interna';
    const compat = verificaCompatibilitaNuovaMacchina(m, 1);
    const stato = compat.errori.length ? ' ⛔' : (compat.avvisi.length ? ' ⚠️' : ' ✓');
    return `<option value="${m.id}" ${compat.errori.length ? 'disabled' : ''}>${m.marca} ${m.modello}${m.codiceProdotto ? ` [${m.codiceProdotto}]` : ''} — ${tipo}, ${m.potenza} BTU — €${prezzoVendita.toFixed(2)}${stato}</option>`;
  }).join('');
}

function aggiungiMacchinaAlPreventivo(){
  const sel = document.getElementById('selMacchina');
  const macchina = macchinari.find(m => m.id === sel.value);
  const qta = parseInt(document.getElementById('selMacchinaQta').value) || 0;
  if(!macchina || qta <= 0) return;

  const compat = verificaCompatibilitaNuovaMacchina(macchina, qta);
  if(compat.errori.length){
    alert('Macchinario non compatibile:\n\n' + compat.errori.join('\n'));
    return;
  }
  if(compat.avvisi.length && !confirm(compat.avvisi.join('\n') + '\n\nAggiungere comunque?')) return;

  const ricarico = profilo.ricaricoDefault ?? 30;
  const costoReale = macchina.prezzoListino * (1 - macchina.sconto / 100);
  const prezzoVendita = costoReale * (1 + ricarico / 100);
  macchineScelte.push({
    rigaId:'macq'+Date.now(),
    catalogoId: macchina.id,
    marca: macchina.marca,
    tipo: macchina.tipo || 'interna',
    modello: macchina.modello,
    codiceProdotto: macchina.codiceProdotto || '',
    gruppoCompatibilita: macchina.gruppoCompatibilita || '',
    compatibilitaVerificata: Boolean(macchina.compatibilitaVerificata),
    potenza: macchina.potenza,
    costoReale,
    prezzoVendita,
    qta
  });
  preventivoCorrente.macchinari = macchineScelte;
  renderMacchineScelte();
  renderMotoreRegole();
  renderSelMacchina();
  updateFiscal();
}

function rimuoviMacchinaDalPreventivo(rigaId){
  macchineScelte = macchineScelte.filter(m => m.rigaId !== rigaId);
  preventivoCorrente.macchinari = macchineScelte;
  if(editingMacchinaRigaId === rigaId) editingMacchinaRigaId = null;
  renderMacchineScelte();
  renderMotoreRegole();
  renderSelMacchina();
  updateFiscal();
}

function iniziaModificaMacchinaPreventivo(rigaId){
  editingMacchinaRigaId = rigaId;
  renderMacchineScelte();
}

function annullaModificaMacchinaPreventivo(){
  editingMacchinaRigaId = null;
  renderMacchineScelte();
}

function salvaModificaMacchinaPreventivo(rigaId){
  const item = macchineScelte.find(m => m.rigaId === rigaId);
  if(!item) return;
  const modello = document.getElementById(`editPrevMacModello-${rigaId}`).value.trim();
  const qta = parseFloat(document.getElementById(`editPrevMacQta-${rigaId}`).value);
  const costo = parseFloat(document.getElementById(`editPrevMacCosto-${rigaId}`).value);
  const prezzo = parseFloat(document.getElementById(`editPrevMacPrezzo-${rigaId}`).value);
  if(!modello || !Number.isFinite(qta) || qta <= 0 || !Number.isFinite(costo) || costo < 0 || !Number.isFinite(prezzo) || prezzo < 0){
    alert('Controlla descrizione, quantità, costo e prezzo del macchinario.');
    return;
  }
  item.modello = modello;
  item.qta = qta;
  item.costoReale = costo;
  item.prezzoVendita = prezzo;
  editingMacchinaRigaId = null;
  preventivoCorrente.macchinari = macchineScelte;
  renderMacchineScelte();
  renderMotoreRegole();
  renderSelMacchina();
  updateFiscal();
}

function renderMacchineScelte(){
  const box = document.getElementById('macchineScelteTable');
  box.innerHTML = macchineScelte.map(m => {
    if(m.rigaId === editingMacchinaRigaId){
      return `
      <div class="list-row edit-row quote-edit-row">
        <input type="text" class="edit-input nome-input" id="editPrevMacModello-${m.rigaId}" value="${m.modello}">
        <input type="number" min="0.01" step="1" class="edit-input num-input" id="editPrevMacQta-${m.rigaId}" value="${m.qta}" title="Quantità">
        <input type="number" min="0" step="0.01" class="edit-input num-input" id="editPrevMacCosto-${m.rigaId}" value="${m.costoReale.toFixed(2)}" title="Costo unitario">
        <input type="number" min="0" step="0.01" class="edit-input num-input" id="editPrevMacPrezzo-${m.rigaId}" value="${m.prezzoVendita.toFixed(2)}" title="Prezzo vendita unitario">
        <button onclick="salvaModificaMacchinaPreventivo('${m.rigaId}')" title="Salva">✓</button>
        <button onclick="annullaModificaMacchinaPreventivo()" title="Annulla">✕</button>
      </div>`;
    }
    return `
    <div class="list-row">
      <span class="nome">${m.marca} ${m.modello} (${m.potenza} BTU)<br><span class="wizard-unit technical-meta">${m.codiceProdotto ? `cod. ${m.codiceProdotto}` : 'codice N/D'} · ${m.gruppoCompatibilita ? `gruppo ${m.gruppoCompatibilita}` : 'compatibilità da verificare'}</span></span>
      <span class="dettaglio">${m.qta} × €${m.prezzoVendita.toFixed(2)}</span>
      <span class="subtot">€ ${(m.qta * m.prezzoVendita).toFixed(2)}</span>
      <button onclick="iniziaModificaMacchinaPreventivo('${m.rigaId}')" title="Modifica">✎</button>
      <button onclick="rimuoviMacchinaDalPreventivo('${m.rigaId}')" title="Rimuovi">×</button>
    </div>`;
  }).join('');
}

// ---------- SINCRONIZZAZIONE VOCI MANCANTI PER IL PERCORSO GUIDATO ----------
// Stesso set di voci del listino di partenza — così restano coerenti negli stessi prezzi placeholder.
const VOCI_RICHIESTE_WIZARD = [
  { nome:'Installazione mono standard', unita:'cad', prezzo:150, costo:0 },
  { nome:'Installazione dual standard', unita:'cad', prezzo:250, costo:0 },
  { nome:'Installazione trial standard', unita:'cad', prezzo:350, costo:0 },
  { nome:'Installazione con predisposizione mono standard', unita:'cad', prezzo:100, costo:0 },
  { nome:'Installazione con predisposizione dual standard', unita:'cad', prezzo:180, costo:0 },
  { nome:'Installazione con predisposizione trial standard', unita:'cad', prezzo:260, costo:0 },
  { nome:'Canalina completa 65x50 (tubo di rame, filo elettrico, condensa)', unita:'m', prezzo:10.50, costo:8 },
  { nome:'Canalina completa 90x50 (tubo di rame, filo elettrico, condensa)', unita:'m', prezzo:10.50, costo:8 },
  { nome:'Canalina completa 125x50 (tubo di rame, filo elettrico, condensa)', unita:'m', prezzo:10.50, costo:8 },
  { nome:'Piedini antivibranti unità esterna', unita:'pz', prezzo:18, costo:10 },
  { nome:'Staffe di fissaggio unità esterna', unita:'pz', prezzo:28, costo:18 },
  { nome:'Base per unità esterna', unita:'pz', prezzo:35, costo:22 },
  { nome:'Montaggio piedini', unita:'cad', prezzo:20, costo:0 },
  { nome:'Montaggio staffe', unita:'cad', prezzo:30, costo:0 },
  { nome:'Montaggio basi', unita:'cad', prezzo:30, costo:0 },
  { nome:'Giunte cavi elettrici', unita:'m', prezzo:3, costo:0 },
  { nome:'Giunte tubi di rame', unita:'m', prezzo:4, costo:0 },
  { nome:'Nuova linea elettrica', unita:'m', prezzo:6, costo:0 },
  { nome:'Lavaggio tubi', unita:'cad', prezzo:50, costo:0 },
  { nome:'Ricarica gas R32', unita:'kg', prezzo:18, costo:12 },
  { nome:'Ricarica gas R410', unita:'kg', prezzo:22, costo:15 }
];

async function sincronizzaVociMancanti(){
  const nomiEsistenti = new Set(listino.map(i => i.nome.toLowerCase()));
  let aggiunte = [];
  VOCI_RICHIESTE_WIZARD.forEach((voce, idx) => {
    if(nomiEsistenti.has(voce.nome.toLowerCase())) return;
    listino.push({ id:'sync'+Date.now()+'_'+idx, ...voce });
    aggiunte.push(voce.nome);
  });
  if(aggiunte.length > 0){
    await salvaListino();
    renderListino();
    renderSelVoce();
  }
  alert(aggiunte.length > 0
    ? `Aggiunte ${aggiunte.length} voci:\n${aggiunte.join('\n')}\n\nI prezzi sono segnaposto — correggili con "✎" prima di usarli in un preventivo vero.`
    : 'Le hai già tutte nel tuo listino.');
}

// ---------- PERCORSO GUIDATO CLIMATIZZAZIONE ----------
// Ogni opzione qui punta a una voce che deve esistere DAVVERO nel listino (per nome).
// Se non esiste, l'opzione appare disabilitata con una nota — non viene mai inventato un prezzo.
const WIZARD_INSTALL = {
  no: [
    { label:'Mono', match:'installazione mono standard' },
    { label:'Dual', match:'installazione dual standard' },
    { label:'Trial', match:'installazione trial standard' }
  ],
  si: [
    { label:'Mono', match:'installazione con predisposizione mono standard' },
    { label:'Dual', match:'installazione con predisposizione dual standard' },
    { label:'Trial', match:'installazione con predisposizione trial standard' }
  ]
};
const WIZARD_PROCEDURE = [
  { label:'Giunte elettriche', match:'giunte cavi elettrici', unit:'m' },
  { label:'Giunte idrauliche (tubi rame)', match:'giunte tubi di rame', unit:'m' },
  { label:'Nuova linea elettrica', match:'nuova linea elettrica', unit:'m' },
  { label:'Pulizia/lavaggio tubi', match:'lavaggio tubi', unit:'cad' }
];
const WIZARD_GAS = [
  { label:'R32', match:'ricarica gas r32' },
  { label:'R410', match:'ricarica gas r410' }
];

function aggiornaVisibilitaExtra(){
  const scelto = document.querySelector('input[name="serveExtra"]:checked');
  const serve = scelto ? scelto.value : 'no';
  document.getElementById('wizardExtraBox').style.display = serve === 'si' ? 'block' : 'none';
}

function trovaVoceListino(testoMatch){
  return listino.find(i => i.nome.toLowerCase().includes(testoMatch));
}

function aggiornaWizardInstallazione(){
  const scelto = document.querySelector('input[name="predisposto"]:checked');
  const predisposto = scelto ? scelto.value : 'no';
  const opzioni = WIZARD_INSTALL[predisposto];
  const box = document.getElementById('wizardInstallazioneOptions');
  box.innerHTML = opzioni.map((o, idx) => {
    const voce = trovaVoceListino(o.match);
    const disabledAttr = voce ? '' : 'disabled';
    const nota = voce ? '' : ' <span class="wizard-missing">(manca nel listino)</span>';
    const cls = voce ? '' : 'wizard-disabled';
    return `<label class="${cls}">
      <input type="radio" name="wizardInstallTipo" value="${o.match}" ${voce && idx===0 ? 'checked':''} ${disabledAttr}> ${o.label}${nota}
    </label>`;
  }).join('');

  // La canalina serve solo se l'impianto NON è già predisposto
  const canalinaBox = document.getElementById('wizardCanalinaBox');
  if(predisposto === 'no'){
    canalinaBox.style.display = 'block';
    aggiornaDisponibilitaCanalina();
  } else {
    canalinaBox.style.display = 'none';
  }
}

function aggiornaDisponibilitaCanalina(){
  const tipo = document.getElementById('wizCanalinaTipo')?.value;
  const voce = tipo ? trovaVoceListino(tipo) : null;
  const metri = document.getElementById('wizCanalinaMt');
  const missing = document.getElementById('wizCanalinaMissing');
  if(metri) metri.disabled = !voce;
  if(missing) missing.style.display = voce ? 'none' : 'inline';
}

function renderWizardFissaggio(){
  const opzioni = [
    { label:'Piedini', match:'montaggio piedini' },
    { label:'Staffe', match:'montaggio staffe' },
    { label:'Basi', match:'montaggio basi' }
  ];
  const box = document.getElementById('wizardFissaggio');
  let html = `<label><input type="radio" name="wizardFissaggio" value="nessuno" checked> Nessuno</label>`;
  html += opzioni.map(o => {
    const voce = trovaVoceListino(o.match);
    const disabledAttr = voce ? '' : 'disabled';
    const nota = voce ? '' : ' <span class="wizard-missing">(manca nel listino)</span>';
    const cls = voce ? '' : 'wizard-disabled';
    return `<label class="${cls}">
      <input type="radio" name="wizardFissaggio" value="${o.match}" ${disabledAttr}> ${o.label}${nota}
    </label>`;
  }).join('');
  box.innerHTML = html;
}

function renderWizardProcedure(){
  const box = document.getElementById('wizardProcedure');
  box.innerHTML = WIZARD_PROCEDURE.map((o, idx) => {
    const voce = trovaVoceListino(o.match);
    const disabledAttr = voce ? '' : 'disabled';
    const nota = voce ? '' : ' <span class="wizard-missing">(manca nel listino)</span>';
    const cls = voce ? '' : 'wizard-disabled';
    return `
    <div class="wizard-proc-row">
      <label class="${cls}"><input type="checkbox" id="wizProc${idx}" value="${o.match}" ${disabledAttr} onchange="document.getElementById('wizProcQty${idx}').disabled=!this.checked"> ${o.label}${nota}</label>
      <input type="number" id="wizProcQty${idx}" class="wizard-qty" value="1" min="0.5" step="0.5" disabled>
      <span class="wizard-unit">${o.unit}</span>
    </div>`;
  }).join('');
}

function renderWizardGas(){
  const box = document.getElementById('wizardGas');
  const opzioniDisponibili = WIZARD_GAS.filter(o => trovaVoceListino(o.match));
  if(opzioniDisponibili.length === 0){
    box.innerHTML = '<p class="wizard-missing">Nessuna voce gas nel listino (manca "Ricarica gas R32"/"R410").</p>';
    return;
  }
  box.innerHTML = `
    <div class="wizard-gas-row">
      <label><input type="checkbox" id="wizGasCheck" onchange="document.getElementById('wizGasTipo').disabled=!this.checked; document.getElementById('wizGasKg').disabled=!this.checked;"> Necessaria</label>
      <select id="wizGasTipo" disabled>
        ${opzioniDisponibili.map(o => `<option value="${o.match}">${o.label}</option>`).join('')}
      </select>
      <input type="number" id="wizGasKg" class="wizard-qty" value="1" min="0.1" step="0.1" disabled>
      <span class="wizard-unit">kg</span>
    </div>`;
}

function aggiungiDaWizard(){
  let aggiunti = 0;
  const tipoScelto = document.querySelector('input[name="wizardInstallTipo"]:checked');
  if(tipoScelto){
    const voce = trovaVoceListino(tipoScelto.value);
    if(voce){
      righe.push({ ...voce, qta:1, rigaId:'r'+Date.now()+'_wi' });
      aggiunti++;
    }
  }

  const predisposto = document.querySelector('input[name="predisposto"]:checked')?.value || 'no';
  if(predisposto === 'no'){
    const metriCanalina = parseFloat(document.getElementById('wizCanalinaMt').value) || 0;
    if(metriCanalina > 0){
      const tipoCanalina = document.getElementById('wizCanalinaTipo').value;
      const voceCanalina = trovaVoceListino(tipoCanalina);
      if(voceCanalina){
        righe.push({ ...voceCanalina, qta:metriCanalina, rigaId:'r'+Date.now()+'_wc' });
        aggiunti++;
      }
    }
  }

  const fissaggioScelto = document.querySelector('input[name="wizardFissaggio"]:checked');
  if(fissaggioScelto && fissaggioScelto.value !== 'nessuno'){
    const voceFissaggio = trovaVoceListino(fissaggioScelto.value);
    if(voceFissaggio){
      righe.push({ ...voceFissaggio, qta:1, rigaId:'r'+Date.now()+'_wf', origine:'wizard' });
      aggiunti++;
      const materialeMatch = fissaggioScelto.value.includes('staffe') ? 'staffe di fissaggio unità esterna'
        : fissaggioScelto.value.includes('basi') ? 'base per unità esterna'
        : fissaggioScelto.value.includes('piedini') ? 'piedini antivibranti' : null;
      if(materialeMatch){
        const materiale = trovaVoceListino(materialeMatch);
        if(materiale && !righe.some(r => r.nome.toLowerCase().includes(materialeMatch))){
          righe.push({ ...materiale, qta:1, rigaId:'r'+Date.now()+'_wfm', origine:'regola-automatica' });
          aggiunti++;
        }
      }
    }
  }

  WIZARD_PROCEDURE.forEach((o, idx) => {
    const check = document.getElementById(`wizProc${idx}`);
    if(check && check.checked){
      const voce = trovaVoceListino(o.match);
      const qta = parseFloat(document.getElementById(`wizProcQty${idx}`).value) || 0;
      if(voce && qta > 0){
        righe.push({ ...voce, qta, rigaId:'r'+Date.now()+'_wp'+idx });
        aggiunti++;
      }
    }
  });
  const gasCheck = document.getElementById('wizGasCheck');
  if(gasCheck && gasCheck.checked){
    const tipoGas = document.getElementById('wizGasTipo').value;
    const kg = parseFloat(document.getElementById('wizGasKg').value) || 0;
    const voce = trovaVoceListino(tipoGas);
    if(voce && kg > 0){
      righe.push({ ...voce, qta:kg, rigaId:'r'+Date.now()+'_wg' });
      aggiunti++;
    }
  }
  if(aggiunti > 0){
    renderRighe();
    updateFiscal();
    renderSelMacchina();
    renderMotoreRegole();
  } else {
    alert('Nessuna voce trovata nel listino tra quelle selezionate. Aggiungile prima dal listino in Impostazioni.');
  }
}

// ---------- RIGHE DEL PREVENTIVO CORRENTE ----------
let editingRigaPreventivoId = null;

function aggiungiRiga(){
  const sel = document.getElementById('selVoce');
  const id = sel.value;
  const qta = parseFloat(document.getElementById('selQta').value) || 0;
  const item = listino.find(i => i.id === id);
  if(!item || qta <= 0) return;
  righe.push({ ...item, qta, rigaId: 'r'+Date.now() });
  renderRighe();
  updateFiscal();
}

function rimuoviRiga(rigaId){
  righe = righe.filter(r => r.rigaId !== rigaId);
  preventivoCorrente.righe = righe;
  if(editingRigaPreventivoId === rigaId) editingRigaPreventivoId = null;
  renderRighe();
  updateFiscal();
}

function iniziaModificaRigaPreventivo(rigaId){
  editingRigaPreventivoId = rigaId;
  renderRighe();
}

function annullaModificaRigaPreventivo(){
  editingRigaPreventivoId = null;
  renderRighe();
}

function salvaModificaRigaPreventivo(rigaId){
  const item = righe.find(r => r.rigaId === rigaId);
  if(!item) return;
  const nome = document.getElementById(`editPrevNome-${rigaId}`).value.trim();
  const unita = document.getElementById(`editPrevUnita-${rigaId}`).value.trim();
  const qta = parseFloat(document.getElementById(`editPrevQta-${rigaId}`).value);
  const costo = parseFloat(document.getElementById(`editPrevCosto-${rigaId}`).value);
  const prezzo = parseFloat(document.getElementById(`editPrevPrezzo-${rigaId}`).value);
  if(!nome || !unita || !Number.isFinite(qta) || qta <= 0 || !Number.isFinite(costo) || costo < 0 || !Number.isFinite(prezzo) || prezzo < 0){
    alert('Controlla descrizione, unità, quantità, costo e prezzo della voce.');
    return;
  }
  item.nome = nome;
  item.unita = unita;
  item.qta = qta;
  item.costo = costo;
  item.prezzo = prezzo;
  editingRigaPreventivoId = null;
  preventivoCorrente.righe = righe;
  renderRighe();
  updateFiscal();
}

function renderRighe(){
  const box = document.getElementById('righeTable');
  box.innerHTML = righe.map(r => {
    if(r.rigaId === editingRigaPreventivoId){
      const costo = Number.isFinite(r.costo) ? r.costo : r.prezzo;
      return `
      <div class="list-row edit-row quote-edit-row">
        <input type="text" class="edit-input nome-input" id="editPrevNome-${r.rigaId}" value="${r.nome}" title="Descrizione">
        <input type="text" class="edit-input unit-input" id="editPrevUnita-${r.rigaId}" value="${r.unita}" title="Unità">
        <input type="number" min="0.01" step="0.5" class="edit-input num-input" id="editPrevQta-${r.rigaId}" value="${r.qta}" title="Quantità">
        <input type="number" min="0" step="0.01" class="edit-input num-input" id="editPrevCosto-${r.rigaId}" value="${costo.toFixed(2)}" title="Costo unitario">
        <input type="number" min="0" step="0.01" class="edit-input num-input" id="editPrevPrezzo-${r.rigaId}" value="${r.prezzo.toFixed(2)}" title="Prezzo vendita unitario">
        <button onclick="salvaModificaRigaPreventivo('${r.rigaId}')" title="Salva">✓</button>
        <button onclick="annullaModificaRigaPreventivo()" title="Annulla">✕</button>
      </div>`;
    }
    return `
    <div class="list-row">
      <span class="nome">${r.nome}</span>
      <span class="dettaglio">${r.qta} ${r.unita} × €${r.prezzo.toFixed(2)}</span>
      <span class="subtot">€ ${(r.qta * r.prezzo).toFixed(2)}</span>
      <button onclick="iniziaModificaRigaPreventivo('${r.rigaId}')" title="Modifica riga">✎</button>
      <button onclick="rimuoviRiga('${r.rigaId}')" title="Rimuovi riga">×</button>
    </div>`;
  }).join('');
}

function onTariffaChange(){
  updateFiscal();
}

// ---------- MODELLO E MOTORE ECONOMICO ----------
function leggiNumero(id){
  const valore = parseFloat(document.getElementById(id)?.value);
  return Number.isFinite(valore) && valore >= 0 ? valore : 0;
}

function sincronizzaPreventivoCorrenteDaUI(){
  preventivoCorrente.cliente = {
    id: clienteSelezionatoId,
    nome: document.getElementById('client').value.trim() || 'Cliente',
    tipo: document.getElementById('tipoCliente').value,
    telefono: document.getElementById('clienteTelefono').value.trim(),
    email: document.getElementById('clienteEmail').value.trim(),
    indirizzo: document.getElementById('clienteIndirizzo').value.trim(),
    codiceFiscalePiva: document.getElementById('clientePivaCf').value.trim(),
    luogoIntervento: document.getElementById('luogoIntervento').value.trim()
  };
  preventivoCorrente.intervento = {
    ...preventivoCorrente.intervento,
    ristrutturazione: document.getElementById('ristrutturazione').value === 'si'
  };
  preventivoCorrente.righe = righe;
  preventivoCorrente.macchinari = macchineScelte;
  preventivoCorrente.manodopera = [
    {
      id:'installatore-1',
      ruolo:'Primo installatore',
      ore: leggiNumero('oreLavoro'),
      tariffaVendita: leggiNumero('tariffaOraria'),
      costoOrario: 0
    },
    {
      id:'installatore-2',
      ruolo:'Secondo installatore',
      ore: leggiNumero('oreSecondoInstallatore'),
      tariffaVendita: leggiNumero('tariffaSecondoInstallatore'),
      costoOrario: 0
    }
  ];
  preventivoCorrente.note = document.getElementById('notes').value.trim();
  preventivoCorrente.updatedAt = new Date().toISOString();
  return preventivoCorrente;
}

function calcolaMotoreEconomico(preventivo, profiloTecnico){
  const materiali = preventivo.righe.reduce((sum, r) => sum + (r.qta * r.prezzo), 0);
  const costoMateriali = preventivo.righe.reduce((sum, r) => sum + (r.qta * (r.costo ?? r.prezzo)), 0);
  const macchineVendita = preventivo.macchinari.reduce((sum, m) => sum + (m.qta * m.prezzoVendita), 0);
  const macchineCosto = preventivo.macchinari.reduce((sum, m) => sum + (m.qta * m.costoReale), 0);

  const operatori = preventivo.manodopera.map(op => ({
    ...op,
    ricavo: op.ore * op.tariffaVendita,
    costo: op.ore * (op.costoOrario || 0)
  }));
  const manodopera = operatori.reduce((sum, op) => sum + op.ricavo, 0);
  const costoManodopera = operatori.reduce((sum, op) => sum + op.costo, 0);
  const imponibile = materiali + manodopera + macchineVendita;
  const regime = profiloTecnico.regime || 'forfettario';
  const cliente = preventivo.cliente.tipo;
  const ristrutturazione = !!preventivo.intervento.ristrutturazione;

  let iva = 0, ritenuta = 0, bollo = 0, totaleFattura = 0, nettoIncasso = 0;
  const note = [];
  const aliquotaIva = ristrutturazione ? 0.10 : 0.22;

  if(regime === 'forfettario'){
    totaleFattura = imponibile;
    nettoIncasso = imponibile;
    if(imponibile > 77.47){
      bollo = 2;
      totaleFattura += bollo;
      nettoIncasso += bollo;
      note.push('Marca da bollo di 2€ dovuta in fattura (importo > 77,47€), a carico del cliente salvo diverso accordo.');
    }
    note.push('Operazione senza applicazione IVA ai sensi del regime forfettario (art.1 c.54-89 L.190/2014).');
    note.push('Nessuna ritenuta d\'acconto: i contribuenti in regime forfettario non sono soggetti a ritenuta.');
    if(ristrutturazione){
      note.push('Possibile detrazione fiscale del cliente da verificare caso per caso.');
    }
  } else {
    iva = imponibile * aliquotaIva;
    totaleFattura = imponibile + iva;
    note.push(ristrutturazione ? 'IVA agevolata al 10%: requisiti da verificare.' : 'IVA ordinaria al 22%.');
    if(cliente === 'azienda'){
      ritenuta = imponibile * 0.20;
      nettoIncasso = totaleFattura - ritenuta;
      note.push('Ritenuta d\'acconto del 20% applicata dal cliente in qualità di sostituto d\'imposta.');
    } else {
      nettoIncasso = totaleFattura;
    }
  }

  return {
    materiali, costoMateriali, macchineVendita, macchineCosto,
    operatori, manodopera, costoManodopera, imponibile,
    iva, ritenuta, bollo, totaleFattura, nettoIncasso,
    note, regime, cliente, ristrutturazione, aliquotaIva
  };
}

// ---------- MOTORE DI REGOLE INTELLIGENTI ----------
function numeroPotenza(valore){
  const n = parseFloat(String(valore || '').replace(/[^0-9.]/g,''));
  return Number.isFinite(n) ? n : 0;
}

function configurazioneAttesa(preventivo = preventivoCorrente){
  const cfg = identificaConfigurazioneDaRighe(preventivo);
  return {
    tipo: cfg.tipo,
    interneAttese: cfg.interneAttese,
    esterneAttese: cfg.tipo ? 1 : null
  };
}

function normalizzaGruppoCompatibilita(valore){
  return String(valore || '').trim().toUpperCase();
}

function valutaCompatibilitaCodici(macchine){
  const errori = [];
  const avvisi = [];
  const interne = macchine.filter(m => (m.tipo || 'interna') === 'interna');
  const esterne = macchine.filter(m => m.tipo === 'esterna');
  if(!interne.length || !esterne.length) return { errori, avvisi };

  const esterna = esterne[0];
  const gruppoEsterna = normalizzaGruppoCompatibilita(esterna.gruppoCompatibilita);
  interne.forEach(interna => {
    const gruppoInterna = normalizzaGruppoCompatibilita(interna.gruppoCompatibilita);
    const descrInterna = interna.codiceProdotto || interna.modello;
    const descrEsterna = esterna.codiceProdotto || esterna.modello;
    const entrambiVerificati = Boolean(interna.compatibilitaVerificata && esterna.compatibilitaVerificata);

    if(gruppoInterna && gruppoEsterna && gruppoInterna !== gruppoEsterna){
      const messaggio = `${descrInterna} (${gruppoInterna}) non appartiene allo stesso gruppo di ${descrEsterna} (${gruppoEsterna}).`;
      avvisi.push(messaggio + (entrambiVerificati ? ' Verifica la combinazione prima dell’ordine.' : ' Dato tecnico non verificato.'));
    } else if(gruppoInterna && gruppoEsterna && !entrambiVerificati){
      avvisi.push(`La combinazione ${descrInterna} / ${descrEsterna} non risulta verificata: controllala prima dell’ordine.`);
    }
  });
  return { errori:[...new Set(errori)], avvisi:[...new Set(avvisi)] };
}

function verificaCompatibilitaNuovaMacchina(macchina, qta=1){
  const errori = [];
  const avvisi = [];
  const cfg = configurazioneAttesa();
  const tipo = macchina.tipo || 'interna';
  const marcaPresente = macchineScelte[0]?.marca;
  if(marcaPresente && macchina.marca !== marcaPresente){
    errori.push(`Le unità selezionate sono ${marcaPresente}: non puoi aggiungere una macchina ${macchina.marca}.`);
  }

  const interne = macchineScelte.filter(m => (m.tipo || 'interna') === 'interna').reduce((s,m) => s + Number(m.qta||0), 0);
  const esterne = macchineScelte.filter(m => m.tipo === 'esterna').reduce((s,m) => s + Number(m.qta||0), 0);
  if(cfg.interneAttese && tipo === 'interna' && interne + qta > cfg.interneAttese){
    errori.push(`Configurazione ${cfg.tipo}: massimo ${cfg.interneAttese} unità interne.`);
  }
  if(cfg.esterneAttese && tipo === 'esterna' && esterne + qta > cfg.esterneAttese){
    errori.push(`Configurazione ${cfg.tipo}: è prevista una sola unità esterna.`);
  }
  if(!cfg.tipo) avvisi.push('Non è ancora stata scelta una configurazione mono, dual o trial.');

  const candidate = {
    ...macchina,
    qta,
    tipo: macchina.tipo || 'interna',
    codiceProdotto: macchina.codiceProdotto || '',
    gruppoCompatibilita: macchina.gruppoCompatibilita || '',
    compatibilitaVerificata: Boolean(macchina.compatibilitaVerificata)
  };
  const compatCodici = valutaCompatibilitaCodici([...macchineScelte, candidate]);
  errori.push(...compatCodici.errori);
  avvisi.push(...compatCodici.avvisi);
  return { errori:[...new Set(errori)], avvisi:[...new Set(avvisi)] };
}

function analizzaRegoleImpianto(preventivo = sincronizzaPreventivoCorrenteDaUI()){
  const errori = [];
  const avvisi = [];
  const suggerimenti = [];
  const cfg = configurazioneAttesa(preventivo);
  const interne = preventivo.macchinari.filter(m => (m.tipo || 'interna') === 'interna');
  const esterne = preventivo.macchinari.filter(m => m.tipo === 'esterna');
  const qtaInterne = interne.reduce((s,m) => s + Number(m.qta||0),0);
  const qtaEsterne = esterne.reduce((s,m) => s + Number(m.qta||0),0);
  const marche = [...new Set(preventivo.macchinari.map(m => m.marca).filter(Boolean))];

  if(!cfg.tipo) suggerimenti.push('Scegli prima il tipo di installazione: mono, dual o trial.');
  if(cfg.interneAttese != null){
    if(qtaInterne < cfg.interneAttese) suggerimenti.push(`Aggiungi ${cfg.interneAttese-qtaInterne} unità interna/e per completare il ${cfg.tipo}.`);
    if(qtaInterne > cfg.interneAttese) errori.push(`Il ${cfg.tipo} contiene troppe unità interne: ${qtaInterne} invece di ${cfg.interneAttese}.`);
    if(qtaEsterne === 0) suggerimenti.push('Aggiungi un’unità esterna compatibile.');
    if(qtaEsterne > 1) errori.push(`Il ${cfg.tipo} contiene ${qtaEsterne} unità esterne; ne è prevista una.`);
  }
  if(marche.length > 1) errori.push(`Sono presenti marche diverse nello stesso sistema: ${marche.join(', ')}.`);

  if(interne.length && esterne.length){
    const potenzaInterne = interne.reduce((s,m) => s + numeroPotenza(m.potenza)*Number(m.qta||0),0);
    const potenzaEsterna = esterne.reduce((s,m) => s + numeroPotenza(m.potenza)*Number(m.qta||0),0);
    if(potenzaEsterna && potenzaInterne && potenzaEsterna < potenzaInterne * 0.70){
      avvisi.push(`Potenza nominale esterna (${potenzaEsterna} BTU) molto inferiore alla somma delle interne (${potenzaInterne} BTU).`);
    }
  }

  const compatCodici = valutaCompatibilitaCodici(preventivo.macchinari);
  errori.push(...compatCodici.errori);
  avvisi.push(...compatCodici.avvisi);

  const testoRighe = preventivo.righe.map(r => r.nome.toLowerCase()).join(' | ');
  if(testoRighe.includes('montaggio staffe') && !testoRighe.includes('staffe di fissaggio')) suggerimenti.push('Aggiungi anche il materiale “Staffe di fissaggio unità esterna”.');
  if(testoRighe.includes('montaggio basi') && !testoRighe.includes('base per unità esterna')) suggerimenti.push('Aggiungi anche il materiale “Base per unità esterna”.');
  if(testoRighe.includes('montaggio piedini') && !testoRighe.includes('piedini antivibranti')) suggerimenti.push('Aggiungi anche i piedini antivibranti.');

  return { errori, avvisi, suggerimenti, configurazione:cfg };
}

function aggiungiVoceRegola(match, suffisso){
  const voce = trovaVoceListino(match);
  if(!voce) return false;
  const gia = righe.some(r => r.nome.toLowerCase().includes(match));
  if(gia) return false;
  righe.push({ ...voce, qta:1, rigaId:`r${Date.now()}_${suffisso}`, origine:'regola-automatica' });
  return true;
}

function applicaRegoleAutomatiche(){
  const testo = righe.map(r => r.nome.toLowerCase()).join(' | ');
  let aggiunte = 0;
  if(testo.includes('montaggio staffe')) aggiunte += aggiungiVoceRegola('staffe di fissaggio unità esterna','auto_staffe') ? 1 : 0;
  if(testo.includes('montaggio basi')) aggiunte += aggiungiVoceRegola('base per unità esterna','auto_base') ? 1 : 0;
  if(testo.includes('montaggio piedini')) aggiunte += aggiungiVoceRegola('piedini antivibranti','auto_piedini') ? 1 : 0;
  renderRighe();
  updateFiscal();
  renderMotoreRegole();
  if(!aggiunte) alert('Nessuna voce automatica da aggiungere oppure le voci necessarie non sono presenti nel listino.');
}

function renderMotoreRegole(){
  const box = document.getElementById('rulesEngineBox');
  if(!box) return;
  const esito = analizzaRegoleImpianto();
  const items = [
    ...esito.errori.map(x => `❌ ${x}`),
    ...esito.avvisi.map(x => `⚠️ ${x}`),
    ...esito.suggerimenti.map(x => `💡 ${x}`)
  ];
  box.style.display = 'block';
  box.className = `rules-box ${esito.errori.length ? 'error' : (esito.avvisi.length || esito.suggerimenti.length ? 'warning' : 'ok')}`;
  box.innerHTML = `<div class="rules-head">Motore configurazione ${esito.configurazione.tipo ? '— '+esito.configurazione.tipo.toUpperCase() : ''}</div>`+
    (items.length ? `<ul class="rules-list">${items.map(x=>`<li>${x}</li>`).join('')}</ul>` : '<div style="font-size:12.5px;color:#D6DCE8;">Configurazione strutturalmente completa.</div>')+
    `<div class="rules-actions"><button class="btn-ghost" onclick="applicaRegoleAutomatiche()">Applica voci automatiche</button></div>`;
}

// ---------- MOTORE DI VALIDAZIONE ----------
function identificaConfigurazioneDaRighe(preventivo){
  const testo = preventivo.righe.map(r => r.nome.toLowerCase()).join(' ');
  if(testo.includes('trial')) return { tipo:'trial', interneAttese:3 };
  if(testo.includes('dual')) return { tipo:'dual', interneAttese:2 };
  if(testo.includes('mono')) return { tipo:'mono', interneAttese:1 };
  return { tipo:null, interneAttese:null };
}

function validaPreventivo(preventivo, calcoli){
  const errori = [];
  const avvisi = [];

  if(!preventivo.cliente.nome || preventivo.cliente.nome === 'Cliente'){
    avvisi.push('Inserisci il nome reale del cliente prima di salvare o inviare il documento.');
  }

  if(preventivo.righe.length === 0 && preventivo.macchinari.length === 0 && calcoli.manodopera === 0){
    errori.push('Il preventivo è vuoto: aggiungi almeno una voce, un macchinario o della manodopera.');
  }

  preventivo.righe.forEach(r => {
    const costo = Number(r.costo ?? r.prezzo);
    const prezzo = Number(r.prezzo);
    const qta = Number(r.qta);
    if(!Number.isFinite(qta) || qta <= 0) errori.push(`Quantità non valida per “${r.nome}”.`);
    if(!Number.isFinite(prezzo) || prezzo < 0) errori.push(`Prezzo non valido per “${r.nome}”.`);
    if(Number.isFinite(costo) && prezzo < costo) errori.push(`“${r.nome}” è venduto sotto costo (€${prezzo.toFixed(2)} contro €${costo.toFixed(2)}).`);
    if(!Number.isFinite(costo) || costo === 0) avvisi.push(`Costo non valorizzato per “${r.nome}”: il margine potrebbe essere sovrastimato.`);
  });

  preventivo.macchinari.forEach(m => {
    if(m.prezzoVendita < m.costoReale){
      errori.push(`${m.marca} ${m.modello} è venduto sotto costo.`);
    }
    if(!m.costoReale || m.costoReale <= 0){
      avvisi.push(`Costo mancante o nullo per ${m.marca} ${m.modello}.`);
    }
  });

  preventivo.manodopera.forEach(op => {
    if(op.ore > 0 && op.tariffaVendita <= 0) errori.push(`${op.ruolo}: sono presenti ore ma la tariffa è zero.`);
    if(op.tariffaVendita > 0 && op.ore <= 0) avvisi.push(`${op.ruolo}: tariffa inserita ma nessuna ora prevista.`);
  });

  const regole = analizzaRegoleImpianto(preventivo);
  errori.push(...regole.errori);
  avvisi.push(...regole.avvisi);

  const cfg = identificaConfigurazioneDaRighe(preventivo);
  const interne = preventivo.macchinari.filter(m => (m.tipo || 'interna') === 'interna').reduce((s,m) => s + m.qta, 0);
  const esterne = preventivo.macchinari.filter(m => m.tipo === 'esterna').reduce((s,m) => s + m.qta, 0);
  if(cfg.interneAttese && preventivo.macchinari.length > 0){
    if(interne !== cfg.interneAttese) avvisi.push(`Installazione ${cfg.tipo}: risultano ${interne} unità interne, ma normalmente ne servono ${cfg.interneAttese}.`);
    if(esterne < 1) avvisi.push(`Installazione ${cfg.tipo}: non è stata selezionata alcuna unità esterna.`);
    if(esterne > 1) avvisi.push(`Installazione ${cfg.tipo}: sono presenti ${esterne} unità esterne; verifica che sia corretto.`);
  }

  const costoTotale = calcoli.costoMateriali + calcoli.macchineCosto + calcoli.costoManodopera;
  const margineLordo = calcoli.imponibile - costoTotale;
  const marginePercentuale = calcoli.imponibile > 0 ? (margineLordo / calcoli.imponibile) * 100 : 0;
  if(calcoli.imponibile > 0 && margineLordo < 0) errori.push('Il preventivo genera una perdita economica stimata.');
  else if(calcoli.imponibile > 0 && marginePercentuale < 15) avvisi.push(`Margine lordo stimato basso: ${marginePercentuale.toFixed(1)}%.`);

  const canaline = preventivo.righe.filter(r => r.nome.toLowerCase().includes('canalina'));
  canaline.forEach(r => {
    if(r.qta <= 0) errori.push(`Inserisci i metri della voce “${r.nome}”.`);
  });

  return { valido: errori.length === 0, errori, avvisi, margineLordo, marginePercentuale };
}

function renderValidazione(esito){
  const box = document.getElementById('validationBox');
  if(!box) return;
  const elementi = [
    ...esito.errori.map(t => `❌ ${t}`),
    ...esito.avvisi.map(t => `⚠️ ${t}`)
  ];
  if(elementi.length === 0){
    box.className = 'validation-box show ok';
    box.innerHTML = '<div class="validation-head">✓ Controllo completato</div><div style="font-size:12.5px;color:#D6DCE8;">Nessun problema rilevato. Il preventivo è pronto per essere generato.</div>';
    return;
  }
  box.className = `validation-box show ${esito.errori.length ? 'error' : 'warning'}`;
  box.innerHTML = `<div class="validation-head">${esito.errori.length ? 'Controlli da correggere' : 'Controlli consigliati'}</div><ul class="validation-list">${elementi.map(t => `<li>${t}</li>`).join('')}</ul>`;
}

function eseguiValidazionePreventivo(){
  const preventivo = sincronizzaPreventivoCorrenteDaUI();
  const calcoli = calcolaMotoreEconomico(preventivo, profilo);
  preventivoCorrente.calcoli = calcoli;
  const esito = validaPreventivo(preventivo, calcoli);
  preventivoCorrente.validazione = esito;
  renderValidazione(esito);
  return esito;
}

function calcolaFiscale(){
  const preventivo = sincronizzaPreventivoCorrenteDaUI();
  const risultato = calcolaMotoreEconomico(preventivo, profilo);
  preventivoCorrente.calcoli = risultato;

  // Compatibilità temporanea con il resto dell'interfaccia e con il prompt IA.
  const primo = risultato.operatori[0];
  const secondo = risultato.operatori[1];
  return {
    ...risultato,
    ore: primo.ore,
    tariffaOraria: primo.tariffaVendita,
    oreSecondoInstallatore: secondo.ore,
    tariffaSecondoInstallatore: secondo.tariffaVendita,
    manodoperaPrimoInstallatore: primo.ricavo,
    manodoperaSecondoInstallatore: secondo.ricavo
  };
}

function updateFiscal(){
  const f = calcolaFiscale();
  const box = document.getElementById('fiscalNote');
  let html = `<div class="row"><span>Materiali (da listino)</span><span>€ ${f.materiali.toFixed(2)}</span></div>`;
  html += `<div class="row"><span>Primo installatore (${f.ore}h × €${f.tariffaOraria}/h)</span><span>€ ${f.manodoperaPrimoInstallatore.toFixed(2)}</span></div>`;
  if(f.oreSecondoInstallatore > 0 && f.tariffaSecondoInstallatore > 0) html += `<div class="row"><span>Secondo installatore (${f.oreSecondoInstallatore}h × €${f.tariffaSecondoInstallatore}/h)</span><span>€ ${f.manodoperaSecondoInstallatore.toFixed(2)}</span></div>`;
  if(f.macchineVendita > 0) html += `<div class="row"><span>Macchinari</span><span>€ ${f.macchineVendita.toFixed(2)}</span></div>`;
  html += `<div class="row"><span>Imponibile</span><span>€ ${f.imponibile.toFixed(2)}</span></div>`;
  if(f.iva > 0) html += `<div class="row"><span>IVA ${Math.round(f.aliquotaIva*100)}%</span><span>€ ${f.iva.toFixed(2)}</span></div>`;
  if(f.bollo > 0) html += `<div class="row"><span>Marca da bollo</span><span>€ ${f.bollo.toFixed(2)}</span></div>`;
  html += `<div class="row total"><span>Totale in fattura</span><span>€ ${f.totaleFattura.toFixed(2)}</span></div>`;
  if(f.ritenuta > 0) html += `<div class="row"><span>Ritenuta d'acconto 20%</span><span>− € ${f.ritenuta.toFixed(2)}</span></div>`;
  if(f.ritenuta > 0) html += `<div class="row total"><span>Netto che incassi</span><span>€ ${f.nettoIncasso.toFixed(2)}</span></div>`;
  box.innerHTML = html;
  renderMargine(f);

  document.getElementById('stepMaterialiTotale').textContent = `€ ${(f.materiali + f.manodopera).toFixed(2)}`;
  document.getElementById('stepMacchineTotale').textContent = f.macchineVendita > 0 ? `€ ${f.macchineVendita.toFixed(2)}` : 'nessuno';
  const esito = validaPreventivo(preventivoCorrente, f);
  preventivoCorrente.validazione = esito;
  renderValidazione(esito);
  renderMotoreRegole();
}

function renderMargine(f){
  const ricavoTotale = f.imponibile; // materiali (vendita) + manodopera + macchinari
  const margineMateriali = f.materiali - f.costoMateriali;
  const percRicarico = f.costoMateriali > 0 ? ((margineMateriali / f.costoMateriali) * 100) : 0;
  const margineMacchinari = f.macchineVendita - f.macchineCosto;
  const costoTotaleBeni = f.costoMateriali + f.macchineCosto;

  let stimaTasseContributi = 0;
  if(f.regime === 'forfettario'){
    const impFiscale = ricavoTotale * (profilo.coefficienteRedditivita / 100);
    stimaTasseContributi = impFiscale * ((profilo.impostaSostitutiva + profilo.inpsPercent) / 100);
  } else {
    stimaTasseContributi = ricavoTotale * (profilo.aliquotaOrdinariaStimata / 100);
  }

  const utileNetto = ricavoTotale - costoTotaleBeni - stimaTasseContributi;

  const content = document.getElementById('margineContent');
  content.innerHTML = `
    <div class="row"><span>Costo materiali (quanto paghi tu)</span><span>€ ${f.costoMateriali.toFixed(2)}</span></div>
    <div class="row"><span>Margine su materiali</span><span>€ ${margineMateriali.toFixed(2)} (+${percRicarico.toFixed(0)}%)</span></div>
    ${f.macchineVendita > 0 ? `<div class="row"><span>Costo macchinari (listino − sconto)</span><span>€ ${f.macchineCosto.toFixed(2)}</span></div>
    <div class="row"><span>Margine su macchinari</span><span>€ ${margineMacchinari.toFixed(2)}</span></div>` : ''}
    <div class="row"><span>Manodopera (ricavo puro)</span><span>€ ${f.manodopera.toFixed(2)}</span></div>
    <div class="row"><span>Ricavo totale del lavoro</span><span>€ ${ricavoTotale.toFixed(2)}</span></div>
    <div class="row"><span>Stima tasse + contributi</span><span>− € ${stimaTasseContributi.toFixed(2)}</span></div>
    <div class="row total"><span>Utile netto stimato</span><span>€ ${utileNetto.toFixed(2)}</span></div>
  `;

  const controls = document.getElementById('margineControls');
  if(f.regime === 'forfettario'){
    controls.innerHTML = `
      <div class="ctrl">
        <label>COEFF. REDDITIVITÀ %</label>
        <input type="number" value="${profilo.coefficienteRedditivita}" min="0" max="100" onchange="aggiornaParamFiscale('coefficienteRedditivita', this.value)">
      </div>
      <div class="ctrl">
        <label>IMPOSTA SOSTITUTIVA %</label>
        <select onchange="aggiornaParamFiscale('impostaSostitutiva', this.value)">
          <option value="15" ${profilo.impostaSostitutiva==15?'selected':''}>15% (standard)</option>
          <option value="5" ${profilo.impostaSostitutiva==5?'selected':''}>5% (nuova attività, primi 5 anni)</option>
        </select>
      </div>
      <div class="ctrl">
        <label>INPS STIMATO %</label>
        <input type="number" value="${profilo.inpsPercent}" min="0" max="100" onchange="aggiornaParamFiscale('inpsPercent', this.value)">
      </div>
    `;
  } else {
    controls.innerHTML = `
      <div class="ctrl">
        <label>ALIQUOTA STIMATA IRPEF+INPS %</label>
        <input type="number" value="${profilo.aliquotaOrdinariaStimata}" min="0" max="100" onchange="aggiornaParamFiscale('aliquotaOrdinariaStimata', this.value)">
      </div>
    `;
  }
}

async function aggiornaParamFiscale(campo, valore){
  profilo[campo] = parseFloat(valore) || 0;
  await salvaProfilo();
  updateFiscal();
}

function mostraStep(nome){
  document.getElementById('stepMateriali').style.display = nome === 'materiali' ? 'block' : 'none';
  document.getElementById('stepMacchine').style.display = nome === 'macchine' ? 'block' : 'none';
  document.getElementById('stepBtnMateriali').classList.toggle('active', nome === 'materiali');
  document.getElementById('stepBtnMacchine').classList.toggle('active', nome === 'macchine');
  if(nome === 'macchine') renderSelMacchina();
}

function mostraScheda(nome){
  const setup = document.getElementById('scheda-setup');
  const clientiTab = document.getElementById('scheda-clienti');
  const preventivo = document.getElementById('scheda-preventivo');
  const archivio = document.getElementById('scheda-archivio');
  const macchinariTab = document.getElementById('scheda-macchinari');
  const btnSetup = document.getElementById('tabBtnSetup');
  const btnClienti = document.getElementById('tabBtnClienti');
  const btnPreventivo = document.getElementById('tabBtnPreventivo');
  const btnArchivio = document.getElementById('tabBtnArchivio');
  const btnMacchinari = document.getElementById('tabBtnMacchinari');
  setup.classList.toggle('active', nome === 'setup');
  clientiTab.classList.toggle('active', nome === 'clienti');
  preventivo.classList.toggle('active', nome === 'preventivo');
  archivio.classList.toggle('active', nome === 'archivio');
  macchinariTab.classList.toggle('active', nome === 'macchinari');
  btnSetup.classList.toggle('active', nome === 'setup');
  btnClienti.classList.toggle('active', nome === 'clienti');
  btnPreventivo.classList.toggle('active', nome === 'preventivo');
  btnArchivio.classList.toggle('active', nome === 'archivio');
  btnMacchinari.classList.toggle('active', nome === 'macchinari');
  if(nome === 'archivio') renderArchivio();
  if(nome === 'clienti') renderClienti();
}

Promise.all([caricaProfilo(), caricaListino(), caricaArchivio(), caricaMacchinari(), caricaClienti()]).then(() => {
  updateFiscal();
  // se il profilo ha già dei dati, l'installatore probabilmente vuole fare un preventivo, non riconfigurare
  const profiloGiaConfigurato = !!(profilo.ragioneSociale || profilo.piva);
  mostraScheda(profiloGiaConfigurato ? 'preventivo' : 'setup');
});


// ---------- PDF PROFESSIONALE ----------
function pdfValuta(valore){
  return `EUR ${Number(valore || 0).toFixed(2)}`;
}

function pdfTestoSicuro(valore, fallback='N/D'){
  const testo = String(valore ?? '').trim();
  return testo || fallback;
}

function pdfNomeFile(){
  const numero = (document.getElementById('docnum').textContent || 'preventivo')
    .replace(/^N\.\s*/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-');
  const cliente = (preventivoCorrente.cliente?.nome || 'cliente')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 45);
  return `Preventivo_${numero}_${cliente || 'cliente'}.pdf`;
}

function aggiungiFooterPDF(doc){
  const pagine = doc.getNumberOfPages();
  for(let pagina = 1; pagina <= pagine; pagina++){
    doc.setPage(pagina);
    const altezza = doc.internal.pageSize.getHeight();
    const larghezza = doc.internal.pageSize.getWidth();
    doc.setDrawColor(215, 215, 215);
    doc.line(15, altezza - 15, larghezza - 15, altezza - 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(110, 110, 110);
    doc.text(`Pagina ${pagina} di ${pagine}`, larghezza - 15, altezza - 9, {align:'right'});
    doc.text('Preventivo valido 30 giorni salvo diversa indicazione.', 15, altezza - 9);
  }
}

async function generaPDFProfessionale(){
  const output = document.getElementById('output');
  const testoGenerato = output.innerText.trim();
  if(!testoGenerato || output.querySelector('.placeholder-text')){
    alert('Genera prima il preventivo, poi scarica il PDF.');
    return;
  }
  if(!window.jspdf?.jsPDF){
    alert('Il generatore PDF non è stato caricato. Controlla la connessione e ricarica la pagina.');
    return;
  }

  sincronizzaPreventivoCorrenteDaUI();
  const f = calcolaFiscale();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({orientation:'portrait', unit:'mm', format:'a4', compress:true});
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  const numeroDoc = document.getElementById('docnum').textContent || 'N. -';
  const dataDocumento = new Date().toLocaleDateString('it-IT');
  const cliente = preventivoCorrente.cliente || {};

  // Intestazione aziendale
  doc.setFillColor(27, 42, 74);
  doc.rect(0, 0, pageWidth, 38, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(pdfTestoSicuro(profilo.ragioneSociale, 'Preventivo professionale'), margin, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const datiAzienda = [
    profilo.piva ? `P.IVA ${profilo.piva}` : '',
    profilo.telefono || '',
    profilo.email || ''
  ].filter(Boolean).join('  |  ');
  if(datiAzienda) doc.text(datiAzienda, margin, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('PREVENTIVO', pageWidth - margin, 14, {align:'right'});
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(numeroDoc, pageWidth - margin, 22, {align:'right'});
  doc.text(dataDocumento, pageWidth - margin, 28, {align:'right'});

  let y = 48;
  // Cliente e luogo intervento
  doc.setTextColor(27, 42, 74);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('DESTINATARIO', margin, y);
  y += 5;
  doc.setTextColor(45, 45, 45);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const righeCliente = [
    pdfTestoSicuro(cliente.nome, 'Cliente'),
    cliente.codiceFiscalePiva ? `C.F./P.IVA: ${cliente.codiceFiscalePiva}` : '',
    cliente.indirizzo || '',
    [cliente.telefono, cliente.email].filter(Boolean).join('  |  '),
    (cliente.luogoIntervento && cliente.luogoIntervento !== cliente.indirizzo) ? `Luogo intervento: ${cliente.luogoIntervento}` : ''
  ].filter(Boolean);
  righeCliente.forEach(r => { doc.text(r, margin, y); y += 4.5; });
  y += 4;

  // Descrizione sintetica generata dall'IA
  doc.setTextColor(27, 42, 74);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('OGGETTO E DESCRIZIONE', margin, y);
  y += 5;
  doc.setTextColor(45, 45, 45);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  const descrizione = doc.splitTextToSize(testoGenerato, contentWidth);
  // Limita la descrizione introduttiva per evitare di duplicare nel PDF tutte le cifre già tabellate.
  const descrizioneBreve = descrizione.slice(0, 18);
  doc.text(descrizioneBreve, margin, y);
  y += descrizioneBreve.length * 4.2 + 4;

  const body = [];
  righe.forEach(r => body.push([
    r.nome,
    `${Number(r.qta).toFixed(2)} ${r.unita}`,
    pdfValuta(r.prezzo),
    pdfValuta(r.qta * r.prezzo)
  ]));
  macchineScelte.forEach(m => body.push([
    `${m.marca} ${m.modello} (${m.potenza} BTU)`,
    `${m.qta} pz`,
    pdfValuta(m.prezzoVendita),
    pdfValuta(m.qta * m.prezzoVendita)
  ]));
  f.operatori.filter(o => o.ore > 0 && o.tariffaVendita > 0).forEach(o => body.push([
    o.ruolo || 'Manodopera',
    `${Number(o.ore).toFixed(2)} h`,
    pdfValuta(o.tariffaVendita),
    pdfValuta(o.ricavo)
  ]));

  doc.autoTable({
    startY: y,
    head: [['Descrizione', 'Quantità', 'Prezzo unitario', 'Totale']],
    body,
    theme: 'grid',
    margin: {left:margin, right:margin, bottom:24},
    styles: {font:'helvetica', fontSize:8.6, cellPadding:2.4, textColor:[45,45,45], lineColor:[220,220,220]},
    headStyles: {fillColor:[27,42,74], textColor:[255,255,255], fontStyle:'bold'},
    columnStyles: {0:{cellWidth:88}, 1:{cellWidth:27, halign:'right'}, 2:{cellWidth:34, halign:'right'}, 3:{cellWidth:34, halign:'right'}},
    didDrawPage: () => {}
  });

  y = doc.lastAutoTable.finalY + 7;
  const pageHeight = doc.internal.pageSize.getHeight();
  if(y > pageHeight - 72){ doc.addPage(); y = 20; }

  const riepilogo = [
    ['Imponibile', pdfValuta(f.imponibile)],
    ...(f.iva > 0 ? [[`IVA ${Math.round(f.aliquotaIva * 100)}%`, pdfValuta(f.iva)]] : []),
    ...(f.bollo > 0 ? [['Marca da bollo', pdfValuta(f.bollo)]] : []),
    ['TOTALE PREVENTIVO', pdfValuta(f.totaleFattura)],
    ...(f.ritenuta > 0 ? [['Ritenuta d’acconto', `- ${pdfValuta(f.ritenuta)}`], ['Netto da corrispondere', pdfValuta(f.nettoIncasso)]] : [])
  ];
  doc.autoTable({
    startY:y,
    body:riepilogo,
    theme:'plain',
    margin:{left:105, right:margin, bottom:24},
    styles:{font:'helvetica', fontSize:9.5, cellPadding:2, textColor:[35,35,35]},
    columnStyles:{0:{fontStyle:'bold'}, 1:{halign:'right'}},
    didParseCell(data){
      if(data.row.index === riepilogo.findIndex(r => r[0] === 'TOTALE PREVENTIVO')){
        data.cell.styles.fillColor = [47,107,94];
        data.cell.styles.textColor = [255,255,255];
        data.cell.styles.fontStyle = 'bold';
      }
    }
  });

  y = doc.lastAutoTable.finalY + 9;
  if(y > pageHeight - 55){ doc.addPage(); y = 20; }
  doc.setTextColor(27,42,74);
  doc.setFont('helvetica','bold');
  doc.setFontSize(10.5);
  doc.text('CONDIZIONI', margin, y);
  y += 5;
  doc.setTextColor(65,65,65);
  doc.setFont('helvetica','normal');
  doc.setFontSize(8.8);
  const condizioni = [
    'Validità del preventivo: 30 giorni dalla data di emissione.',
    ...(f.note || []),
    preventivoCorrente.note ? `Note: ${preventivoCorrente.note}` : ''
  ].filter(Boolean).join('\n');
  doc.text(doc.splitTextToSize(condizioni, contentWidth), margin, y);

  aggiungiFooterPDF(doc);
  doc.setProperties({
    title: `${numeroDoc} - ${pdfTestoSicuro(cliente.nome, 'Cliente')}`,
    subject: 'Preventivo',
    author: pdfTestoSicuro(profilo.ragioneSociale, 'Tecnico installatore'),
    creator: 'Preventivi.'
  });
  doc.save(pdfNomeFile());
}

async function generate(){
  const btn = document.getElementById('genBtn');
  const output = document.getElementById('output');
  const stamp = document.getElementById('stamp');
  const notes = document.getElementById('notes').value.trim();
  const client = document.getElementById('client').value.trim() || 'Cliente';
  const f = calcolaFiscale();
  const validazione = validaPreventivo(preventivoCorrente, f);
  preventivoCorrente.validazione = validazione;
  renderValidazione(validazione);
  if(!validazione.valido){
    output.innerHTML = '<span class="placeholder-text">Correggi gli errori indicati nel controllo preventivo prima di generare il documento.</span>';
    document.getElementById('validationBox')?.scrollIntoView({behavior:'smooth', block:'center'});
    return;
  }
  if(validazione.avvisi.length > 0 && !window.confirm('Sono presenti avvisi non bloccanti. Vuoi generare comunque il preventivo?')) return;
  preventivoCorrente.stato = 'pronto';
  const regimeLabel = f.regime === 'forfettario' ? 'forfettario' : 'ordinario';

  if(righe.length === 0 && f.manodopera === 0 && macchineScelte.length === 0){
    output.innerHTML = '<span class="placeholder-text">Aggiungi almeno una voce dal listino, delle ore di manodopera, o un macchinario.</span>';
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Genero…';
  stamp.classList.remove('show');
  output.innerHTML = '<span class="loading-dots">Sto scrivendo il preventivo…</span>';

  document.getElementById('docnum').textContent = await prossimoNumeroDoc();

  const vociMateriali = righe.length > 0
    ? righe.map(r => `- ${r.nome}: ${r.qta} ${r.unita} × €${r.prezzo.toFixed(2)} = €${(r.qta*r.prezzo).toFixed(2)}`).join('\n')
    : '(nessuna voce materiale, solo manodopera)';

  const vociMacchinari = macchineScelte.length > 0
    ? macchineScelte.map(m => `- ${m.marca} ${m.modello} (${m.potenza} BTU): ${m.qta} × €${m.prezzoVendita.toFixed(2)} = €${(m.qta*m.prezzoVendita).toFixed(2)}`).join('\n')
    : '(nessun macchinario in questo preventivo)';

  const datiFiscali = `
Voci materiali (usa questi nomi e quantità esatti, sono reali):
${vociMateriali}

Macchinari venduti in questo preventivo (usa questi nomi, marche e prezzi esatti, sono reali):
${vociMacchinari}

- Totale materiali: € ${f.materiali.toFixed(2)}
- Totale macchinari: € ${f.macchineVendita.toFixed(2)}
- Primo installatore: ${f.ore} ore × € ${f.tariffaOraria}/h = € ${f.manodoperaPrimoInstallatore.toFixed(2)}
${f.oreSecondoInstallatore > 0 && f.tariffaSecondoInstallatore > 0 ? `- Secondo installatore: ${f.oreSecondoInstallatore} ore × € ${f.tariffaSecondoInstallatore}/h = € ${f.manodoperaSecondoInstallatore.toFixed(2)}` : ''}
- Totale manodopera: € ${f.manodopera.toFixed(2)}
- Imponibile totale: € ${f.imponibile.toFixed(2)}
${f.iva > 0 ? `- IVA ${Math.round(f.aliquotaIva*100)}%: € ${f.iva.toFixed(2)}` : ''}
${f.bollo > 0 ? `- Marca da bollo: € ${f.bollo.toFixed(2)}` : ''}
- Totale in fattura: € ${f.totaleFattura.toFixed(2)}
${f.ritenuta > 0 ? `- Ritenuta d'acconto 20%: € ${f.ritenuta.toFixed(2)}\n- Netto che il professionista incassa: € ${f.nettoIncasso.toFixed(2)}` : ''}
Note fiscali obbligatorie da includere nel senso, non i numeri esatti: ${f.note.join(' ')}`;

  const prompt = `Sei un assistente che scrive preventivi professionali per un tecnico installatore italiano (elettricista, climatizzazione o idraulico) con partita IVA in regime "${regimeLabel}".
Dati del tecnico che emette il preventivo: ${profilo.ragioneSociale || '(nome non specificato)'}${profilo.piva ? `, P.IVA ${profilo.piva}` : ''}${profilo.telefono ? `, tel. ${profilo.telefono}` : ''}${profilo.email ? `, email ${profilo.email}` : ''}.
Cliente: ${client}
Tipo cliente: ${preventivoCorrente.cliente.tipo}
Telefono: ${preventivoCorrente.cliente.telefono || 'N/D'}
Email: ${preventivoCorrente.cliente.email || 'N/D'}
Indirizzo cliente: ${preventivoCorrente.cliente.indirizzo || 'N/D'}
Luogo intervento: ${preventivoCorrente.cliente.luogoIntervento || preventivoCorrente.cliente.indirizzo || 'N/D'}
Note di contesto del tecnico: "${notes}"

Questi sono gli UNICI dati su voci, quantità, prezzi e fiscalità corretti, calcolati esternamente da un listino reale. NON inventare altre voci, NON ricalcolare i numeri, usali esattamente come sono scritti:
${datiFiscali}

Scrivi un preventivo professionale in italiano, pronto per essere consegnato al cliente. Includi:
- Breve introduzione (1-2 frasi)
- Descrizione tecnica dell'intervento basata sulle note di contesto (eventuali normative di riferimento se pertinenti, es. CEI per impianti elettrici)
- Elenco voci materiali con quantità e prezzi ESATTI come forniti sopra
- Elenco macchinari venduti (marca, modello, potenza, prezzo) ESATTI come forniti sopra, se presenti
- Manodopera con ore e tariffa come fornite
- Tempistiche di esecuzione se deducibili dalle note
- La sezione fiscale finale (IVA/regime/ritenuta/bollo) con le cifre fornite, in modo leggibile
- Le note fiscali obbligatorie fornite sopra, riformulate in linguaggio naturale ma senza alterare il significato
- Validità del preventivo (30 giorni)

Rispondi SOLO con il testo del preventivo, senza intestazioni tipo "Ecco il preventivo:", senza markdown, testo semplice pronto per essere letto.`;

  try{
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt })
    });
    const data = await response.json();
    if(!response.ok) throw new Error(data.error || 'Generazione non disponibile');
    const text = (data.text || '').trim();
    output.textContent = text;
    stamp.classList.add('show');
  }catch(err){
    output.innerHTML = '<span class="placeholder-text">Errore nella generazione. Riprova tra poco.</span>';
    console.error(err);
  }finally{
    btn.disabled = false;
    btn.textContent = 'Genera preventivo →';
  }
}
