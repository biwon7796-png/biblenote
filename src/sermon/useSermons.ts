import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deleteSermon, getAllSermons, putSermon } from '../data/db';
import { cancelSave, now, saveLater, saveNow, uid } from '../lib/util';
import { newSermon, normalizeSermon, type Sermon } from './model';

/**
 * 설교 프로젝트 저장소. 시작할 때 한 번 모두 읽어 메모리에 두고,
 * 글자 편집은 400ms 마다 모아서, 구조 변경(상태·삭제·복제 등)은 바로 저장한다.
 */
export function useSermons() {
  const [all, setAll] = useState<Sermon[] | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const ref = useRef(all);
  ref.current = all;
  const reload = useCallback(() => void getAllSermons().then((xs) => setAll(xs.map((x) => normalizeSermon(x)))), []);
  useEffect(reload, [reload]);
  const byId = useMemo(() => new Map((all ?? []).map((s) => [s.id, s])), [all]);

  const api = useMemo(() => {
    const write = (s: Sermon) => {
      setAll((xs) => (xs ? (xs.some((x) => x.id === s.id) ? xs.map((x) => (x.id === s.id ? s : x)) : [s, ...xs]) : xs));
      ref.current = ref.current ? (ref.current.some((x) => x.id === s.id) ? ref.current.map((x) => (x.id === s.id ? s : x)) : [s, ...ref.current]) : null;
    };
    const persist = async (s: Sermon) => {
      await putSermon(s);
      setSavedAt(new Date().toISOString());
    };
    const persistLatest = async (id: string) => {
      const s = ref.current?.find((x) => x.id === id);
      if (s) await persist(s);
    };
    return {
      add(init: Partial<Sermon> & { translationId: string }) {
        const s = newSermon({ ...init, id: uid(), now: now() });
        write(s);
        saveNow(`sermon:${s.id}`, () => persistLatest(s.id));
        return s;
      },
      /** patch 는 이전 값을 받아 새 값을 돌려주는 함수도 된다 (자료·개요 배열 편집) */
      update(id: string, patch: Partial<Sermon> | ((s: Sermon) => Partial<Sermon>), { immediate = false } = {}) {
        const cur = ref.current?.find((x) => x.id === id);
        if (!cur) return;
        const next: Sermon = { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch), updatedAt: now() };
        write(next);
        if (immediate) {
          saveNow(`sermon:${id}`, () => persistLatest(id));
        } else saveLater(`sermon:${id}`, () => persistLatest(id), 400);
      },
      remove(id: string) {
        const cur = ref.current?.find((x) => x.id === id) ?? null;
        cancelSave(`sermon:${id}`);
        setAll((xs) => xs?.filter((x) => x.id !== id) ?? xs);
        ref.current = ref.current?.filter((x) => x.id !== id) ?? null;
        void deleteSermon(id);
        return cur;
      },
      restore(s: Sermon) {
        write(s);
        saveNow(`sermon:${s.id}`, () => persistLatest(s.id));
      },
      /** 복제: 새 고유 ID, 상태는 준비 중, 자료·개요·원고는 복사 (원본 설교는 그대로) */
      duplicate(id: string) {
        const cur = ref.current?.find((x) => x.id === id);
        if (!cur) return null;
        const t = now();
        const copy: Sermon = { ...structuredClone(cur), id: uid(), title: `${cur.title || '제목 없는 설교'} (사본)`, status: 'draft', favorite: false, date: '', createdAt: t, updatedAt: t, pulpit: { ...cur.pulpit, block: 0 } };
        write(copy);
        saveNow(`sermon:${copy.id}`, () => persistLatest(copy.id));
        return copy;
      },
    };
  }, []);

  return { all, ready: all !== null, byId, savedAt, reload, ...api };
}
export type SermonStore = ReturnType<typeof useSermons>;
