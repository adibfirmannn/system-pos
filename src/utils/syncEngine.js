import { supabase } from '../lib/supabaseClient';
import {
  getStorageAdapter,
  getSessionCredentials,
  decryptData,
  sendTelemetry
} from './storageEngine';
import { emitInfo, emitWarn, emitError } from './observability';
import { failureSimulator } from './replayEngine';


let adaptiveTimeoutId = null;
let isSyncing = false;

// Deterministic Time Scheduler Core
let activeTimers = new Map();
let timerIdCounter = 1;
let virtualTime = 0;
let isVirtualTimeEnabled = false;

export const scheduler = {
  setTimeout: (callback, delay) => {
    if (isVirtualTimeEnabled) {
      const id = timerIdCounter++;
      activeTimers.set(id, { callback, triggerTime: virtualTime + delay });
      return id;
    }
    return setTimeout(callback, delay);
  },
  clearTimeout: (id) => {
    if (isVirtualTimeEnabled) {
      activeTimers.delete(id);
      return;
    }
    clearTimeout(id);
  },
  now: () => {
    if (isVirtualTimeEnabled) {
      return virtualTime;
    }
    return Date.now();
  },
  enableVirtualTime: (startAt = Date.now()) => {
    isVirtualTimeEnabled = true;
    virtualTime = startAt;
    activeTimers.clear();
    console.log(`[VIRTUAL-SCHEDULER] Virtual time enabled at ${startAt}`);
  },
  disableVirtualTime: () => {
    isVirtualTimeEnabled = false;
    activeTimers.clear();
    console.log('[VIRTUAL-SCHEDULER] Virtual time disabled');
  },
  tick: async (ms) => {
    if (!isVirtualTimeEnabled) return;
    const targetTime = virtualTime + ms;
    console.log(`[VIRTUAL-SCHEDULER] Ticking clock forward by ${ms}ms to ${targetTime}`);
    while (true) {
      let nextTimer = null;
      let nextId = null;
      for (const [id, timer] of activeTimers.entries()) {
        if (timer.triggerTime <= targetTime) {
          if (!nextTimer || timer.triggerTime < nextTimer.triggerTime) {
            nextTimer = timer;
            nextId = id;
          }
        }
      }
      if (!nextTimer) break;
      virtualTime = nextTimer.triggerTime;
      activeTimers.delete(nextId);
      await nextTimer.callback();
    }
    virtualTime = targetTime;
  }
};

// Expose to window for testing
if (typeof window !== 'undefined') {
  window.__fsrms_scheduler = scheduler;
}

// Circuit Breaker state machine
let circuitBreaker = {
  status: 'CLOSED', // 'CLOSED', 'OPEN', 'HALF-OPEN'
  failures: 0,
  cooldownUntil: 0,
  currentCooldownDuration: 30000 // starts at 30 seconds, doubles up to 300s
};

export async function getAdaptiveBackoffDelay() {
  try {
    const db = await getStorageAdapter();
    const items = await db.getAll('OFFLINE_MUTATION_QUEUE').catch(() => []);
    if (items.length === 0) return 30000; // default 30s
    
    // Find oldest/highest retry count
    const maxRetry = Math.max(...items.map(i => i.retryCount || 0));
    
    const base = 1000; // 1 second base
    const exp = Math.min(maxRetry, 6); // cap exponent at 6 (2^6 = 64 seconds)
    const jitter = Math.random() * 1000; // up to 1s jitter
    
    const delay = Math.pow(2, exp) * base + jitter;
    return Math.min(delay, 60000); // cap max delay at 60s
  } catch {
    return 30000;
  }
}

export async function scheduleAdaptiveSync() {
  if (adaptiveTimeoutId) scheduler.clearTimeout(adaptiveTimeoutId);
  
  const delay = await getAdaptiveBackoffDelay();
  console.log(`[SYNC-BACKOFF] Scheduling next sync heartbeat in ${Math.round(delay)}ms.`);
  
  adaptiveTimeoutId = scheduler.setTimeout(async () => {
    await flushMutationQueue();
    await scheduleAdaptiveSync();
  }, delay);
}

// Setup WebKit main-thread fallbacks
function setupWebKitFallback() {
  // a) online window event
  window.addEventListener('online', () => {
    console.log('WebKit Fallback: Network online event triggered.');
    flushMutationQueue();
  });

  // b) visibilitychange event when returning to foreground
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      console.log('WebKit Fallback: App focused, flushing queue.');
      flushMutationQueue();
    }
  });

  // c) Adaptive heartbeat while foregrounded
  scheduleAdaptiveSync();

  window.addEventListener('blur', () => {
    if (adaptiveTimeoutId) {
      scheduler.clearTimeout(adaptiveTimeoutId);
      adaptiveTimeoutId = null;
    }
  });

  window.addEventListener('focus', () => {
    scheduleAdaptiveSync();
  });
}

// Antrean lama (sebelum rename terapis -> kapster, migration 20261223000003)
// masih bisa memakai nama tipe/kolom lama. Samakan ke nama baru sebelum replay.
const LEGACY_MUTATION_TYPES = {
  CREATE_THERAPIST: 'CREATE_BARBER',
  UPDATE_THERAPIST: 'UPDATE_BARBER',
};

/**
 * PostgREST mengirim beberapa penolakan Postgres sebagai HTTP 409:
 * 23505 (unique, data sudah ada) dan 23503 (foreign key, data induk belum ada).
 * Hanya 23505 yang aman dihapus dari antrean; selain itu ditangani sebagai gagal
 * (23503 masuk karantina), supaya nota tidak hilang diam-diam.
 */
export function isDuplicateConflict(status, bodyText) {
  if (status !== 409) return false;
  try {
    return JSON.parse(bodyText || '').code === '23505';
  } catch {
    return false;
  }
}

/**
 * UPDATE yang tidak menemukan baris tetap dijawab 200 oleh PostgREST. Tutup shift
 * dianggap berhasil hanya kalau baris shift-nya benar-benar berubah; kalau shift
 * belum ada di server, mutasi dicoba lagi lalu masuk karantina, tidak dibuang.
 */
export function isShiftCloseApplied(rows) {
  return Array.isArray(rows) && rows.length > 0;
}

/** Baris cash_shifts untuk CREATE_CASH_SHIFT (dipakai syncEngine dan sw.js). */
export function buildCashShiftRow(p) {
  return {
    id: p.id,
    cashier_id: p.cashier_id,
    operator_name: p.operator_name,
    starting_cash: Math.round(Number(p.starting_cash) || 0),
    expected_cash: Math.round(Number(p.expected_cash) || 0),
    status: 'Open',
    start_time: p.start_time || new Date().toISOString()
  };
}

/** Kolom yang diubah CLOSE_CASH_SHIFT (dipakai syncEngine dan sw.js). */
export function buildCashShiftClose(p) {
  return {
    actual_cash: Math.round(Number(p.actual_cash) || 0),
    expected_cash: Math.round(Number(p.expected_cash) || 0),
    status: 'Closed',
    end_time: p.end_time || new Date().toISOString()
  };
}

/**
 * Baris customers untuk CREATE_CUSTOMER (dipakai syncEngine dan sw.js).
 * Hanya kolom yang ada di tabel; email/customer_type dari tipe UI tidak ada di DB
 * (dulu ikut dikirim sehingga ditolak PGRST204 dan masuk karantina).
 */
export function buildCustomerRow(p) {
  return {
    id: p.id,
    nama_lengkap: p.name,
    nomor_telepon: p.phone || null,
    discount_id: p.discount_id || null,
    catatan_khusus: p.notes || null,
    membership_tier: p.tier || 'Silver',
    total_omset: Math.round(Number(p.totalOmset) || 0),
    total_kunjungan: Number(p.totalVisits) || 0
  };
}

/** Kolom yang diubah UPDATE_CUSTOMER: isian form edit saja, total kunjungan/omzet tidak ditimpa. */
export function buildCustomerUpdate(p) {
  return {
    nama_lengkap: p.name,
    nomor_telepon: p.phone || null,
    catatan_khusus: p.notes || null,
    membership_tier: p.tier || 'Silver'
  };
}

export function normalizeLegacyMutation(m) {
  const type = LEGACY_MUTATION_TYPES[m.type] || m.type;
  let payload = m.payload;
  if (payload && payload.therapist_id !== undefined && payload.barber_id === undefined) {
    const { therapist_id, ...rest } = payload;
    payload = { ...rest, barber_id: therapist_id };
  }
  return type === m.type && payload === m.payload ? m : { ...m, type, payload };
}

// Antrean walk-in (G-02). Payload sama dipakai syncEngine dan sw.js.
export function buildQueueEntryRow(p) {
  return {
    id: p.id,
    queue_date: p.queue_date,
    queue_no: p.queue_no,
    customer_name: p.customer_name || null,
    service_id: p.service_id || null,
    preferred_barber_id: p.preferred_barber_id || null,
    barber_id: p.barber_id || null,
    status: p.status || 'Waiting',
    transaction_id: p.transaction_id || null,
    created_at: p.created_at,
    called_at: p.called_at || null,
    finished_at: p.finished_at || null,
    updated_at: p.updated_at || new Date().toISOString()
  };
}

const QUEUE_ENTRY_UPDATABLE = ['status', 'barber_id', 'transaction_id', 'called_at', 'finished_at', 'updated_at'];

export function buildQueueEntryUpdate(p) {
  const updates = {};
  for (const key of QUEUE_ENTRY_UPDATABLE) {
    if (p[key] !== undefined) updates[key] = p[key];
  }
  return updates;
}

// Payload tabel services — dipakai bersama syncEngine dan sw.js supaya kolom tidak ada yang tertinggal
export function buildServiceRow(p) {
  return {
    id: p.id,
    nama_layanan: p.nama_layanan,
    kategori: p.kategori,
    harga_jual: p.harga_jual,
    duration_minutes: Number(p.duration_minutes) > 0 ? Math.round(Number(p.duration_minutes)) : 60,
    description: p.description || null,
    available_offline: Boolean(p.available_offline ?? true),
    is_active: Boolean(p.is_active ?? true),
    jenis: p.jenis === 'Produk' ? 'Produk' : 'Jasa',
    stok_minimum: Math.max(0, Math.round(Number(p.stok_minimum) || 0))
    // stok tidak dikirim: hanya berubah lewat stock_movements
  };
}

const SERVICE_UPDATABLE = ['nama_layanan', 'kategori', 'harga_jual', 'duration_minutes', 'description', 'is_active', 'jenis', 'stok_minimum'];

/** Baris stock_movements untuk tambah stok / koreksi manual (Owner). */
export function buildStockMovementRow(p) {
  return {
    id: p.id,
    service_id: p.service_id,
    change: Math.round(Number(p.change)),
    reason: p.reason === 'Adjustment' ? 'Adjustment' : 'Restock',
    note: p.note || null
  };
}

/**
 * Baris cash_movements: tip kapster atau kas keluar (dipakai komponen, syncEngine, dan sw.js).
 * Kas keluar selalu tunai dan tanpa kapster; tip selalu punya kapster.
 */
export function buildCashMovementRow(p) {
  const isTip = p.tipe === 'Tip';
  const keterangan = String(p.keterangan || '').trim();
  return {
    id: p.id,
    shift_id: p.shift_id,
    tipe: isTip ? 'Tip' : 'Kas Keluar',
    amount: Math.round(Number(p.amount) || 0),
    metode: isTip && (p.metode === 'QRIS' || p.metode === 'Transfer') ? p.metode : 'Tunai',
    barber_id: isTip ? p.barber_id || null : null,
    transaction_id: p.transaction_id || null,
    keterangan: keterangan || null,
    operator_name: p.operator_name || null
  };
}

/** Baris service_categories (dipakai syncEngine, sw.js, dan jalur online). */
export function buildCategoryRow(p) {
  return {
    id: p.id,
    nama: String(p.nama || '').trim(),
    urutan: Math.round(Number(p.urutan) || 0),
    is_active: Boolean(p.is_active ?? true)
  };
}

const CATEGORY_UPDATABLE = ['nama', 'urutan', 'is_active'];

export function buildCategoryUpdate(p) {
  const updates = {};
  for (const key of CATEGORY_UPDATABLE) {
    if (p[key] !== undefined) updates[key] = key === 'nama' ? String(p[key]).trim() : p[key];
  }
  return updates;
}

export function buildServiceUpdate(p) {
  const updates = {};
  for (const key of SERVICE_UPDATABLE) {
    if (p[key] !== undefined) updates[key] = p[key];
  }
  return updates;
}

// Batch Coalescing Algorithm to optimize mutations and prevent N+1 conflicts
export function batchCoalesceMutations(rawMutations) {
  const coalescedMap = new Map();
  const listToKeep = [];
  const mutations = rawMutations.map(normalizeLegacyMutation);

  for (const m of mutations) {
    // Unique identifier based on type + entity id
    const entityId = m.payload.id || m.payload.customer_id || m.payload.service_id;
    const key = `${m.type}_${entityId}`;

    if (m.type === 'UPDATE_CUSTOMER' || m.type === 'ADD_CUSTOMER_VISIT') {
      if (coalescedMap.has(key)) {
        const existing = coalescedMap.get(key);
        // Coalesce visits delta
        existing.payload.totalVisits = (existing.payload.totalVisits || 0) + (m.payload.totalVisitsDelta || 1);
        if (m.payload.notes) {
          existing.payload.notes = `${existing.payload.notes || ''}; ${m.payload.notes}`.replace(/^;\s*/, '');
        }
        existing.payload = { ...existing.payload, ...m.payload, totalVisits: existing.payload.totalVisits, notes: existing.payload.notes };
      } else {
        coalescedMap.set(key, { ...m });
      }
    } else {
      listToKeep.push(m);
    }
  }

  const finalMutations = [...listToKeep, ...coalescedMap.values()];

  // Sort mutations to enforce logical foreign key dependency safety
  // Rule: Shifts and Customers/Services always first, Transactions before Close Shift!
  return finalMutations.sort((a, b) => {
    // 1. Shifts, Customers/Services, and Barbers always first
    const isParentA = a.type === 'CREATE_CATEGORY' || a.type === 'CREATE_CASH_SHIFT' || a.type === 'CREATE_CUSTOMER' || a.type === 'CREATE_SERVICE' || a.type === 'CREATE_BARBER' || a.type === 'CREATE_QUEUE_ENTRY';
    const isParentB = b.type === 'CREATE_CATEGORY' || b.type === 'CREATE_CASH_SHIFT' || b.type === 'CREATE_CUSTOMER' || b.type === 'CREATE_SERVICE' || b.type === 'CREATE_BARBER' || b.type === 'CREATE_QUEUE_ENTRY';

    if (isParentA && !isParentB) return -1;
    if (isParentB && !isParentA) return 1;

    // Antrean walk-in yang ditutup merujuk transaction_id -> transaksi dulu
    if (a.type === 'CREATE_TRANSACTION' && b.type === 'UPDATE_QUEUE_ENTRY') return -1;
    if (b.type === 'CREATE_TRANSACTION' && a.type === 'UPDATE_QUEUE_ENTRY') return 1;

    // Tip bisa merujuk transaction_id -> transaksi dulu
    if (a.type === 'CREATE_TRANSACTION' && b.type === 'CREATE_CASH_MOVEMENT') return -1;
    if (b.type === 'CREATE_TRANSACTION' && a.type === 'CREATE_CASH_MOVEMENT') return 1;

    // 2. Appointments before Transactions (due to transaction referencing appointment_id)
    if (a.type === 'CREATE_APPOINTMENT' && b.type === 'CREATE_TRANSACTION') return -1;
    if (b.type === 'CREATE_APPOINTMENT' && a.type === 'CREATE_TRANSACTION') return 1;

    // 3. Transactions before Close Shift
    if (a.type !== 'CLOSE_CASH_SHIFT' && b.type === 'CLOSE_CASH_SHIFT') return -1;
    if (b.type !== 'CLOSE_CASH_SHIFT' && a.type === 'CLOSE_CASH_SHIFT') return 1;

    return new Date(a.created_at || a.timestamp || Date.now()).getTime() - new Date(b.created_at || b.timestamp || Date.now()).getTime();
  });
}

// Helper to record latency histogram metrics inside SYNC_ENGINE_STATE
async function recordLatencyMetric(durationMs) {
  try {
    const db = await getStorageAdapter();
    const tx = db.transaction('SYNC_ENGINE_STATE', 'readwrite');
    const store = tx.objectStore('SYNC_ENGINE_STATE');
    const metrics = await store.get('sync_metrics_histogram') || {
      id: 'sync_metrics_histogram',
      total_sync_attempts: 0,
      successful_syncs: 0,
      '0-200ms': 0,
      '200-500ms': 0,
      '500-1000ms': 0,
      '1000-5000ms': 0,
      '>5000ms': 0
    };
    
    metrics.total_sync_attempts++;
    metrics.successful_syncs++;
    
    if (durationMs <= 200) metrics['0-200ms']++;
    else if (durationMs <= 500) metrics['200-500ms']++;
    else if (durationMs <= 1000) metrics['500-1000ms']++;
    else if (durationMs <= 5000) metrics['1000-5000ms']++;
    else metrics['>5000ms']++;
    
    await store.put(metrics);
    await tx.done;
  } catch (err) {
    console.error('[METRICS] Failed to record latency metric:', err);
  }
}

// Helper to manage mutation retry counting and DLQ quarantine via StorageAdapter (Atomic Read-Modify-Write)
async function handleMutationFailure(mut, errorMsg, isNonTransient = false) {
  const targetId = mut.id || mut.queueId;
  if (!targetId) return;

  try {
    const db = await getStorageAdapter();
    const tx = db.transaction(['OFFLINE_MUTATION_QUEUE', 'QUARANTINED_MUTATIONS'], 'readwrite');
    const queueStore = tx.objectStore('OFFLINE_MUTATION_QUEUE');
    const quarantineStore = tx.objectStore('QUARANTINED_MUTATIONS');

    const queueItem = await queueStore.get(targetId);
    if (!queueItem) {
      await tx.done;
      return;
    }

    const currentRetryCount = (queueItem.retryCount || 0) + 1;
    queueItem.retryCount = currentRetryCount;

    // Trigger Circuit Breaker for network/transport errors
    const isTransportError = errorMsg.includes('Network transport failure') || 
                             errorMsg.includes('503') || 
                             errorMsg.includes('timeout') ||
                             errorMsg.includes('TypeError: Failed to fetch') ||
                             errorMsg.includes('SIMULATED_FAILURE');

    if (isTransportError && !isNonTransient) {
      circuitBreaker.failures++;
      if (circuitBreaker.failures >= 3 || circuitBreaker.status === 'HALF-OPEN') {
        circuitBreaker.status = 'OPEN';
        circuitBreaker.currentCooldownDuration = Math.min(circuitBreaker.currentCooldownDuration * 2, 300000);
        circuitBreaker.cooldownUntil = scheduler.now() + circuitBreaker.currentCooldownDuration;
        console.warn(`[SYNC-CIRCUIT-BREAKER] Tripped to OPEN. Cooldown active for ${circuitBreaker.currentCooldownDuration}ms. Failures: ${circuitBreaker.failures}`);
      }
    }

    const shouldQuarantine = isNonTransient || currentRetryCount >= 5;

    if (shouldQuarantine) {
      // Transfer to QUARANTINED_MUTATIONS
      await quarantineStore.put({
        ...mut,
        queueId: targetId,
        retryCount: currentRetryCount,
        quarantinedAt: new Date().toISOString(),
        errorLog: errorMsg,
        incident_metadata: {
          error: errorMsg,
          quarantined_at: new Date().toISOString(),
          type: isNonTransient ? 'NON_TRANSIENT' : 'RETRY_LIMIT_EXCEEDED'
        }
      });

      // Delete from OFFLINE_MUTATION_QUEUE
      await queueStore.delete(targetId);
      console.warn(`[SYNC] Mutation #${targetId} isolated to DLQ quarantine. Reason: ${isNonTransient ? 'Non-transient error' : 'Retry limit >= 5'}. Error: ${errorMsg}`);
    } else {
      // Update queue item wrapper with incremented retry count
      await queueStore.put(queueItem);
      console.log(`[SYNC] Mutation #${targetId} retryCount incremented to ${currentRetryCount}. Error: ${errorMsg}`);
    }

    await tx.done;

    // Telemetry sesudah tx.done: await non-IndexedDB di tengah transaksi membuat
    // transaksi selesai duluan (TransactionInactiveError), karantina tidak tersimpan.
    await emitWarn({
      correlationId: queueItem.correlationId || 'NO_CORRELATION',
      eventType: shouldQuarantine ? 'DLQ_ACTIVATION' : 'RETRY_ATTEMPT',
      layer: 'SYNC',
      entityId: mut.payload?.id || null,
      message: shouldQuarantine 
        ? `Mutation quarantined. Limit reached or non-transient. Error: ${errorMsg}`
        : `Mutation sync failed (attempt ${currentRetryCount}). Error: ${errorMsg}`,
      metadata: {
        queueId: targetId,
        mutationType: mut.type,
        retryCount: currentRetryCount,
        error: errorMsg
      }
    });
  } catch (err) {
    console.error(`[SYNC] Error in handleMutationFailure for mutation #${targetId}:`, err);
    await emitError({
      correlationId: mut.correlationId || 'NO_CORRELATION',
      eventType: 'STORAGE_ERROR',
      layer: 'STORAGE',
      message: `Failed to execute handleMutationFailure: ${err.message || err}`,
      metadata: { targetId, error: err.message || err }
    });
  }
}

// Centralized runner that performs actual sync loop
async function doFlushMutationQueue() {
  console.log('[SYNC-TRACE] doFlushMutationQueue() started.');
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    console.warn('[SYNC-TRACE] BREAK POINT: navigator.onLine=false. Flush aborted.');
    return;
  }

  const credentials = await getSessionCredentials();
  if (!credentials || !credentials.token) {
    console.warn('[SYNC-TRACE] BREAK POINT: No session token. Flush postponed.');
    return;
  }

  const { token, supabaseUrl, supabaseAnonKey } = credentials;

  if (!supabaseUrl) {
    console.error('[SYNC-TRACE] BREAK POINT: supabaseUrl missing from credentials.');
    return;
  }
  if (!supabaseAnonKey || supabaseAnonKey.split('.').length !== 3) {
    console.error('[SYNC-TRACE] BREAK POINT: supabaseAnonKey invalid or not a 3-part JWT.');
    return;
  }

  console.log('[SYNC-TRACE] flushMutationQueue: credentials OK. Reading queue...');
  const db = await getStorageAdapter();
  const tx = db.transaction('OFFLINE_MUTATION_QUEUE', 'readonly');
  const store = tx.objectStore('OFFLINE_MUTATION_QUEUE');
  const rawItems = await store.getAll();

  if (rawItems.length === 0) {
    db.close();
    return;
  }

  console.log(`Sync Engine: Found ${rawItems.length} encrypted mutations. Decrypting...`);

  let successCount = 0;
  let failCount = 0;
  let lastErrorMsg = '';

  const decryptedMutations = [];
  for (const item of rawItems) {
    try {
      const decryptedPayload = await decryptData(item.payload, token);
      decryptedMutations.push({
        queueId: item.id,
        ...decryptedPayload
      });
    } catch (err) {
      console.error(`Sync Engine: Decryption failed for queued item #${item.id}. Quarantining.`, err);
      const dbAdapter = await getStorageAdapter();
      const secureTx = dbAdapter.transaction('OFFLINE_MUTATION_QUEUE', 'readwrite');
      await secureTx.objectStore('OFFLINE_MUTATION_QUEUE').delete(item.id);
      await secureTx.done;
      failCount++;
      lastErrorMsg = err.message || 'Decryption failed';
    }
  }

  db.close();

  const coalescedMutations = batchCoalesceMutations(decryptedMutations);
  console.log(`Sync Engine: Coalescing reduced pipeline from ${decryptedMutations.length} to ${coalescedMutations.length} requests.`);

  const quarantinedEntityIds = new Set();

  const sleep = (ms) => new Promise((resolve) => {
    if (isVirtualTimeEnabled) {
      virtualTime += ms;
      resolve();
    } else {
      setTimeout(resolve, ms);
    }
  });

  for (let idx = 0; idx < coalescedMutations.length; idx++) {
    const mut = coalescedMutations[idx];

    // Quarantine propagation check: if a parent failed in this batch, quarantine descendants
    const dependsOnQuarantined = 
      (mut.payload?.customer_id && quarantinedEntityIds.has(mut.payload.customer_id)) ||
      (mut.payload?.shift_id && quarantinedEntityIds.has(mut.payload.shift_id)) ||
      (mut.payload?.appointment_id && quarantinedEntityIds.has(mut.payload.appointment_id)) ||
      (mut.type === 'CLOSE_CASH_SHIFT' && quarantinedEntityIds.has(mut.payload.id)) ||
      (mut.type === 'CREATE_CASH_MOVEMENT' && mut.payload?.transaction_id && quarantinedEntityIds.has(mut.payload.transaction_id)) ||
      (mut.type === 'CREATE_TRANSACTION' && mut.payload?.id && Array.isArray(mut.payload.cart) && 
        mut.payload.cart.some(item => quarantinedEntityIds.has(item.service_id)));

    if (dependsOnQuarantined) {
      console.warn(`[SYNC] Quarantine propagating: mutation type="${mut.type}" id="${mut.payload?.id || mut.id}" depends on a quarantined parent entity.`);
      if (mut.payload?.id) quarantinedEntityIds.add(mut.payload.id);
      
      await handleMutationFailure(mut, 'Quarantine propagation from parent dependency failure', true);
      failCount++;
      continue;
    }

    if (idx > 0) {
      await sleep(200); // 200ms rate limiting cooldown between mutations
    }

    const syncStart = scheduler.now();
    try {
      let response;
      await emitInfo({
        correlationId: mut.correlationId || 'NO_CORRELATION',
        eventType: 'SYNC_START',
        layer: 'SYNC',
        entityId: mut.payload?.id || mut.id || null,
        message: `Sync attempt: ${mut.type}`,
        metadata: { mutationType: mut.type }
      });

      const freshCredentials = await getSessionCredentials();
      const freshAnonKey = freshCredentials?.supabaseAnonKey || supabaseAnonKey;
      let freshToken = freshCredentials?.token || token;

      if (!freshToken || freshToken.split('.').length !== 3) {
        console.warn('Sync Engine: freshToken tidak valid atau format mock (1-part). Menggunakan freshAnonKey untuk Authorization.');
        freshToken = freshAnonKey;
      }

      // Perform operations via centralized Supabase Client
      if (failureSimulator.shouldSimulateFailure(mut.type)) {
        console.warn(`[SIMULATION] Injecting simulated failure for mutation type: ${mut.type}`);
        response = {
          ok: false,
          status: 503,
          json: async () => ({ message: 'SIMULATED_FAILURE', code: '503' }),
          text: async () => 'SIMULATED_FAILURE'
        };
      } else if (mut.type === 'CREATE_CUSTOMER') {
        // ignoreDuplicates: replay ulang tidak menimpa total kunjungan/omzet di server.
        const query = supabase
          .from('customers')
          .upsert(buildCustomerRow(mut.payload), { onConflict: 'id', ignoreDuplicates: true })
          .select();
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { data, error, status } = await query;

        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : data,
          text: async () => JSON.stringify(error || data)
        };

      } else if (mut.type === 'UPDATE_CUSTOMER') {
        // update, bukan upsert: pelanggan yang sudah dihapus tidak dibuat ulang.
        const query = supabase
          .from('customers')
          .update(buildCustomerUpdate(mut.payload))
          .eq('id', mut.payload.id)
          .select();
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { data, error, status } = await query;

        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : data,
          text: async () => JSON.stringify(error || data)
        };

      } else if (mut.type === 'DELETE_CUSTOMER') {
        console.log('[DELETE_CUSTOMER] ID:', mut.payload.id);

        const query = supabase
          .from('customers')
          .delete()
          .eq('id', mut.payload.id);
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { error, status } = await query;

        console.log('[DELETE_CUSTOMER] Respons Supabase:', JSON.stringify({ error, status }));

        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : { message: 'Deleted' },
          text: async () => JSON.stringify(error || { message: 'Deleted' })
        };

      } else if (mut.type === 'CREATE_SERVICE') {
        const query = supabase
          .from('services')
          .upsert(buildServiceRow(mut.payload))
          .select();
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { data, error, status } = await query;

        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : data,
          text: async () => JSON.stringify(error || data)
        };
      } else if (mut.type === 'UPDATE_SERVICE') {
        const query = supabase
          .from('services')
          .update(buildServiceUpdate(mut.payload))
          .eq('id', mut.payload.id)
          .select();
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { data, error, status } = await query;

        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : data,
          text: async () => JSON.stringify(error || data)
        };
      } else if (mut.type === 'CREATE_CATEGORY') {
        // Idempoten: id dari client, replay kedua diabaikan
        const query = supabase
          .from('service_categories')
          .upsert(buildCategoryRow(mut.payload), { onConflict: 'id', ignoreDuplicates: true });
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { error, status } = await query;

        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : { message: 'Category synced' },
          text: async () => JSON.stringify(error || { message: 'Category synced' })
        };
      } else if (mut.type === 'UPDATE_CATEGORY') {
        const query = supabase
          .from('service_categories')
          .update(buildCategoryUpdate(mut.payload))
          .eq('id', mut.payload.id);
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { error, status } = await query;

        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : { message: 'Category updated' },
          text: async () => JSON.stringify(error || { message: 'Category updated' })
        };
      } else if (mut.type === 'CREATE_STOCK_MOVEMENT') {
        // Idempoten: id dari client, replay kedua diabaikan (stok tidak dobel)
        const query = supabase
          .from('stock_movements')
          .upsert(buildStockMovementRow(mut.payload), { onConflict: 'id', ignoreDuplicates: true });
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { error, status } = await query;

        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : { message: 'Stock movement synced' },
          text: async () => JSON.stringify(error || { message: 'Stock movement synced' })
        };
      } else if (mut.type === 'CREATE_CASH_MOVEMENT') {
        // Idempoten: id dari client, replay kedua diabaikan (tip/kas keluar tidak dobel)
        const query = supabase
          .from('cash_movements')
          .upsert(buildCashMovementRow(mut.payload), { onConflict: 'id', ignoreDuplicates: true });
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { error, status } = await query;

        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : { message: 'Cash movement synced' },
          text: async () => JSON.stringify(error || { message: 'Cash movement synced' })
        };
      } else if (mut.type === 'CREATE_APPOINTMENT') {
        const payload = {
          id: mut.payload.id,
          customer_id: mut.payload.customer_id || '00000000-0000-0000-0000-000000000000',
          barber_id: mut.payload.barber_id,
          service_id: (mut.payload.service_id && mut.payload.service_id !== '00000000-0000-0000-0000-000000000000') 
            ? mut.payload.service_id 
            : '11111111-1111-1111-1111-111111111111',
          appointment_ts: mut.payload.appointment_ts || mut.payload.date || new Date().toISOString(),
          status: mut.payload.status || 'Scheduled'
        };
        console.log('APPOINTMENT_PAYLOAD (CREATE)', payload);

        const query = supabase
          .from('appointments')
          .upsert(payload)
          .select();
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { data, error, status, statusText } = await query;

        console.log('[SUPABASE_DIAGNOSTICS] appointment write: ' + JSON.stringify({
          payload,
          method: 'upsert()',
          requestPath: 'offline queue write',
          response: { data, error, status, statusText }
        }));

        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : data,
          text: async () => JSON.stringify(error || data)
        };
      } else if (mut.type === 'UPDATE_APPOINTMENT') {
        const payload = {
          status: mut.payload.status
        };
        console.log('APPOINTMENT_PAYLOAD (UPDATE)', { id: mut.payload.id, ...payload });

        const query = supabase
          .from('appointments')
          .update(payload)
          .eq('id', mut.payload.id)
          .select();
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { data, error, status, statusText } = await query;

        console.log('[SUPABASE_DIAGNOSTICS] appointment write: ' + JSON.stringify({
          payload: { id: mut.payload.id, ...payload },
          method: 'update()',
          requestPath: 'offline queue write',
          response: { data, error, status, statusText }
        }));

        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : data,
          text: async () => JSON.stringify(error || data)
        };
      } else if (mut.type === 'CREATE_TRANSACTION') {
        // Replay idempoten, urutannya sama dengan checkout online:
        // 1. insert transaksi sebagai Draft (abaikan kalau id sudah ada -> nota yang
        //    sudah Done/Voided tidak pernah ditimpa),
        // 2. upsert item per (transaction_id, service_id) lengkap dengan quantity,
        // 3. ubah Draft -> status akhir supaya trigger server menghitung ulang total.
        const finalStatus = mut.payload.status || 'Done';
        const txQuery = supabase
          .from('transactions')
          .upsert({
            id: mut.payload.id,
            session_id: mut.payload.session_id || crypto.randomUUID(),
            customer_id: mut.payload.customer_id || null,
            customer_name: mut.payload.customer_name || null,
            customer_phone: mut.payload.customer_phone || null,
            processed_by: mut.payload.processed_by,
            shift_id: mut.payload.shift_id || null,
            appointment_id: mut.payload.appointment_id || null,
            discount_id: mut.payload.discount_id || null,
            discount_amount: mut.payload.discount_amount || 0,
            payment_method: mut.payload.payment_method,
            offline_sender: mut.payload.offline_sender || null,
            offline_media: mut.payload.offline_media || null,
            status: 'Draft',
            total_amount: mut.payload.total_amount,
            created_at: mut.payload.created_at,
            synchronized_at: new Date().toISOString()
          }, { onConflict: 'id', ignoreDuplicates: true });
        txQuery.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { error: txErr, status: txStatus } = await txQuery;

        let stepError = txErr ? { error: txErr, status: txStatus } : null;

        if (!stepError && Array.isArray(mut.payload.cart) && mut.payload.cart.length > 0) {
          const itemsToUpsert = mut.payload.cart.map((item) => ({
            transaction_id: mut.payload.id,
            service_id: item.service_id,
            price_at_sale: item.harga_jual,
            quantity: Math.max(1, Number(item.quantity) || 1),
            barber_id: item.barber_id || null
          }));
          // Unik per (transaksi, layanan, kapster) — lihat migration 20261223000004
          const itemsQuery = supabase
            .from('transaction_items')
            .upsert(itemsToUpsert, { onConflict: 'transaction_id,service_id,barber_id' });
          itemsQuery.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
          const { error: itemsErr, status: itemsStatus } = await itemsQuery;
          if (itemsErr) stepError = { error: itemsErr, status: itemsStatus };
        }

        if (!stepError && finalStatus !== 'Draft') {
          const finalizeQuery = supabase
            .from('transactions')
            .update({ status: finalStatus })
            .eq('id', mut.payload.id)
            .eq('status', 'Draft');
          finalizeQuery.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
          const { error: finErr, status: finStatus } = await finalizeQuery;
          if (finErr) stepError = { error: finErr, status: finStatus };
        }

        if (stepError) {
          response = {
            ok: false,
            status: stepError.status,
            json: async () => stepError.error,
            text: async () => JSON.stringify(stepError.error)
          };
        } else {
          response = {
            ok: true,
            status: 201,
            json: async () => ({ message: 'OK' }),
            text: async () => 'OK'
          };
        }
      } else if (mut.type === 'UPDATE_TRANSACTION') {
        // Perubahan pada transaksi yang sudah ada (bukan pembuatan nota baru)
        const query = supabase
          .from('transactions')
          .update({
            customer_id: mut.payload.customer_id || null,
            customer_name: mut.payload.customer_name || null,
            customer_phone: mut.payload.customer_phone || null,
            status: mut.payload.status,
            synchronized_at: new Date().toISOString()
          })
          .eq('id', mut.payload.id)
          .select();
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { data, error, status } = await query;
        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : data,
          text: async () => JSON.stringify(error || data)
        };
      } else if (mut.type === 'CREATE_CASH_SHIFT') {
        // ignoreDuplicates: replay ulang (mis. sw.js dan halaman jalan bersamaan) tidak
        // boleh membuka lagi shift yang sudah ditutup.
        const query = supabase
          .from('cash_shifts')
          .upsert(buildCashShiftRow(mut.payload), { onConflict: 'id', ignoreDuplicates: true })
          .select();
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { data, error, status } = await query;

        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : data,
          text: async () => JSON.stringify(error || data)
        };
      } else if (mut.type === 'CLOSE_CASH_SHIFT') {
        const query = supabase
          .from('cash_shifts')
          .update(buildCashShiftClose(mut.payload))
          .eq('id', mut.payload.id)
          .select();
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { data, error, status } = await query;
        const notFound = !error && !isShiftCloseApplied(data);
        const failure = error || (notFound
          ? { code: 'SHIFT_NOT_FOUND', message: `Shift ${mut.payload.id} belum ada di server; tutup shift dicoba lagi.` }
          : null);

        response = {
          ok: !failure,
          status: notFound ? 404 : status,
          json: async () => failure || data,
          text: async () => JSON.stringify(failure || data)
        };
      } else if (mut.type === 'CREATE_BARBER') {
        const query = supabase
          .from('barbers')
          .upsert({
            id: mut.payload.id,
            nama: mut.payload.nama,
            is_active: Boolean(mut.payload.is_active ?? true),
            commission_rate: Number(mut.payload.commission_rate ?? 0),
            created_at: mut.payload.created_at || new Date().toISOString()
          })
          .select();
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { data, error, status } = await query;

        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : data,
          text: async () => JSON.stringify(error || data)
        };
      } else if (mut.type === 'UPDATE_BARBER') {
        const query = supabase
          .from('barbers')
          .update({
            nama: mut.payload.nama,
            is_active: mut.payload.is_active,
            commission_rate: mut.payload.commission_rate
          })
          .eq('id', mut.payload.id)
          .select();
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { data, error, status } = await query;

        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : data,
          text: async () => JSON.stringify(error || data)
        };
      } else if (mut.type === 'SET_BARBER_BREAK') {
        // Kasir tidak boleh update barbers langsung (RLS) -> lewat RPC
        const { data, error, status } = await supabase.rpc('set_barber_break', {
          p_barber_id: mut.payload.id,
          p_on_break: Boolean(mut.payload.is_on_break)
        });
        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : data,
          text: async () => JSON.stringify(error || data)
        };
      } else if (mut.type === 'CREATE_QUEUE_ENTRY' || mut.type === 'UPDATE_QUEUE_ENTRY') {
        const query = mut.type === 'CREATE_QUEUE_ENTRY'
          ? supabase
              .from('walkin_queue')
              .upsert(buildQueueEntryRow(mut.payload), { onConflict: 'id', ignoreDuplicates: true })
          : supabase
              .from('walkin_queue')
              .update(buildQueueEntryUpdate(mut.payload))
              .eq('id', mut.payload.id);
        query.headers['X-Correlation-Id'] = mut.correlationId || 'NO_CORRELATION';
        const { data, error, status } = await query;
        response = {
          ok: !error,
          status: status,
          json: async () => error ? error : data,
          text: async () => JSON.stringify(error || data)
        };
      }

      if (response) {
        console.log("📡 STATUS RESPONS SUPABASE:", {
          ok: response.ok,
          status: response.status,
          hasJson: typeof response.json === 'function'
        });

        if (typeof response.json === 'function') {
          try {
            const resData = await response.json();
            console.log("📦 ISI DATA/ERROR DARI SUPABASE:", resData);
          } catch (e) {
            console.log("⚠️ Gagal membaca json respons:", e.message);
          }
        }

        if (response.ok || (response.status >= 200 && response.status <= 299)) {
          const targetId = mut.id || mut.queueId;
          
          if (!targetId) {
            console.error("❌ ERROR: targetId UNDEFINED! Tidak ada properti 'id' atau 'queueId' di dalam objek mutasi ini.");
          } else {
            console.log(`🧹 Memicu penghapusan untuk ID: ${targetId}`);
            try {
              const dbAdapter = await getStorageAdapter();
              const deleteTx = dbAdapter.transaction(['OFFLINE_MUTATION_QUEUE', 'LOCAL_TRANSACTION_CACHE'], 'readwrite');
              const queueStore = deleteTx.objectStore('OFFLINE_MUTATION_QUEUE');
              const cacheStore = deleteTx.objectStore('LOCAL_TRANSACTION_CACHE');
              
              await queueStore.delete(targetId);
              console.log(`🎉 SUCCESS: ID ${targetId} resmi terhapus dari queue.`);

              if (mut.payload?.id) {
                const cachedTx = await cacheStore.get(mut.payload.id);
                if (cachedTx) {
                  cachedTx.status = 'Done';
                  await cacheStore.put(cachedTx);
                } else {
                  await cacheStore.put({
                    id: mut.payload.id,
                    status: 'Done',
                    created_at: mut.payload.created_at || new Date().toISOString()
                  });
                }
              }
              await deleteTx.done;
            } catch (err) {
              console.error(`❌ FAILURE: Gagal menghapus ID ${targetId} via adapter:`, err);
            }
          }

          successCount++;
          const duration = scheduler.now() - syncStart;
          await recordLatencyMetric(duration);

          if (circuitBreaker.status === 'HALF-OPEN') {
            circuitBreaker.status = 'CLOSED';
            circuitBreaker.failures = 0;
            circuitBreaker.currentCooldownDuration = 30000;
            console.log('[SYNC-CIRCUIT-BREAKER] Converted back to CLOSED after successful sync.');
          }

          console.log(`Sync Engine: Mutation synced successfully.`);
          await emitInfo({
            correlationId: mut.correlationId || 'NO_CORRELATION',
            eventType: 'SYNC_SUCCESS',
            layer: 'SYNC',
            entityId: mut.payload?.id || mut.id || null,
            severity: 'INFO',
            message: `Sync committed: ${mut.type}`,
            durationMs: duration
          });

          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('global-sync-complete'));
          }
        } else if (isDuplicateConflict(response.status, await response.text().catch(() => ''))) {
          console.warn(`Sync Engine: 409 Conflict (23505, data sudah ada) for mutation #${mut.queueId}. Deleting to unblock queue.`);
          const targetId = mut.id || mut.queueId;
          if (targetId) {
            try {
              const dbAdapter = await getStorageAdapter();
              const deleteTx = dbAdapter.transaction(['OFFLINE_MUTATION_QUEUE'], 'readwrite');
              const queueStore = deleteTx.objectStore('OFFLINE_MUTATION_QUEUE');
              await queueStore.delete(targetId);
              await deleteTx.done;
              console.log(`✅ Mutasi ID ${targetId} (409 Conflict) BERHASIL dihapus dari antrean.`);
            } catch (adapterError) {
              console.error("❌ Kegagalan saat eksekusi transaction 409 via adapter:", adapterError);
            }
          }

          successCount++; // Treated as sync execution resolve
          await emitWarn({
            correlationId: mut.correlationId || 'NO_CORRELATION',
            eventType: 'SYNC_FAILURE',
            layer: 'SYNC',
            entityId: mut.payload?.id || mut.id || null,
            message: `Sync conflict: ${mut.type} — 409 Conflict`,
            metadata: { httpStatus: 409 }
          });
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('sync-conflict', { detail: mut }));
          }
        } else {
          console.error(`🚨 SINKRONISASI DITOLAK: Status ${response.status}. Data tidak akan dihapus dari lokal.`);
          const errText = await response.text().catch(() => response.statusText);
          failCount++;
          lastErrorMsg = `Sync failure ${response.status}: ${errText}`;
          await emitError({
            correlationId: mut.correlationId || 'NO_CORRELATION',
            eventType: 'SYNC_FAILURE',
            layer: 'SYNC',
            entityId: mut.payload?.id || mut.id || null,
            message: `Sync failed: ${mut.type} — ${errText}`,
            metadata: { httpStatus: response?.status, errorCode: errText }
          });

          let postgresCode = '';
          try {
            const jsonErr = JSON.parse(errText);
            postgresCode = jsonErr.code || '';
          } catch (e) {}

          const isNonTransient = 
            response.status === 400 || 
            response.status === 401 || 
            response.status === 403 || 
            postgresCode === '42501' ||
            postgresCode === 'PGRST204' || 
            postgresCode === '23503' ||
            postgresCode === '22P02' ||
            errText.toLowerCase().includes('violates foreign key constraint') ||
            errText.toLowerCase().includes('violates row-level security') ||
            errText.toLowerCase().includes('in the schema cache');

          await handleMutationFailure(mut, errText, isNonTransient);
          if (isNonTransient) {
            const failedId = mut.payload?.id || mut.payload?.customer_id || mut.payload?.shift_id || mut.payload?.service_id || mut.id;
            if (failedId) quarantinedEntityIds.add(failedId);
          } else {
            break;
          }
        }
      }
    } catch (err) {
      failCount++;
      lastErrorMsg = err.message || 'Network transport failure';
      console.error(`Sync Engine: Network transport failure on mutation #${mut.queueId}. Postponing sync.`, err);
      await emitError({
        correlationId: mut.correlationId || 'NO_CORRELATION',
        eventType: 'SYNC_FAILURE',
        layer: 'SYNC',
        entityId: mut.payload?.id || mut.id || null,
        message: `Sync transport failure: ${mut.type} — ${lastErrorMsg}`,
        metadata: { error: lastErrorMsg }
      });
      await handleMutationFailure(mut, lastErrorMsg, false);
      break;
    }
  }

  const totalAttempted = successCount + failCount;
  if (totalAttempted > 0) {
    const failureRate = failCount / totalAttempted;

    const syncAnomaly = {
      metric: 'SYNC_FAILURE_RATE',
      value: failureRate,
      failCount,
      successCount,
      totalAttempted,
      status: failureRate >= 0.50 ? 'CRITICAL'
            : failureRate >= 0.10 ? 'WARNING'
            : 'NORMAL'
    };

    try {
      const dbAdapter = await getStorageAdapter();
      const existing = await dbAdapter.get('SYNC_ENGINE_STATE', 'sync_metrics') || { id: 'sync_metrics', history: [] };
      existing.history = [
        ...(existing.history || []).slice(-9), // keep last 10 cycles
        { timestamp: new Date().toISOString(), failureRate, failCount, successCount }
      ];
      await dbAdapter.put('SYNC_ENGINE_STATE', existing);
      dbAdapter.close();
    } catch (e) { }

    if (syncAnomaly.status === 'CRITICAL') {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fsrms-hard-failure', { detail: syncAnomaly }));
      }
    } else if (syncAnomaly.status === 'WARNING') {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fsrms-soft-alert', { detail: syncAnomaly }));
      }
    }
  }

  if (failCount > 0 && successCount === 0) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sync-total-failure', {
        detail: {
          failCount,
          lastError: lastErrorMsg,
          queueDepth: rawItems.length,
          timestamp: new Date().toISOString()
        }
      }));
    }
  }

  await sendTelemetry({
    event: "sync_execution",
    queue_depth: rawItems.length,
    success_count: successCount,
    fail_count: failCount,
    error_message: lastErrorMsg
  });
}

let renewInterval = null;

function startLockRenewal(tabId) {
  if (renewInterval) clearInterval(renewInterval);
  renewInterval = setInterval(async () => {
    try {
      const db = await getStorageAdapter();
      const tx = db.transaction('SYNC_ENGINE_STATE', 'readwrite');
      const store = tx.objectStore('SYNC_ENGINE_STATE');
      const currentLock = await store.get('active_sync_lock');
      if (currentLock && currentLock.tabId === tabId) {
        currentLock.lockedAt = scheduler.now();
        await store.put(currentLock);
      }
      await tx.done;
    } catch (err) {
      console.warn('[SYNC-CONCURRENCY] Lock renewal failed:', err);
    }
  }, 3000); // renew lock every 3 seconds
}

function stopLockRenewal() {
  if (renewInterval) {
    clearInterval(renewInterval);
    renewInterval = null;
  }
}

export async function flushMutationQueue() {
  if (isSyncing) {
    console.log('[SYNC-CONCURRENCY] Sync engine is already busy syncing. Skipping execution.');
    return;
  }

  // Circuit Breaker state check
  if (circuitBreaker.status === 'OPEN') {
    if (scheduler.now() >= circuitBreaker.cooldownUntil) {
      circuitBreaker.status = 'HALF-OPEN';
      console.log('[SYNC-CIRCUIT-BREAKER] Cooldown expired. Entering HALF-OPEN.');
    } else {
      console.warn(`[SYNC-CIRCUIT-BREAKER] Sync aborted. Circuit is OPEN. Cooldown active until ${new Date(circuitBreaker.cooldownUntil).toISOString()}`);
      return;
    }
  }

  // FREEZE CHECK: Hard failure protocol may have frozen the sync engine
  try {
    const db = await getStorageAdapter();
    const state = await db.get('SYNC_ENGINE_STATE', 'state');
    if (state?.frozen === true) {
      console.error('[SYNC-FREEZE] SyncEngine is frozen due to corruption detection.',
        'Frozen at:', state.frozenAt, '| Reason:', state.reason);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sync-engine-frozen', { detail: state }));
      }
      db.close();
      return; // HARD ABORT — do not process queue
    }
    db.close();
  } catch (err) {
    console.warn('[SYNC] Could not read freeze state:', err);
  }

  const runSyncCycle = async () => {
    isSyncing = true;
    try {
      await emitInfo({
        correlationId: crypto.randomUUID(),
        eventType: 'SYNC_START',
        layer: 'SYNC',
        message: 'Sync loop cycle started'
      });
      await doFlushMutationQueue();
    } finally {
      isSyncing = false;
      stopLockRenewal();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fsrms-sync-complete'));
        window.dispatchEvent(new CustomEvent('global-sync-complete'));
        window.dispatchEvent(new CustomEvent('pwa-sync-complete'));
      }
    }
  };

  // 1. Acquire Web Lock if API is present
  if (typeof navigator !== 'undefined' && navigator.locks) {
    try {
      await navigator.locks.request('active_sync_lock', { ifAvailable: true }, async (lock) => {
        if (!lock) {
          console.log('[SYNC-CONCURRENCY] Failed to acquire lock via Web Locks API (another tab is active). Skipping sync.');
          return;
        }
        await runSyncCycle();
      });
      return;
    } catch (err) {
      console.warn('[SYNC-CONCURRENCY] Web Locks API request failed, falling back to IndexedDB lock:', err);
    }
  }

  // 2. Fallback to IndexedDB locking
  const tabId = crypto.randomUUID();
  try {
    const db = await getStorageAdapter();
    const tx = db.transaction('SYNC_ENGINE_STATE', 'readwrite');
    const store = tx.objectStore('SYNC_ENGINE_STATE');
    const lock = await store.get('active_sync_lock');
    const now = scheduler.now();

    if (lock && lock.isLocked && (now - lock.lockedAt < 10000)) {
      console.log('[SYNC-CONCURRENCY] Sync deferred. Tab lock held via IndexedDB by tab:', lock.tabId);
      await tx.done;
      return;
    }

    await store.put({
      id: 'active_sync_lock',
      isLocked: true,
      lockedAt: now,
      tabId
    });
    await tx.done;

    startLockRenewal(tabId);

    await runSyncCycle();

    // Release lock
    const cleanDb = await getStorageAdapter();
    const cleanTx = cleanDb.transaction('SYNC_ENGINE_STATE', 'readwrite');
    const cleanStore = cleanTx.objectStore('SYNC_ENGINE_STATE');
    const currentLock = await cleanStore.get('active_sync_lock');
    if (currentLock && currentLock.tabId === tabId) {
      await cleanStore.delete('active_sync_lock');
    }
    await cleanTx.done;
  } catch (err) {
    console.error('[SYNC-CONCURRENCY] Failed during IndexedDB locking process:', err);
    // If locks completely failed to initialize (e.g. MemoryAdapter under SSR), run fallback single thread anyway
    await runSyncCycle();
  } finally {
    stopLockRenewal();
  }
}
