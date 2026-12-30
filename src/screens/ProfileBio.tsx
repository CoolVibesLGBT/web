import { bioFormatting } from '@/features/editor/Lexical/nodes/bioFormatting';
import { useArticlePreview } from '@/features/editor/Lexical/plugins/useArticlePreview';
import { articleTextTheme } from '@/features/editor/Lexical/articleText';
import React, { useEffect, useMemo, useRef } from 'react';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin';
import { AutoFocusPlugin } from '@lexical/react/LexicalAutoFocusPlugin';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { HashtagPlugin } from '@lexical/react/LexicalHashtagPlugin';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $generateHtmlFromNodes, $generateNodesFromDOM } from '@lexical/html';
import { $createParagraphNode, $createTextNode, $getRoot, $isDecoratorNode, $isElementNode, type LexicalEditor, type LexicalNode, type ParagraphNode, type HTMLConfig, type EditorState } from 'lexical';

import ArticleToolbarPlugin, { ArticleHistory } from '../features/editor/Lexical/plugins/ArticleToolbarPlugin';
import ArticleCheckListPlugin from '../features/editor/Lexical/plugins/ArticleToolbarPlugin/ArticleCheckListPlugin';
import AutoLinkPlugin from '../features/editor/Lexical/plugins/AutoLinkPlugin';
import NewMentionsPlugin from '../features/editor/Lexical/plugins/MentionsPlugin';
import YouTubePlugin from '@/features/editor/Lexical/plugins/YouTubePlugin';
import ImagesPlugin from '@/features/editor/Lexical/plugins/ImagesPlugin';
import BioNodes from '../features/editor/Lexical/nodes/BioNodes';
import '../features/post/article-composer.css';

type ThemeMode = 'dark' | 'light';

function $appendBioNodes(nodes: LexicalNode[]) {
  const root = $getRoot();
  let paragraph: ParagraphNode | null = null;

  for (const node of nodes) {
    if (($isElementNode(node) || $isDecoratorNode(node)) && !node.isInline()) {
      root.append(node);
      paragraph = null;
    } else {
      if (!paragraph) {
        paragraph = $createParagraphNode();
        root.append(paragraph);
      }
      paragraph.append(node);
    }
  }
}

type BioEditorConfig = {
  namespace: string;
  editable: boolean;
  nodes: typeof BioNodes;
  html: HTMLConfig;
  theme: Record<string, unknown>;
  onError: (error: Error) => void;
};

function createBioTheme(theme: ThemeMode) {
  return {
    paragraph: `mb-2 text-base ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`,
    heading: {
      h1: `text-3xl font-bold mb-4 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`,
      h2: `text-2xl font-semibold mb-3 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`,
      h3: `text-xl font-semibold mb-2 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`,
    },
    list: {
      nested: {
        listitem: 'list-none',
      },
      ol: `list-decimal list-inside mb-2 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`,
      ul: `list-disc list-inside mb-2 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`,
      listitem: `mb-1 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`,
    },
    quote: `border-l-4 border-gray-300 dark:border-gray-600 pl-4 py-2 my-2 italic ${theme === 'dark' ? 'text-gray-300' : 'text-gray-700'}`,
    link: `${theme === 'dark' ? 'text-white underline' : 'text-gray-900 underline'}`,
    text: articleTextTheme,
    hashtag: 'hashtag inline-block bg-[linear-gradient(to_right,_#d04b36,_#e36511,_#ffba00,_#00b180,_#147aab,_#675997)] bg-clip-text text-transparent font-semibold hover:underline cursor-pointer',
    mention: 'mention font-semibold font-md inline-block bg-[linear-gradient(to_right,_#d04b36,_#e36511,_#ffba00,_#00b180,_#147aab,_#675997)] bg-clip-text text-transparent font-semibold hover:underline cursor-pointer',
  };
}

function createBioEditorConfig(theme: ThemeMode, editable: boolean): BioEditorConfig {
  return {
    namespace: 'CoolVibesEditor',
    editable,
    nodes: BioNodes,
    html: { import: bioFormatting() },
    theme: createBioTheme(theme),
    onError(error: Error) {
      console.error('Lexical Error:', error);
    },
  };
}

const BioEditorPlugins = React.memo(({
  onChange,
}: {
  onChange: (editorState: EditorState, editor: LexicalEditor, tags: Set<string>) => void;
}) => (
  <>
    <OnChangePlugin ignoreSelectionChange onChange={onChange} />
    {window.matchMedia('(pointer: fine)').matches && <AutoFocusPlugin />}
    <HistoryPlugin />
    <HashtagPlugin />
    <ListPlugin />
    <LinkPlugin />
    <AutoLinkPlugin />
    <NewMentionsPlugin />
    <YouTubePlugin />
    <ImagesPlugin captionsEnabled={false} />
    <ArticleCheckListPlugin />
  </>
));

BioEditorPlugins.displayName = 'BioEditorPlugins';

const BioPreviewPlugins = React.memo(() => (
  <>
    <HashtagPlugin />
    <ListPlugin />
    <LinkPlugin />
    <NewMentionsPlugin />
  </>
));

BioPreviewPlugins.displayName = 'BioPreviewPlugins';

// Keep the draft and preview on the same import path. Ignore the form echo of our own HTML.
function useBioContent(editor: LexicalEditor, content: string) {
  const snapshot = useRef<string | null>(null);
  useEffect(() => {
    if (snapshot.current === content) return;
    snapshot.current = content;
    const doc = new DOMParser().parseFromString(content, 'text/html');
    editor.update(() => {
      const root = $getRoot();
      root.clear();
      const nodes = $generateNodesFromDOM(editor, doc);
      if (nodes.length) {
        $appendBioNodes(nodes);
      } else {
        const paragraph = $createParagraphNode();
        if (content.trim()) paragraph.append($createTextNode(content.trim()));
        root.append(paragraph);
      }
    }, { tag: 'bio-import' });
  }, [content, editor]);
  return snapshot;
}

const BioDraftEditor = React.memo(({
  content,
  placeholder,
  onChange,
}: {
  content: string;
  placeholder: string;
  onChange: (nextHtml: string) => void;
}) => {
  const [editor] = useLexicalComposerContext();
  const snapshot = useBioContent(editor, content);

  const handleChange = React.useCallback((editorState: EditorState, _editor: LexicalEditor, tags: Set<string>) => {
    if (tags.has('bio-import')) return;
    const html = editorState.read(() => $generateHtmlFromNodes(editor, null));
    snapshot.current = html;
    onChange(html);
  }, [editor, onChange, snapshot]);

  return (
    <div className="relative">
      <RichTextPlugin
        contentEditable={
          <ContentEditable
            className="editor-input lexical-editor"
            aria-label={placeholder}
            style={{ overflowWrap: 'break-word' }}
          />
        }
        placeholder={<div className="editor-placeholder">{placeholder}</div>}
        ErrorBoundary={LexicalErrorBoundary}
      />
      <div className="cv-bio-toolbar">
        <ArticleToolbarPlugin editor={editor} formatOnly />
        <ArticleHistory editor={editor} />
      </div>
      <BioEditorPlugins onChange={handleChange} />
    </div>
  );
});

BioDraftEditor.displayName = 'BioDraftEditor';

const BioPreviewEditor = React.memo(({ content }: { content: string }) => {
  const [editor] = useLexicalComposerContext();
  useArticlePreview(editor);
  useBioContent(editor, content);

  return (
    <>
      <RichTextPlugin
        contentEditable={
          <ContentEditable
            className="editor-input lexical-editor px-0 py-0"
            style={{
              minHeight: 0,
              wordWrap: 'break-word',
              overflowWrap: 'break-word',
            }}
          />
        }
        placeholder={<div />}
        ErrorBoundary={LexicalErrorBoundary}
      />
      <BioPreviewPlugins />
    </>
  );
});

BioPreviewEditor.displayName = 'BioPreviewEditor';

export const ProfileBioEditor = React.memo(({
  theme,
  content,
  placeholder,
  onChange,
}: {
  theme: ThemeMode;
  content: string;
  placeholder: string;
  onChange: (nextHtml: string) => void;
}) => {
  const editorConfig = useMemo(() => createBioEditorConfig(theme, true), [theme]);

  return (
    <div className="cv-article cv-bio-editor">
      <LexicalComposer initialConfig={editorConfig}>
        <BioDraftEditor content={content} placeholder={placeholder} onChange={onChange} />
      </LexicalComposer>
    </div>
  );
});

ProfileBioEditor.displayName = 'ProfileBioEditor';

export const ProfileBioPreview = React.memo(({
  theme,
  content,
}: {
  theme: ThemeMode;
  content: string;
}) => {
  const editorConfig = useMemo(() => createBioEditorConfig(theme, false), [theme]);

  return (
    <LexicalComposer initialConfig={editorConfig}>
      <BioPreviewEditor content={content} />
    </LexicalComposer>
  );
});

ProfileBioPreview.displayName = 'ProfileBioPreview';
