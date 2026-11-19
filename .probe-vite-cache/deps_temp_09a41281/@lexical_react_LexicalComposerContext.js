import { r as __toESM } from "./rolldown-runtime-B-1-B7_t.js";
import { t as require_react } from "./react.js";
//#region node_modules/.pnpm/@lexical+react@0.49.0_react_6c76314a202be2b0a7861b96164301fd/node_modules/@lexical/react/dist/LexicalComposerContext.dev.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
function formatDevErrorMessage(message) {
	throw new Error(message);
}
/**
* The context value provided alongside a {@link LexicalEditor} by a
* {@link LexicalComposer}. It exposes a `getTheme()` function that resolves the
* active {@link EditorThemeClasses}, falling back to any parent composer's
* theme.
*/
/**
* A tuple of the {@link LexicalEditor} and its
* {@link LexicalComposerContextType}, as stored in {@link LexicalComposerContext}
* and returned by {@link useLexicalComposerContext}.
*/
/**
* The React context used to share the {@link LexicalEditor} and its
* {@link LexicalComposerContextType} with descendant plugins and components.
* Most code should read it through {@link useLexicalComposerContext} rather than
* consuming the context directly.
*/
var LexicalComposerContext = (0, import_react.createContext)(null);
/**
* Creates a {@link LexicalComposerContextType} for a composer. Theme resolution
* falls back to the optional `parent` context, so nested composers inherit the
* parent's theme unless they provide their own.
*
* @param parent - The parent composer context to inherit from, if any.
* @param theme - The theme classes for this composer, or `null`/`undefined` to
* inherit from `parent`.
* @returns The new composer context value.
*/
function createLexicalComposerContext(parent, theme) {
	let parentContext = null;
	if (parent != null) parentContext = parent[1];
	function getTheme() {
		if (theme != null) return theme;
		return parentContext != null ? parentContext.getTheme() : null;
	}
	return { getTheme };
}
/**
* Returns the {@link LexicalEditor} and its {@link LexicalComposerContextType}
* from the nearest {@link LexicalComposer} (or nested composer). This is the
* primary way plugins and components access the editor instance.
*
* @returns The `[editor, context]` tuple for the current composer.
* @throws If called outside of a LexicalComposer.
*/
function useLexicalComposerContext() {
	const composerContext = (0, import_react.useContext)(LexicalComposerContext);
	if (composerContext == null) formatDevErrorMessage(`LexicalComposerContext.useLexicalComposerContext: cannot find a LexicalComposerContext`);
	return composerContext;
}
//#endregion
export { LexicalComposerContext, createLexicalComposerContext, useLexicalComposerContext };
