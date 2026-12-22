// Blink Note Plugin & Theme API Type Definitions
// Reference in JS plugins via:
//   /** @type {import('./blinknote-plugin').BlinknotePlugin} */

export type IconName =
  | 'appearance' | 'updates' | 'check' | 'compose' | 'panel' | 'back'
  | 'arrowLeft' | 'search' | 'settings' | 'agent' | 'more' | 'account'
  | 'reveal' | 'conceal' | 'chevronRight' | 'close' | 'pin' | 'note'
  | 'copy' | 'link' | 'contents' | 'trash' | 'folder' | 'tag'
  | 'calendar' | 'chart' | 'timer' | 'clock' | 'play' | 'pause'
  | 'target' | 'flame' | 'board' | 'add'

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

/** A full page with its own sidebar entry (plugin API 2). */
export interface PluginViewSpec {
  /** Unique within the plugin: 1-32 lowercase letters, numbers or hyphens. */
  id: string
  /** Shown in the sidebar and the page header. */
  title: string
  icon: IconName
  /** Ask for a tab next to Notes on phones. The first view that asks gets it. */
  mobileTab?: boolean
  /**
   * Fill `container` with the page. Called every time the page opens.
   * Return a function that removes listeners and timers started here.
   */
  render(container: HTMLElement, view: { close(): void }): void | (() => void)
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

/** An editable block that owns a whole fence (plugin API 3). */
export interface BlockWidget {
  /** The text between the fences changed, through this widget or from elsewhere. */
  update(source: string): void
  /** The cursor moved onto the block. Focus an element inside `host`. */
  focus(from: 'start' | 'end'): void
  destroy(): void
}

export interface BlockWidgetContext {
  /** Replaces the text between the fences as one undoable, synced edit. */
  change(source: string): void
  /** Returns the cursor to the text above or below the block. */
  leave(direction: 'up' | 'down'): void
  /** Deletes the block and leaves the cursor in its place. */
  remove(): void
  undo(): void
  redo(): void
  /** The editor's Vim mode, or null when Vim keys are off. */
  vim(): 'normal' | 'insert' | null
  setVim(mode: 'normal' | 'insert'): void
}

export type BlockWidgetFactory = (host: HTMLElement, source: string, context: BlockWidgetContext) => BlockWidget

export interface PluginContext {
  readonly id: string
  /** Plugin API version of the running app. */
  readonly apiVersion: number
  registerCommand(cmd: CommandDefinition): () => void
  registerShortcut(combo: string, fn: () => void): () => void
  registerCodeBlockRenderer(lang: string, render: CodeBlockRenderer): () => void
  /** Adds an editable block that keeps the keyboard focus. Needs plugin API 3. */
  registerBlockWidget(lang: string, create: BlockWidgetFactory): () => void
  registerActions(provider: () => QuickItem[]): () => void
  registerNoteMenuItems(provider: (note: NoteSummary) => PluginMenuItem[]): () => void
  registerSidebarSection(section: SidebarSectionSpec): () => void
  registerEditorBanner(slot: 'top' | 'bottom', el: HTMLElement): () => void
  registerStatusItem(el: HTMLElement): () => void
  /** Adds a page to the sidebar. Needs plugin API 2. */
  registerView(view: PluginViewSpec): () => void
  /** Opens one of this plugin's views by its id. */
  openView(id: string): void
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
    /** Replace a note's Markdown content. Returns false when the note does not exist. */
    writeNote?(id: string, content: string): Promise<boolean>
    /** Create a new note and return its id. */
    createNote?(title: string, content?: string): Promise<string>
    openNote(id: string, cursor?: { line: number; col?: number }): Promise<void>
    openOrCreateByTitle(title: string): Promise<void>
    getBacklinks(noteId: string): Promise<BacklinkRef[]>
    /** When the note was created (epoch ms), or null when unknown. Needs plugin API 2. */
    createdAt(noteId: string): number | null
  }
}

export interface BlinknotePlugin {
  kind?: 'plugin'
  id: string
  name: string
  description: string
  version: string
  /** Lowest plugin API version the plugin needs (currently 3). A newer number than the app supports keeps it from loading. */
  apiVersion?: number
  activate(ctx: PluginContext): void | Promise<void>
  deactivate?(): void | Promise<void>
}
