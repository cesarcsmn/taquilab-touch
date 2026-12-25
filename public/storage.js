'use strict';

// Keep the original database and store. Updates never delete or upgrade them.
const TouchStore = (() => {
  const NAME = 'taquilab-touch-0.1';
  const SAFETY = 'taquilab-touch-safety-v1';
  let database, safety, queue = Promise.resolve(), writable = true;
  let releaseLock;

  function stable(value) {
    if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
    if (value && typeof value === 'object') {
      return '{' + Object.keys(value).filter(k => value[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(value[k])).join(',') + '}';
    }
    return JSON.stringify(value);
  }

  function openDatabase(name, stores) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        for (const [store, keyPath] of stores) {
          if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store, { keyPath });
        }
      };
      request.onerror = () => reject(request.error || Error('IndexedDB indisponível'));
      request.onblocked = () => reject(Error('Feche as outras janelas do TaquiLab e tente novamente.'));
      request.onsuccess = () => {
        const result = request.result;
        result.onversionchange = () => { writable = false; result.close(); };
        resolve(result);
      };
    });
  }

  async function writerLock() {
    if (!navigator.locks) return;
    await new Promise((resolve, reject) => {
      navigator.locks.request('taquilab-touch-writer', { ifAvailable: true }, async lock => {
        writable = !!lock;
        resolve();
        if (lock) await new Promise(done => { releaseLock = done; });
      }).catch(reject);
    });
  }

  function read(store, id, connection = database) {
    return new Promise((resolve, reject) => {
      try {
        const tx = connection.transaction(store, 'readonly');
        const request = id === undefined ? tx.objectStore(store).getAll() : tx.objectStore(store).get(id);
        let value;
        request.onsuccess = () => { value = request.result; };
        tx.oncomplete = () => resolve(value);
        tx.onabort = tx.onerror = () => reject(tx.error || Error('Falha ao ler dados salvos'));
      } catch (error) { reject(error); }
    });
  }

  function serialize(operation) {
    const next = queue.catch(() => {}).then(operation);
    queue = next;
    return next;
  }

  function assertWritable() {
    if (!writable) throw Error('Outra janela está editando. Feche-a e reabra este aplicativo.');
    if (!database) throw Error('IndexedDB indisponível. Preserve seu backup e reabra fora do modo privado.');
  }

  function commit(connection, storeName, items, onlyMissing = false) {
    return new Promise((resolve, reject) => {
      let failure;
      try {
        const tx = connection.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const fail = error => { failure = error; tx.abort(); };
        const put = item => {
          try {
            const saved = store.put(item);
            saved.onsuccess = () => {
              const check = store.get(item.id);
              check.onsuccess = () => {
                if (stable(check.result) !== stable(item)) fail(Error('A verificação dos dados gravados falhou.'));
              };
            };
          } catch (error) { fail(error); }
        };
        for (const item of items) {
          if (onlyMissing) {
            const check = store.get(item.id);
            check.onsuccess = () => { if (check.result === undefined) put(item); };
          } else put(item);
        }
        tx.oncomplete = () => resolve(true);
        tx.onabort = tx.onerror = () => reject(failure || tx.error || Error('Falha ao gravar. Exporte um backup antes de fechar.'));
      } catch (error) { reject(error); }
    });
  }

  function validateProjects(items) {
    if (!Array.isArray(items) || !items.length) throw Error('O arquivo não contém projetos.');
    const ids = new Set();
    for (const p of items) {
      if (!p || p.schema !== 'taquilab.touch.project.v1' || typeof p.id !== 'string' || !p.id ||
          typeof p.name !== 'string' || !p.source || typeof p.source !== 'object' || !Array.isArray(p.actions)) {
        throw Error('Projeto inválido. Nenhum registro foi importado.');
      }
      if (ids.has(p.id)) throw Error('O arquivo contém identificadores repetidos. Nenhum registro foi importado.');
      ids.add(p.id);
      for (const action of p.actions) {
        if (!action || !['pen', 'erase'].includes(action.type) || !Number.isFinite(action.width) || action.width <= 0 ||
            !Array.isArray(action.points) || !action.points.length) throw Error('Traço inválido. Nenhum registro foi importado.');
        for (const key of ['points', 'rawPoints']) {
          if (action[key] !== undefined && (!Array.isArray(action[key]) || action[key].some(point =>
            !point || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
            (point.p !== undefined && !Number.isFinite(point.p))))) throw Error('Coordenadas inválidas.');
        }
      }
      if (p.base != null && (typeof p.base.d !== 'string' ||
          ['x', 'y', 'scale', 'w', 'h'].some(k => !Number.isFinite(p.base[k])) ||
          p.base.scale <= 0 || p.base.w <= 0 || p.base.h <= 0 ||
          (p.base.rotation !== undefined && !Number.isFinite(p.base.rotation)))) throw Error('Vetor inválido.');
      if (p.guide != null && ['x', 'y', 'scale', 'rotation', 'opacity'].some(k =>
          p.guide[k] !== undefined && !Number.isFinite(p.guide[k]))) throw Error('Guia inválida.');
      if (p.smoothing !== undefined && (!Number.isFinite(p.smoothing) || p.smoothing < 0 || p.smoothing > 100)) throw Error('Suavização inválida.');
    }
    return items;
  }

  async function snapshot(reason, projects, legacySource) {
    const original = JSON.parse(JSON.stringify(projects === undefined ? await read('projects') : projects));
    const item = {
      id: new Date().toISOString() + '-' + Math.random().toString(36).slice(2),
      reason, schema: 'taquilab.touch.bundle.v1', version: APP_VERSION,
      exportedAt: new Date().toISOString(), projects: original
    };
    if (legacySource) item.legacySource = JSON.parse(JSON.stringify(legacySource));
    await commit(safety, 'snapshots', [item]);
    return item;
  }

  // Opening an absent source is aborted during creation; no old database is deleted.
  function openExisting(name) {
    return new Promise((resolve, reject) => {
      let absent = false;
      const request = indexedDB.open(name);
      request.onupgradeneeded = () => { absent = true; request.transaction.abort(); };
      request.onerror = () => absent ? resolve(null) : reject(request.error);
      request.onblocked = () => reject(Error('Feche as outras janelas do TaquiLab para recuperar os dados anteriores.'));
      request.onsuccess = () => resolve(request.result);
    });
  }

  async function copyLegacy(source, items) {
    if (!items.length) return;
    validateProjects(items);
    const existing = new Map((await read('projects')).map(p => [p.id, p]));
    const missing = [], receipts = [];
    for (const original of items) {
      const receiptId = 'migration:' + source + ':' + original.id;
      const value = stable(original), receipt = await read('settings', receiptId, safety);
      // Do not reimport a stale source after the recovered drawing has been edited.
      if (receipt?.value?.sourceValue === value && existing.has(receipt.value.targetId)) continue;
      let item = original;
      if (existing.has(item.id) && stable(existing.get(item.id)) !== stable(item)) {
        // A collision keeps both drawings. Repeated migration finds the same copy.
        let suffix = 1;
        do {
          item = { ...original, id: 'recovered:' + source + ':' + original.id + ':' + suffix++ };
        } while (existing.has(item.id) && stable(existing.get(item.id)) !== stable(item));
      }
      if (!existing.has(item.id)) { missing.push(item); existing.set(item.id, item); }
      receipts.push({ id: receiptId, value: { sourceValue: value, targetId: item.id } });
    }
    if (missing.length) {
      await snapshot('antes-da-recuperacao-' + source, [...await read('projects'), ...missing], { name: source, projects: items });
      await commit(database, 'projects', missing, true);
    }
    if (receipts.length) await commit(safety, 'settings', receipts);
  }

  async function migrateLegacy() {
    const groups = new Map([['localStorage-touch', []], ['localStorage-assist07', []]]);
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      const source = key?.startsWith('taquilab.touch.') ? 'localStorage-touch' :
        key?.startsWith('taquilab.assist07.') ? 'localStorage-assist07' : null;
      if (source) {
        try { groups.get(source).push(JSON.parse(localStorage.getItem(key))); }
        catch { throw Error('Dados antigos inválidos. Preserve o armazenamento para recuperação.'); }
      }
    }
    for (const [source, items] of groups) await copyLegacy(source, items);
    const previous = await openExisting('taquilab-assist07');
    if (previous) {
      try {
        if (previous.objectStoreNames.contains('projects')) {
          await copyLegacy('assist07', await read('projects', undefined, previous));
        }
      } finally { previous.close(); }
    }
  }

  async function open() {
    if (!('indexedDB' in window)) throw Error('Este navegador não oferece IndexedDB.');
    await writerLock();
    database = await openDatabase(NAME, [['projects', 'id']]);
    safety = await openDatabase(SAFETY, [['snapshots', 'id'], ['settings', 'id']]);
    if (writable) await migrateLegacy();
    return database;
  }

  return {
    open, stable, validateProjects,
    get writable() { return writable; },
    get: id => read('projects', id),
    all: () => read('projects'),
    put: p => {
      const item = JSON.parse(JSON.stringify(p));
      validateProjects([item]);
      return serialize(() => { assertWritable(); return commit(database, 'projects', [item]); });
    },
    import: (items, onlyMissing = true) => {
      const copy = JSON.parse(JSON.stringify(validateProjects(items)));
      return serialize(async () => {
        assertWritable();
        await snapshot('antes-da-importacao');
        await commit(database, 'projects', copy, onlyMissing);
        return read('projects');
      });
    },
    safetyCopy: reason => serialize(async () => { assertWritable(); return snapshot(reason); }),
    latestSafety: async () => (await read('snapshots', undefined, safety)).sort((a, b) => b.id.localeCompare(a.id))[0],
    setSetting: (id, value) => commit(safety, 'settings', [{ id, value }]),
    getSetting: async id => (await read('settings', id, safety))?.value,
    idle: () => queue,
    release: () => { if (releaseLock) releaseLock(); }
  };
})();

async function dbReady() { db = await TouchStore.open(); }
function storageGet(id) { return TouchStore.get(id); }
function storageAll() { return TouchStore.all(); }
async function storagePut(p) {
  await TouchStore.put(p);
  projectMeta.set(p.id, { name: p.name, contextVariant: p.contextVariant });
  return true;
}
