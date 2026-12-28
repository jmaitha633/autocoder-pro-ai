import { useEffect, useRef } from 'react';
import { EditorState, Compartment, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLineGutter,
  highlightActiveLine,
  drawSelection,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { indentUnit, bracketMatching, foldGutter, foldKeymap } from '@codemirror/language';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { oneDark } from '@codemirror/theme-one-dark';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { json } from '@codemirror/lang-json';
import { sql } from '@codemirror/lang-sql';
import { rust } from '@codemirror/lang-rust';
import { java } from '@codemirror/lang-java';
import { cpp } from '@codemirror/lang-cpp';
import { php } from '@codemirror/lang-php';
import { markdown } from '@codemirror/lang-markdown';
import type { SupportedLanguage } from '../types/ide';

interface CodeEditorProps {
  value: string;
  language: SupportedLanguage;
  theme: 'dark' | 'light';
  fontSize: number;
  tabSize: number;
  wordWrap: boolean;
  readOnly?: boolean;
  highlightLine?: number | null;
  lineChangeStatus?: 'new' | 'modified' | null;
  onChange: (nextValue: string) => void;
  onSave?: () => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
}

const setHighlightLineEffect = StateEffect.define<number | null>();

const generatedLineDeco = Decoration.line({
  attributes: {
    class: 'bg-blue-500/18 dark:bg-blue-400/20',
  },
});

const highlightLineField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decos, tr) {
    for (const eff of tr.effects) {
      if (eff.is(setHighlightLineEffect)) {
        const lineNum = eff.value;
        if (!lineNum || lineNum < 1 || lineNum > tr.state.doc.lines) {
          return Decoration.none;
        }
        const line = tr.state.doc.line(lineNum);
        return Decoration.set([generatedLineDeco.range(line.from)]);
      }
    }
    return decos.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

function getLanguageExtension(lang: SupportedLanguage) {
  switch (lang) {
    case 'javascript':
      return javascript({ jsx: true });
    case 'typescript':
      return javascript({ jsx: true, typescript: true });
    case 'python':
      return python();
    case 'html':
      return html();
    case 'css':
      return css();
    case 'json':
      return json();
    case 'sql':
      return sql();
    case 'rust':
      return rust();
    case 'java':
    case 'kotlin':
    case 'csharp':
      return java();
    case 'c':
    case 'cpp':
      return cpp();
    case 'php':
      return php();
    case 'markdown':
      return markdown();
    default:
      return [];
  }
}

export function CodeEditor({
  value,
  language,
  theme,
  fontSize,
  tabSize,
  wordWrap,
  readOnly = false,
  highlightLine = null,
  onChange,
  onSave,
  onCursorChange,
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onCursorRef = useRef(onCursorChange);
  const lastExternalValue = useRef(value);

  const langComp = useRef(new Compartment());
  const themeComp = useRef(new Compartment());
  const wrapComp = useRef(new Compartment());
  const tabComp = useRef(new Compartment());
  const sizeComp = useRef(new Compartment());
  const roComp = useRef(new Compartment());

  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onCursorRef.current = onCursorChange;

  useEffect(() => {
    if (!hostRef.current) return;
    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        drawSelection(),
        history(),
        foldGutter(),
        bracketMatching(),
        highlightSelectionMatches(),
        highlightLineField,
        keymap.of([
          {
            key: 'Mod-s',
            run: () => {
              onSaveRef.current?.();
              return true;
            },
          },
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          ...foldKeymap,
        ]),
        langComp.current.of(getLanguageExtension(language)),
        themeComp.current.of(theme === 'dark' ? oneDark : []),
        wrapComp.current.of(wordWrap ? EditorView.lineWrapping : []),
        tabComp.current.of([EditorState.tabSize.of(tabSize), indentUnit.of(' '.repeat(tabSize))]),
        sizeComp.current.of(
          EditorView.theme({
            '&': { fontSize: `${fontSize}px`, height: '100%' },
          })
        ),
        roComp.current.of(EditorState.readOnly.of(readOnly)),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            const text = update.state.doc.toString();
            lastExternalValue.current = text;
            onChangeRef.current(text);
          }
          if (update.selectionSet && onCursorRef.current) {
            const head = update.state.selection.main.head;
            const line = update.state.doc.lineAt(head);
            onCursorRef.current({ line: line.number, col: head - line.from + 1 });
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Initial mount only; updates handled via compartments below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || value === lastExternalValue.current) return;
    lastExternalValue.current = value;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
    });
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const clamped =
      highlightLine && highlightLine >= 1 && highlightLine <= view.state.doc.lines
        ? highlightLine
        : null;
    const effects = [setHighlightLineEffect.of(clamped)];
    if (clamped) {
      const line = view.state.doc.line(clamped);
      view.dispatch({
        effects,
        scrollIntoView: true,
        selection: { anchor: line.from },
      });
    } else {
      view.dispatch({ effects });
    }
  }, [highlightLine, value]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: langComp.current.reconfigure(getLanguageExtension(language)) });
  }, [language]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: themeComp.current.reconfigure(theme === 'dark' ? oneDark : []) });
  }, [theme]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: wrapComp.current.reconfigure(wordWrap ? EditorView.lineWrapping : []) });
  }, [wordWrap]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: tabComp.current.reconfigure([EditorState.tabSize.of(tabSize), indentUnit.of(' '.repeat(tabSize))]),
    });
  }, [tabSize]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: sizeComp.current.reconfigure(EditorView.theme({ '&': { fontSize: `${fontSize}px`, height: '100%' } })),
    });
  }, [fontSize]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: roComp.current.reconfigure(EditorState.readOnly.of(readOnly)) });
  }, [readOnly]);

  return <div ref={hostRef} className="h-full w-full overflow-hidden" />;
}
