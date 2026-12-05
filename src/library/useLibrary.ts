import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_TYPES, rangeHitsChapter, type Resource, type ResourceType, type Section } from './model';
import { deleteFile, deleteResource, getAllResources, getSections, getTypes, putFile, putHandle, putResource, putTypes, saveResource } from './store';
import type { Candidate, OcrPackage } from './importers';

/**
 * 연구 서재 상태. 자료 ‘정보’만 메모리에 두고(작음), 본문 조각·원본 파일은 열 때만 읽는다.
 * 장별 관련 자료는 정보의 성경 범위로 그때그때 고른다 (수백 권이어도 본문을 읽지 않는다).
 */
export function useLibrary() {
  const [all, setAll] = useState<Resource[] | null>(null);
  const [types, setTypesState] = useState<ResourceType[]>(DEFAULT_TYPES);
  const cur = useRef(all);
  cur.current = all;
  const reload = useCallback(() => {
    void getAllResources().then((xs) => setAll(xs.sort((a, b) => b.importedAt.localeCompare(a.importedAt))));
    void getTypes().then((t) => t && setTypesState(mergeTypes(t)));
  }, []);
  useEffect(reload, [reload]);
  const byId = useMemo(() => new Map((all ?? []).map((r) => [r.id, r])), [all]);

  const api = useMemo(
    () => ({
      /** 후보 저장. storeFile: 원본 사본을 이 기기에 보관 (실패하면 참조만 남기고 이유를 돌려준다) */
      async save(c: Candidate, opts: { storeFile: boolean; replaceId?: string; handle?: unknown }) {
        const r: Resource = { ...c.resource, id: opts.replaceId ?? c.resource.id };
        if (opts.replaceId) {
          const old = (await getAllResources()).find((x) => x.id === opts.replaceId);
          // 갱신: 사용자 지정(태그·주제·메모·권리·북마크)은 남기고 내용·출처·버전만 새것으로
          if (old) Object.assign(r, { tags: [...new Set([...old.tags, ...r.tags])], topics: [...new Set([...old.topics, ...r.topics])], note: old.note ?? r.note, importedAt: old.importedAt, pdf: r.pdf ? { ...r.pdf, printedOffset: old.pdf?.printedOffset, bookmarks: old.pdf?.bookmarks } : r.pdf });
        }
        let fileError: string | null = null;
        if (opts.storeFile && c.file) {
          try {
            await putFile(r.id, { blob: c.file, name: c.file.name, type: c.file.type, size: c.file.size, hash: r.file?.fileHash ?? '' });
            r.file = { ...(r.file ?? {}), stored: true };
          } catch (e) {
            fileError = (e as Error).name === 'QuotaExceededError' ? '저장 공간이 부족해 원본 사본을 보관하지 못했습니다 — 참조로 등록했습니다 (나중에 다시 연결)' : `원본 사본 보관 실패: ${(e as Error).message}`;
            r.file = { ...(r.file ?? {}), stored: false };
          }
        }
        if (opts.handle) {
          try {
            await putHandle(r.id, opts.handle);
            r.file = { ...(r.file ?? { stored: false }), handle: true };
          } catch {
            /* 핸들 저장 미지원 브라우저 */
          }
        }
        await saveResource(r, c.sections);
        setAll((xs) => [r, ...(xs ?? []).filter((x) => x.id !== r.id)]);
        return { resource: r, fileError };
      },
      async update(id: string, patch: Partial<Resource>) {
        const old = cur.current?.find((x) => x.id === id);
        if (!old) return;
        const next: Resource = { ...old, ...patch, updatedAt: new Date().toISOString() };
        cur.current = cur.current!.map((x) => (x.id === id ? next : x));
        setAll(cur.current);
        await putResource(next);
      },
      /** BibleNote 안에서 직접 쓴 자료(장 개요 등)를 그대로 저장 — 가져오기 갱신 규칙(태그·주제 합치기)을 거치지 않는다 */
      async saveOwn(r: Resource, sections: Section[]) {
        await saveResource(r, sections);
        cur.current = [r, ...(cur.current ?? []).filter((x) => x.id !== r.id)];
        setAll(cur.current);
      },
      async remove(id: string) {
        await deleteResource(id);
        setAll((xs) => xs?.filter((x) => x.id !== id) ?? xs);
      },
      async dropFile(id: string) {
        await deleteFile(id);
        const r = cur.current?.find((x) => x.id === id);
        if (!r) return;
        const next = { ...r, file: { ...(r.file ?? {}), stored: false } };
        cur.current = cur.current!.map((x) => (x.id === id ? next : x));
        setAll(cur.current);
        await putResource(next);
      },
      /** OCR·페이지 색인을 PDF 자료에 붙인다 — 원래 쪽 목록 위에 글자를 채우고 ‘OCR 텍스트(검증 필요)’ 로 표시 */
      async attachOcr(id: string, pkg: OcrPackage) {
        const r = (await getAllResources()).find((x) => x.id === id);
        if (!r) throw new Error('자료가 없습니다');
        const sections: Section[] = pkg.pages
          .filter((p) => Number.isInteger(p.page) && p.page >= 1)
          .sort((a, b) => a.page - b.page)
          .map((p) => ({ page: p.page, printed: p.printed, kind: 'ocr' as const, text: p.text.slice(0, 200000) }));
        const next: Resource = {
          ...r,
          ocr: 'imported',
          sections: sections.map(({ text: _t, ...m }) => m),
          chars: sections.reduce((n, x) => n + x.text.length, 0),
          note: [r.note, `OCR 색인 가져옴: ${pkg.name}${pkg.engine ? ` (${pkg.engine})` : ''} — 원본 페이지와 대조 필요`].filter(Boolean).join('\n'),
          updatedAt: new Date().toISOString(),
        };
        await saveResource(next, sections);
        setAll((xs) => xs?.map((x) => (x.id === id ? next : x)) ?? xs);
        return next;
      },
      async setTypes(t: ResourceType[]) {
        setTypesState(t);
        await putTypes(t);
      },
      sections: getSections,
    }),
    [],
  );

  /** 그 장에 명시적으로 연결된 자료 / 본문에서 그 장을 언급만 한 자료(후보) */
  const forChapter = useCallback(
    (book: string, chapter: number) => {
      const linked: Resource[] = [];
      const mentioned: Resource[] = [];
      for (const r of all ?? []) {
        if (r.refs.some((x) => rangeHitsChapter(x, book, chapter)) || r.sections.some((s) => s.refs?.some((x) => rangeHitsChapter(x, book, chapter)))) linked.push(r);
        else if (r.mentions.some((x) => rangeHitsChapter(x, book, chapter)) || r.crossRefs.some((x) => rangeHitsChapter(x, book, chapter))) mentioned.push(r);
      }
      return { linked, mentioned };
    },
    [all],
  );

  return { all, ready: all !== null, byId, types, reload, forChapter, ...api };
}
export type LibraryStore = ReturnType<typeof useLibrary>;

/** 저장된 유형 목록 위에 새 기본 유형을 더한다 (이름을 바꾼 유형은 그대로) */
export function mergeTypes(saved: ResourceType[]): ResourceType[] {
  const out = saved.filter((t) => t && typeof t.key === 'string' && typeof t.label === 'string');
  for (const d of DEFAULT_TYPES) if (!out.some((t) => t.key === d.key)) out.push(d);
  return out;
}
