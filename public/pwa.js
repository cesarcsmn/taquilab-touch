'use strict';

let pwaRegistration = null, updateInProgress = false, updateReloading = false;

async function requestPersistentStorage() {
  try {
    if (!navigator.storage?.persist) return status('Este navegador gerencia o armazenamento automaticamente. Mantenha um backup JSON fora do aplicativo.');
    const granted = await navigator.storage.persisted() || await navigator.storage.persist();
    status(granted ? 'Armazenamento persistente concedido. Continue exportando backups regularmente.' : 'O navegador não concedeu a proteção. Seus dados continuam salvos; mantenha um backup JSON externo.');
  } catch (error) { reportError(error); }
}

function showUpdate() {
  if (!pwaRegistration?.waiting || !navigator.serviceWorker.controller) return;
  $('updateNotice').hidden = false;
}

function askWorker(worker, message) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => { channel.port1.close(); reject(Error('A atualização não respondeu. Seus dados foram mantidos. Tente novamente.')); }, 12000);
    channel.port1.onmessage = event => { clearTimeout(timeout); channel.port1.close(); resolve(event.data); };
    worker.postMessage(message, [channel.port2]);
  });
}

async function prepareUpdate() {
  await selectionQueue.catch(()=>{});
  await flushSave();
  await TouchStore.safetyCopy('antes-da-atualizacao');
  await TouchStore.setSetting('activeProject', activeId);
  const saved = await storageGet(activeId);
  if (editedIds.has(activeId) && TouchStore.stable(saved) !== TouchStore.stable(project)) {
    throw Error('O projeto aberto ainda não corresponde aos dados salvos. A atualização foi interrompida.');
  }
}

async function applyPwaUpdate() {
  if (interactionBusy || updateInProgress || !pwaRegistration?.waiting) return;
  updateInProgress = true;setBusy(true);$('applyUpdate').disabled = true;
  try {
    await prepareUpdate();
    const result = await askWorker(pwaRegistration.waiting, { type: 'ACTIVATE_SAVED_UPDATE' });
    if (!result.ok) throw Error(result.error || 'Feche as outras janelas deste aplicativo e tente atualizar novamente.');
    status('Dados salvos e verificados. Aplicando atualização…');
  } catch (error) {
    updateInProgress = false;setBusy(false);$('applyUpdate').disabled = false;reportError(error);
  }
}

async function setupPwa() {
  $('applyUpdate').onclick = applyPwaUpdate;
  if (!('serviceWorker' in navigator) || !window.isSecureContext || location.protocol === 'file:') return;
  navigator.serviceWorker.addEventListener('controllerchange', async () => {
    if (!updateInProgress || updateReloading) return;
    try {
      await flushSave();updateReloading = true;location.reload();
    } catch (error) { updateInProgress = false;setBusy(false);reportError(error); }
  });
  try {
    pwaRegistration = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
    showUpdate();
    pwaRegistration.addEventListener('updatefound', () => {
      const worker = pwaRegistration.installing;
      worker?.addEventListener('statechange', () => { if (worker.state === 'installed') {showUpdate();setTimeout(showUpdate,0);} });
    });
    navigator.serviceWorker.ready.then(async registration => {
      if (registration.scope !== pwaRegistration.scope) return;
      if (registration.active) {
        const result = await askWorker(registration.active, { type: 'CACHE_STATUS' });
        if (result.ok) $('installHelp').textContent = `Versão ${APP_VERSION}. Recursos disponíveis offline. iPhone: Safari → Compartilhar → Adicionar à Tela de Início. Android: Chrome → Instalar aplicativo.`;
      }
    }).catch(error => { $('installHelp').textContent = 'Não foi possível confirmar o cache offline: ' + error.message; });
    const check = () => { if (navigator.onLine) pwaRegistration.update().catch(() => {}); };
    window.addEventListener('online', check);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 60 * 60 * 1000);
    if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  } catch (error) {
    $('installHelp').textContent = 'Modo offline ainda indisponível. Confira HTTPS e reabra com internet. ' + error.message;
  }
}
