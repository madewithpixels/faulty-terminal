/* High scores behind a small async interface:
     list()               -> Promise<[{ name, score }]>, best first
     submit({name,score}) -> Promise<{ list, index }>   (index -1 if not placed)
   Swap createLocalScores for a server-backed object with the same two methods. */
export const SIZE = 8;
const KEY = 'ft-game-scores';

export const cleanName = (s) => (String(s || '').toUpperCase().replace(/[^A-Z]/g, '') + 'AAA').slice(0, 3);
export const qualifies = (list, score) => score > 0 && (list.length < SIZE || score > list[list.length - 1].score);

export function createLocalScores(storage) {
  let memory = [];
  const read = () => {
    try {
      const v = JSON.parse((storage || localStorage).getItem(KEY));
      if (Array.isArray(v)) return v.filter((e) => e && Number.isFinite(e.score)).map((e) => ({ name: cleanName(e.name), score: e.score })).slice(0, SIZE);
    } catch (_) { /* private mode, blocked storage, bad data */ }
    return memory;
  };
  return {
    async list() { return read(); },
    async submit({ name, score }) {
      const list = read().slice();
      const entry = { name: cleanName(name), score: Math.max(0, Math.floor(score)) };
      let index = list.findIndex((e) => entry.score > e.score);
      if (index < 0) index = list.length;
      list.splice(index, 0, entry);
      memory = list.slice(0, SIZE);
      try { (storage || localStorage).setItem(KEY, JSON.stringify(memory)); } catch (_) { /* keep in memory */ }
      return { list: memory, index: index < SIZE ? index : -1 };
    },
  };
}
