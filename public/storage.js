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
          const saved = store.put(item);
          saved.onsuccess = () => {
            const check = store.get(item.id);
            check.onsuccess = () => {
              if (stable(check.result) !== stable(item)) fail(Error('A verificação dos dados gravados falhou.'));
            };
          };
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

  async function snapshot(reason, projects) {
    const original = JSON.parse(JSON.stringify(projects === undefined ? await read('projects') : projects));
    const item = {
      id: new Date().toISOString() + '-' + Math.random().toString(36).slice(2),
      reason, schema: 'taquilab.touch.bundle.v1', version: APP_VERSION,
      exportedAt: new Date().toISOString(), projects: original
    };
    await commit(safety, 'snapshots', [item]);
    return item;
  }

  async function open() {
    if (!('indexedDB' in window)) throw Error('Este navegador não oferece IndexedDB.');
    await writerLock();
    database = await openDatabase(NAME, [['projects', 'id']]);
    safety = await openDatabase(SAFETY, [['snapshots', 'id'], ['settings', 'id']]);
    if (writable) {
      const old = [];
      // Copy the former localStorage fallback only after a durable safety copy.
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('taquilab.touch.')) old.push(JSON.parse(localStorage.getItem(key)));
        }
      } catch (error) {
        if (error instanceof SyntaxError) throw Error('Dados antigos inválidos. Preserve o armazenamento para recuperação.');
      }
      if (old.length) {
        validateProjects(old);
        const existing = new Set((await read('projects')).map(p => p.id));
        const missing = old.filter(p => !existing.has(p.id));
        if (missing.length) {
          await snapshot('antes-da-copia-localStorage', [...await read('projects'), ...missing]);
          await commit(database, 'projects', missing, true);
        }
      }
    }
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
