/** 외부 참조 링크용 성경 책 이름 (USFM ID → OSIS · Bible Hub 경로). 링크 주소를 만드는 데만 쓴다. */
const T: [string, string, string][] = [
  ['GEN', 'Gen', 'genesis'], ['EXO', 'Exod', 'exodus'], ['LEV', 'Lev', 'leviticus'], ['NUM', 'Num', 'numbers'], ['DEU', 'Deut', 'deuteronomy'],
  ['JOS', 'Josh', 'joshua'], ['JDG', 'Judg', 'judges'], ['RUT', 'Ruth', 'ruth'], ['1SA', '1Sam', '1_samuel'], ['2SA', '2Sam', '2_samuel'],
  ['1KI', '1Kgs', '1_kings'], ['2KI', '2Kgs', '2_kings'], ['1CH', '1Chr', '1_chronicles'], ['2CH', '2Chr', '2_chronicles'], ['EZR', 'Ezra', 'ezra'],
  ['NEH', 'Neh', 'nehemiah'], ['EST', 'Esth', 'esther'], ['JOB', 'Job', 'job'], ['PSA', 'Ps', 'psalms'], ['PRO', 'Prov', 'proverbs'],
  ['ECC', 'Eccl', 'ecclesiastes'], ['SNG', 'Song', 'songs'], ['ISA', 'Isa', 'isaiah'], ['JER', 'Jer', 'jeremiah'], ['LAM', 'Lam', 'lamentations'],
  ['EZK', 'Ezek', 'ezekiel'], ['DAN', 'Dan', 'daniel'], ['HOS', 'Hos', 'hosea'], ['JOL', 'Joel', 'joel'], ['AMO', 'Amos', 'amos'],
  ['OBA', 'Obad', 'obadiah'], ['JON', 'Jonah', 'jonah'], ['MIC', 'Mic', 'micah'], ['NAM', 'Nah', 'nahum'], ['HAB', 'Hab', 'habakkuk'],
  ['ZEP', 'Zeph', 'zephaniah'], ['HAG', 'Hag', 'haggai'], ['ZEC', 'Zech', 'zechariah'], ['MAL', 'Mal', 'malachi'],
  ['MAT', 'Matt', 'matthew'], ['MRK', 'Mark', 'mark'], ['LUK', 'Luke', 'luke'], ['JHN', 'John', 'john'], ['ACT', 'Acts', 'acts'],
  ['ROM', 'Rom', 'romans'], ['1CO', '1Cor', '1_corinthians'], ['2CO', '2Cor', '2_corinthians'], ['GAL', 'Gal', 'galatians'], ['EPH', 'Eph', 'ephesians'],
  ['PHP', 'Phil', 'philippians'], ['COL', 'Col', 'colossians'], ['1TH', '1Thess', '1_thessalonians'], ['2TH', '2Thess', '2_thessalonians'], ['1TI', '1Tim', '1_timothy'],
  ['2TI', '2Tim', '2_timothy'], ['TIT', 'Titus', 'titus'], ['PHM', 'Phlm', 'philemon'], ['HEB', 'Heb', 'hebrews'], ['JAS', 'Jas', 'james'],
  ['1PE', '1Pet', '1_peter'], ['2PE', '2Pet', '2_peter'], ['1JN', '1John', '1_john'], ['2JN', '2John', '2_john'], ['3JN', '3John', '3_john'],
  ['JUD', 'Jude', 'jude'], ['REV', 'Rev', 'revelation'],
];
const M = new Map(T.map(([u, o, h]) => [u, { osis: o, hub: h }]));
export const osisOf = (book: string) => M.get(book)?.osis ?? book;
export const hubOf = (book: string) => M.get(book)?.hub ?? book.toLowerCase();
export const allBooksKnown = () => T.length;
