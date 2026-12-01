import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { chapterKey, type ChapterRef, type StudyNote, type Underline, type VerseNote } from '../types';
import { deleteRecord, loadChapterRecords, putRecord } from './db';
import { cancelSave, now, saveLater, uid } from '../lib/util';
import type { VerseSpan } from '../lib/selection';

interface State {
  key: string;
  underlines: Underline[];
  notes: VerseNote[];
  studyNotes: StudyNote[];
}

/** 현재 장의 밑줄·필기·연구 노트. 모든 변경은 즉시 화면에 반영되고 IndexedDB 에 자동 저장된다. */
export function useChapterNotes(ref: ChapterRef | null) {
  const key = ref ? chapterKey(ref) : '';
  const [state, setState] = useState<State | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    if (!key) return;
    let alive = true;
    void loadChapterRecords(key).then((r) => alive && setState({ key, ...r }));
    return () => {
      alive = false;
    };
  }, [key]);

  const base = useCallback(
    () => ({ translationId: ref!.translationId, book: ref!.book, chapter: ref!.chapter, chapterKey: key, createdAt: now(), updatedAt: now() }),
    [ref, key],
  );

  const api = useMemo(() => {
    const set = (fn: (s: State) => State) => setState((s) => (s ? fn(s) : s));
    const find = <K extends 'underlines' | 'notes' | 'studyNotes'>(store: K, id: string) =>
      (stateRef.current?.[store] as { id: string }[] | undefined)?.find((r) => r.id === id) as State[K][number] | undefined;

    return {
      addUnderlines(spans: VerseSpan[], color: string) {
        const created: Underline[] = spans.map((s) => ({ ...base(), id: uid(), ...s, color }));
        set((st) => ({ ...st, underlines: [...st.underlines, ...created] }));
        created.forEach((u) => void putRecord('underlines', u));
        return created;
      },
      updateUnderline(id: string, patch: Partial<Pick<Underline, 'color'>>) {
        const cur = find('underlines', id);
        if (!cur) return;
        const next = { ...cur, ...patch, updatedAt: now() };
        set((st) => ({ ...st, underlines: st.underlines.map((u) => (u.id === id ? next : u)) }));
        void putRecord('underlines', next);
      },
      /** 밑줄을 지워도 연결된 필기는 남긴다 (연결만 해제) */
      deleteUnderline(id: string) {
        const linked = stateRef.current?.notes.filter((n) => n.underlineId === id) ?? [];
        const unlinked = linked.map((n) => ({ ...n, underlineId: null, updatedAt: now() }));
        set((st) => ({
          ...st,
          underlines: st.underlines.filter((u) => u.id !== id),
          notes: st.notes.map((n) => unlinked.find((x) => x.id === n.id) ?? n),
        }));
        void deleteRecord('underlines', id);
        unlinked.forEach((n) => void putRecord('notes', n));
      },
      addNote(verse: number, color: string, underlineId: string | null = null) {
        const siblings = stateRef.current?.notes.filter((n) => n.verse === verse) ?? [];
        const note: VerseNote = {
          ...base(),
          id: uid(),
          verse,
          underlineId,
          text: '',
          color,
          order: siblings.length ? Math.max(...siblings.map((n) => n.order)) + 1 : 0,
        };
        set((st) => ({ ...st, notes: [...st.notes, note] }));
        // 빈 노트는 아직 저장하지 않는다 — 첫 글자를 쓸 때 저장
        return note;
      },
      updateNote(id: string, patch: Partial<Pick<VerseNote, 'text' | 'color'>>) {
        set((st) => ({ ...st, notes: st.notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: now() } : n)) }));
        saveLater(`note:${id}`, () => {
          const n = find('notes', id);
          if (n && n.text.trim()) return putRecord('notes', n);
        });
      },
      deleteNote(id: string) {
        cancelSave(`note:${id}`);
        set((st) => ({ ...st, notes: st.notes.filter((n) => n.id !== id) }));
        void deleteRecord('notes', id);
      },
      addStudyNote(title = '') {
        const list = stateRef.current?.studyNotes ?? [];
        const sn: StudyNote = { ...base(), id: uid(), title, body: '', order: list.length ? Math.max(...list.map((n) => n.order)) + 1 : 0 };
        set((st) => ({ ...st, studyNotes: [...st.studyNotes, sn] }));
        void putRecord('studyNotes', sn);
        return sn;
      },
      updateStudyNote(id: string, patch: Partial<Pick<StudyNote, 'title' | 'body' | 'rich'>>) {
        set((st) => ({ ...st, studyNotes: st.studyNotes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: now() } : n)) }));
        saveLater(`study:${id}`, () => {
          const n = find('studyNotes', id);
          if (n) return putRecord('studyNotes', n);
        });
      },
      deleteStudyNote(id: string) {
        cancelSave(`study:${id}`);
        set((st) => ({ ...st, studyNotes: st.studyNotes.filter((n) => n.id !== id) }));
        void deleteRecord('studyNotes', id);
      },
      reload() {
        if (key) void loadChapterRecords(key).then((r) => setState({ key, ...r }));
      },
    };
  }, [base, key]);

  const ready = state?.key === key ? state : null;
  return { data: ready, ...api };
}
export type ChapterNotesApi = ReturnType<typeof useChapterNotes>;
