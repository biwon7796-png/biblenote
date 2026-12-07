import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { chapterKey, type ChapterRef, type StudyNote, type VerseRef } from '../types';
import { deleteRecord, getAllStudyNotes, putRecord } from './db';
import { afterComposition, cancelSave, isUnsaved, now, saveLater, saveNow, uid } from '../lib/util';
import { buildChapterIndex, chapterOrder, normalizeRefs, pickColor } from '../lib/refs';

export type StudyPatch = Partial<Pick<StudyNote, 'title' | 'body' | 'rich' | 'tags' | 'color' | 'refs' | 'sources'>>;

/**
 * 연구 노트 저장소 — 세 보기 모드가 함께 쓰는 단 하나의 연구 데이터.
 * 시작할 때 한 번 모두 읽어 메모리에 두고, 장별 연결 색인을 만들어 현재 장의 연구만 빠르게 꺼낸다.
 * 글자 편집은 300ms 마다 모아서, 구조 변경(연결 범위·색·태그·삭제)은 바로 저장한다.
 */
export function useStudyNotes() {
  const [all, setAll] = useState<StudyNote[] | null>(null);
  const ref = useRef(all);
  ref.current = all;

  // 아직 저장이 끝나지 않은 노트(입력 중·저장 실패)는 저장소에서 다시 읽은 값으로 덮어쓰지 않는다 — 최신 입력 보존. IME 조합 중에는 조합이 끝난 뒤에 적용.
  const reload = useCallback(
    () =>
      void getAllStudyNotes().then((db) =>
        afterComposition(() =>
          setAll((prev) => {
            const dirty = (prev ?? []).filter((n) => isUnsaved(`study:${n.id}`));
            if (!dirty.length) return db;
            const mine = new Map(dirty.map((n) => [n.id, n]));
            return [...db.map((n) => mine.get(n.id) ?? n), ...dirty.filter((n) => !db.some((x) => x.id === n.id))];
          }),
        ),
      ),
    [],
  );
  useEffect(reload, [reload]);

  const index = useMemo(() => buildChapterIndex(all ?? []), [all]);
  const byId = useMemo(() => new Map((all ?? []).map((n) => [n.id, n])), [all]);

  /** 현재 장과 관계된 연구 (표시 번호 순) */
  const forChapter = useCallback(
    (c: ChapterRef | null) => {
      if (!c || !all) return [];
      const ids = index.get(chapterKey(c));
      return ids ? chapterOrder([...ids].map((id) => byId.get(id)!).filter(Boolean), c) : [];
    },
    [all, index, byId],
  );

  const api = useMemo(() => {
    const find = (id: string) => ref.current?.find((n) => n.id === id);
    /** 저장하는 순간의 최신 노트를 쓴다 (재시도해도 옛 입력으로 되돌아가지 않음) */
    const putLatest = async (id: string) => {
      const n = find(id);
      if (n) await putRecord('studyNotes', n);
    };
    const write = (n: StudyNote) => setAll((xs) => (xs ? (xs.some((x) => x.id === n.id) ? xs.map((x) => (x.id === n.id ? n : x)) : [...xs, n]) : xs));
    return {
      /**
       * 새 연구 노트. refs 가 있으면 그 절들에 연결(첫 절의 장이 노트의 장), 없으면 c 장의 장 단위 연구.
       * 색은 그 장에서 아직 쓰지 않은 연구 색.
       */
      add(c: ChapterRef, opts: { refs?: VerseRef[]; title?: string; chapterNotes?: StudyNote[] } = {}) {
        const refs = normalizeRefs(opts.refs ?? []);
        const home = refs[0] ? { ...c, book: refs[0].book, chapter: refs[0].chapter } : c;
        const list = opts.chapterNotes ?? [];
        const t = now();
        const sn: StudyNote = {
          id: uid(),
          translationId: home.translationId,
          book: home.book,
          chapter: home.chapter,
          chapterKey: chapterKey(home),
          createdAt: t,
          updatedAt: t,
          title: opts.title ?? '',
          body: '',
          order: list.length ? Math.max(...list.map((n) => n.order)) + 1 : 0,
          color: pickColor(list),
          ...(refs.length ? { refs } : {}),
        };
        write(sn);
        // 같은 순간의 update(예: 발췌로 만든 노트에 내용 채우기)가 새 노트를 찾을 수 있게
        ref.current = ref.current ? [...ref.current, sn] : ref.current;
        saveNow(`study:${sn.id}`, () => putLatest(sn.id));
        return sn;
      },
      update(id: string, patch: StudyPatch, { immediate = false } = {}) {
        const cur = find(id);
        if (!cur) return;
        const next: StudyNote = { ...cur, ...patch, updatedAt: now() };
        if (patch.refs) {
          // 연결 범위를 바꾸면 노트의 장도 첫 연결 절의 장으로 (범위를 모두 풀면 원래 장의 장 단위 연구로 남는다)
          const refs = normalizeRefs(patch.refs);
          if (refs.length) {
            next.refs = refs;
            next.book = refs[0].book;
            next.chapter = refs[0].chapter;
            next.chapterKey = chapterKey(next);
          } else delete next.refs;
        }
        if (patch.tags) next.tags = [...new Set(patch.tags.map((t) => t.trim().replace(/^#/, '')).filter(Boolean))];
        write(next);
        ref.current = ref.current?.map((x) => (x.id === id ? next : x)) ?? null;
        if (immediate) saveNow(`study:${id}`, () => putLatest(id));
        else saveLater(`study:${id}`, () => putLatest(id));
      },
      /** 지우고, 되돌리기용 원본을 돌려준다 */
      remove(id: string) {
        const cur = find(id);
        cancelSave(`study:${id}`);
        setAll((xs) => xs?.filter((x) => x.id !== id) ?? xs);
        ref.current = ref.current?.filter((x) => x.id !== id) ?? null;
        saveNow(`study:${id}`, () => deleteRecord('studyNotes', id));
        return cur ?? null;
      },
      /** 지운 노트 되살리기 (같은 id·내용·작성일) */
      restore(n: StudyNote) {
        write(n);
        ref.current = ref.current && !ref.current.some((x) => x.id === n.id) ? [...ref.current, n] : ref.current;
        saveNow(`study:${n.id}`, () => putLatest(n.id));
      },
    };
  }, []);

  return { all, ready: all !== null, forChapter, byId, reload, ...api };
}
export type StudyStore = ReturnType<typeof useStudyNotes>;
