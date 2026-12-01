import { chapterKey, type Settings, type StudyNote, type Underline, type VerseNote } from '../types';
import { LEGACY_TRANSLATIONS, loadChapter } from './bible';
import { getDB } from './db';

/**
 * 앱 수준 데이터 이전 (본문이 필요해서 IndexedDB 업그레이드 단계에서는 할 수 없는 것).
 * 각 이전은 meta 에 완료 표시를 남겨 한 번만 실행된다. 기존 기록은 지우지 않고 같은 ID 로 고쳐 쓴다.
 *
 * krv-sample → krv : 시제품 샘플 본문에 쓴 필기를 개역한글 본문으로 옮긴다.
 *   밑줄은 저장해 둔 원문(quote)으로 위치를 다시 찾는다. 찾지 못하면 위치를 그대로 둔다.
 * 옛 백업을 나중에 복원해도 옮겨지도록, 시작할 때와 복원 후마다 실행한다 (옮길 것이 없으면 아무 일도 하지 않음).
 */
export async function runDataMigrations(settings: Settings): Promise<{ moved: number; relocated: number; unresolved: number; settings: Settings }> {
  const db = await getDB();
  const result = { moved: 0, relocated: 0, unresolved: 0, settings };
  for (const [from, to] of Object.entries(LEGACY_TRANSLATIONS)) {
    const flag = `migration:${from}->${to}`;
    const [uls, notes, studies] = await Promise.all([db.getAll('underlines'), db.getAll('notes'), db.getAll('studyNotes')]);
    const move = <T extends Underline | VerseNote | StudyNote>(r: T): T => {
      const n = { ...r, translationId: to };
      return { ...n, chapterKey: chapterKey(n) };
    };
    const moved: { store: 'underlines' | 'notes' | 'studyNotes'; rec: Underline | VerseNote | StudyNote }[] = [];
    for (const u of uls.filter((r) => r.translationId === from)) {
      const next = move(u);
      try {
        const text = (await loadChapter(next)).verses.find((v) => v.v === u.verse)?.t ?? '';
        if (text.slice(u.start, u.end) !== u.quote) {
          const at = text.indexOf(u.quote);
          if (at >= 0) {
            next.start = at;
            next.end = at + u.quote.length;
            result.relocated++;
          } else result.unresolved++;
        }
      } catch {
        result.unresolved++;
      }
      moved.push({ store: 'underlines', rec: next });
    }
    for (const n of notes.filter((r) => r.translationId === from)) moved.push({ store: 'notes', rec: move(n) });
    for (const s of studies.filter((r) => r.translationId === from)) moved.push({ store: 'studyNotes', rec: move(s) });
    if (!moved.length) continue;
    const tx = db.transaction(['underlines', 'notes', 'studyNotes', 'meta'], 'readwrite');
    for (const m of moved) await tx.objectStore(m.store).put(m.rec as never);
    const prev = ((await tx.objectStore('meta').get(flag))?.value as { count: number } | undefined)?.count ?? 0;
    await tx.objectStore('meta').put({ key: flag, value: { at: new Date().toISOString(), count: prev + moved.length } });
    await tx.done;
    result.moved += moved.length;
    if (result.settings.last?.translationId === from) {
      result.settings = { ...result.settings, last: { ...result.settings.last, translationId: to } };
    }
    result.settings = {
      ...result.settings,
      collapsedVerses: result.settings.collapsedVerses.map((k) => (k.startsWith(`${from}:`) ? `${to}:${k.slice(from.length + 1)}` : k)),
    };
  }
  return result;
}
