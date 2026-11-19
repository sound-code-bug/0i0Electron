import { r as __toESM } from "./rolldown-runtime-B-1-B7_t.js";
import { CAN_USE_DOM } from "./lexical.js";
import { t as require_react } from "./react.js";
import { useLexicalComposerContext } from "./@lexical_react_LexicalComposerContext.js";
//#region node_modules/.pnpm/@lexical+react@0.49.0_react_6c76314a202be2b0a7861b96164301fd/node_modules/@lexical/react/dist/LexicalOnChangePlugin.dev.mjs
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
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
/**
* Calls `onChange` with the latest {@link EditorState} whenever the editor
* updates. By default, updates that only change the selection, and updates that
* are part of a history merge, are ignored; set `ignoreSelectionChange` or
* `ignoreHistoryMergeTagChange` to control that filtering.
*
* @returns `null`, this plugin renders no DOM of its own.
*/
function OnChangePlugin({ ignoreHistoryMergeTagChange = true, ignoreSelectionChange = false, onChange }) {
	const [editor] = useLexicalComposerContext();
	useLayoutEffectImpl(() => {
		if (onChange) return editor.registerUpdateListener(({ editorState, dirtyElements, dirtyLeaves, prevEditorState, tags }) => {
			if (ignoreSelectionChange && dirtyElements.size === 0 && dirtyLeaves.size === 0 || ignoreHistoryMergeTagChange && tags.has("history-merge") || prevEditorState.isEmpty()) return;
			onChange(editorState, editor, tags);
		});
	}, [
		editor,
		ignoreHistoryMergeTagChange,
		ignoreSelectionChange,
		onChange
	]);
	return null;
}
//#endregion
export { OnChangePlugin };
