import type { ChapterText, StudyNote, VerseNote } from '../types';
import type { PrintOptions } from '../components/PrintDocument';

/** 출력 ‘내용’ 선택을 실제로 실을 목록으로 바꾼다. 두 지면(Paper Atelier · 기존)과 출력 단추가 같은 결과를 쓴다 */
export function printContent(text: ChapterText, allNotes: VerseNote[], studyNotes: StudyNote[], opts: PrintOptions) {
  const inRange = (v: number) => v >= opts.from && v <= opts.to;
  const whole = opts.from <= (text.verses[0]?.v ?? 1) && opts.to >= (text.verses[text.verses.length - 1]?.v ?? 0);
  const verses = opts.includeScripture ? text.verses.filter((v) => inRange(v.v)) : [];
  const notes = opts.includeNotes
    ? allNotes.filter((n) => inRange(n.verse) && n.text.trim()).sort((a, b) => a.verse - b.verse || a.order - b.order)
    : [];
  const related = studyNotes
    .filter((n) => (n.title.trim() || n.body.trim()) && (whole || !n.refs?.length || n.refs.some((r) => r.book === text.book && r.chapter === text.chapter && inRange(r.verse))))
    .sort((a, b) => a.order - b.order);
  const study = opts.includeStudy ? related : [];
  const sources = opts.includeSources !== false
    ? related.flatMap((n) => n.sources ?? []).filter((s, i, all) => all.findIndex((x) => x.resourceId === s.resourceId && x.printed === s.printed && x.page === s.page && x.locator === s.locator) === i)
    : [];
  return { whole, verses, notes, study, sources, empty: !verses.length && !notes.length && !study.length && !sources.length };
}
