import { useCallback, useMemo, useRef, useState } from 'react';
import { cancelSave, now, saveLater, uid } from '../lib/util';
import { normalizeIdea, splitIdea, type IdeaHead, type IdeaRecord } from './model';
import { deleteIdea, getAllIdeaHeads, getIdea, saveIdea } from './store';

/**
 * 아이디어 노트 저장소. 머리 정보만 메모리에 둔다 (본문은 열 때 읽는다 — 1만 건 이상 대비).
 * 처음 쓸 때(load) 한 번 읽는다 → 앱 시작 시간에 영향 없음.
 * 글자 편집은 400ms 마다 모아서, 구조 변경(태그 · 본문 연결 · 링크 · 삭제)은 바로 저장한다.
 */
export function useIdeas(translationId: string) {
  const [heads, setHeads] = useState<IdeaHead[] | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  /** 마지막 저장이 실패했는지 (내용은 메모리에 남아 있고 3초 뒤 다시 저장한다) */
  const [saveError, setSaveError] = useState(false);
  /** 편집 중인 노트들의 전체 기록 (본문 포함) */
  const open = useRef(new Map<string, IdeaRecord>());
  const dirty = useRef(new Set<string>());
  const [syncVersion, setSyncVersion] = useState(0);
  const loading = useRef<Promise<void> | null>(null);

  const load = useCallback(() => {
    loading.current ??= getAllIdeaHeads().then((xs) => setHeads(xs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))));
    return loading.current;
  }, []);
  /** 복원 · 동기화 뒤: 이미 읽어 둔 경우에만 다시 읽는다 (아직 열지 않았으면 처음 열 때 읽는다) */
  const reload = useCallback(() => {
    open.current.clear();
    if (!loading.current) return Promise.resolve();
    loading.current = null;
    return load();
  }, [load]);
  const reloadFromSync = useCallback(async () => {
    await Promise.all([...open.current].map(async ([id, cached]) => {
      if (dirty.current.has(id)) return;
      const synced = await getIdea(id);
      if (dirty.current.has(id) || open.current.get(id) !== cached) return;
      if (synced) open.current.set(id, synced);
      else open.current.delete(id);
    }));
    if (loading.current) {
      await loading.current;
      const xs = await getAllIdeaHeads();
      const drafts = [...open.current.values()].filter((r) => dirty.current.has(r.id)).map((r) => splitIdea(r).head);
      setHeads([...xs.filter((h) => !dirty.current.has(h.id)), ...drafts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    }
    setSyncVersion((x) => x + 1);
  }, []);

  const api = useMemo(() => {
    const setHead = (h: IdeaHead) => setHeads((xs) => (xs ? [h, ...xs.filter((x) => x.id !== h.id)] : [h]));
    const persist = async (id: string) => {
      const r = open.current.get(id);
      if (!r || !dirty.current.has(id)) return;
      try {
        await saveIdea(r); // 머리 · 본문 한 트랜잭션 — 실패하면 둘 다 예전 그대로
        if (open.current.get(id) === r) dirty.current.delete(id);
        setSavedAt(new Date().toISOString());
        setSaveError(false);
      } catch (e) {
        console.warn('아이디어 노트 저장 실패', e);
        setSaveError(true);
        saveLater(`idea:${id}`, () => persist(id), 3000);
      }
    };
    return {
      /** 편집할 노트 (본문 포함) — 처음 열 때 저장소에서 읽는다 */
      async get(id: string): Promise<IdeaRecord | null> {
        const cached = open.current.get(id);
        if (cached) return cached;
        const r = await getIdea(id);
        if (r) open.current.set(id, r);
        return r;
      },
      /**
       * 읽기 전용 (내보내기): 편집 중인 노트면 그 최신 내용, 아니면 저장소에서 읽기만 한다.
       * get() 과 달리 편집 목록에 넣지 않는다 → 나중의 flush 가 이 노트를 다시 쓰지 않는다 (내보내기가 원본을 건드리지 않게).
       */
      async peek(id: string): Promise<IdeaRecord | null> {
        return open.current.get(id) ?? (await getIdea(id));
      },
      add(init: Partial<IdeaRecord> = {}) {
        const t = now();
        const r = normalizeIdea({ ...init, id: uid(), translationId: init.translationId ?? translationId, createdAt: t, updatedAt: t });
        open.current.set(r.id, r);
        dirty.current.add(r.id);
        setHead(splitIdea(r).head);
        void persist(r.id);
        return r;
      },
      update(id: string, patch: Partial<IdeaRecord>, { immediate = false } = {}) {
        const cur = open.current.get(id);
        if (!cur) return null;
        const next = { ...cur, ...patch, updatedAt: now() };
        open.current.set(id, next);
        dirty.current.add(id);
        setHead(splitIdea(next).head);
        if (immediate) {
          cancelSave(`idea:${id}`);
          void persist(id);
        } else saveLater(`idea:${id}`, () => persist(id), 400);
        return next;
      },
      /** 지금 바로 저장 (창을 닫을 때) */
      flush(id: string) {
        cancelSave(`idea:${id}`);
        return persist(id);
      },
      async remove(id: string) {
        const cur = open.current.get(id) ?? (await getIdea(id));
        cancelSave(`idea:${id}`);
        open.current.delete(id);
        dirty.current.delete(id);
        setHeads((xs) => xs?.filter((x) => x.id !== id) ?? xs);
        await deleteIdea(id);
        return cur;
      },
      restore(r: IdeaRecord) {
        open.current.set(r.id, r);
        dirty.current.add(r.id);
        setHead(splitIdea(r).head);
        void persist(r.id);
      },
    };
  }, [translationId]);

  return { heads, ready: heads !== null, savedAt, saveError, load, reload, reloadFromSync, syncVersion, ...api };
}
export type IdeaStore = ReturnType<typeof useIdeas>;
