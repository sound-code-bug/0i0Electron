import { r as __toESM } from "./rolldown-runtime-B-1-B7_t.js";
import { $createParagraphNode, $getRoot, $getSelection, CAN_USE_DOM, HISTORY_MERGE_TAG, createEditor, getActiveElement } from "./lexical.js";
import { t as require_react } from "./react.js";
import { LexicalComposerContext, createLexicalComposerContext } from "./@lexical_react_LexicalComposerContext.js";
import { t as require_jsx_runtime } from "./react_jsx-runtime.js";
//#region node_modules/.pnpm/@lexical+react@0.49.0_react_6c76314a202be2b0a7861b96164301fd/node_modules/@lexical/react/dist/LexicalComposer.dev.mjs
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
var useLayoutEffectImpl = CAN_USE_DOM ? import_react.useLayoutEffect : import_react.useEffect;
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
var HISTORY_MERGE_OPTIONS = { tag: HISTORY_MERGE_TAG };
/**
* The initial editor state accepted by {@link LexicalComposer} via
* `initialConfig.editorState`. Each variant is handled differently:
*
* - `null` — skip default initialization entirely. The root is left with no
*   children for an external owner (typically the
*   [collaboration plugin](/docs/collaboration/react) and its Yjs document)
*   to populate.
* - `string` — a JSON string produced by serializing an `EditorState`. Parsed
*   with {@link LexicalEditor.parseEditorState} and applied via
*   {@link LexicalEditor.setEditorState}.
* - `EditorState` — applied directly via {@link LexicalEditor.setEditorState}.
* - `(editor) => void` — an updater run inside `editor.update(...)`. Invoked
*   only when the root is still empty, so it will not overwrite content
*   bootstrapped by another mechanism, and is silently skipped if the root
*   already has children.
*
* Note that `string` and `EditorState` inputs go through `setEditorState`,
* which throws when the parsed state satisfies `EditorState.isEmpty()` (root
* with no children and no selection). The empty serialization produced by
* initializing with `null` and never modifying the editor falls into this
* category, so it cannot be re-applied via `setEditorState` after a round-trip.
*/
/**
* The configuration passed to {@link LexicalComposer} via its `initialConfig`
* prop. It is read once when the editor is created and describes the editor's
* `namespace`, registered `nodes`, `theme`, error handling, initial editable
* state, optional initial {@link InitialEditorStateType}, and HTML
* import/export configuration.
*/
/**
* The root component for a Lexical editor in React. It creates a
* {@link LexicalEditor} from `initialConfig`, provides it (and its
* {@link LexicalComposerContextType}) to descendants through React context, and
* renders its `children`. Place plugins and UI such as {@link RichTextPlugin}
* and {@link ContentEditable} inside it, and read the editor from descendants
* with {@link useLexicalComposerContext}.
*
* `LexicalComposer` uses the legacy plugin pattern and does not support the
* extension API. To build an editor from extensions, use
* {@link LexicalExtensionComposer} instead; see the
* [React extensions guide](https://lexical.dev/docs/extensions/react).
*
* @returns A context provider wrapping `children`.
*/
function LexicalComposer({ initialConfig, children }) {
	const composerContext = (0, import_react.useMemo)(() => {
		const { theme, namespace, nodes, onError, onWarn, editorState: initialEditorState, html } = initialConfig;
		const context = createLexicalComposerContext(null, theme);
		const editor = createEditor({
			editable: initialConfig.editable,
			html,
			namespace,
			nodes,
			onError: (error) => onError(error, editor),
			...onWarn ? { onWarn: (error) => onWarn(error, editor) } : {},
			theme
		});
		initializeEditor(editor, initialEditorState);
		return [editor, context];
	}, []);
	useLayoutEffectImpl(() => {
		const isEditable = initialConfig.editable;
		const [editor] = composerContext;
		editor.setEditable(isEditable !== void 0 ? isEditable : true);
	}, []);
	return /*#__PURE__*/ (0, import_jsx_runtime.jsx)(LexicalComposerContext.Provider, {
		value: composerContext,
		children
	});
}
function initializeEditor(editor, initialEditorState) {
	if (initialEditorState === null) return;
	else if (initialEditorState === void 0) editor.update(() => {
		const root = $getRoot();
		if (root.isEmpty()) {
			const paragraph = $createParagraphNode();
			root.append(paragraph);
			const rootElement = editor.getRootElement();
			const activeElement = CAN_USE_DOM && rootElement !== null ? getActiveElement(rootElement) : null;
			if ($getSelection() !== null || activeElement !== null && activeElement === rootElement) paragraph.select();
		}
	}, HISTORY_MERGE_OPTIONS);
	else if (initialEditorState !== null) switch (typeof initialEditorState) {
		case "string": {
			const parsedEditorState = editor.parseEditorState(initialEditorState);
			editor.setEditorState(parsedEditorState, HISTORY_MERGE_OPTIONS);
			break;
		}
		case "object":
			editor.setEditorState(initialEditorState, HISTORY_MERGE_OPTIONS);
			break;
		case "function":
			editor.update(() => {
				if ($getRoot().isEmpty()) initialEditorState(editor);
			}, HISTORY_MERGE_OPTIONS);
			break;
	}
}
//#endregion
export { LexicalComposer };
