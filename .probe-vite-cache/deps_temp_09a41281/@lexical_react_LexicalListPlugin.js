import { r as __toESM } from "./rolldown-runtime-B-1-B7_t.js";
import { t as require_react } from "./react.js";
import { mergeRegister } from "./lexical.js";
import { ListItemNode, ListNode, registerList, registerListStrictIndentTransform } from "./@lexical_list.js";
import { useLexicalComposerContext } from "./@lexical_react_LexicalComposerContext.js";
//#region node_modules/.pnpm/@lexical+react@0.49.0_react_6c76314a202be2b0a7861b96164301fd/node_modules/@lexical/react/dist/LexicalListPlugin.dev.mjs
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
function useList(editor) {
	(0, import_react.useEffect)(() => {
		return registerList(editor);
	}, [editor]);
}
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* Props for the {@link ListPlugin} component.
*/
/**
* Enables ordered, unordered, and check list support, registering the commands
* and transforms that create and maintain {@link ListNode} and
* {@link ListItemNode} structures. The editor must have both nodes registered.
*
* This is a legacy plugin. When building an editor with the extension API,
* configure {@link ListExtension} instead.
*
* @returns `null`, this plugin renders no DOM of its own.
*/
function ListPlugin({ hasStrictIndent = false, shouldPreserveNumbering = false }) {
	const [editor] = useLexicalComposerContext();
	(0, import_react.useEffect)(() => {
		if (!editor.hasNodes([ListNode, ListItemNode])) throw new Error("ListPlugin: ListNode and/or ListItemNode not registered on editor");
	}, [editor]);
	(0, import_react.useEffect)(() => {
		return mergeRegister(registerList(editor, { restoreNumbering: shouldPreserveNumbering }), hasStrictIndent ? registerListStrictIndentTransform(editor) : () => {});
	}, [
		editor,
		hasStrictIndent,
		shouldPreserveNumbering
	]);
	useList(editor);
	return null;
}
//#endregion
export { ListPlugin };
