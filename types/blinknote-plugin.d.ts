// Blink Note Plugin & Theme API Type Definitions
// Reference in JS plugins via:
//   /** @type {import('./blinknote-plugin').BlinknotePlugin} */

export type IconName =
  | 'appearance' | 'updates' | 'check' | 'compose' | 'panel' | 'back'
  | 'arrowLeft' | 'search' | 'settings' | 'agent' | 'more' | 'account'
  | 'reveal' | 'conceal' | 'chevronRight' | 'close' | 'pin' | 'note'
  | 'copy' | 'link' | 'contents' | 'trash' | 'folder' | 'tag'

export type ThemeAppearance = 'light' | 'dark'

export interface ThemeDefinition {
  kind?: 'theme'
  id: string
  name: string
  appearance: ThemeAppearance
  author?: string
  version?: string
  tokens: Record<string, string>
  icons?: Partial<Record<IconName, string>>
  css?: string
}

export interface PluginCursor {
  line: number
  col: number
}

export interface NoteSummary {
  id: string
  title: string
  updatedAt: number
  rev: number
}

export interface BacklinkRef {
  noteId: string
  title: string
  line: number
  col: number
  excerpt: string
}

export interface VaultChangeEvent {
  type: 'create' | 'update' | 'delete'
  noteId: string
}

export interface EditorCommandContext {
  insertBlockText: (text: string, cursorLineOffset?: number, cursorColOffset?: number) => void
  toggleWrap: (marker: string) => void
  insertLink: () => void
  toggleTask: () => void
  pickImage: () => void
}

export interface CommandDefinition {
  id: string
  title: string
  description?: string
  keywords?: string[]
  slashTrigger?: string
  hint?: string
  execute: (ctx: EditorCommandContext) => void
}

export interface QuickItem {
  icon: IconName
  title: string
  keywords?: string
  meta?: string
  run: () => void
}

export interface PluginMenuItem {
  icon: IconName
  label: string
  danger?: boolean
  run: () => void
}

export interface SidebarSectionSpec {
  id: string
  title: string
  order?: number
  filter: (notes: readonly NoteSummary[]) => NoteSummary[]
}

export type CodeBlockRenderer = (
  host: HTMLElement,
  source: string,
  context: { editor: boolean },
) => (() => void) | void

export interface PluginContext {
  readonly id: string
  /** Plugin API version of the running app. */
  readonly apiVersion: number
  registerCommand(cmd: CommandDefinition): () => void
  registerShortcut(combo: string, fn: () => void): () => void
  registerCodeBlockRenderer(lang: string, render: CodeBlockRenderer): () => void
  registerActions(provider: () => QuickItem[]): () => void
  registerNoteMenuItems(provider: (note: NoteSummary) => PluginMenuItem[]): () => void
  registerSidebarSection(section: SidebarSectionSpec): () => void
  registerEditorBanner(slot: 'top' | 'bottom', el: HTMLElement): () => void
  registerStatusItem(el: HTMLElement): () => void
  registerTheme(theme: ThemeDefinition): () => void
  addStyle(css: string): () => void
  onNoteOpen(fn: (noteId: string) => void): () => void
  onNoteChange(fn: (noteId: string) => void): () => void
  onSelectionChange(fn: (cursor: PluginCursor) => void): () => void
  onVaultChange(fn: (event: VaultChangeEvent) => void): () => void
  setInterval(fn: () => void, ms: number): () => void
  setTimeout(fn: () => void, ms: number): () => void
  onDispose(fn: () => void): void
  readonly storage: {
    get(key: string): string | null
    set(key: string, value: string): void
    remove(key: string): void
  }
  readonly toast: (message: string) => void
  readonly editor: {
    getText(): string
    getCursor(): PluginCursor
    insertText(text: string): void
    focus(): void
    setViewMode(mode: 'hybrid' | 'source' | 'split'): void
  }
  readonly vault: {
    getActiveNoteId(): string
    listNotes(): readonly NoteSummary[]
    readNote(id: string): Promise<string | undefined>
    openNote(id: string, cursor?: { line: number; col?: number }): Promise<void>
    openOrCreateByTitle(title: string): Promise<void>
    getBacklinks(noteId: string): Promise<BacklinkRef[]>
  }
}

export interface BlinknotePlugin {
  kind?: 'plugin'
  id: string
  name: string
  description: string
  version: string
  /** Lowest plugin API version the plugin needs (currently 1). A newer number than the app supports keeps it from loading. */
  apiVersion?: number
  activate(ctx: PluginContext): void | Promise<void>
  deactivate?(): void | Promise<void>
}
