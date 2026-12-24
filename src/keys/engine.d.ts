export interface ShortcutCommand {
  commandId: string;
  label: string;
  description: string;
  /** 'Ctrl+K' · 'Alt+1' 꼴. macOS 에서는 Ctrl → ⌘, Alt → ⌥. 비어 있으면 명령 팔레트에서만 쓴다 */
  shortcut: string;
  scope: 'common' | 'app';
  /** 쓸 수 있는 화면 (설명용) */
  context: string;
  enabled?: () => boolean;
  handler: () => void;
  targetElement?: () => Element | null;
  showKeyHint?: boolean;
  /** 글을 쓰는 중에도 작동 */
  editableContext?: boolean;
  accessibilityLabel?: string;
  keywords?: string[];
  /** 앱이 이미 직접 처리하는 키: 목록과 안내에만 쓰고 다시 연결하지 않는다 */
  native?: boolean;
  fixed?: boolean;
  allowInModal?: boolean;
  palette?: boolean;
}
export interface ShortcutSettings {
  hints: boolean;
  keys: Record<string, string>;
}
export interface Shortcuts {
  commands: ShortcutCommand[];
  keyFor(c: ShortcutCommand): string;
  check(commandId: string, combo: string): { ok: boolean; message?: string };
  setKey(commandId: string, combo: string): { ok: boolean; message?: string };
  reset(): void;
  reload(): void;
  settings(): ShortcutSettings;
  openPalette(): void;
  openHelp(): void;
  renderSettings(host: HTMLElement): void;
  isOpen(): boolean;
  destroy(): void;
}
export function createShortcuts(opt: {
  appName: string;
  commands: ShortcutCommand[];
  load: () => ShortcutSettings | undefined | null;
  save: (s: ShortcutSettings) => void;
  isModal?: () => boolean;
  reserved?: string[];
  mac?: boolean;
}): Shortcuts;
