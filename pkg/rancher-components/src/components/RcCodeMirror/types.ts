import type { Extension } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { LintSource } from '@codemirror/lint';
import type { FoldOptions } from './extensions/fold';

export type RcCodeMirrorLanguage = 'yaml' | 'json' | 'javascript';

export type RcCodeMirrorKeymap = 'default' | 'sublime' | 'vim' | 'emacs';

export type RcCodeMirrorTheme = 'rancher' | 'none';

/**
 * - `editor`: a code editor, with line numbers and a fold gutter
 * - `input`: a multi-line form input that preserves whitespace, without gutters, always wrapping
 *   and styled like the other form inputs. Line breaks are marked, so values with them are distinguishable
 */
export type RcCodeMirrorVariant = 'editor' | 'input';

/**
 * What the editor's Collapse all and Expand all run
 */
export interface RcCodeMirrorFoldActions {
  collapseAll: (view: EditorView) => void;
  expandAll: (view: EditorView) => void;
}

export interface RcCodeMirrorProps {
  modelValue?: string;
  language?: RcCodeMirrorLanguage;
  keymap?: RcCodeMirrorKeymap;
  theme?: RcCodeMirrorTheme;
  variant?: RcCodeMirrorVariant;
  readOnly?: boolean;
  lineNumbers?: boolean;
  foldGutter?: boolean;
  lineWrapping?: boolean;
  extensions?: Extension[];
  foldOptions?: FoldOptions;
  /**
   * Checks the document and returns its problems, which are underlined in the text. In the editor
   * variant a gutter between the line numbers and the fold gutter also marks the lines with problems.
   */
  linter?: LintSource;
  /**
   * Show an indicator in the top-right corner when the Vim or Emacs keymap is active. Selecting it
   * hides it until the editor is remounted.
   */
  keymapIndicator?: boolean;
  /**
   * Open the search panel on mount, without taking the focus. Escape closes it as usual. Not for the
   * input variant.
   */
  searchOpen?: boolean;
  /**
   * Show Collapse all and Expand all buttons in the top-right corner, also run by Ctrl-Alt-[ and Ctrl-Alt-]. `true` uses
   * CodeMirror's `foldAll` and `unfoldAll`; give the functions to fold another way. Not for the input variant.
   */
  foldActions?: boolean | RcCodeMirrorFoldActions;
}
