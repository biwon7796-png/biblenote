import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { chapterKey, type ChapterRef, type StudyNote, type Underline, type VerseNote } from '../types';
import { applyRecordChanges, deleteRecord, loadChapterRecords, putRecord } from './db';
import { cancelSave, now, saveLater, uid } from '../lib/util';
import type { VerseSpan } from '../lib/selection';
import {
  applyToLists,
  emptyChanges,
  kindOf,
  mergeChanges,
  planDeleteWithNotes,
  planErase,
  planNoteColor,
  planPaint,
  planRecolor,
  type Changes,
  type MarkKind,
} from '../lib/marks';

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

    /**
     * 밑줄·형광펜·필기 변경 묶음을 화면과 저장소에 함께 반영한다(저장은 한 트랜잭션).
     * 되돌리기용 역변경을 돌려준다. 아직 글자가 없는 새 필기(초안)는 저장하지 않는다.
     */
    const commit = (c: Changes): Changes => {
      const st = stateRef.current;
      const inv = emptyChanges();
      if (!st || (!c.putUl.length && !c.delUl.length && !c.putNotes.length && !c.delNotes.length)) return inv;
      for (const u of c.putUl) {
        const prev = st.underlines.find((x) => x.id === u.id);
        if (prev) inv.putUl.push(prev);
        else inv.delUl.push(u.id);
      }
      for (const id of c.delUl) {
        const prev = st.underlines.find((x) => x.id === id);
        if (prev) inv.putUl.push(prev);
      }
      for (const n of c.putNotes) {
        const prev = st.notes.find((x) => x.id === n.id);
        if (prev) inv.putNotes.push(prev);
        else inv.delNotes.push(n.id);
      }
      for (const id of c.delNotes) {
        const prev = st.notes.find((x) => x.id === id);
        if (prev) inv.putNotes.push(prev);
      }
      const next = applyToLists(st.underlines, st.notes, c);
      stateRef.current = { ...st, underlines: next.uls, notes: next.notes }; // 이어지는 계산이 바로 새 상태를 보도록
      set((x) => {
        const n = applyToLists(x.underlines, x.notes, c);
        return { ...x, underlines: n.uls, notes: n.notes };
      });
      c.delNotes.forEach((id) => cancelSave(`note:${id}`));
      void applyRecordChanges({ ...c, putNotes: c.putNotes.filter((n) => n.text.trim()) });
      return inv;
    };
    const ctx = () => ({ now: now(), uid });
    const cur = () => stateRef.current ?? { underlines: [] as Underline[], notes: [] as VerseNote[] };

    const recolorMark = (id: string, color: string) => {
      const { underlines: uls, notes } = cur();
      return commit(planRecolor(uls, notes, id, color, now()));
    };
    /**
     * 선택 범위에 밑줄/형광펜을 칠한다. 같은 종류의 기존 표시는 겹친 부분만 새 색으로 바뀐다(중복 기록 없음).
     * 범위마다 그 범위를 맡은 표시 기록을 돌려준다.
     */
    const paint = (kind: MarkKind, spans: VerseSpan[], color: string) => {
      let { underlines: uls, notes } = cur();
      let all = emptyChanges();
      const targets: Underline[] = [];
      const b = base();
      const common = { translationId: b.translationId, book: b.book, chapter: b.chapter, chapterKey: b.chapterKey };
      for (const span of spans) {
        const r = planPaint(uls, notes, span, kind, color, common, ctx());
        targets.push(r.target);
        all = mergeChanges(all, r.changes);
        ({ uls, notes } = applyToLists(uls, notes, r.changes));
      }
      return { targets, undo: commit(all) };
    };

    return {
      /** 되돌리기 등: 계산해 둔 변경을 그대로 적용 */
      apply: commit,
      paint,
      /** 선택 범위의 밑줄/형광펜만 지운다(지우개). 필기는 남고 연결만 풀린다. */
      erase(kind: MarkKind, spans: Pick<VerseSpan, 'verse' | 'start' | 'end'>[]) {
        let { underlines: uls, notes } = cur();
        let all = emptyChanges();
        for (const span of spans) {
          const c = planErase(uls, notes, span, kind, ctx());
          all = mergeChanges(all, c);
          ({ uls, notes } = applyToLists(uls, notes, c));
        }
        return commit(all);
      },
      /** 밑줄과 그 밑줄에 연결된 필기를 함께 지운다 */
      deleteUnderlinesWithNotes(ids: string[]) {
        return commit(planDeleteWithNotes(ids, cur().notes));
      },
      /** 필기 여러 개 지우기 (표시는 그대로) */
      deleteNotes(ids: string[]) {
        return commit({ ...emptyChanges(), delNotes: ids });
      },
      /** 한 절의 표시·필기를 지운다 */
      clearVerse(verse: number, what: { underline?: boolean; highlight?: boolean; notes?: boolean }) {
        const { underlines: uls, notes } = cur();
        const ids = uls
          .filter((u) => u.verse === verse && ((what.underline && kindOf(u) === 'underline') || (what.highlight && kindOf(u) === 'highlight')))
          .map((u) => u.id);
        const c: Changes = { ...emptyChanges(), delUl: ids };
        if (what.notes) c.delNotes = notes.filter((n) => n.verse === verse).map((n) => n.id);
        else {
          const t = now();
          c.putNotes = notes.filter((n) => n.underlineId && ids.includes(n.underlineId)).map((n) => ({ ...n, underlineId: null, updatedAt: t }));
        }
        return commit(c);
      },
      /** 표시 하나의 색 바꾸기 (밑줄이면 연결된 필기 색도 함께) */
      recolorMark,
      addUnderlines(spans: VerseSpan[], color: string) {
        return paint('underline', spans, color).targets;
      },
      updateUnderline(id: string, patch: Partial<Pick<Underline, 'color'>>) {
        if (patch.color) recolorMark(id, patch.color);
      },
      /** 밑줄을 지워도 연결된 필기는 남긴다 (연결만 해제) */
      deleteUnderline(id: string) {
        const { underlines: uls, notes } = cur();
        const u = uls.find((x) => x.id === id);
        if (!u) return emptyChanges();
        return commit(planErase([u], notes, u, kindOf(u), ctx()));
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
        if (patch.color) {
          // 색: 밑줄에 연결된 필기면 밑줄(과 같은 밑줄의 다른 필기)까지 한 트랜잭션으로
          const { underlines: uls, notes } = cur();
          commit(planNoteColor(uls, notes, id, patch.color, now()));
          if (patch.text === undefined) return;
        }
        const textPatch = patch.text === undefined ? {} : { text: patch.text };
        set((st) => ({ ...st, notes: st.notes.map((n) => (n.id === id ? { ...n, ...textPatch, updatedAt: now() } : n)) }));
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
