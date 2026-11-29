// The feed record. Everything stays in this browser (localStorage); nothing is
// sent to a server. If storage is unavailable, the app keeps working with an
// in-memory copy for the session.

const KEYS = {
  log: 'aaramse.log.v1',
  seeded: 'aaramse.seeded.v1',
  schedule: 'aaramse.schedule.v1',
};

const HOUR = 60 * 60 * 1000;
const WEEK = 7 * 24 * HOUR;

function safeStorage() {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return null;
    const probe = '__aaramse_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

/** Six sample feeds from the last two days, so the weekly record has something to read out. */
export function sampleEntries(now = Date.now()) {
  const feed = (hoursAgo, ml) => ({ at: now - hoursAgo * HOUR, status: 'completed', ml, sample: true });
  return [
    feed(46, 200),
    feed(43, 200),
    feed(40, 150),
    feed(22, 200),
    { at: now - 19 * HOUR, status: 'stopped', ml: null, step: 5, reason: 'feed', heard: 'खाँसी आ रही है', sample: true },
    feed(16, 250),
  ];
}

/** The week in three numbers: feeds completed, total ml, and times a feed was stopped. */
export function weekSummary(entries, now = Date.now()) {
  const recent = entries.filter((entry) => entry.at > now - WEEK && entry.at <= now);
  const completed = recent.filter((entry) => entry.status === 'completed');
  return {
    n: completed.length,
    ml: completed.reduce((total, entry) => total + (Number(entry.ml) || 0), 0),
    k: recent.filter((entry) => entry.status === 'stopped').length,
  };
}

export function createStore(storage = safeStorage()) {
  const memory = new Map();

  function read(key, fallback) {
    let raw = null;
    try {
      raw = storage ? storage.getItem(key) : null;
    } catch {
      raw = null; // storage blocked: fall through to this session's copy
    }
    if (raw == null) raw = memory.has(key) ? memory.get(key) : null;
    if (raw == null) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function write(key, value) {
    const raw = JSON.stringify(value);
    memory.set(key, raw);
    try {
      if (storage) storage.setItem(key, raw);
    } catch {
      // Storage full or blocked: the in-memory copy still serves this session.
    }
  }

  function remove(key) {
    memory.delete(key);
    try {
      if (storage) storage.removeItem(key);
    } catch {
      // nothing to do
    }
  }

  return {
    persistent: Boolean(storage),

    entries() {
      const list = read(KEYS.log, []);
      return Array.isArray(list) ? list.slice().sort((a, b) => b.at - a.at) : [];
    },

    add(entry) {
      const list = read(KEYS.log, []);
      const next = Array.isArray(list) ? list : [];
      next.push({ ...entry });
      write(KEYS.log, next);
    },

    /** Put the sample feeds in once, on first use, so the record is not empty. */
    seedOnce(now = Date.now()) {
      if (read(KEYS.seeded, false)) return false;
      const list = read(KEYS.log, []);
      if (!Array.isArray(list) || list.length === 0) write(KEYS.log, sampleEntries(now));
      write(KEYS.seeded, true);
      return true;
    },

    summary(now = Date.now()) {
      return weekSummary(this.entries(), now);
    },

    schedule() {
      return read(KEYS.schedule, null);
    },

    setSchedule(schedule) {
      if (schedule) write(KEYS.schedule, schedule);
      else remove(KEYS.schedule);
    },

    /** Forget everything and start again with the sample feeds. */
    reset(now = Date.now()) {
      remove(KEYS.log);
      remove(KEYS.seeded);
      remove(KEYS.schedule);
      this.seedOnce(now);
    },
  };
}
