import { $applyNodeReplacement, $caretFromPoint, $caretRangeFromSelection, $comparePointCaretNext, $createNodeSelection, $createParagraphNode, $createRangeSelection, $createTabNode, $extendCaretToRange, $findMatchingParent, $formatText, $getCaretRange, $getCaretRangeInDirection, $getChildCaret, $getChildCaretAtIndex, $getCollapsedCaretRange, $getDocument, $getEditor, $getNearestNodeFromDOMNode, $getRoot, $getSelection, $getSiblingCaret, $getSlot, $getSlotFrame, $getSlotNames, $getState, $getTextPointCaret, $hasAncestor, $insertNodes, $isDecoratorNode, $isElementNode, $isNodeSelection, $isRangeSelection, $isRootNode, $isRootOrShadowRoot, $isSelectionCapturedInDecoratorInput, $isShadowRootNode, $isSiblingCaret, $isTextNode, $isTextPointCaret, $needsBlockCursorBeside, $normalizeCaret, $normalizeSelection__EXPERIMENTAL as $normalizeSelection, $parseSerializedNode, $selectAll, $setDirectionFromDOM, $setFormatFromDOM, $setSelection, $setSelectionFromCaretRange, $setState, $setTextFormat, $splitAtPointCaretNext, CAN_USE_BEFORE_INPUT, CLICK_COMMAND, CONTROLLED_TEXT_INSERTION_COMMAND, COPY_COMMAND, CUT_COMMAND, DELETE_CHARACTER_COMMAND, DELETE_LINE_COMMAND, DELETE_WORD_COMMAND, DRAGOVER_COMMAND, DRAGSTART_COMMAND, DROP_COMMAND, ElementNode, FORMAT_ELEMENT_COMMAND, FORMAT_TEXT_COMMAND, INDENT_CONTENT_COMMAND, INSERT_LINE_BREAK_COMMAND, INSERT_PARAGRAPH_COMMAND, INSERT_TAB_COMMAND, IS_APPLE_WEBKIT, IS_IOS, IS_SAFARI, KEY_ARROW_DOWN_COMMAND, KEY_ARROW_LEFT_COMMAND, KEY_ARROW_RIGHT_COMMAND, KEY_ARROW_UP_COMMAND, KEY_BACKSPACE_COMMAND, KEY_DELETE_COMMAND, KEY_ENTER_COMMAND, KEY_ESCAPE_COMMAND, KEY_SPACE_COMMAND, KEY_TAB_COMMAND, MOVE_TO_END, MOVE_TO_START, OUTDENT_CONTENT_COMMAND, PASTE_COMMAND, PASTE_TAG, REMOVE_TEXT_COMMAND, SELECTION_INSERT_CLIPBOARD_NODES_COMMAND, SELECT_ALL_COMMAND, SET_TEXT_FORMAT_COMMAND, addClassNamesToElement, configExtension, createCommand, createState, defineExtension, findAllLexicalElementsDeep, getActiveElementDeep, getDOMSelection, getDOMSelectionPoints, getDOMShadowRoots, getEditorPropertyFromDOMNode, getParentElement, getRootOwnerDocument, isDOMNode, isDOMShadowRoot, isHTMLElement, isLexicalEditor, isSelectionWithinEditor, mergeRegister, safeCast, setNodeIndentFromDOM, shallowMergeConfig, tokenizeRawText } from "./lexical.js";
import { S as $sliceSelectedTextNodeContent, _ as eventFiles, a as NormalizeInlineElementsExtension, b as $moveCharacter, c as getPeerDependencyFromEditor, d as namedSignals, f as watchedSignal, h as $handleIndentAndOutdent, l as j, n as $getPeerDependency, o as NormalizeTripleClickSelectionExtension, p as $getNearestBlockElementAncestorOrThrow, s as a, v as objectKlassEquals, x as $shouldOverrideDefaultCharacterSelection, y as $isParentRTL } from "./LexicalExtension.dev-CUZLn9vj.js";
import { c as DOMImportExtension, d as sel, l as defineImportRule, n as $generateHtmlFromNodes, o as BlockSchema, r as $generateNodesFromDOM, s as CoreImportExtension } from "./LexicalHtml.dev-5JfP1meg.js";
//#region node_modules/.pnpm/@lexical+dragon@0.49.0_typescript@6.0.3/node_modules/@lexical/dragon/dist/LexicalDragon.dev.mjs
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
var TEXT_FORMAT_BY_EXEC_COMMAND = {
	bold: "bold",
	italic: "italic",
	strikeThrough: "strikethrough",
	subscript: "subscript",
	superscript: "superscript",
	underline: "underline"
};
var WINDOW_STATE_KEY = Symbol.for("@lexical/dragon/WindowState");
function getOrCreateWindowState(targetWindow) {
	let state = targetWindow[WINDOW_STATE_KEY];
	if (state === void 0) {
		state = {
			dispose: () => {},
			editors: /* @__PURE__ */ new Map(),
			installs: /* @__PURE__ */ new Set()
		};
		targetWindow[WINDOW_STATE_KEY] = state;
	}
	return state;
}
function addInstall(targetWindow, installKey, editor) {
	const state = getOrCreateWindowState(targetWindow);
	if (state.installs.size === 0) {
		const boundHandleMessage = handleMessage.bind(targetWindow);
		targetWindow.addEventListener("message", boundHandleMessage, true);
		state.dispose = () => {
			targetWindow.removeEventListener("message", boundHandleMessage, true);
		};
	}
	state.installs.add(installKey);
	if (editor) {
		const installSet = state.editors.get(editor) || /* @__PURE__ */ new Set();
		installSet.add(installKey);
		state.editors.set(editor, installSet);
	}
	return removeInstall.bind(null, targetWindow, state, installKey, editor);
}
function removeInstall(targetWindow, state, installKey, editor) {
	if (editor) {
		const installSet = state.editors.get(editor);
		if (installSet && installSet.delete(installKey) && installSet.size === 0) state.editors.delete(editor);
	}
	if (state.installs.delete(installKey) && state.installs.size === 0) {
		state.dispose();
		delete targetWindow[WINDOW_STATE_KEY];
	}
}
function getDefaultView(el) {
	return el && el.ownerDocument.defaultView;
}
function registerDragonSupport(editor) {
	const windowSignal = watchedSignal(() => getDefaultView(editor.getRootElement()), (self) => editor.registerRootListener((rootElement) => {
		self.value = getDefaultView(rootElement);
	}));
	return j(() => {
		const targetWindow = windowSignal.value;
		if (targetWindow) return addInstall(targetWindow, Symbol("@lexical/dragon/editorInstall"), editor);
	});
}
function getFocusedEditor(targetWindow) {
	const state = targetWindow[WINDOW_STATE_KEY];
	if (state === void 0) return null;
	const activeEditor = getEditorPropertyFromDOMNode(getActiveElementDeep(targetWindow.document));
	return isLexicalEditor(activeEditor) && state.editors.has(activeEditor) ? activeEditor : null;
}
function handleMessage(event) {
	const targetWindow = this;
	if (event.origin !== targetWindow.location.origin) return;
	const editor = getFocusedEditor(targetWindow);
	if (editor === null) return;
	const data = event.data;
	if (typeof data === "string") {
		let parsedData;
		try {
			parsedData = JSON.parse(data);
		} catch (_e) {
			return;
		}
		if (parsedData && parsedData.protocol === "nuanria_messaging" && parsedData.type === "request") {
			const payload = parsedData.payload;
			if (payload && payload.functionId === "makeChanges") {
				const args = payload.args;
				if (Array.isArray(args)) {
					const [elementStart, elementLength, text, selStart, selLength, formatCommand] = args;
					if (![
						elementStart,
						elementLength,
						selStart,
						selLength
					].every(Number.isFinite) || typeof text !== "string" && text !== -1) return;
					editor.update(() => {
						const selection = $getSelection();
						if ($isRangeSelection(selection)) {
							const anchor = selection.anchor;
							let anchorNode = anchor.getNode();
							let setSelStart = 0;
							let setSelEnd = 0;
							if ($isTextNode(anchorNode)) {
								if (elementStart >= 0 && elementLength >= 0) {
									setSelStart = elementStart;
									setSelEnd = elementStart + elementLength;
									selection.setTextNodeRange(anchorNode, setSelStart, anchorNode, setSelEnd);
								}
							}
							if (typeof text === "string" && (setSelStart !== setSelEnd || text !== "")) {
								selection.insertRawText(text);
								anchorNode = anchor.getNode();
							}
							if ($isTextNode(anchorNode)) {
								const anchorNodeTextLength = anchorNode.getTextContentSize();
								setSelStart = Math.min(Math.max(selStart, 0), anchorNodeTextLength);
								setSelEnd = selStart < 0 || selLength < 0 ? setSelStart : Math.min(selStart + selLength, anchorNodeTextLength);
								selection.setTextNodeRange(anchorNode, setSelStart, anchorNode, setSelEnd);
							}
							if (typeof formatCommand === "string" && selLength > 0 && !selection.isCollapsed()) {
								const format = TEXT_FORMAT_BY_EXEC_COMMAND[formatCommand];
								if (format !== void 0) selection.formatText(format);
							}
							event.stopImmediatePropagation();
						}
					});
				}
			}
		}
	}
}
/**
* Add Dragon speech to text input support to the editor, via the
* \@lexical/dragon module.
*/
var DragonExtension = /* @__PURE__ */ defineExtension({
	build: (editor, config, state) => namedSignals(config),
	config: /* @__PURE__ */ safeCast({ disabled: typeof window === "undefined" }),
	name: "@lexical/dragon",
	register: (editor, config, state) => j(() => state.getOutput().disabled.value ? void 0 : registerDragonSupport(editor))
});
//#endregion
//#region node_modules/.pnpm/@lexical+clipboard@0.49.0_typescript@6.0.3/node_modules/@lexical/clipboard/dist/LexicalClipboard.dev.mjs
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
function isWithinComposedTree(node, rootElement) {
	for (let current = node; current !== null;) {
		if (current === rootElement) return true;
		current = getParentElement(current);
	}
	return false;
}
function findTextOffsetAtPoint(x, y, container, doc) {
	const range = doc.createRange();
	const vDist = (r) => y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
	const hDist = (r) => x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
	const walker = doc.createTreeWalker(container, NodeFilter.SHOW_TEXT);
	let bestNode = null;
	let bestV = Infinity;
	let bestH = Infinity;
	for (let n = walker.nextNode(); n; n = walker.nextNode()) {
		range.selectNodeContents(n);
		for (const r of range.getClientRects()) {
			const v = vDist(r);
			const h = hDist(r);
			if (v < bestV || v === bestV && h < bestH) {
				bestV = v;
				bestH = h;
				bestNode = n;
			}
		}
	}
	if (bestNode === null) return null;
	let bestOffset = 0;
	let offV = Infinity;
	let offH = Infinity;
	for (let i = 0; i <= bestNode.length; i++) {
		range.setStart(bestNode, i);
		range.collapse(true);
		const r = range.getBoundingClientRect();
		const v = vDist(r);
		const h = Math.abs(x - r.left);
		if (v < offV || v === offV && h < offH) {
			offV = v;
			offH = h;
			bestOffset = i;
		}
	}
	return {
		node: bestNode,
		offset: bestOffset
	};
}
/** @internal */
function caretFromPoint(x, y, rootElement = null) {
	const doc = getRootOwnerDocument(rootElement);
	const shadowRoots = rootElement ? getDOMShadowRoots(rootElement) : [];
	const hasShadow = rootElement !== null && shadowRoots.length > 0;
	if (hasShadow && typeof doc.caretPositionFromPoint === "function") {
		const caretPosition = doc.caretPositionFromPoint(x, y, { shadowRoots });
		if (caretPosition !== null && isWithinComposedTree(caretPosition.offsetNode, rootElement)) return {
			node: caretPosition.offsetNode,
			offset: caretPosition.offset
		};
	}
	if (hasShadow) {
		const rootNode = rootElement.getRootNode();
		if (isDOMShadowRoot(rootNode)) {
			const element = rootNode.elementFromPoint(x, y);
			if (element !== null && rootElement.contains(element)) {
				const result = findTextOffsetAtPoint(x, y, element, doc);
				if (result !== null) return result;
			}
		}
	}
	if (typeof doc.caretRangeFromPoint === "function") {
		const range = doc.caretRangeFromPoint(x, y);
		if (range === null) return null;
		return {
			node: range.startContainer,
			offset: range.startOffset
		};
	} else if (typeof doc.caretPositionFromPoint === "function") {
		const caretPosition = doc.caretPositionFromPoint(x, y);
		if (caretPosition === null) return null;
		return {
			node: caretPosition.offsetNode,
			offset: caretPosition.offset
		};
	}
	return null;
}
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
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* A middleware function in a per-MIME-type clipboard-import stack. Mirrors
* the shape of {@link ExportMimeTypeFunction} on the export side.
*
* - `data` is the non-empty string returned by `DataTransfer.getData(mime)`
*   for this MIME type.
* - `selection` is the current editor selection at the insertion point.
* - `$next` defers to the next-lower handler in the stack (i.e. the handler
*   that was registered earlier). Returns `true` if that handler claimed
*   the data; `false` if no handler accepted it.
* - `dataTransfer` is the full {@link DataTransfer} the paste/drop came
*   from, so a handler can inspect companion MIME types or attached
*   files in addition to the slot it was invoked for (e.g. peek at
*   `'application/x-vscode-source'` while handling `'text/html'`). When
*   threading through the new pipeline, pass this into
*   `$generateNodesFromDOMViaExtension(dom, {
*     context: [contextValue(ImportSourceDataTransfer, dataTransfer)],
*   })` so rules and preprocessors can read it via
*   `ctx.get(ImportSourceDataTransfer)`.
*
* The function should return `true` if it consumed the data (the caller
* stops trying further handlers for this MIME type and does not move on to
* the next MIME type). Return `$next()` to delegate. Return `false` if the
* function decided not to handle the data after inspecting it (e.g. the
* JSON namespace didn't match) so a lower-priority handler — or the next
* MIME type — gets a chance.
*
* @experimental
*/
/**
* A mapping from MIME type to a stack of {@link ImportMimeTypeFunction}.
*
* Each entry is an ordered array; the function at the highest index runs
* first and may call `next()` to fall through to the function below it.
* The default config provides one handler each for
* `'application/x-lexical-editor'`, `'text/html'`, and `'text/plain'` that
* matches the legacy {@link $insertDataTransferForRichText} behavior.
*
* When {@link ClipboardImportExtension} merges a partial config, new
* functions are appended to the existing array for each MIME type, so
* later-registered handlers run before earlier ones (including the
* defaults) and may delegate to them via `next()`.
*
* @experimental
*/
/**
* Per-MIME-type ordering weights. Lower numbers run first.
*
* Composable across extensions: each extension contributes weights for
* its MIME types without needing to coordinate. A partial config that
* sets `{'application/vnd.myapp+json': 5}` slots its type between the
* built-in `application/x-lexical-editor` (0) and `text/html` (10) — no
* need to enumerate the full ordering. mergeConfig spreads pairs (later
* keys override earlier ones for the same MIME type, so an extension
* can also re-rank a built-in by repeating its key with a new weight).
*
* Iteration: every MIME type that has a handler stack and is present in
* the dataTransfer (regardless of whether it has an explicit weight) is
* tried; MIME types with no explicit weight sort to the end, behind all
* weighted ones, in lexical order.
*
* @experimental
*/
/**
* Configuration for {@link ClipboardImportExtension}.
*
* @experimental
*/
/**
* Default per-MIME-type weights reproducing the legacy
* `$insertDataTransferForRichText` ordering:
*
* `application/x-lexical-editor` (0) → `text/html` (10) →
* `text/plain` (20) → `text/uri-list` (30).
*
* Gaps between weights let third-party MIME types slot in (e.g. weight
* 5 to run between lexical and html). Apps can also override built-in
* weights to demote them.
*
* @experimental
*/
var DEFAULT_IMPORT_MIME_TYPE_PRIORITY = {
	"application/x-lexical-editor": 0,
	"text/html": 10,
	"text/plain": 20,
	"text/uri-list": 30
};
function trustHTML(html) {
	if (window.trustedTypes && window.trustedTypes.createPolicy) return window.trustedTypes.createPolicy("lexical", { createHTML: (input) => input }).createHTML(html);
	return html;
}
/**
* Default handler for `'application/x-lexical-editor'`: parse the JSON,
* verify the namespace, and insert the serialized nodes.
*/
var $defaultLexicalEditorImporter = (data, selection, $next) => {
	try {
		const editor = $getEditor();
		const payload = JSON.parse(data);
		if (payload && payload.namespace === editor._config.namespace && Array.isArray(payload.nodes)) {
			$insertGeneratedNodes(editor, $generateNodesFromSerializedNodes(payload.nodes), selection);
			return true;
		}
	} catch (error) {
		console.error(error);
	}
	return $next();
};
/**
* Default handler for `'text/html'`: parse the HTML and run the legacy
* `$generateNodesFromDOM`. Override (or stack a higher-priority handler
* on top) to route HTML pastes through {@link DOMImportExtension} or any
* custom pipeline. See {@link $generateNodesFromDOMViaExtension} for the
* built-in `DOMImportExtension` adapter.
*/
var $defaultHtmlImporter = (data, selection, $next) => {
	try {
		const editor = $getEditor();
		$insertGeneratedNodes(editor, $generateNodesFromDOM(editor, new DOMParser().parseFromString(trustHTML(data), "text/html")), selection);
		return true;
	} catch (error) {
		console.error(error);
		return $next();
	}
};
/**
* Default handler for `'text/plain'`. On a RangeSelection, drive the
* insertion off {@link tokenizeRawText} so each `\n` becomes a real
* paragraph break via `insertParagraph` (preserving current text
* format / style on the surrounding `insertText` calls). For other
* selection types, defer to the selection's own `insertRawText`.
*/
var $defaultPlainTextImporter = (data, selection) => {
	if (!$isRangeSelection(selection)) {
		selection.insertRawText(data);
		return true;
	}
	const withCurrentRange = (fn) => {
		const cur = $getSelection();
		if ($isRangeSelection(cur)) fn(cur);
	};
	tokenizeRawText(data, {
		linebreak: () => withCurrentRange((cur) => cur.insertParagraph()),
		tab: () => withCurrentRange((cur) => cur.insertNodes([$createTabNode()])),
		text: (part) => withCurrentRange((cur) => cur.insertText(part))
	});
	return true;
};
/**
* The default per-MIME-type handler stacks reproducing the legacy
* {@link $insertDataTransferForRichText} behavior exactly. Stacked
* extensions append on top of these.
*
* @experimental
*/
var DEFAULT_IMPORT_MIME_TYPE = {
	"application/x-lexical-editor": [$defaultLexicalEditorImporter],
	"text/html": [$defaultHtmlImporter],
	"text/plain": [$defaultPlainTextImporter],
	"text/uri-list": [$defaultPlainTextImporter]
};
/**
* Output of {@link ClipboardImportExtension}: the merged configuration
* plus a self-contained {@link $insertDataTransfer} function that owns
* the entire paste-side iteration over the priority list. Apps look this
* up via peer-dependency and call it directly; {@link
* $insertDataTransferForRichText} delegates to it.
*
* @experimental
*/
function $callImportMimeTypeFunctionStack(fns, data, selection, dataTransfer) {
	if (!fns) return false;
	const callAt = (i) => fns[i] ? fns[i](data, selection, callAt.bind(null, i - 1), dataTransfer) : false;
	return callAt(fns.length - 1);
}
/**
* Sort the MIME types that have a registered handler stack by their
* configured priority weight (ascending). Types with no explicit weight
* sort after all weighted types, in lexical order, so unknown types
* remain reachable but never preempt a known one.
*/
function orderedMimeTypes(config) {
	return Object.keys(config.$importMimeType).filter((k) => config.$importMimeType[k] !== void 0).sort((a, b) => {
		const wa = config.priority[a];
		const wb = config.priority[b];
		if (wa === void 0 && wb === void 0) return a < b ? -1 : a > b ? 1 : 0;
		if (wa === void 0) return 1;
		if (wb === void 0) return -1;
		return wa - wb;
	});
}
function $runImport(config, dataTransfer, selection) {
	const plainString = dataTransfer.getData("text/plain");
	for (const mime of orderedMimeTypes(config)) {
		const data = dataTransfer.getData(mime);
		if (!data) continue;
		if (mime === "text/html" && data === plainString) continue;
		if ($callImportMimeTypeFunctionStack(config.$importMimeType[mime], data, selection, dataTransfer)) return true;
	}
	return false;
}
var DEFAULT_OUTPUT = {
	$importMimeType: DEFAULT_IMPORT_MIME_TYPE,
	$insertDataTransfer: (dataTransfer, selection) => $runImport({
		$importMimeType: DEFAULT_IMPORT_MIME_TYPE,
		priority: DEFAULT_IMPORT_MIME_TYPE_PRIORITY
	}, dataTransfer, selection),
	priority: DEFAULT_IMPORT_MIME_TYPE_PRIORITY
};
/**
* @internal
*
* Look up the {@link ClipboardImportOutput} on the active editor. Returns
* a static default-backed output when no {@link ClipboardImportExtension}
* is configured, so callers can always invoke `output.$insertDataTransfer`
* regardless of whether the editor opted in.
*/
function $getImportOutput() {
	const dep = $getPeerDependency(ClipboardImportExtension.name);
	return dep ? dep.output : DEFAULT_OUTPUT;
}
/**
* @experimental
*
* Mirror of {@link GetClipboardDataExtension} for the import direction.
* Holds a per-MIME-type stack of {@link ImportMimeTypeFunction}s.
*
* @example
* Route `text/html` pastes through {@link DOMImportExtension}, leaving the
* defaults for other MIME types untouched:
* ```ts
* import {configExtension, defineExtension, $getEditor} from 'lexical';
* import {
*   ClipboardImportExtension,
*   $insertGeneratedNodes,
* } from '@lexical/clipboard';
* import {
*   contextValue,
*   DOMImportExtension,
*   ImportSource,
*   ImportSourceDataTransfer,
*   $generateNodesFromDOMViaExtension,
* } from '@lexical/html';
*
* defineExtension({
*   name: 'app',
*   dependencies: [
*     DOMImportExtension,
*     configExtension(ClipboardImportExtension, {
*       $importMimeType: {
*         'text/html': [
*           (html, selection, _$next, dataTransfer) => {
*             const parser = new DOMParser();
*             const dom = parser.parseFromString(html, 'text/html');
*             const nodes = $generateNodesFromDOMViaExtension(dom, {
*               context: [
*                 contextValue(ImportSource, 'paste'),
*                 contextValue(ImportSourceDataTransfer, dataTransfer),
*               ],
*             });
*             $insertGeneratedNodes($getEditor(), nodes, selection);
*             return true;
*           },
*         ],
*       },
*     }),
*   ],
* });
* ```
*/
var ClipboardImportExtension = /* @__PURE__ */ defineExtension({
	build: (_editor, config) => ({
		$importMimeType: config.$importMimeType,
		$insertDataTransfer: (dataTransfer, selection) => $runImport(config, dataTransfer, selection),
		priority: config.priority
	}),
	config: /* @__PURE__ */ safeCast({
		$importMimeType: DEFAULT_IMPORT_MIME_TYPE,
		priority: DEFAULT_IMPORT_MIME_TYPE_PRIORITY
	}),
	mergeConfig(config, partial) {
		const merged = shallowMergeConfig(config, partial);
		if (partial.$importMimeType) {
			const $importMimeType = { ...config.$importMimeType };
			for (const [k, v] of Object.entries(partial.$importMimeType)) if (v) {
				const prev = $importMimeType[k];
				$importMimeType[k] = prev ? [...prev, ...v] : v;
			}
			merged.$importMimeType = $importMimeType;
		}
		if (partial.priority) merged.priority = {
			...config.priority,
			...partial.priority
		};
		return merged;
	},
	name: "@lexical/clipboard/Import"
});
/**
* Returns the *currently selected* Lexical content as an HTML string, relying on the
* logic defined in the exportDOM methods on the LexicalNode classes. Note that
* this will not return the HTML content of the entire editor (unless all the content is included
* in the current selection).
*
* @param editor - LexicalEditor instance to get HTML content from
* @param selection - The selection to use (default is $getSelection())
* @returns a string of HTML content
*/
function $getHtmlContent(editor, selection = $getSelection()) {
	if (selection == null) formatDevErrorMessage(`Expected valid LexicalSelection`);
	if ($isRangeSelection(selection) && selection.isCollapsed() || selection.getNodes().length === 0) return "";
	return $generateHtmlFromNodes(editor, selection);
}
/**
* Returns the *currently selected* Lexical content as a JSON string, relying on the
* logic defined in the exportJSON methods on the LexicalNode classes. Note that
* this will not return the JSON content of the entire editor (unless all the content is included
* in the current selection).
*
* @param editor  - LexicalEditor instance to get the JSON content from
* @param selection - The selection to use (default is $getSelection())
* @returns
*/
function $getLexicalContent(editor, selection = $getSelection()) {
	if (selection == null) formatDevErrorMessage(`Expected valid LexicalSelection`);
	if ($isRangeSelection(selection) && selection.isCollapsed() || selection.getNodes().length === 0) return null;
	return JSON.stringify($generateJSONFromSelectedNodes(editor, selection));
}
/**
* Insert the contents of `dataTransfer` at `selection` using the rich-text
* import pipeline (`application/x-lexical-editor` → `text/html` → `text/plain`
* → `text/uri-list`, in descending order of priority).
*
* @param dataTransfer an object conforming to the [DataTransfer interface] (https://html.spec.whatwg.org/multipage/dnd.html#the-datatransfer-interface)
* @param selection the selection to use as the insertion point for the content in the DataTransfer object
* @param _editor unused; retained for backwards compatibility. Safe to
*   omit on new call sites.
*/
function $insertDataTransferForRichText(dataTransfer, selection, _editor) {
	$getImportOutput().$insertDataTransfer(dataTransfer, selection);
}
var LEXICAL_DRAG_MIME_TYPE = "application/x-lexical-drag";
/**
* Populate `dataTransfer` with a marker identifying the current editor as a
* drag source. Pair this with {@link $handleRichTextDrop} or
* {@link $handlePlainTextDrop} on the drop side to get cut-and-paste semantics
* for drags that end in a different editor.
*
* Only the source editor's key needs to round-trip — the source's
* RangeSelection itself is preserved on the source editor between drag start
* and drop (Lexical suppresses selectionchange during drag), so the drop
* handler reads it directly via `$getSelection()` on the resolved source
* editor.
*
* Callers typically invoke this from a DRAGSTART_COMMAND handler alongside
* {@link setLexicalClipboardDataTransfer} (so that the dragged content itself
* round-trips with full node fidelity).
*/
function $writeDragSourceToDataTransfer(dataTransfer, editor) {
	const marker = { editorKey: editor.getKey() };
	dataTransfer.setData(LEXICAL_DRAG_MIME_TYPE, JSON.stringify(marker));
}
function isLexicalDragMarker(value) {
	return value !== null && typeof value === "object" && "editorKey" in value && typeof value.editorKey === "string";
}
function readDragMarker(dataTransfer) {
	const raw = dataTransfer.getData(LEXICAL_DRAG_MIME_TYPE);
	if (!raw) return null;
	let parsed;
	try {
		parsed = JSON.parse(raw);
	} catch (_unused) {
		return null;
	}
	return isLexicalDragMarker(parsed) ? parsed : null;
}
function findEditorRootByKey(key, doc) {
	for (const el of findAllLexicalElementsDeep(doc)) {
		const editor = getEditorPropertyFromDOMNode(el);
		if (isLexicalEditor(editor) && editor.getKey() === key && isHTMLElement(el)) return el;
	}
	return null;
}
function $resolveDropPointCaret(event, editor) {
	const hit = caretFromPoint(event.clientX, event.clientY, editor.getRootElement());
	if (hit === null) return null;
	const node = $getNearestNodeFromDOMNode(hit.node);
	if (node === null) return null;
	if ($isTextNode(node)) return $getTextPointCaret(node, "next", hit.offset);
	if ($isElementNode(node)) return $getChildCaretAtIndex(node, hit.offset, "next");
	const parent = node.getParent();
	if (parent === null) return null;
	return $getChildCaretAtIndex(parent, node.getIndexWithinParent() + 1, "next");
}
function $isDropCaretInsideSelection(dropCaret, selection) {
	const { anchor: start, focus: end } = $getCaretRangeInDirection($caretRangeFromSelection(selection), "next");
	return $comparePointCaretNext(start, dropCaret) < 0 && $comparePointCaretNext(dropCaret, end) < 0;
}
function $doDrop(event, editor, $insertDataTransfer) {
	const dataTransfer = event.dataTransfer;
	if (dataTransfer === null) return false;
	const marker = readDragMarker(dataTransfer);
	if (marker === null) return false;
	const dropCaret = $resolveDropPointCaret(event, editor);
	if (dropCaret === null) return false;
	const stableDropCaret = $splitAtPointCaretNext(dropCaret);
	if (stableDropCaret === null) return false;
	const isSameEditorDrag = marker.editorKey === editor.getKey();
	const currentSelection = $getSelection();
	if (isSameEditorDrag) {
		if (!$isRangeSelection(currentSelection) || currentSelection.isCollapsed()) return false;
		if ($isDropCaretInsideSelection(dropCaret, currentSelection)) {
			event.preventDefault();
			return true;
		}
		currentSelection.removeText();
	}
	if (!stableDropCaret.origin.isAttached()) {
		event.preventDefault();
		return true;
	}
	$insertDataTransfer(dataTransfer, $setSelectionFromCaretRange($getCollapsedCaretRange(stableDropCaret)), editor);
	if (!isSameEditorDrag) {
		const rootElement = editor.getRootElement();
		const doc = rootElement ? rootElement.ownerDocument : null;
		const sourceRoot = doc ? findEditorRootByKey(marker.editorKey, doc) : null;
		if (sourceRoot !== null) sourceRoot.dispatchEvent(new InputEvent("beforeinput", {
			bubbles: true,
			cancelable: true,
			inputType: "deleteByDrag"
		}));
	}
	event.preventDefault();
	return true;
}
/**
* Drop handler for rich-text editors. Inserts the DataTransfer payload via
* {@link $insertDataTransferForRichText} at the drop caret and, when the drag
* originated from a Lexical editor (marked via
* {@link $writeDragSourceToDataTransfer} on DRAGSTART), removes the source
* range — producing cut-and-paste semantics whether the drop is in the same
* editor or a different one on the same page.
*/
function $handleRichTextDrop(event, editor) {
	return $doDrop(event, editor, $insertDataTransferForRichText);
}
/**
* Inserts Lexical nodes into the editor using different strategies depending on
* some simple selection-based heuristics. If you're looking for a generic way to
* to insert nodes into the editor at a specific selection point, you probably want
* {@link lexical.$insertNodes}
*
* @param editor LexicalEditor instance to insert the nodes into.
* @param nodes The nodes to insert.
* @param selection The selection to insert the nodes into.
*/
function $insertGeneratedNodes(editor, nodes, selection) {
	if (!editor.dispatchCommand(SELECTION_INSERT_CLIPBOARD_NODES_COMMAND, {
		nodes,
		selection
	})) {
		selection.insertNodes(nodes);
		$updateSelectionOnInsert(selection);
	}
}
function $updateSelectionOnInsert(selection) {
	if ($isRangeSelection(selection) && selection.isCollapsed()) {
		const anchor = selection.anchor;
		let nodeToInspect = null;
		const anchorCaret = $caretFromPoint(anchor, "previous");
		if (anchorCaret) if ($isTextPointCaret(anchorCaret)) nodeToInspect = anchorCaret.origin;
		else {
			const range = $getCaretRange(anchorCaret, $getChildCaret($getRoot(), "next").getFlipped());
			for (const caret of range) if ($isTextNode(caret.origin)) {
				nodeToInspect = caret.origin;
				break;
			} else if ($isElementNode(caret.origin) && !caret.origin.isInline()) break;
		}
		if (nodeToInspect && $isTextNode(nodeToInspect)) {
			const newFormat = nodeToInspect.getFormat();
			const newStyle = nodeToInspect.getStyle();
			if (selection.format !== newFormat || selection.style !== newStyle) {
				selection.format = newFormat;
				selection.style = newStyle;
				selection.dirty = true;
			}
		}
	}
}
function exportNodeToJSON(node) {
	const serializedNode = node.exportJSON();
	const nodeClass = node.constructor;
	if (serializedNode.type !== nodeClass.getType()) formatDevErrorMessage(`LexicalNode: Node ${nodeClass.name} does not implement .exportJSON().`);
	if ($isElementNode(node)) {
		const serializedChildren = serializedNode.children;
		if (!Array.isArray(serializedChildren)) formatDevErrorMessage(`LexicalNode: Node ${nodeClass.name} is an element but .exportJSON() does not have a children array.`);
	}
	return serializedNode;
}
function $appendNodesToJSON(editor, selection, currentNode, targetArray = []) {
	let shouldInclude = selection !== null ? currentNode.isSelected(selection) : true;
	const shouldExclude = $isElementNode(currentNode) && currentNode.excludeFromCopy("html");
	let target = currentNode;
	if (selection !== null && $isTextNode(target)) target = $sliceSelectedTextNodeContent(selection, target, "clone");
	const children = $isElementNode(target) ? target.getChildren() : [];
	const serializedNode = exportNodeToJSON(target);
	if ($isTextNode(target) && target.getTextContentSize() === 0) shouldInclude = false;
	const childSelection = shouldInclude && $isNodeSelection(selection) && $isElementNode(currentNode) ? null : selection;
	for (let i = 0; i < children.length; i++) {
		const childNode = children[i];
		const shouldIncludeChild = $appendNodesToJSON(editor, childSelection, childNode, serializedNode.children);
		if (!shouldInclude && $isElementNode(currentNode) && shouldIncludeChild && currentNode.extractWithChild(childNode, selection, "clone")) shouldInclude = true;
	}
	if (shouldInclude && !shouldExclude) {
		const slotNames = $getSlotNames(target);
		if (slotNames.length > 0) {
			const serializedSlots = {};
			for (const name of slotNames) {
				const slotNode = $getSlot(target, name);
				if (!(slotNode !== null)) formatDevErrorMessage(`LexicalNode: Node ${target.constructor.name} has slot "${name}" but it resolved to no node during export.`);
				const slotArray = [];
				$appendNodesToJSON(editor, null, slotNode, slotArray);
				if (!(slotArray.length === 1 && slotArray[0].type === slotNode.getType())) formatDevErrorMessage(`LexicalNode: slot "${name}" on ${target.constructor.name} did not serialize to exactly the slot value node (got ${String(slotArray.length)} of type ${String(slotArray.length > 0 ? slotArray[0].type : "none")}); a slot value must not be excluded from copy.`);
				serializedSlots[name] = slotArray[0];
			}
			serializedNode.$slots = serializedSlots;
		}
	}
	if (shouldInclude && !shouldExclude) targetArray.push(serializedNode);
	else if (Array.isArray(serializedNode.children)) for (let i = 0; i < serializedNode.children.length; i++) {
		const serializedChildNode = serializedNode.children[i];
		targetArray.push(serializedChildNode);
	}
	return shouldInclude;
}
/**
* Gets the Lexical JSON of the nodes inside the provided Selection.
*
* @param editor LexicalEditor to get the JSON content from.
* @param selection Selection to get the JSON content from.
* @returns an object with the editor namespace and a list of serializable nodes as JavaScript objects.
*/
function $generateJSONFromSelectedNodes(editor, selection) {
	const nodes = [];
	const root = $getRoot();
	const slotFrameAnchor = $isRangeSelection(selection) ? selection.anchor.getNode() : $isNodeSelection(selection) ? selection.getNodes()[0] ?? null : null;
	const slotFrame = slotFrameAnchor !== null ? $getSlotFrame(slotFrameAnchor) : null;
	const topLevelChildren = ($isElementNode(slotFrame) ? slotFrame : root).getChildren();
	for (let i = 0; i < topLevelChildren.length; i++) {
		const topLevelNode = topLevelChildren[i];
		$appendNodesToJSON(editor, selection, topLevelNode, nodes);
	}
	return {
		namespace: editor._config.namespace,
		nodes
	};
}
/**
* This method takes an array of objects conforming to the BaseSerializedNode interface and returns
* an Array containing instances of the corresponding LexicalNode classes registered on the editor.
* Normally, you'd get an Array of BaseSerialized nodes from {@link $generateJSONFromSelectedNodes}
*
* @param serializedNodes an Array of objects conforming to the BaseSerializedNode interface.
* @returns an Array of Lexical Node objects.
*/
function $generateNodesFromSerializedNodes(serializedNodes) {
	const nodes = [];
	for (const serializedNode of serializedNodes) nodes.push($parseSerializedNode(serializedNode));
	return nodes;
}
var EVENT_LATENCY = 50;
var clipboardEventTimeout = null;
/**
* Copies the content of the current selection to the clipboard in
* text/plain, text/html, and application/x-lexical-editor (Lexical JSON)
* formats.
*
* @param editor the LexicalEditor instance to copy content from
* @param event the native browser ClipboardEvent to add the content to.
* @returns
*/
async function copyToClipboard(editor, event, data) {
	if (clipboardEventTimeout !== null) return false;
	if (event !== null) return new Promise((resolve, reject) => {
		editor.update(() => {
			resolve($copyToClipboardEvent(editor, event, data));
		});
	});
	const rootElement = editor.getRootElement();
	const editorWindow = editor._window || window;
	const windowDocument = editorWindow.document;
	const domSelection = getDOMSelection(editorWindow);
	if (rootElement === null || domSelection === null) return false;
	const element = windowDocument.createElement("span");
	element.style.position = "fixed";
	element.style.top = "-1000px";
	element.append(windowDocument.createTextNode("#"));
	rootElement.append(element);
	const range = windowDocument.createRange();
	range.setStart(element, 0);
	range.setEnd(element, 1);
	domSelection.removeAllRanges();
	domSelection.addRange(range);
	return new Promise((resolve, reject) => {
		const removeListener = editor.registerCommand(COPY_COMMAND, (secondEvent) => {
			if (objectKlassEquals(secondEvent, ClipboardEvent)) {
				removeListener();
				if (clipboardEventTimeout !== null) {
					editorWindow.clearTimeout(clipboardEventTimeout);
					clipboardEventTimeout = null;
				}
				resolve($copyToClipboardEvent(editor, secondEvent, data));
			}
			return true;
		}, 4);
		clipboardEventTimeout = editorWindow.setTimeout(() => {
			removeListener();
			clipboardEventTimeout = null;
			resolve(false);
		}, EVENT_LATENCY);
		windowDocument.execCommand("copy");
		element.remove();
	});
}
function $copyToClipboardEvent(editor, event, data) {
	if (data === void 0) {
		const domSelection = getDOMSelection(editor._window);
		const selection = $getSelection();
		if (!selection || selection.isCollapsed()) return false;
		if (!domSelection) return false;
		const points = getDOMSelectionPoints(domSelection, editor.getRootElement());
		const anchorDOM = points.anchorNode;
		const focusDOM = points.focusNode;
		if (anchorDOM !== null && focusDOM !== null && !isSelectionWithinEditor(editor, anchorDOM, focusDOM)) return false;
		data = $getClipboardDataFromSelection(selection);
	}
	event.preventDefault();
	const clipboardData = event.clipboardData;
	if (clipboardData === null) return false;
	setLexicalClipboardDataTransfer(clipboardData, data);
	return true;
}
var clipboardDataFunctions = [["text/html", $getHtmlContent], ["application/x-lexical-editor", $getLexicalContent]];
/**
* Serialize the content of the current selection to strings in
* text/plain, text/html, and application/x-lexical-editor (Lexical JSON)
* formats (as available).
*
* @param selection the selection to serialize (defaults to $getSelection())
* @returns LexicalClipboardData
*/
function $getClipboardDataFromSelection(selection = $getSelection()) {
	return $getClipboardDataWithConfigFromSelection($getExportConfig(), selection);
}
/**
* Call setData on the given clipboardData for each MIME type present
* in the given data (from {@link $getClipboardDataFromSelection})
*
* @param clipboardData the event.clipboardData to populate from data
* @param data The lexical data
*/
function setLexicalClipboardDataTransfer(clipboardData, data) {
	for (const [k] of clipboardDataFunctions) if (data[k] === void 0) clipboardData.setData(k, "");
	for (const k in data) {
		const v = data[k];
		if (v !== void 0) clipboardData.setData(k, v);
	}
}
/**
* A function that produces the serialized representation of a selection for
* a single MIME type. Functions are arranged in a stack per MIME type (see
* {@link ExportMimeTypeConfig}); the function at the top of the stack is
* invoked first and may call `next()` to delegate to the previous function
* in the stack (typically the default Lexical serializer).
*
* Returning `null` from the top-most function omits that MIME type from the
* resulting {@link LexicalClipboardData}.
*
* @param selection - The selection to serialize, or `null` if there is none.
* @param next - Calls the previous handler in the stack and returns its
*   result, or `null` if there is no previous handler.
* @returns The serialized string for this MIME type, or `null` to omit it.
*/
/**
* Configuration for {@link GetClipboardDataExtension}.
*/
/**
* A mapping from MIME type to a stack of {@link ExportMimeTypeFunction}.
*
* Each entry is an ordered array; the function at the highest index runs
* first and may call `next()` to fall through to the function below it.
* The default config provides a single fallback handler for
* `'application/x-lexical-editor'`, `'text/html'`, and `'text/plain'`.
*
* When {@link GetClipboardDataExtension} merges a partial config, new
* functions are appended to the existing array for each MIME type, so
* later-registered handlers run before earlier ones (including the
* defaults) and may delegate to them via `next()`. To register a brand new
* MIME type, supply a key not present in the default config; arbitrary
* string keys are accepted in addition to the keys of
* {@link LexicalClipboardData}.
*/
function $getExportConfig(editor = $getEditor()) {
	const dep = getPeerDependencyFromEditor(editor, GetClipboardDataExtension.name);
	return dep ? dep.output : DEFAULT_EXPORT_MIME_TYPE;
}
var DEFAULT_EXPORT_MIME_TYPE = {
	"application/x-lexical-editor": [(sel, next) => sel ? $getLexicalContent($getEditor(), sel) : next()],
	"text/html": [(sel, next) => sel ? $getHtmlContent($getEditor(), sel) : next()],
	"text/plain": [(sel, next) => sel ? sel.getTextContent() : next()]
};
function $getClipboardDataWithConfigFromSelection($exportMimeType, selection) {
	const clipboardData = { "text/plain": "" };
	for (const [k, fns] of Object.entries($exportMimeType)) if (fns) {
		const v = callExportMimeTypeFunctionStack(fns, selection);
		if (v !== null) clipboardData[k] = v;
	}
	return clipboardData;
}
function callExportMimeTypeFunctionStack(fns, selection) {
	const callAt = (i) => fns[i] ? fns[i](selection, callAt.bind(null, i - 1)) : null;
	return callAt(fns.length - 1);
}
/**
* Lexical extension that controls how the current selection is serialized
* into clipboard MIME types when copying or dragging out of the editor.
*
* The extension's config holds an {@link ExportMimeTypeConfig} — a stack of
* {@link ExportMimeTypeFunction} per MIME type. Out of the box it provides
* fallback serializers for `'application/x-lexical-editor'`, `'text/html'`,
* and `'text/plain'` that defer to {@link $getLexicalContent},
* {@link $getHtmlContent}, and `selection.getTextContent()` respectively.
*
* Apps can layer additional handlers on top to customize an existing
* payload (delegating to the default via `next()`) or to register an
* entirely new MIME type. Functions provided through `mergeConfig` are
* appended to the existing stack for each MIME type, so a newly registered
* handler runs first and may fall through to the previously registered
* handlers via its `next` argument.
*
* The extension's `output` is the resolved {@link ExportMimeTypeConfig},
* which {@link $getClipboardDataFromSelection} and
* {@link $exportMimeTypeFromSelection} read via the editor's peer
* dependency lookup.
*
* @example
* ```ts
* import {configExtension, defineExtension} from '@lexical/extension';
* import {GetClipboardDataExtension} from '@lexical/clipboard';
*
* const MyClipboardExtension = defineExtension({
*   name: 'my-app/clipboard',
*   dependencies: [
*     configExtension(GetClipboardDataExtension, {
*       $exportMimeType: {
*         // Wrap the default HTML output with an app-specific marker.
*         'text/html': [
*           (selection, next) => {
*             const html = next();
*             return html ? wrapWithMyAppMarker(html) : html;
*           },
*         ],
*         // Add a brand-new MIME type.
*         'application/vnd.myapp+json': [
*           (selection) =>
*             selection ? exportMyAppFormat(selection) : null,
*         ],
*       },
*     }),
*   ],
* });
* ```
*/
var GetClipboardDataExtension = /* @__PURE__ */ defineExtension({
	build(editor, config, state) {
		return config.$exportMimeType;
	},
	config: /* @__PURE__ */ safeCast({ $exportMimeType: DEFAULT_EXPORT_MIME_TYPE }),
	mergeConfig(config, partial) {
		const merged = shallowMergeConfig(config, partial);
		if (partial.$exportMimeType) {
			const $exportMimeType = { ...config.$exportMimeType };
			for (const [k, v] of Object.entries(partial.$exportMimeType)) if (v) {
				const prev = $exportMimeType[k];
				$exportMimeType[k] = prev ? [...prev, ...v] : v;
			}
			merged.$exportMimeType = $exportMimeType;
		}
		return merged;
	},
	name: "@lexical/clipboard/GetClipboardData"
});
//#endregion
//#region node_modules/.pnpm/@lexical+rich-text@0.49.0_typescript@6.0.3/node_modules/@lexical/rich-text/dist/LexicalRichText.dev.mjs
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* Heuristic copied (in spirit) from the legacy `isGoogleDocsTitle`:
* Google Docs serializes the document title as a `<span style="font-size:
* 26pt">` (sometimes wrapped in a `<p>`). The presence of a 26pt span at
* the start of a `<p>` is treated as a heading-1 marker.
*/
function isGoogleDocsTitleSpan(node) {
	return isHTMLElement(node) && node.nodeName === "SPAN" && node.style.fontSize === "26pt";
}
var HeadingRule = /* @__PURE__ */ defineImportRule({
	$import: (ctx, el) => {
		const node = $createHeadingNode(el.nodeName.toLowerCase());
		setNodeIndentFromDOM(el, node);
		$setFormatFromDOM(node, el);
		$setDirectionFromDOM(node, el);
		return [node.splice(0, 0, ctx.$importChildren(el))];
	},
	match: sel.tag("h1", "h2", "h3", "h4", "h5", "h6"),
	name: "@lexical/rich-text/heading"
});
var QuoteRule = /* @__PURE__ */ defineImportRule({
	$import: (ctx, el) => {
		const node = $createQuoteNode();
		$setFormatFromDOM(node, el);
		setNodeIndentFromDOM(el, node);
		$setDirectionFromDOM(node, el);
		return [node.splice(0, 0, ctx.$importChildren(el))];
	},
	match: sel.tag("blockquote"),
	name: "@lexical/rich-text/blockquote"
});
/**
* Opt-in replacement for the default `<blockquote>` rule that imports the
* quote as a shadow root {@link QuoteNode} (see `quoteShadowRootState`).
* Block-level children such as `<p>` are preserved as blocks and runs of
* inline content are wrapped in paragraphs (`BlockSchema`), so structured
* blockquote HTML round-trips faithfully instead of being flattened to
* inline content.
*
* Not part of {@link RichTextImportRules}; without it `<blockquote>`
* import behavior is unchanged. To opt in, register it with a higher
* priority than the default rules, e.g.:
* ```ts
* configExtension(DOMImportExtension, {rules: [ShadowRootQuoteRule]})
* ```
* (rules from later configuration take priority, so this shadows the
* default `@lexical/rich-text/blockquote` rule).
*
* @experimental
*/
var ShadowRootQuoteRule = /* @__PURE__ */ defineImportRule({
	$import: (ctx, el) => {
		const node = $createQuoteNode({ shadowRoot: true });
		$setFormatFromDOM(node, el);
		setNodeIndentFromDOM(el, node);
		$setDirectionFromDOM(node, el);
		return [node.splice(0, 0, ctx.$importChildren(el, { schema: BlockSchema }))];
	},
	match: sel.tag("blockquote"),
	name: "@lexical/rich-text/blockquote-shadow-root"
});
/**
* Import rules for {@link HeadingNode} and {@link QuoteNode}, including
* the Google Docs title heuristic that the legacy `HeadingNode.importDOM`
* declared. The Google-Docs rules are registered last (highest priority)
* so they precede the generic `<p>` and `<span>` rules from
* {@link CoreImportRules}.
*
* Registered by {@link RichTextExtension} itself (together with
* `CoreImportExtension`), so any editor that uses the rich-text
* extension can import these tags through the `DOMImportExtension`
* pipeline without further configuration.
*
* @experimental
*/
var RichTextImportRules = [
	HeadingRule,
	QuoteRule,
	/* @__PURE__ */ defineImportRule({
		$import: (ctx, el, $next) => {
			const first = el.firstChild;
			if (first && isGoogleDocsTitleSpan(first)) return ctx.$importChildren(el);
			return $next();
		},
		match: sel.tag("p"),
		name: "@lexical/rich-text/google-docs-title-p"
	}),
	/* @__PURE__ */ defineImportRule({
		$import: (ctx, el, $next) => el.style.fontSize !== "26pt" ? $next() : [$createHeadingNode("h1").splice(0, 0, ctx.$importChildren(el))],
		match: sel.tag("span"),
		name: "@lexical/rich-text/google-docs-title-span"
	})
];
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* Configuration for {@link RichTextExtension}.
*
* @property escapeFormatTriggers - Per-format trigger configuration that
*   controls which text formats are automatically cleared from the selection
*   on specific user interactions.
*
*   Defaults to:
*   ```ts
*   {
*     capitalize: {enter: true, space: true, tab: true},
*     lowercase: {enter: true, space: true, tab: true},
*     uppercase: {enter: true, space: true, tab: true},
*   }
*   ```
*
*   To opt in to escaping `code` formatting at text node boundaries:
*   ```ts
*   configExtension(RichTextExtension, {
*     escapeFormatTriggers: {
*       code: {onlyAtBoundary: true, enter: true, click: true, arrow: true},
*     },
*   })
*   ```
*/
var DEFAULT_RICH_TEXT_CONFIG = { escapeFormatTriggers: {
	capitalize: {
		enter: true,
		space: true,
		tab: true
	},
	lowercase: {
		enter: true,
		space: true,
		tab: true
	},
	uppercase: {
		enter: true,
		space: true,
		tab: true
	}
} };
function mergeTriggerConfig(config, override) {
	if (!config || override === null) return override;
	return shallowMergeConfig(config, override);
}
function mergeEscapeFormatTriggers(config, overrides) {
	const merged = shallowMergeConfig(config, overrides);
	for (const k of Object.keys(overrides)) merged[k] = mergeTriggerConfig(config[k], overrides[k]);
	return merged;
}
function mergeRichTextConfig(config, overrides) {
	const merged = shallowMergeConfig(config, overrides);
	if (overrides.escapeFormatTriggers) merged.escapeFormatTriggers = mergeEscapeFormatTriggers(config.escapeFormatTriggers, overrides.escapeFormatTriggers);
	return merged;
}
var RichTextExtension = /* @__PURE__ */ defineExtension({
	build: (_editor, config) => namedSignals(config),
	config: /* @__PURE__ */ safeCast(DEFAULT_RICH_TEXT_CONFIG),
	conflictsWith: ["@lexical/plain-text"],
	dependencies: [
		DragonExtension,
		NormalizeInlineElementsExtension,
		NormalizeTripleClickSelectionExtension,
		CoreImportExtension,
		/* @__PURE__ */ configExtension(DOMImportExtension, { rules: RichTextImportRules })
	],
	mergeConfig: mergeRichTextConfig,
	name: "@lexical/rich-text",
	nodes: () => [HeadingNode, QuoteNode],
	register: (editor, _config, state) => j(() => registerRichText(editor, state.getOutput().escapeFormatTriggers))
});
/**
* Bundles {@link RichTextImportRules} together with the runtime
* {@link RichTextExtension}.
*
* @experimental
* @deprecated {@link RichTextExtension} now registers
* {@link RichTextImportRules} (and `CoreImportExtension`) itself —
* depend on it directly instead.
*/
var RichTextImportExtension = /* @__PURE__ */ defineExtension({
	dependencies: [RichTextExtension],
	name: "@lexical/rich-text/Import"
});
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
var DRAG_DROP_PASTE = /* @__PURE__ */ createCommand("DRAG_DROP_PASTE_FILE");
/**
* Opt-in state for {@link QuoteNode.isShadowRoot}. When `true`, the quote
* behaves like a multi-block region (similar to a table cell): it holds
* block-level children (paragraphs, headings, ...) instead of inline
* content, which allows more faithful HTML and Markdown import/export of
* `<blockquote>` content. Defaults to `false`, in which case there is no
* change to the legacy behavior (and nothing extra is serialized).
*/
var quoteShadowRootState = /* @__PURE__ */ createState("shadowRoot", { parse: Boolean });
/** @noInheritDoc */
var QuoteNode = class extends ElementNode {
	$config() {
		return this.config("quote", {
			extends: ElementNode,
			importDOM: { blockquote: () => ({
				conversion: $convertBlockquoteElement,
				priority: 0
			}) },
			stateConfigs: [{
				flat: true,
				stateConfig: quoteShadowRootState
			}]
		});
	}
	/**
	* `true` when this quote has opted in to shadow root behavior with
	* {@link setIsShadowRoot} or `$createQuoteNode({shadowRoot: true})`,
	* in which case it contains block-level children rather than inline
	* content. `false` (the legacy inline-content behavior) by default.
	*/
	isShadowRoot() {
		return $getState(this, quoteShadowRootState);
	}
	/**
	* Opt this quote in to (or out of) shadow root behavior. See
	* {@link quoteShadowRootState}. Note that this does not restructure any
	* existing children; a shadow root quote is expected to contain
	* block-level children (non-element children will be normalized into
	* paragraphs by the built-in shadow root transform).
	*/
	setIsShadowRoot(isShadowRoot) {
		return $setState(this, quoteShadowRootState, isShadowRoot);
	}
	createDOM(config) {
		const element = $getDocument().createElement("blockquote");
		addClassNamesToElement(element, config.theme.quote);
		return element;
	}
	updateDOM(prevNode, dom, config) {
		return false;
	}
	exportDOM(editor) {
		const { element } = super.exportDOM(editor);
		if (isHTMLElement(element)) {
			if (this.isEmpty()) element.append($getDocument().createElement("br"));
			const formatType = this.getFormatType();
			if (formatType) element.style.textAlign = formatType;
			const direction = this.getDirection();
			if (direction) element.dir = direction;
		}
		return { element };
	}
	exportJSON() {
		return super.exportJSON();
	}
	static importJSON(serializedNode) {
		return $createQuoteNode().updateFromJSON(serializedNode);
	}
	insertNewAfter(_, restoreSelection) {
		const newBlock = $createParagraphNode();
		const direction = this.getDirection();
		newBlock.setDirection(direction);
		this.insertAfter(newBlock, restoreSelection);
		return newBlock;
	}
	collapseAtStart() {
		if (this.isShadowRoot()) {
			for (const child of this.getChildren()) this.insertBefore(child);
			this.remove();
			return true;
		}
		const paragraph = $createParagraphNode();
		this.getChildren().forEach((child) => paragraph.append(child));
		this.replace(paragraph);
		return true;
	}
	canMergeWhenEmpty() {
		return true;
	}
};
function $createQuoteNode(options) {
	const node = $applyNodeReplacement(new QuoteNode());
	return options && options.shadowRoot ? node.setIsShadowRoot(true) : node;
}
function $isQuoteNode(node) {
	return node instanceof QuoteNode;
}
/** @noInheritDoc */
var HeadingNode = class extends ElementNode {
	/** @internal */
	__tag;
	$config() {
		return this.config("heading", {
			extends: ElementNode,
			importDOM: {
				h1: () => ({
					conversion: $convertHeadingElement,
					priority: 0
				}),
				h2: () => ({
					conversion: $convertHeadingElement,
					priority: 0
				}),
				h3: () => ({
					conversion: $convertHeadingElement,
					priority: 0
				}),
				h4: () => ({
					conversion: $convertHeadingElement,
					priority: 0
				}),
				h5: () => ({
					conversion: $convertHeadingElement,
					priority: 0
				}),
				h6: () => ({
					conversion: $convertHeadingElement,
					priority: 0
				}),
				p: (node) => {
					const firstChild = node.firstChild;
					if (firstChild !== null && isGoogleDocsTitle(firstChild)) return {
						conversion: () => ({ node: null }),
						priority: 3
					};
					return null;
				},
				span: (node) => {
					if (isGoogleDocsTitle(node)) return {
						conversion: () => {
							return { node: $createHeadingNode("h1") };
						},
						priority: 3
					};
					return null;
				}
			}
		});
	}
	afterCloneFrom(prevNode) {
		super.afterCloneFrom(prevNode);
		this.__tag = prevNode.__tag;
	}
	constructor(tag = "h1", key) {
		super(key);
		this.__tag = tag;
	}
	getTag() {
		return this.getLatest().__tag;
	}
	setTag(tag) {
		const self = this.getWritable();
		self.__tag = tag;
		return self;
	}
	createDOM(config) {
		const tag = this.__tag;
		const element = $getDocument().createElement(tag);
		const classNames = config.theme.heading;
		if (classNames !== void 0) {
			const className = classNames[tag];
			addClassNamesToElement(element, className);
		}
		return element;
	}
	updateDOM(prevNode, dom, config) {
		return prevNode.__tag !== this.__tag;
	}
	exportDOM(editor) {
		const { element } = super.exportDOM(editor);
		if (isHTMLElement(element)) {
			if (this.isEmpty()) element.append($getDocument().createElement("br"));
			const formatType = this.getFormatType();
			if (formatType) element.style.textAlign = formatType;
			const direction = this.getDirection();
			if (direction) element.dir = direction;
		}
		return { element };
	}
	updateFromJSON(serializedNode) {
		return super.updateFromJSON(serializedNode).setTag(serializedNode.tag);
	}
	exportJSON() {
		return {
			...super.exportJSON(),
			tag: this.getTag()
		};
	}
	insertNewAfter(selection, restoreSelection = true) {
		const anchorOffet = selection ? selection.anchor.offset : 0;
		const lastDesc = this.getLastDescendant();
		const newElement = !lastDesc || selection && selection.anchor.key === lastDesc.getKey() && anchorOffet === lastDesc.getTextContentSize() || !selection ? $createParagraphNode() : $createHeadingNode(this.getTag());
		const direction = this.getDirection();
		newElement.setDirection(direction);
		this.insertAfter(newElement, restoreSelection);
		if (anchorOffet === 0 && !this.isEmpty() && selection) {
			const paragraph = $createParagraphNode();
			paragraph.select();
			this.replace(paragraph, true);
		}
		return newElement;
	}
	collapseAtStart() {
		if (this.isEmpty()) {
			const paragraph = $createParagraphNode();
			this.getChildren().forEach((child) => paragraph.append(child));
			this.replace(paragraph);
		}
		return true;
	}
	extractWithChild() {
		return true;
	}
};
function isGoogleDocsTitle(domNode) {
	if (domNode.nodeName.toLowerCase() === "span") return domNode.style.fontSize === "26pt";
	return false;
}
function $convertHeadingElement(element) {
	const nodeName = element.nodeName.toLowerCase();
	let node = null;
	if (nodeName === "h1" || nodeName === "h2" || nodeName === "h3" || nodeName === "h4" || nodeName === "h5" || nodeName === "h6") {
		node = $createHeadingNode(nodeName);
		setNodeIndentFromDOM(element, node);
		$setFormatFromDOM(node, element);
		$setDirectionFromDOM(node, element);
	}
	return { node };
}
function $convertBlockquoteElement(element) {
	const node = $createQuoteNode();
	$setFormatFromDOM(node, element);
	setNodeIndentFromDOM(element, node);
	$setDirectionFromDOM(node, element);
	return { node };
}
function $createHeadingNode(headingTag = "h1") {
	return $applyNodeReplacement(new HeadingNode(headingTag));
}
function $isHeadingNode(node) {
	return node instanceof HeadingNode;
}
function onPasteForRichText(event, editor) {
	event.preventDefault();
	editor.update(() => {
		const selection = $getSelection();
		const clipboardData = objectKlassEquals(event, InputEvent) || objectKlassEquals(event, KeyboardEvent) ? null : event.clipboardData;
		if (clipboardData != null && selection !== null) $insertDataTransferForRichText(clipboardData, selection, editor);
	}, { tag: PASTE_TAG });
}
async function onCutForRichText(event, editor) {
	await copyToClipboard(editor, objectKlassEquals(event, ClipboardEvent) ? event : null);
	editor.update(() => {
		const selection = $getSelection();
		if ($isRangeSelection(selection)) selection.removeText();
		else if ($isNodeSelection(selection)) selection.getNodes().forEach((node) => node.remove());
	}, { tag: "cut" });
}
function $isTargetWithinDecorator(target) {
	return $isDecoratorNode($getNearestNodeFromDOMNode(target));
}
function $isSelectionAtEndOfRoot(selection) {
	const focus = selection.focus;
	return focus.key === "root" && focus.offset === $getRoot().getChildrenSize();
}
function $isSelectionAtStartOfRoot(selection) {
	const focus = selection.focus;
	return focus.key === "root" && focus.offset === 0;
}
function $isSelectionCollapsedAtFrontOfIndentedBlock(selection) {
	if (!selection.isCollapsed()) return false;
	const { anchor } = selection;
	if (anchor.offset !== 0) return false;
	const anchorNode = anchor.getNode();
	if ($isRootNode(anchorNode)) return false;
	const element = $getNearestBlockElementAncestorOrThrow(anchorNode);
	return element.getIndent() > 0 && (element.is(anchorNode) || anchorNode.is(element.getFirstDescendant()));
}
/**
* Trigger types that cause format escape at text node boundaries.
* - `enter`: Escape on Enter key press
* - `click`: Escape on mouse click
* - `arrow`: Escape on arrow key navigation (left/right)
* - `space`: Escape on Space key press
* - `tab`: Escape on Tab key press
*/
/**
* Trigger flags for a single format type. Set a trigger key to `true` to
* escape that format when the corresponding user interaction occurs.
*
* When `onlyAtBoundary` is `true`, the format is only escaped when the cursor
* is at the start or end of a formatted text node with no adjacent sibling in
* that direction. When `onlyAtBoundary` is `false` or omitted the format is
* always escaped regardless of cursor position (matching the legacy
* `$resetCapitalization` behavior).
*/
/**
* Per-format trigger configuration. Each {@link TextFormatType} maps to its
* own set of triggers, or `null` to explicitly disable escape for that format
* (useful when overriding defaults via `configExtension`).
*/
function $escapeFormatsForTrigger(selection, trigger, direction, config) {
	let isBoundary = false;
	let anchorNode = null;
	if (selection.isCollapsed() && selection.anchor.type === "text") {
		const node = selection.anchor.getNode();
		if ($isTextNode(node)) {
			anchorNode = node;
			const offset = selection.anchor.offset;
			const atEnd = offset === node.getTextContentSize() && node.getNextSibling() === null;
			const atStart = offset === 0 && node.getPreviousSibling() === null;
			isBoundary = direction === "end" && atEnd || direction === "start" && atStart || direction === "both" && (atEnd || atStart);
		}
	}
	let didEscapeBoundary = false;
	for (const [formatKey, triggers] of Object.entries(config)) {
		if (triggers == null || !triggers[trigger]) continue;
		const format = formatKey;
		if (triggers.onlyAtBoundary) {
			if (!isBoundary || !anchorNode || !$isTextNode(anchorNode) || !anchorNode.hasFormat(format)) continue;
			didEscapeBoundary = true;
		}
		if (selection.hasFormat(format)) selection.toggleFormat(format);
	}
	if (didEscapeBoundary) selection.setStyle("");
}
var DEFAULT_ESCAPE_FORMAT_TRIGGERS = {
	capitalize: {
		enter: true,
		space: true,
		tab: true
	},
	lowercase: {
		enter: true,
		space: true,
		tab: true
	},
	uppercase: {
		enter: true,
		space: true,
		tab: true
	}
};
function $tryEnterFromBlockCursor(selection, direction) {
	if (!selection.isCollapsed() || selection.anchor.type !== "element") return false;
	const child = $caretFromPoint(selection.anchor, direction).getNodeAtCaret();
	if ($isShadowRootNode(child) && !child.isInline()) {
		$setSelectionFromCaretRange($getCollapsedCaretRange($normalizeCaret($getChildCaret(child, direction))));
		return true;
	}
	return false;
}
function $tryBlockCursorShadowRootNavigation(selection, direction) {
	return $tryExitShadowRootToBlockCursor(selection, direction) || $tryEnterFromBlockCursor(selection, direction);
}
function $tryExitShadowRootToBlockCursor(selection, direction) {
	if (!selection.isCollapsed()) return false;
	const focusCaret = $caretFromPoint(selection.focus, direction);
	const shadowRoot = $findMatchingParent(focusCaret.origin, $isShadowRootNode);
	if (!shadowRoot) return false;
	const focusNode = selection.focus.getNode();
	if (!shadowRoot.is(focusNode) && !$hasAncestor(focusNode, shadowRoot)) return false;
	const textRange = $getCaretRange(focusCaret, $getSiblingCaret(shadowRoot, direction));
	if (textRange.getTextSlices().some((slice) => slice && slice.getTextContentSize() > 0)) return false;
	const range = $getCaretRange(textRange.anchor.getSiblingCaret(), textRange.focus);
	let prevOrigin = range.anchor.origin;
	for (const caret of range) {
		if (!($isSiblingCaret(caret) && caret.origin.is(prevOrigin.getParent()))) return false;
		prevOrigin = caret.origin;
	}
	let prevShadow = shadowRoot;
	for (const caret of $extendCaretToRange($getSiblingCaret(shadowRoot, direction))) {
		if (caret.origin.is(prevShadow.getParent())) {
			if (!$isShadowRootNode(caret.origin)) break;
			prevShadow = caret.origin;
			continue;
		}
		if ($needsBlockCursorBeside(caret.origin)) {
			const sr = $getSiblingCaret(prevShadow, direction);
			$setSelectionFromCaretRange($getCaretRange(sr, sr));
			return true;
		}
		break;
	}
	return false;
}
function $isSelectableBlockDecorator(node) {
	return $isDecoratorNode(node) && !node.isInline() && !node.isIsolated() && node.isKeyboardSelectable();
}
function $selectNode(key) {
	const nodeSelection = $createNodeSelection();
	nodeSelection.add(key);
	$setSelection(nodeSelection);
}
function $tryDecoratorLineNavigation(selection, isBackward) {
	if (!selection.isCollapsed()) return false;
	const focus = selection.focus;
	const focusNode = focus.getNode();
	const direction = isBackward ? "previous" : "next";
	const focusCaret = $caretFromPoint(focus, direction);
	if (focus.type === "element" && $isElementNode(focusNode) && $isRootOrShadowRoot(focusNode)) {
		const adjacentChild = focusCaret.getNodeAtCaret();
		if (adjacentChild !== null && $isSelectableBlockDecorator(adjacentChild)) {
			$selectNode(adjacentChild.__key);
			return true;
		}
		return false;
	}
	const topBlock = $findMatchingParent($isElementNode(focusNode) ? focusNode : focusNode.getParentOrThrow(), (n) => $isElementNode(n) && !n.isInline() && $isRootOrShadowRoot(n.getParent()));
	if (topBlock === null) return false;
	const adjacentSibling = $getSiblingCaret(topBlock, direction).getNodeAtCaret();
	if (adjacentSibling === null || !$isSelectableBlockDecorator(adjacentSibling)) return false;
	if (topBlock.getTextContentSize() === 0) {
		$selectNode(adjacentSibling.__key);
		return true;
	}
	const rootElement = $getEditor().getRootElement();
	if (rootElement === null) return false;
	const domSelection = getDOMSelection(rootElement.ownerDocument.defaultView);
	if (domSelection === null || domSelection.rangeCount === 0) return false;
	const savedAnchorNode = domSelection.anchorNode;
	const savedAnchorOffset = domSelection.anchorOffset;
	const savedFocusNode = domSelection.focusNode;
	const savedFocusOffset = domSelection.focusOffset;
	domSelection.modify("move", isBackward ? "backward" : "forward", "line");
	const newAnchorNode = domSelection.anchorNode;
	const newAnchorOffset = domSelection.anchorOffset;
	if (newAnchorNode === null) {
		restoreDOMSelection(domSelection, savedAnchorNode, savedAnchorOffset, savedFocusNode, savedFocusOffset);
		return false;
	}
	const movedNode = $getNearestNodeFromDOMNode(newAnchorNode);
	restoreDOMSelection(domSelection, savedAnchorNode, savedAnchorOffset, savedFocusNode, savedFocusOffset);
	if (movedNode === null) return false;
	if (newAnchorNode === savedAnchorNode && newAnchorOffset === savedAnchorOffset) {
		$selectNode(adjacentSibling.__key);
		return true;
	}
	if (movedNode.is(topBlock) || $hasAncestor(movedNode, topBlock)) return false;
	$selectNode(adjacentSibling.__key);
	return true;
}
function restoreDOMSelection(domSelection, anchorNode, anchorOffset, focusNode, focusOffset) {
	if (anchorNode !== null && focusNode !== null) domSelection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
}
function $tryInlineGridLineNavigation(selection, isBackward) {
	if (!selection.isCollapsed()) return false;
	const focusNode = selection.focus.getNode();
	const parentBlock = $findMatchingParent($isElementNode(focusNode) ? focusNode : focusNode.getParentOrThrow(), (n) => $isElementNode(n) && !n.isInline());
	if (parentBlock === null) return false;
	const editor = $getEditor();
	const rootElement = editor.getRootElement();
	if (rootElement === null) return false;
	const win = rootElement.ownerDocument.defaultView;
	if (win === null) return false;
	let hasGrid = false;
	for (const child of parentBlock.getChildren()) if ($isElementNode(child) && child.isInline()) {
		const dom = editor.getElementByKey(child.getKey());
		if (dom !== null) {
			const d = win.getComputedStyle(dom).display;
			if (d === "inline-grid" || d === "inline-flex") {
				hasGrid = true;
				break;
			}
		}
	}
	if (!hasGrid) return false;
	const siblingBlock = $getSiblingCaret(parentBlock, isBackward ? "previous" : "next").getNodeAtCaret();
	if (siblingBlock === null || !$isElementNode(siblingBlock)) {
		if (isBackward) {
			const first = parentBlock.getFirstDescendant();
			if ($isTextNode(first)) first.select(0, 0);
			else parentBlock.select(0, 0);
		} else {
			const last = parentBlock.getLastDescendant();
			if ($isTextNode(last)) {
				const len = last.getTextContentSize();
				last.select(len, len);
			} else {
				const count = parentBlock.getChildrenSize();
				parentBlock.select(count, count);
			}
		}
		return true;
	}
	const siblingDOM = editor.getElementByKey(siblingBlock.getKey());
	if (siblingDOM === null) return false;
	const domSelection = getDOMSelection(win);
	if (domSelection === null || domSelection.rangeCount === 0) return false;
	const curRange = domSelection.getRangeAt(0).cloneRange();
	curRange.collapse(true);
	const curRect = curRange.getBoundingClientRect();
	const sibRect = siblingDOM.getBoundingClientRect();
	const targetY = sibRect.top + sibRect.height / 2;
	if (curRect.height > 0) {
		const hit = caretFromPoint(curRect.left, targetY, rootElement);
		if (hit !== null && siblingDOM.contains(hit.node)) {
			const hitRange = rootElement.ownerDocument.createRange();
			hitRange.setStart(hit.node, hit.offset);
			hitRange.collapse(true);
			selection.applyDOMRange(hitRange);
			selection.dirty = true;
			return true;
		}
	}
	const targetDesc = isBackward ? siblingBlock.getLastDescendant() : siblingBlock.getFirstDescendant();
	if ($isTextNode(targetDesc)) {
		const offset = isBackward ? targetDesc.getTextContentSize() : 0;
		targetDesc.select(offset, offset);
	} else {
		const childCount = siblingBlock.getChildrenSize();
		siblingBlock.select(isBackward ? childCount : 0, isBackward ? childCount : 0);
	}
	return true;
}
function $exitNodeSelectionToward(node, direction) {
	const caret = $getSiblingCaret(node, direction);
	const sibling = caret.getAdjacentCaret();
	if (sibling !== null && $isElementNode(sibling.origin) && !sibling.origin.isInline() && sibling.origin.isShadowRoot()) $setSelectionFromCaretRange($getCollapsedCaretRange(caret));
	else if (direction === "next") node.selectNext(0, 0);
	else node.selectPrevious();
}
/**
* Collapse a NodeSelection to a caret at the surrounding block's edge for
* MOVE_TO_START / MOVE_TO_END. Picks the document-order first node for
* MOVE_TO_START (`isBackward = true`) or last for MOVE_TO_END, walks up
* to the picked node's nearest non-inline ancestor, and lands the caret
* at that block's offset `0` or `childrenSize`.
*
* Document order is resolved via `$comparePointCaretNext` over each
* selected node's `'next'` sibling caret — `NodeSelection.getNodes()`
* iterates `_nodes: Set<NodeKey>` in click-insertion order, so a Set-
* index pick would land on the most-recently-clicked node, not the
* document-order first / last.
*
* A decorator nested inside an element-decorator host (e.g. inside a
* card title paragraph) promotes to the surrounding paragraph rather
* than the host's edge — the `n !== targetNode` guard excludes the
* node itself, so a whole-element NodeSelection (the host) snaps to
* its parent block, not its own interior. Falls back to the root when
* no non-inline ancestor below the root matches, which lands the
* caret at the document edge.
*
* Distinct from `KEY_ARROW_LEFT_COMMAND` / `KEY_ARROW_RIGHT_COMMAND`,
* which step to the immediate sibling via `selectPrevious` /
* `selectNext`. Cmd+Arrow is a line-end command rather than a one-step
* caret move, so the block edge is the intended target. `event.shiftKey`
* is not honored — NodeSelection has no natural "extend toward block
* edge" semantic.
*
* Always calls `preventDefault` and `stopPropagation` so Chrome's
* native Cmd+Arrow page-navigate cannot fall through.
*
* @internal
*/
function $promoteNodeSelectionToBlockEdge(selection, isBackward, event) {
	event.preventDefault();
	event.stopPropagation();
	const nodes = selection.getNodes();
	if (nodes.length === 0) return true;
	const sorted = nodes.map((node) => $getSiblingCaret(node, "next")).sort($comparePointCaretNext);
	const targetNode = (isBackward ? sorted[0] : sorted[sorted.length - 1]).origin;
	const block = $findMatchingParent(targetNode, (n) => n !== targetNode && $isElementNode(n) && !n.isInline()) ?? $getRoot();
	const offset = isBackward ? 0 : block.getChildrenSize();
	block.select(offset, offset);
	return true;
}
function registerRichText(editor, escapeFormatTriggers = a(DEFAULT_ESCAPE_FORMAT_TRIGGERS)) {
	return mergeRegister(editor.registerCommand(CLICK_COMMAND, () => {
		const selection = $getSelection();
		if ($isNodeSelection(selection)) {
			selection.clear();
			return true;
		}
		if ($isRangeSelection(selection)) $escapeFormatsForTrigger(selection, "click", "both", escapeFormatTriggers.peek());
		return false;
	}, 0), editor.registerCommand(DELETE_CHARACTER_COMMAND, (isBackward) => {
		const selection = $getSelection();
		if ($isRangeSelection(selection)) {
			selection.deleteCharacter(isBackward);
			return true;
		} else if ($isNodeSelection(selection)) {
			selection.deleteNodes();
			return true;
		}
		return false;
	}, 0), editor.registerCommand(DELETE_WORD_COMMAND, (isBackward) => {
		const selection = $getSelection();
		if (!$isRangeSelection(selection)) return false;
		selection.deleteWord(isBackward);
		return true;
	}, 0), editor.registerCommand(DELETE_LINE_COMMAND, (isBackward) => {
		const selection = $getSelection();
		if (!$isRangeSelection(selection)) return false;
		selection.deleteLine(isBackward);
		return true;
	}, 0), editor.registerCommand(CONTROLLED_TEXT_INSERTION_COMMAND, (eventOrText) => {
		const selection = $getSelection();
		if (typeof eventOrText === "string") {
			if (selection !== null) selection.insertText(eventOrText);
		} else {
			if (selection === null) return false;
			const dataTransfer = eventOrText.dataTransfer;
			if (dataTransfer != null) $insertDataTransferForRichText(dataTransfer, selection, editor);
			else if ($isRangeSelection(selection)) {
				const data = eventOrText.data;
				if (data) selection.insertText(data);
				return true;
			}
		}
		return true;
	}, 0), editor.registerCommand(REMOVE_TEXT_COMMAND, () => {
		const selection = $getSelection();
		if (!$isRangeSelection(selection)) return false;
		selection.removeText();
		return true;
	}, 0), editor.registerCommand(FORMAT_TEXT_COMMAND, (format) => {
		const selection = $getSelection();
		if (!$isRangeSelection(selection) && !$isNodeSelection(selection)) return false;
		$formatText(selection, format);
		return true;
	}, 0), editor.registerCommand(SET_TEXT_FORMAT_COMMAND, (formats) => {
		const selection = $getSelection();
		if (!$isRangeSelection(selection) && !$isNodeSelection(selection)) return false;
		$setTextFormat(selection, formats);
		return true;
	}, 0), editor.registerCommand(FORMAT_ELEMENT_COMMAND, (format) => {
		const selection = $getSelection();
		if (!$isRangeSelection(selection) && !$isNodeSelection(selection)) return false;
		const nodes = selection.getNodes();
		for (const node of nodes) {
			const element = $findMatchingParent(node, (parentNode) => $isElementNode(parentNode) && !parentNode.isInline());
			if (element !== null) element.setFormat(format);
		}
		return true;
	}, 0), editor.registerCommand(INSERT_LINE_BREAK_COMMAND, (selectStart) => {
		const selection = $getSelection();
		if (!$isRangeSelection(selection)) return false;
		selection.insertLineBreak(selectStart);
		return true;
	}, 0), editor.registerCommand(INSERT_PARAGRAPH_COMMAND, () => {
		const selection = $getSelection();
		if (!$isRangeSelection(selection)) return false;
		selection.insertParagraph();
		return true;
	}, 0), editor.registerCommand(INSERT_TAB_COMMAND, () => {
		const tabNode = $createTabNode();
		const selection = $getSelection();
		if ($isRangeSelection(selection)) {
			tabNode.setFormat(selection.format);
			tabNode.setStyle(selection.style);
		}
		$insertNodes([tabNode]);
		return true;
	}, 0), editor.registerCommand(INDENT_CONTENT_COMMAND, () => {
		return $handleIndentAndOutdent((block) => {
			const indent = block.getIndent();
			block.setIndent(indent + 1);
		});
	}, 0), editor.registerCommand(OUTDENT_CONTENT_COMMAND, () => {
		return $handleIndentAndOutdent((block) => {
			const indent = block.getIndent();
			if (indent > 0) block.setIndent(Math.max(0, indent - 1));
		});
	}, 0), editor.registerCommand(KEY_ARROW_UP_COMMAND, (event) => {
		const selection = $getSelection();
		if ($isNodeSelection(selection)) {
			const nodes = selection.getNodes();
			if (nodes.length > 0) {
				event.preventDefault();
				$exitNodeSelectionToward(nodes[0], "previous");
				return true;
			}
		} else if ($isRangeSelection(selection)) {
			if ($isSelectionAtStartOfRoot(selection)) {
				event.preventDefault();
				return true;
			}
			if (!event.shiftKey && $tryBlockCursorShadowRootNavigation(selection, "previous")) {
				event.preventDefault();
				return true;
			}
			if (!event.shiftKey && $tryDecoratorLineNavigation(selection, true)) {
				event.preventDefault();
				return true;
			}
			if (!event.shiftKey && $tryInlineGridLineNavigation(selection, true)) {
				event.preventDefault();
				return true;
			}
		}
		return false;
	}, 0), editor.registerCommand(KEY_ARROW_DOWN_COMMAND, (event) => {
		const selection = $getSelection();
		if ($isNodeSelection(selection)) {
			const nodes = selection.getNodes();
			if (nodes.length > 0) {
				event.preventDefault();
				$exitNodeSelectionToward(nodes[0], "next");
				return true;
			}
		} else if ($isRangeSelection(selection)) {
			if ($isSelectionAtEndOfRoot(selection)) {
				event.preventDefault();
				return true;
			}
			if (!event.shiftKey && $tryBlockCursorShadowRootNavigation(selection, "next")) {
				event.preventDefault();
				return true;
			}
			if (!event.shiftKey && $tryDecoratorLineNavigation(selection, false)) {
				event.preventDefault();
				return true;
			}
			if (!event.shiftKey && $tryInlineGridLineNavigation(selection, false)) {
				event.preventDefault();
				return true;
			}
		}
		return false;
	}, 0), editor.registerCommand(KEY_ARROW_LEFT_COMMAND, (event) => {
		const selection = $getSelection();
		if ($isNodeSelection(selection)) {
			const nodes = selection.getNodes();
			if (nodes.length > 0) {
				event.preventDefault();
				$exitNodeSelectionToward(nodes[0], $isParentRTL(nodes[0]) ? "next" : "previous");
				return true;
			}
		}
		if (!$isRangeSelection(selection)) return false;
		if (!event.shiftKey && $tryBlockCursorShadowRootNavigation(selection, $isParentRTL(selection.anchor.getNode()) ? "next" : "previous")) {
			event.preventDefault();
			return true;
		}
		if (!event.shiftKey) $escapeFormatsForTrigger(selection, "arrow", "start", escapeFormatTriggers.peek());
		if ($shouldOverrideDefaultCharacterSelection(selection, true)) {
			const isHoldingShift = event.shiftKey;
			event.preventDefault();
			$moveCharacter(selection, isHoldingShift, true);
			return true;
		}
		return false;
	}, 0), editor.registerCommand(KEY_ARROW_RIGHT_COMMAND, (event) => {
		const selection = $getSelection();
		if ($isNodeSelection(selection)) {
			const nodes = selection.getNodes();
			if (nodes.length > 0) {
				event.preventDefault();
				$exitNodeSelectionToward(nodes[0], $isParentRTL(nodes[0]) ? "previous" : "next");
				return true;
			}
		}
		if (!$isRangeSelection(selection)) return false;
		if (!event.shiftKey && $tryBlockCursorShadowRootNavigation(selection, $isParentRTL(selection.anchor.getNode()) ? "previous" : "next")) {
			event.preventDefault();
			return true;
		}
		if (!event.shiftKey) $escapeFormatsForTrigger(selection, "arrow", "end", escapeFormatTriggers.peek());
		if ($shouldOverrideDefaultCharacterSelection(selection, false)) {
			const isHoldingShift = event.shiftKey;
			event.preventDefault();
			$moveCharacter(selection, isHoldingShift, false);
			return true;
		}
		return false;
	}, 0), editor.registerCommand(KEY_BACKSPACE_COMMAND, (event) => {
		const selection = $getSelection();
		if (!$isNodeSelection(selection)) {
			if ($isTargetWithinDecorator(event.target)) return false;
		}
		if ($isRangeSelection(selection)) {
			if ($isSelectionCollapsedAtFrontOfIndentedBlock(selection)) {
				event.preventDefault();
				return editor.dispatchCommand(OUTDENT_CONTENT_COMMAND);
			}
			if (IS_IOS && CAN_USE_BEFORE_INPUT) return false;
		} else if (!$isNodeSelection(selection)) return false;
		event.preventDefault();
		return editor.dispatchCommand(DELETE_CHARACTER_COMMAND, true);
	}, 0), editor.registerCommand(KEY_DELETE_COMMAND, (event) => {
		const selection = $getSelection();
		if (!$isNodeSelection(selection)) {
			if ($isTargetWithinDecorator(event.target)) return false;
		}
		if (!($isRangeSelection(selection) || $isNodeSelection(selection))) return false;
		event.preventDefault();
		return editor.dispatchCommand(DELETE_CHARACTER_COMMAND, false);
	}, 0), editor.registerCommand(KEY_ENTER_COMMAND, (event) => {
		let selection = $getSelection();
		if ($isNodeSelection(selection)) {
			const nodes = selection.getNodes();
			if (nodes.length === 1 && $isDecoratorNode(nodes[0]) && !nodes[0].isInline()) selection = nodes[0].selectNext();
		}
		if (!$isRangeSelection(selection)) return false;
		$escapeFormatsForTrigger(selection, "enter", "both", escapeFormatTriggers.peek());
		if (event !== null) {
			if ((IS_IOS || IS_SAFARI || IS_APPLE_WEBKIT) && CAN_USE_BEFORE_INPUT) return false;
			event.preventDefault();
			if (event.shiftKey) return editor.dispatchCommand(INSERT_LINE_BREAK_COMMAND, false);
		}
		return editor.dispatchCommand(INSERT_PARAGRAPH_COMMAND);
	}, 0), editor.registerCommand(KEY_ESCAPE_COMMAND, () => {
		if (!$isRangeSelection($getSelection())) return false;
		editor.blur();
		return true;
	}, 0), editor.registerCommand(DROP_COMMAND, (event) => {
		const [, files] = eventFiles(event);
		if (files.length > 0) {
			const x = event.clientX;
			const y = event.clientY;
			const eventRange = caretFromPoint(x, y, editor.getRootElement());
			if (eventRange !== null) {
				const { offset: domOffset, node: domNode } = eventRange;
				const node = $getNearestNodeFromDOMNode(domNode);
				if (node !== null) {
					const selection = $createRangeSelection();
					if ($isTextNode(node)) {
						selection.anchor.set(node.getKey(), domOffset, "text");
						selection.focus.set(node.getKey(), domOffset, "text");
					} else {
						const parentKey = node.getParentOrThrow().getKey();
						const offset = node.getIndexWithinParent() + 1;
						selection.anchor.set(parentKey, offset, "element");
						selection.focus.set(parentKey, offset, "element");
					}
					$setSelection($normalizeSelection(selection));
				}
				editor.dispatchCommand(DRAG_DROP_PASTE, files);
			}
			event.preventDefault();
			return true;
		}
		return $handleRichTextDrop(event, editor);
	}, 0), editor.registerCommand(DRAGSTART_COMMAND, (event) => {
		const [isFileTransfer] = eventFiles(event);
		const selection = $getSelection();
		if (isFileTransfer && !$isRangeSelection(selection)) return false;
		if ($isRangeSelection(selection) && !selection.isCollapsed() && event.dataTransfer !== null) {
			setLexicalClipboardDataTransfer(event.dataTransfer, $getClipboardDataFromSelection(selection));
			$writeDragSourceToDataTransfer(event.dataTransfer, editor);
		}
		return true;
	}, 0), editor.registerCommand(DRAGOVER_COMMAND, (event) => {
		const [isFileTransfer] = eventFiles(event);
		const selection = $getSelection();
		if (isFileTransfer && !$isRangeSelection(selection)) return false;
		const x = event.clientX;
		const y = event.clientY;
		const eventRange = caretFromPoint(x, y, editor.getRootElement());
		if (eventRange !== null) {
			if ($isDecoratorNode($getNearestNodeFromDOMNode(eventRange.node))) event.preventDefault();
		}
		return true;
	}, 0), editor.registerCommand(SELECT_ALL_COMMAND, () => {
		const selection = $getSelection();
		$selectAll($isRangeSelection(selection) && $getSlotFrame(selection.anchor.getNode()) !== null ? selection : null);
		return true;
	}, 0), editor.registerCommand(COPY_COMMAND, (event) => {
		copyToClipboard(editor, objectKlassEquals(event, ClipboardEvent) ? event : null);
		return true;
	}, 0), editor.registerCommand(CUT_COMMAND, (event) => {
		onCutForRichText(event, editor);
		return true;
	}, 0), editor.registerCommand(PASTE_COMMAND, (event) => {
		const [, files, hasTextContent] = eventFiles(event);
		if (files.length > 0 && !hasTextContent) {
			editor.dispatchCommand(DRAG_DROP_PASTE, files);
			return true;
		}
		if (isDOMNode(event.target) && $isSelectionCapturedInDecoratorInput(event.target)) return false;
		if ($getSelection() !== null) {
			onPasteForRichText(event, editor);
			return true;
		}
		return false;
	}, 0), editor.registerCommand(KEY_SPACE_COMMAND, () => {
		const selection = $getSelection();
		if ($isRangeSelection(selection)) $escapeFormatsForTrigger(selection, "space", "both", escapeFormatTriggers.peek());
		return false;
	}, 0), editor.registerCommand(KEY_TAB_COMMAND, () => {
		const selection = $getSelection();
		if ($isRangeSelection(selection)) $escapeFormatsForTrigger(selection, "tab", "both", escapeFormatTriggers.peek());
		return false;
	}, 0), editor.registerCommand(MOVE_TO_END, (event) => {
		const selection = $getSelection();
		if ($isNodeSelection(selection)) return $promoteNodeSelectionToBlockEdge(selection, false, event);
		if (!$isRangeSelection(selection)) return false;
		const { anchor } = selection;
		if (anchor.type !== "element" || anchor.offset !== 0) return false;
		const element = anchor.getNode();
		if (!$isElementNode(element)) return false;
		const firstChild = element.getFirstChild();
		if (!$isDecoratorNode(firstChild) || !firstChild.isInline()) return false;
		const elementKey = element.getKey();
		const ending = element.selectEnd();
		if (event.shiftKey) ending.anchor.set(elementKey, 0, "element");
		event.preventDefault();
		event.stopPropagation();
		return true;
	}, 0), editor.registerCommand(MOVE_TO_START, (event) => {
		const selection = $getSelection();
		if ($isNodeSelection(selection)) return $promoteNodeSelectionToBlockEdge(selection, true, event);
		if (!$isRangeSelection(selection)) return false;
		const { anchor, focus } = selection;
		const focusBlock = $findMatchingParent(focus.getNode(), (node) => $isElementNode(node) && !node.isInline());
		if (focusBlock === null) return false;
		const firstChild = focusBlock.getFirstChild();
		if (!$isDecoratorNode(firstChild) || !firstChild.isInline()) return false;
		if ($findMatchingParent(anchor.getNode(), (node) => $isElementNode(node) && !node.isInline()) !== focusBlock) return false;
		const blockKey = focusBlock.getKey();
		if (focus.type === "element" && focus.key === blockKey && focus.offset === 0) return false;
		selection.focus.set(blockKey, 0, "element");
		if (!event.shiftKey) selection.anchor.set(blockKey, 0, "element");
		event.preventDefault();
		event.stopPropagation();
		return true;
	}, 0));
}
//#endregion
export { DRAG_DROP_PASTE as a, RichTextExtension as c, ShadowRootQuoteRule as d, quoteShadowRootState as f, $isQuoteNode as i, RichTextImportExtension as l, registerDragonSupport as m, $createQuoteNode as n, HeadingNode as o, registerRichText as p, $isHeadingNode as r, QuoteNode as s, $createHeadingNode as t, RichTextImportRules as u };
