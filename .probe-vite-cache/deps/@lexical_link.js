import { $applyNodeReplacement, $caretFromPoint, $copyNode, $createTextNode, $findMatchingParent, $getChildCaret, $getDocument, $getNearestNodeFromDOMNode, $getSelection, $insertNodeToNearestRootAtCaret, $isElementNode, $isLineBreakNode, $isNodeSelection, $isRangeSelection, $isSiblingCaret, $isTextNode, $normalizeCaret, $normalizeSelection__EXPERIMENTAL as $normalizeSelection, $rewindSiblingCaret, $setPointFromCaret, $setSelection, ElementNode, PASTE_COMMAND, TextNode, addClassNamesToElement, configExtension, createCommand, defineExtension, getNearestEditorFromDOMNode, isDOMNode, isHTMLAnchorElement, mergeRegister, registerEventListeners, safeCast, shallowMergeConfig } from "./lexical.js";
import { d as namedSignals, l as j, v as objectKlassEquals } from "./LexicalExtension.dev-CUZLn9vj.js";
import { c as DOMImportExtension, d as sel, l as defineImportRule, s as CoreImportExtension, t as $distributeInlineWrapper } from "./LexicalHtml.dev-5JfP1meg.js";
//#region node_modules/.pnpm/@lexical+link@0.49.0_typescript@6.0.3/node_modules/@lexical/link/dist/LexicalLink.dev.mjs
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
function formatDevErrorMessage(message) {
	throw new Error(message);
}
var SUPPORTED_URL_PROTOCOLS = /* @__PURE__ */ new Set([
	"http:",
	"https:",
	"mailto:",
	"sms:",
	"tel:"
]);
/** @noInheritDoc */
var LinkNode = class extends ElementNode {
	/** @internal */
	__url;
	/** @internal */
	__target;
	/** @internal */
	__rel;
	/** @internal */
	__title;
	$config() {
		return this.config("link", {
			extends: ElementNode,
			importDOM: { a: () => ({
				conversion: $convertAnchorElement,
				priority: 1
			}) }
		});
	}
	constructor(url = "", attributes = {}, key) {
		super(key);
		const { target = null, rel = null, title = null } = attributes;
		this.__url = url;
		this.__target = target;
		this.__rel = rel;
		this.__title = title;
	}
	afterCloneFrom(prevNode) {
		super.afterCloneFrom(prevNode);
		this.__url = prevNode.__url;
		this.__rel = prevNode.__rel;
		this.__target = prevNode.__target;
		this.__title = prevNode.__title;
	}
	createDOM(config) {
		const element = $getDocument().createElement("a");
		this.updateLinkDOM(null, element, config);
		addClassNamesToElement(element, config.theme.link);
		return element;
	}
	updateLinkDOM(prevNode, anchor, config) {
		if (isHTMLAnchorElement(anchor)) {
			if (!prevNode || prevNode.__url !== this.__url) anchor.href = this.sanitizeUrl(this.__url);
			for (const attr of [
				"target",
				"rel",
				"title"
			]) {
				const key = `__${attr}`;
				const value = this[key];
				if (!prevNode || prevNode[key] !== value) if (value) anchor[attr] = value;
				else anchor.removeAttribute(attr);
			}
		}
	}
	updateDOM(prevNode, anchor, config) {
		this.updateLinkDOM(prevNode, anchor, config);
		return false;
	}
	updateFromJSON(serializedNode) {
		return super.updateFromJSON(serializedNode).setURL(serializedNode.url).setRel(serializedNode.rel || null).setTarget(serializedNode.target || null).setTitle(serializedNode.title || null);
	}
	sanitizeUrl(url) {
		const rawUrl = url;
		url = formatUrl(url);
		try {
			const parsedUrl = new URL(formatUrl(url));
			if (!SUPPORTED_URL_PROTOCOLS.has(parsedUrl.protocol)) return "about:blank";
		} catch (_unused) {
			const schemeMatch = rawUrl.replace(/[\u0000-\u001F\u007F\s]/g, "").match(/^([a-z][a-z0-9+.-]*):/i);
			if (schemeMatch != null && !SUPPORTED_URL_PROTOCOLS.has(`${schemeMatch[1].toLowerCase()}:`)) return "about:blank";
		}
		return url;
	}
	exportJSON() {
		return {
			...super.exportJSON(),
			rel: this.getRel(),
			target: this.getTarget(),
			title: this.getTitle(),
			url: this.getURL()
		};
	}
	getURL() {
		return this.getLatest().__url;
	}
	setURL(url) {
		const writable = this.getWritable();
		writable.__url = url;
		return writable;
	}
	getTarget() {
		return this.getLatest().__target;
	}
	setTarget(target) {
		const writable = this.getWritable();
		writable.__target = target;
		return writable;
	}
	getRel() {
		return this.getLatest().__rel;
	}
	setRel(rel) {
		const writable = this.getWritable();
		writable.__rel = rel;
		return writable;
	}
	getTitle() {
		return this.getLatest().__title;
	}
	setTitle(title) {
		const writable = this.getWritable();
		writable.__title = title;
		return writable;
	}
	insertNewAfter(_, restoreSelection = true) {
		const linkNode = $copyNode(this);
		this.insertAfter(linkNode, restoreSelection);
		return linkNode;
	}
	canInsertTextBefore() {
		return false;
	}
	canInsertTextAfter() {
		return false;
	}
	canBeEmpty() {
		return false;
	}
	isInline() {
		return true;
	}
	extractWithChild(child, selection, destination) {
		if (!$isRangeSelection(selection)) return false;
		const anchorNode = selection.anchor.getNode();
		const focusNode = selection.focus.getNode();
		return (this.is(anchorNode) || this.isParentOf(anchorNode)) && (this.is(focusNode) || this.isParentOf(focusNode)) && selection.getTextContent().length > 0;
	}
	isEmailURI() {
		return this.__url.startsWith("mailto:");
	}
	isWebSiteURI() {
		return this.__url.startsWith("https://") || this.__url.startsWith("http://");
	}
	shouldMergeAdjacentLink(otherLink) {
		return this.getType() === otherLink.getType() && this.__url === otherLink.__url && this.__target === otherLink.__target && this.__rel === otherLink.__rel && this.__title === otherLink.__title;
	}
};
function $saveCaretPair(point) {
	const next = $caretFromPoint(point, "next");
	return [next, next.getFlipped()];
}
function $restoreCaretPair(point, pair) {
	for (const caret of pair) if (caret.origin.isAttached()) {
		$setPointFromCaret(point, $normalizeCaret(caret));
		return;
	}
}
/**
* Extracts block-level children from a LinkNode, splitting
* ancestor nodes as needed to maintain a valid document structure.
* @param link - The LinkNode to normalize
*/
function $linkNodeTransform(link) {
	const selection = $getSelection();
	let anchorPair = null;
	let focusPair = null;
	if ($isRangeSelection(selection)) {
		anchorPair = $saveCaretPair(selection.anchor);
		focusPair = $saveCaretPair(selection.focus);
	}
	function $restoreSelection() {
		if ($isRangeSelection(selection)) {
			$restoreCaretPair(selection.anchor, anchorPair);
			$restoreCaretPair(selection.focus, focusPair);
			$normalizeSelection(selection);
		}
	}
	let transformed = false;
	for (const caret of $getChildCaret(link, "next")) {
		const node = caret.origin;
		if ($isElementNode(node) && !node.isInline()) {
			const blockChildren = node.getChildren();
			if (blockChildren.length > 0) {
				const innerLink = $copyNode(link);
				innerLink.append(...blockChildren);
				node.append(innerLink);
				transformed = true;
			}
			$insertNodeToNearestRootAtCaret(node, $rewindSiblingCaret(caret), { $shouldSplit: () => false });
		}
	}
	function $fixMergeBoundaryCaret(pair, absorbingLink, mergingLink) {
		const [next, prev] = pair;
		const $isAffected = (caret) => $isSiblingCaret(caret) && caret.origin.is(absorbingLink);
		if (!$isAffected(next) && !$isAffected(prev)) return pair;
		const fixed = $normalizeCaret($getChildCaret(mergingLink, "next"));
		return [fixed, fixed.getFlipped()];
	}
	if (link.isAttached()) {
		const prevSibling = link.getPreviousSibling();
		if ($isLinkNode(prevSibling) && prevSibling.shouldMergeAdjacentLink(link)) {
			if (anchorPair) anchorPair = $fixMergeBoundaryCaret(anchorPair, prevSibling, link);
			if (focusPair) focusPair = $fixMergeBoundaryCaret(focusPair, prevSibling, link);
			prevSibling.append(...link.getChildren());
			link.remove();
			$restoreSelection();
			return;
		}
		const nextSibling = link.getNextSibling();
		if ($isLinkNode(nextSibling) && link.shouldMergeAdjacentLink(nextSibling)) {
			if (anchorPair) anchorPair = $fixMergeBoundaryCaret(anchorPair, link, nextSibling);
			if (focusPair) focusPair = $fixMergeBoundaryCaret(focusPair, link, nextSibling);
			link.append(...nextSibling.getChildren());
			nextSibling.remove();
			transformed = true;
		}
	}
	if (!transformed) return;
	if (!link.canBeEmpty() && link.isEmpty()) {
		const parent = link.getParent();
		link.remove();
		if (parent && parent.isEmpty()) parent.remove();
	}
	$restoreSelection();
}
function $convertAnchorElement(domNode) {
	let node = null;
	if (isHTMLAnchorElement(domNode)) {
		const content = domNode.textContent;
		if (content !== null && content !== "" || domNode.children.length > 0) node = $createLinkNode(domNode.getAttribute("href") || "", {
			rel: domNode.getAttribute("rel"),
			target: domNode.getAttribute("target"),
			title: domNode.getAttribute("title")
		});
	}
	return { node };
}
/**
* Takes a URL and creates a LinkNode.
* @param url - The URL the LinkNode should direct to.
* @param attributes - Optional HTML a tag attributes \\{ target, rel, title \\}
* @returns The LinkNode.
*/
function $createLinkNode(url = "", attributes) {
	return $applyNodeReplacement(new LinkNode(url, attributes));
}
/**
* Determines if node is a LinkNode.
* @param node - The node to be checked.
* @returns true if node is a LinkNode, false otherwise.
*/
function $isLinkNode(node) {
	return node instanceof LinkNode;
}
var AutoLinkNode = class extends LinkNode {
	/** @internal */
	/** Indicates whether the autolink was ever unlinked. **/
	__isUnlinked;
	constructor(url = "", attributes = {}, key) {
		super(url, attributes, key);
		this.__isUnlinked = attributes.isUnlinked !== void 0 && attributes.isUnlinked !== null ? attributes.isUnlinked : false;
	}
	afterCloneFrom(prevNode) {
		super.afterCloneFrom(prevNode);
		this.__isUnlinked = prevNode.__isUnlinked;
	}
	$config() {
		return this.config("autolink", { extends: LinkNode });
	}
	shouldMergeAdjacentLink(_otherLink) {
		return false;
	}
	getIsUnlinked() {
		return this.__isUnlinked;
	}
	setIsUnlinked(value) {
		const self = this.getWritable();
		self.__isUnlinked = value;
		return self;
	}
	createDOM(config) {
		if (this.__isUnlinked) return $getDocument().createElement("span");
		else return super.createDOM(config);
	}
	updateDOM(prevNode, anchor, config) {
		return super.updateDOM(prevNode, anchor, config) || prevNode.__isUnlinked !== this.__isUnlinked;
	}
	updateFromJSON(serializedNode) {
		return super.updateFromJSON(serializedNode).setIsUnlinked(serializedNode.isUnlinked || false);
	}
	exportJSON() {
		return {
			...super.exportJSON(),
			isUnlinked: this.__isUnlinked
		};
	}
	insertNewAfter(_, restoreSelection = true) {
		const linkNode = $createAutoLinkNode(this.__url, {
			isUnlinked: this.__isUnlinked,
			rel: this.__rel,
			target: this.__target,
			title: this.__title
		});
		this.insertAfter(linkNode, restoreSelection);
		return linkNode;
	}
};
/**
* Takes a URL and creates an AutoLinkNode. AutoLinkNodes are generally automatically generated
* during typing, which is especially useful when a button to generate a LinkNode is not practical.
* @param url - The URL the LinkNode should direct to.
* @param attributes - Optional HTML a tag attributes. \\{ target, rel, title \\}
* @returns The LinkNode.
*/
function $createAutoLinkNode(url = "", attributes) {
	return $applyNodeReplacement(new AutoLinkNode(url, attributes));
}
/**
* Determines if node is an AutoLinkNode.
* @param node - The node to be checked.
* @returns true if node is an AutoLinkNode, false otherwise.
*/
function $isAutoLinkNode(node) {
	return node instanceof AutoLinkNode;
}
var TOGGLE_LINK_COMMAND = /* @__PURE__ */ createCommand("TOGGLE_LINK_COMMAND");
function $getPointNode(point, offset) {
	if (point.type === "element") {
		const node = point.getNode();
		if (!$isElementNode(node)) formatDevErrorMessage(`$getPointNode: element point is not an ElementNode`);
		return node.getChildren()[point.offset + offset] || null;
	}
	return null;
}
/**
* Preserve the logical start/end of a RangeSelection in situations where
* the point is an element that may be reparented in the callback.
*
* @param $fn The function to run
* @returns The result of the callback
*/
function $withSelectedNodes($fn) {
	const initialSelection = $getSelection();
	if (!$isRangeSelection(initialSelection)) return $fn();
	const normalized = $normalizeSelection(initialSelection);
	const isBackwards = normalized.isBackward();
	const anchorNode = $getPointNode(normalized.anchor, isBackwards ? -1 : 0);
	const focusNode = $getPointNode(normalized.focus, isBackwards ? 0 : -1);
	const rval = $fn();
	if (anchorNode || focusNode) {
		const updatedSelection = $getSelection();
		if ($isRangeSelection(updatedSelection)) {
			const finalSelection = updatedSelection.clone();
			if (anchorNode) {
				const anchorParent = anchorNode.getParent();
				if (anchorParent) finalSelection.anchor.set(anchorParent.getKey(), anchorNode.getIndexWithinParent() + (isBackwards ? 1 : 0), "element");
			}
			if (focusNode) {
				const focusParent = focusNode.getParent();
				if (focusParent) finalSelection.focus.set(focusParent.getKey(), focusNode.getIndexWithinParent() + (isBackwards ? 0 : 1), "element");
			}
			$setSelection($normalizeSelection(finalSelection));
		}
	}
	return rval;
}
/**
* Splits a LinkNode by removing selected children from it.
* Handles three cases: selection at start, end, or middle of the link.
* @param parentLink - The LinkNode to split
* @param extractedNodes - The nodes that were extracted from the selection
*/
function $splitLinkAtSelection(parentLink, extractedNodes) {
	const extractedKeys = new Set(extractedNodes.filter((n) => parentLink.isParentOf(n)).map((n) => n.getKey()));
	const allChildren = parentLink.getChildren();
	const isExtractedChild = (child) => extractedKeys.has(child.getKey()) || $isElementNode(child) && extractedNodes.some((n) => parentLink.isParentOf(n) && child.isParentOf(n));
	const extractedChildren = allChildren.filter(isExtractedChild);
	if (extractedChildren.length === allChildren.length) {
		allChildren.forEach((child) => parentLink.insertBefore(child));
		parentLink.remove();
		return;
	}
	const firstExtractedIndex = allChildren.findIndex(isExtractedChild);
	const lastExtractedIndex = allChildren.findLastIndex(isExtractedChild);
	const isAtStart = firstExtractedIndex === 0;
	const isAtEnd = lastExtractedIndex === allChildren.length - 1;
	if (isAtStart) extractedChildren.forEach((child) => parentLink.insertBefore(child));
	else if (isAtEnd) for (let i = extractedChildren.length - 1; i >= 0; i--) parentLink.insertAfter(extractedChildren[i]);
	else {
		for (let i = extractedChildren.length - 1; i >= 0; i--) parentLink.insertAfter(extractedChildren[i]);
		const trailingChildren = allChildren.slice(lastExtractedIndex + 1);
		if (trailingChildren.length > 0) {
			const newLink = $copyNode(parentLink);
			extractedChildren[extractedChildren.length - 1].insertAfter(newLink);
			trailingChildren.forEach((child) => newLink.append(child));
		}
	}
}
/**
* Generates or updates a LinkNode. It can also delete a LinkNode if the URL is null,
* but saves any children and brings them up to the parent node.
* @param urlOrAttributes - The URL the link directs to, or an attributes object with an url property
* @param attributes - Optional HTML a tag attributes. \\{ target, rel, title \\}
*/
function $toggleLink(urlOrAttributes, attributes = {}) {
	let url;
	if (urlOrAttributes && typeof urlOrAttributes === "object") {
		const { url: urlProp, ...rest } = urlOrAttributes;
		url = urlProp;
		attributes = {
			...rest,
			...attributes
		};
	} else url = urlOrAttributes;
	const { target, title } = attributes;
	const rel = attributes.rel === void 0 ? "noreferrer" : attributes.rel;
	const selection = $getSelection();
	if (selection === null || !$isRangeSelection(selection) && !$isNodeSelection(selection)) return;
	if ($isNodeSelection(selection)) {
		const nodes = selection.getNodes();
		if (nodes.length === 0) return;
		nodes.forEach((node) => {
			if (url === null) {
				const linkParent = $findMatchingParent(node, (parent) => !$isAutoLinkNode(parent) && $isLinkNode(parent));
				if (linkParent) {
					linkParent.insertBefore(node);
					if (linkParent.getChildren().length === 0) linkParent.remove();
				}
			} else {
				const existingLink = $findMatchingParent(node, (parent) => !$isAutoLinkNode(parent) && $isLinkNode(parent));
				if (existingLink) {
					existingLink.setURL(url);
					if (target !== void 0) existingLink.setTarget(target);
					if (rel !== void 0) existingLink.setRel(rel);
				} else {
					const linkNode = $createLinkNode(url, {
						rel,
						target
					});
					node.insertBefore(linkNode);
					linkNode.append(node);
				}
			}
		});
		return;
	}
	if (selection.isCollapsed() && url === null) for (const node of selection.getNodes()) {
		const parentLink = $findMatchingParent(node, (parent) => !$isAutoLinkNode(parent) && $isLinkNode(parent));
		if (parentLink !== null) {
			parentLink.getParentOrThrow().splice(parentLink.getIndexWithinParent(), 0, parentLink.getChildren());
			parentLink.remove();
		}
		return;
	}
	const nodes = selection.extract();
	if (url === null) {
		const processedLinks = /* @__PURE__ */ new Set();
		nodes.forEach((node) => {
			const parentLink = $findMatchingParent(node, (parent) => !$isAutoLinkNode(parent) && $isLinkNode(parent));
			if (parentLink !== null) {
				const linkKey = parentLink.getKey();
				if (processedLinks.has(linkKey)) return;
				$splitLinkAtSelection(parentLink, nodes);
				processedLinks.add(linkKey);
			}
		});
		return;
	}
	const updatedNodes = /* @__PURE__ */ new Set();
	const updateLinkNode = (linkNode) => {
		if (updatedNodes.has(linkNode.getKey())) return;
		updatedNodes.add(linkNode.getKey());
		linkNode.setURL(url);
		if (target !== void 0) linkNode.setTarget(target);
		if (rel !== void 0) linkNode.setRel(rel);
		if (title !== void 0) linkNode.setTitle(title);
	};
	if (nodes.length === 1) {
		const firstNode = nodes[0];
		const linkNode = $findMatchingParent(firstNode, $isLinkNode);
		if (linkNode !== null) return updateLinkNode(linkNode);
	}
	$withSelectedNodes(() => {
		let linkNode = null;
		for (const node of nodes) {
			if (!node.isAttached()) continue;
			const parentLinkNode = $findMatchingParent(node, $isLinkNode);
			if (parentLinkNode) {
				updateLinkNode(parentLinkNode);
				continue;
			}
			if ($isElementNode(node)) {
				if (!node.isInline()) continue;
				if ($isLinkNode(node)) {
					if (!$isAutoLinkNode(node) && (linkNode === null || !linkNode.getParentOrThrow().isParentOf(node))) {
						updateLinkNode(node);
						linkNode = node;
						continue;
					}
					for (const child of node.getChildren()) node.insertBefore(child);
					node.remove();
					continue;
				}
			}
			const prevLinkNode = node.getPreviousSibling();
			if ($isLinkNode(prevLinkNode) && prevLinkNode.is(linkNode)) {
				prevLinkNode.append(node);
				continue;
			}
			linkNode = $createLinkNode(url, {
				rel,
				target,
				title
			});
			node.insertAfter(linkNode);
			linkNode.append(node);
		}
	});
}
var PHONE_NUMBER_REGEX = /^\+?[0-9\s()-]{5,}$/;
/**
* Formats a URL string by adding appropriate protocol if missing
*
* @param url - URL to format
* @returns Formatted URL with appropriate protocol
*/
function formatUrl(url) {
	if (url.match(/^[a-z][a-z0-9+.-]*:/i)) return url;
	else if (url.match(/^[/#.]/)) return url;
	else if (url.includes("@")) return `mailto:${url}`;
	else if (PHONE_NUMBER_REGEX.test(url)) return `tel:${url}`;
	return `https://${url}`;
}
/**
* Import rules for {@link LinkNode}.
*
* Registered by {@link LinkExtension} itself (together with
* `CoreImportExtension`), so any editor that uses the link extension can
* import `<a>` through the `DOMImportExtension` pipeline without further
* configuration.
*
* @experimental
*/
var LinkImportRules = [/* @__PURE__ */ defineImportRule({
	$import: (ctx, el) => {
		if (!el.textContent && el.children.length === 0) return [];
		const href = el.getAttribute("href") || "";
		const attrs = {
			rel: el.getAttribute("rel"),
			target: el.getAttribute("target"),
			title: el.getAttribute("title")
		};
		return $distributeInlineWrapper(ctx.$importChildren(el), () => $createLinkNode(href, attrs));
	},
	match: sel.tag("a"),
	name: "@lexical/link/a"
})];
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
var defaultProps = {
	attributes: void 0,
	validateUrl: void 0
};
/** @internal */
function registerLink(editor, stores) {
	return mergeRegister(editor.registerNodeTransform(LinkNode, $linkNodeTransform), editor.registerCommand(TOGGLE_LINK_COMMAND, (payload) => {
		const validateUrl = stores.validateUrl.peek();
		const attributes = stores.attributes.peek();
		if (payload === null) {
			$toggleLink(null);
			return true;
		} else if (typeof payload === "string") {
			if (validateUrl === void 0 || validateUrl(payload)) {
				$toggleLink(payload, attributes);
				return true;
			}
			return false;
		} else {
			const { url, target, rel, title } = payload;
			$toggleLink(url, {
				...attributes,
				rel,
				target,
				title
			});
			return true;
		}
	}, 0), j(() => {
		const validateUrl = stores.validateUrl.value;
		if (!validateUrl) return;
		const attributes = stores.attributes.value;
		return editor.registerCommand(PASTE_COMMAND, (event) => {
			const selection = $getSelection();
			if (!$isRangeSelection(selection) || selection.isCollapsed() || !objectKlassEquals(event, ClipboardEvent)) return false;
			if (event.clipboardData === null) return false;
			const clipboardText = event.clipboardData.getData("text");
			if (!validateUrl(clipboardText)) return false;
			if (!selection.getNodes().some((node) => $isElementNode(node) || $isTextNode(node) && !node.isSimpleText())) {
				editor.dispatchCommand(TOGGLE_LINK_COMMAND, {
					...attributes,
					url: clipboardText
				});
				event.preventDefault();
				return true;
			}
			return false;
		}, 1);
	}));
}
/**
* Provides {@link LinkNode}, an implementation of
* {@link TOGGLE_LINK_COMMAND}, and a {@link PASTE_COMMAND}
* listener to wrap selected nodes in a link when a
* URL is pasted and `validateUrl` is defined.
*/
var LinkExtension = /* @__PURE__ */ defineExtension({
	build(editor, config, state) {
		return namedSignals(config);
	},
	config: defaultProps,
	dependencies: [CoreImportExtension, /* @__PURE__ */ configExtension(DOMImportExtension, { rules: LinkImportRules })],
	mergeConfig(config, overrides) {
		const merged = shallowMergeConfig(config, overrides);
		if (config.attributes) merged.attributes = shallowMergeConfig(config.attributes, merged.attributes);
		return merged;
	},
	name: "@lexical/link/Link",
	nodes: () => [LinkNode],
	register(editor, config, state) {
		return registerLink(editor, state.getOutput());
	}
});
/**
* Bundles {@link LinkImportRules} together with the runtime
* {@link LinkExtension}.
*
* @experimental
* @deprecated {@link LinkExtension} now registers
* {@link LinkImportRules} (and `CoreImportExtension`) itself — depend on
* it directly instead.
*/
var LinkImportExtension = /* @__PURE__ */ defineExtension({
	dependencies: [LinkExtension],
	name: "@lexical/link/Import"
});
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
function findMatchingDOM(startNode, predicate) {
	let node = startNode;
	while (node != null) {
		if (predicate(node)) return node;
		node = node.parentNode;
	}
	return null;
}
function registerClickableLink(editor, stores, eventOptions = {}) {
	const onClick = (event) => {
		const target = event.target;
		if (!isDOMNode(target)) return;
		const nearestEditor = getNearestEditorFromDOMNode(target);
		if (nearestEditor === null) return;
		let url = null;
		let urlTarget = null;
		let isUnlinkedAutolink = false;
		nearestEditor.update(() => {
			const clickedNode = $getNearestNodeFromDOMNode(target);
			if (clickedNode !== null) {
				const maybeLinkNode = $findMatchingParent(clickedNode, $isElementNode);
				if (!stores.disabled.peek()) if ($isLinkNode(maybeLinkNode)) {
					isUnlinkedAutolink = $isAutoLinkNode(maybeLinkNode) && maybeLinkNode.getIsUnlinked();
					url = maybeLinkNode.sanitizeUrl(maybeLinkNode.getURL());
					urlTarget = maybeLinkNode.getTarget();
				} else {
					const a = findMatchingDOM(target, isHTMLAnchorElement);
					if (a !== null) {
						url = a.href;
						urlTarget = a.target;
					}
				}
			}
		});
		if (url === null || url === "" || isUnlinkedAutolink) return;
		const selection = editor.read("latest", $getSelection);
		if ($isRangeSelection(selection) && !selection.isCollapsed()) {
			event.preventDefault();
			return;
		}
		const isMiddle = event.type === "auxclick" && event.button === 1;
		window.open(url, stores.newTab.peek() || isMiddle || event.metaKey || event.ctrlKey || urlTarget === "_blank" ? "_blank" : "_self");
		event.preventDefault();
	};
	const onMouseUp = (event) => {
		if (event.button === 1) onClick(event);
	};
	return editor.registerRootListener((rootElement) => {
		if (rootElement) return registerEventListeners(rootElement, {
			click: onClick,
			mouseup: onMouseUp
		}, eventOptions);
	});
}
/**
* Normally in a Lexical editor the `CLICK_COMMAND` on a LinkNode will cause the
* selection to change instead of opening a link. This extension can be used to
* restore the default behavior, e.g. when the editor is not editable.
*/
var ClickableLinkExtension = /* @__PURE__ */ defineExtension({
	build(editor, config, state) {
		return namedSignals(config);
	},
	config: /* @__PURE__ */ safeCast({
		disabled: false,
		newTab: false
	}),
	dependencies: [LinkExtension],
	name: "@lexical/link/ClickableLink",
	register(editor, config, state) {
		return registerClickableLink(editor, state.getOutput());
	}
});
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* A callback invoked when the auto-link plugin creates, updates, or removes an
* automatic link. It receives the new `url` and the `prevUrl`; either may be
* `null` when a link is added or removed.
*/
/**
* A function that inspects a piece of `text` and returns a
* {@link LinkMatcherResult} for the first URL it recognizes, or `null` if none
* is found. Used by the auto-link plugin to detect links as the user types.
*/
/**
* Builds a {@link LinkMatcher} from a regular expression. The matched text is
* used as the link URL, optionally rewritten by `urlTransformer` (for example
* to prepend a protocol). Pass the result to the auto-link plugin's `matchers`.
*
* @returns A matcher that reports the first match of `regExp` in the text.
*/
function createLinkMatcherWithRegExp(regExp, urlTransformer = (text) => text) {
	return (text) => {
		const match = regExp.exec(text);
		if (match === null) return null;
		return {
			index: match.index,
			length: match[0].length,
			text: match[0],
			url: urlTransformer(match[0])
		};
	};
}
var URL_REGEX = /((https?:\/\/(www\.)?)|(www\.))[-\p{L}\p{N}@:%._+~#=]{1,256}\.[\p{L}\p{N}]{1,6}(?:[-\p{L}\p{N}()@:%_+.~#?&//=]*[\p{L}\p{N}()@_~#?&//=])?/u;
var EMAIL_REGEX = /(([^<>()[\]\\.,;:\s@"]{1,64}(\.[^<>()[\]\\.,;:\s@"]{1,64}){0,63})|(".{1,255}"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]{1,63}\.){1,127}[a-zA-Z]{2,63}))/;
/**
* A ready-to-use {@link LinkMatcher} for URLs with full Unicode support
* (`\\p{L}`, `\\p{N}`). Handles parenthesis balancing so that Wikipedia-style
* URLs like `https://en.wikipedia.org/wiki/Fish_(disambiguation)` are matched
* correctly even when wrapped in prose parentheses.
*/
var autoLinkUrlMatcher = (text) => {
	const match = URL_REGEX.exec(text);
	if (match === null) return null;
	let matched = match[0];
	let depth = 0;
	for (const ch of matched) if (ch === "(") depth++;
	else if (ch === ")") depth--;
	while (depth < 0 && matched.endsWith(")")) {
		matched = matched.slice(0, -1);
		depth++;
	}
	return {
		index: match.index,
		length: matched.length,
		text: matched,
		url: matched.startsWith("http") ? matched : `https://${matched}`
	};
};
/**
* A ready-to-use {@link LinkMatcher} for email addresses. Bounded quantifiers
* keep matching linear-time; the limits comfortably exceed RFC 5321 maximums.
*/
var autoLinkEmailMatcher = createLinkMatcherWithRegExp(EMAIL_REGEX, (text) => `mailto:${text}`);
function findFirstMatch(text, matchers) {
	for (let i = 0; i < matchers.length; i++) {
		const match = matchers[i](text);
		if (match) return match;
	}
	return null;
}
var PUNCTUATION_OR_SPACE = /[.,;\s]/;
function isSeparator(char, separatorRegex) {
	return separatorRegex.test(char);
}
function endsWithSeparator(textContent, separatorRegex) {
	return isSeparator(textContent[textContent.length - 1], separatorRegex);
}
function startsWithSeparator(textContent, separatorRegex) {
	return isSeparator(textContent[0], separatorRegex);
}
/**
* Check if the text content starts with a fullstop followed by a top-level domain.
* Meaning if the text content can be a beginning of a top level domain.
* @param textContent
* @param isEmail
* @returns boolean
*/
function startsWithTLD(textContent, isEmail) {
	if (isEmail) return /^\.[a-zA-Z]{2,}/.test(textContent);
	else return /^\.[a-zA-Z0-9]{1,}/.test(textContent);
}
function isPreviousNodeValid(node, separatorRegex) {
	let previousNode = node.getPreviousSibling();
	if ($isElementNode(previousNode)) previousNode = previousNode.getLastDescendant();
	return previousNode === null || $isLineBreakNode(previousNode) || $isTextNode(previousNode) && endsWithSeparator(previousNode.getTextContent(), separatorRegex);
}
function isNextNodeValid(node, separatorRegex) {
	let nextNode = node.getNextSibling();
	if ($isElementNode(nextNode)) nextNode = nextNode.getFirstDescendant();
	return nextNode === null || $isLineBreakNode(nextNode) || $isTextNode(nextNode) && startsWithSeparator(nextNode.getTextContent(), separatorRegex);
}
function isContentAroundIsValid(matchStart, matchEnd, separatorRegex, text, nodes) {
	if (!(matchStart > 0 ? isSeparator(text[matchStart - 1], separatorRegex) : isPreviousNodeValid(nodes[0], separatorRegex))) return false;
	return matchEnd < text.length ? isSeparator(text[matchEnd], separatorRegex) : isNextNodeValid(nodes[nodes.length - 1], separatorRegex);
}
function extractMatchingNodes(nodes, startIndex, endIndex) {
	const unmodifiedBeforeNodes = [];
	const matchingNodes = [];
	const unmodifiedAfterNodes = [];
	let matchingOffset = 0;
	let currentOffset = 0;
	const currentNodes = [...nodes];
	while (currentNodes.length > 0) {
		const currentNode = currentNodes[0];
		const currentNodeLength = currentNode.getTextContent().length;
		const currentNodeStart = currentOffset;
		if (currentOffset + currentNodeLength <= startIndex) {
			unmodifiedBeforeNodes.push(currentNode);
			matchingOffset += currentNodeLength;
		} else if (currentNodeStart >= endIndex) unmodifiedAfterNodes.push(currentNode);
		else matchingNodes.push(currentNode);
		currentOffset += currentNodeLength;
		currentNodes.shift();
	}
	return [
		matchingOffset,
		unmodifiedBeforeNodes,
		matchingNodes,
		unmodifiedAfterNodes
	];
}
function $createAutoLinkNode_(nodes, startIndex, endIndex, match) {
	const linkNode = $createAutoLinkNode(match.url, match.attributes);
	if (nodes.length === 1) {
		let remainingTextNode = nodes[0];
		let linkTextNode;
		if (startIndex === 0) [linkTextNode, remainingTextNode] = remainingTextNode.splitText(endIndex);
		else [, linkTextNode, remainingTextNode] = remainingTextNode.splitText(startIndex, endIndex);
		const textNode = $createTextNode(match.text);
		textNode.setFormat(linkTextNode.getFormat());
		textNode.setDetail(linkTextNode.getDetail());
		textNode.setStyle(linkTextNode.getStyle());
		linkNode.append(textNode);
		linkTextNode.replace(linkNode);
		return remainingTextNode;
	} else if (nodes.length > 1) {
		const firstTextNode = nodes[0];
		let offset = firstTextNode.getTextContent().length;
		let firstLinkTextNode;
		if (startIndex === 0) firstLinkTextNode = firstTextNode;
		else [, firstLinkTextNode] = firstTextNode.splitText(startIndex);
		const linkNodes = [];
		let remainingTextNode;
		for (let i = 1; i < nodes.length; i++) {
			const currentNode = nodes[i];
			const currentNodeLength = currentNode.getTextContent().length;
			const currentNodeStart = offset;
			const currentNodeEnd = offset + currentNodeLength;
			if (currentNodeStart < endIndex) if (currentNodeEnd <= endIndex) linkNodes.push(currentNode);
			else {
				const [linkTextNode, endNode] = currentNode.splitText(endIndex - currentNodeStart);
				linkNodes.push(linkTextNode);
				remainingTextNode = endNode;
			}
			offset += currentNodeLength;
		}
		const selection = $getSelection();
		const selectedTextNode = selection ? selection.getNodes().find($isTextNode) : void 0;
		const textNode = $createTextNode(firstLinkTextNode.getTextContent());
		textNode.setFormat(firstLinkTextNode.getFormat());
		textNode.setDetail(firstLinkTextNode.getDetail());
		textNode.setStyle(firstLinkTextNode.getStyle());
		linkNode.append(textNode, ...linkNodes);
		if (selectedTextNode && selectedTextNode === firstLinkTextNode) {
			if ($isRangeSelection(selection)) textNode.select(selection.anchor.offset, selection.focus.offset);
			else if ($isNodeSelection(selection)) textNode.select(0, textNode.getTextContent().length);
		}
		firstLinkTextNode.replace(linkNode);
		return remainingTextNode;
	}
}
function $handleLinkCreation(nodes, matchers, onChange, separatorRegex) {
	for (const node of nodes) {
		const parent = node.getParent();
		if ($isAutoLinkNode(parent) && !parent.getIsUnlinked()) return;
	}
	let currentNodes = [...nodes];
	const initialText = currentNodes.map((node) => node.getTextContent()).join("");
	let text = initialText;
	let match;
	let invalidMatchEnd = 0;
	while ((match = findFirstMatch(text, matchers)) && match !== null) {
		const matchStart = match.index;
		const matchEnd = matchStart + match.length;
		if (isContentAroundIsValid(invalidMatchEnd + matchStart, invalidMatchEnd + matchEnd, separatorRegex, initialText, currentNodes)) {
			const [matchingOffset, , matchingNodes, unmodifiedAfterNodes] = extractMatchingNodes(currentNodes, invalidMatchEnd + matchStart, invalidMatchEnd + matchEnd);
			let alreadyLinked = false;
			for (const node of matchingNodes) {
				const parent = node.getParent();
				if ($isAutoLinkNode(parent) && !parent.getIsUnlinked()) {
					alreadyLinked = true;
					break;
				}
			}
			if (alreadyLinked) {
				invalidMatchEnd += matchEnd;
				text = text.substring(matchEnd);
				continue;
			}
			const remainingTextNode = $createAutoLinkNode_(matchingNodes, invalidMatchEnd + matchStart - matchingOffset, invalidMatchEnd + matchEnd - matchingOffset, match);
			currentNodes = remainingTextNode ? [remainingTextNode, ...unmodifiedAfterNodes] : unmodifiedAfterNodes;
			onChange(match.url, null);
			invalidMatchEnd = 0;
		} else invalidMatchEnd += matchEnd;
		text = text.substring(matchEnd);
	}
}
function handleLinkEdit(linkNode, matchers, onChange, separatorRegex) {
	const children = linkNode.getChildren();
	const childrenLength = children.length;
	for (let i = 0; i < childrenLength; i++) {
		const child = children[i];
		if (!$isTextNode(child) || !child.isSimpleText()) {
			replaceWithChildren(linkNode);
			onChange(null, linkNode.getURL());
			return;
		}
	}
	const text = linkNode.getTextContent();
	const match = findFirstMatch(text, matchers);
	if (match === null || match.text !== text) {
		replaceWithChildren(linkNode);
		onChange(null, linkNode.getURL());
		return;
	}
	if (!isPreviousNodeValid(linkNode, separatorRegex) || !isNextNodeValid(linkNode, separatorRegex)) {
		replaceWithChildren(linkNode);
		onChange(null, linkNode.getURL());
		return;
	}
	const url = linkNode.getURL();
	if (url !== match.url) {
		linkNode.setURL(match.url);
		onChange(match.url, url);
	}
	if (match.attributes) {
		const rel = linkNode.getRel();
		if (rel !== match.attributes.rel) {
			linkNode.setRel(match.attributes.rel || null);
			onChange(match.attributes.rel || null, rel);
		}
		const target = linkNode.getTarget();
		if (target !== match.attributes.target) {
			linkNode.setTarget(match.attributes.target || null);
			onChange(match.attributes.target || null, target);
		}
	}
}
function handleBadNeighbors(textNode, matchers, onChange, separatorRegex) {
	const parent = textNode.getParent();
	const previousSibling = textNode.getPreviousSibling();
	const nextSibling = textNode.getNextSibling();
	const text = textNode.getTextContent();
	if ($isAutoLinkNode(parent) && !parent.getIsUnlinked()) return;
	if ($isAutoLinkNode(previousSibling) && !previousSibling.getIsUnlinked()) {
		if (previousSibling.is(textNode.getPreviousSibling()) && textNode.getParent() === previousSibling.getParent()) {
			if (!startsWithSeparator(text, separatorRegex)) {
				replaceWithChildren(previousSibling);
				onChange(null, previousSibling.getURL());
				return;
			}
			if (startsWithTLD(text, previousSibling.isEmailURI())) {
				const combinedText = previousSibling.getTextContent() + text;
				const match = findFirstMatch(combinedText, matchers);
				if (match !== null && match.text === combinedText) {
					previousSibling.append(textNode);
					handleLinkEdit(previousSibling, matchers, onChange, separatorRegex);
					onChange(null, previousSibling.getURL());
				}
			}
		}
	}
	if ($isAutoLinkNode(nextSibling) && !nextSibling.getIsUnlinked() && !endsWithSeparator(text, separatorRegex)) {
		if (nextSibling.is(textNode.getNextSibling()) && textNode.getParent() === nextSibling.getParent()) {
			replaceWithChildren(nextSibling);
			onChange(null, nextSibling.getURL());
		}
	}
}
function replaceWithChildren(node) {
	const children = node.getChildren();
	const childrenLength = children.length;
	for (let j = childrenLength - 1; j >= 0; j--) node.insertAfter(children[j]);
	node.remove();
	return children.map((child) => child.getLatest());
}
function getTextNodesToMatch(textNode) {
	const textNodesToMatch = [textNode];
	let nextSibling = textNode.getNextSibling();
	while (nextSibling !== null && $isTextNode(nextSibling) && nextSibling.isSimpleText()) {
		textNodesToMatch.push(nextSibling);
		if (/[\s]/.test(nextSibling.getTextContent())) break;
		nextSibling = nextSibling.getNextSibling();
	}
	return textNodesToMatch;
}
var defaultConfig = {
	changeHandlers: [],
	excludeParents: [],
	matchers: [],
	separatorRegex: PUNCTUATION_OR_SPACE
};
function registerAutoLink(editor, config = defaultConfig) {
	const { matchers, changeHandlers, excludeParents, separatorRegex = PUNCTUATION_OR_SPACE } = config;
	const onChange = (url, prevUrl) => {
		for (const handler of changeHandlers) handler(url, prevUrl);
	};
	return mergeRegister(editor.registerNodeTransform(TextNode, (textNode) => {
		const parent = textNode.getParentOrThrow();
		const previous = textNode.getPreviousSibling();
		if ($isAutoLinkNode(parent)) handleLinkEdit(parent, matchers, onChange, separatorRegex);
		else if (!$isLinkNode(parent) && !excludeParents.some((pred) => pred(parent))) {
			if (textNode.isSimpleText() && (startsWithSeparator(textNode.getTextContent(), separatorRegex) || !$isAutoLinkNode(previous))) $handleLinkCreation(getTextNodesToMatch(textNode), matchers, onChange, separatorRegex);
			handleBadNeighbors(textNode, matchers, onChange, separatorRegex);
		}
	}), editor.registerCommand(TOGGLE_LINK_COMMAND, (payload) => {
		const selection = $getSelection();
		if (payload !== null || !$isRangeSelection(selection)) return false;
		selection.extract().forEach((node) => {
			const parent = node.getParent();
			if ($isAutoLinkNode(parent)) {
				parent.setIsUnlinked(!parent.getIsUnlinked());
				parent.markDirty();
			}
		});
		return false;
	}, 1));
}
/**
* An extension to automatically create AutoLinkNode from text
* that matches the configured matchers. For ready-to-use matchers see
* {@link autoLinkUrlMatcher} (Unicode URL detection with parenthesis
* balancing) and {@link autoLinkEmailMatcher} (email addresses). To build
* a custom matcher from a RegExp, see {@link createLinkMatcherWithRegExp}.
*
* The given `matchers` and `changeHandlers` will be merged by
* concatenating the configured arrays.
*/
var AutoLinkExtension = /* @__PURE__ */ defineExtension({
	config: defaultConfig,
	dependencies: [LinkExtension],
	mergeConfig(config, overrides) {
		const merged = shallowMergeConfig(config, overrides);
		for (const k of [
			"matchers",
			"changeHandlers",
			"excludeParents"
		]) {
			const v = overrides[k];
			if (Array.isArray(v)) merged[k] = [...config[k], ...v];
		}
		return merged;
	},
	name: "@lexical/link/AutoLink",
	nodes: [AutoLinkNode],
	register: registerAutoLink
});
//#endregion
export { $createAutoLinkNode, $createLinkNode, $isAutoLinkNode, $isLinkNode, $toggleLink, AutoLinkExtension, AutoLinkNode, ClickableLinkExtension, LinkExtension, LinkImportExtension, LinkImportRules, LinkNode, TOGGLE_LINK_COMMAND, autoLinkEmailMatcher, autoLinkUrlMatcher, createLinkMatcherWithRegExp, formatUrl, registerAutoLink, registerClickableLink, registerLink };
