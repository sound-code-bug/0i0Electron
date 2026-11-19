import { $addUpdateTag, $applyNodeReplacement, $copyNode, $createLineBreakNode, $createParagraphNode, $createTextNode, $findMatchingParent, $getChildCaret, $getDocument, $getNearestNodeFromDOMNode, $getNodeByKey, $getSelection, $getSiblingCaret, $insertNodeToNearestRootAtCaret, $isElementNode, $isLeafNode, $isParagraphNode, $isRangeSelection, $isRootOrShadowRoot, $isTextNode, $normalizeCaret, $rewindSiblingCaret, $setDirectionFromDOM, $setFormatFromDOM, $setPointFromCaret, ElementNode, INSERT_PARAGRAPH_COMMAND, KEY_ARROW_DOWN_COMMAND, KEY_ARROW_LEFT_COMMAND, KEY_ARROW_UP_COMMAND, KEY_BACKSPACE_COMMAND, KEY_ESCAPE_COMMAND, KEY_SPACE_COMMAND, SKIP_DOM_SELECTION_TAG, SKIP_SELECTION_FOCUS_TAG, TextNode, addClassNamesToElement, buildImportMap, configExtension, createCommand, defineExtension, getActiveElement, getNearestEditorFromDOMNode, getStyleObjectFromCSS, isHTMLElement, mergeRegister, normalizeClassNames, registerEventListener, registerEventListeners, removeClassNamesFromElement, safeCast, setDOMStyleFromCSS } from "./lexical.js";
import { d as namedSignals, g as calculateZoomLevel, l as j, m as $getNearestNodeOfType } from "./LexicalExtension.dev-CUZLn9vj.js";
import { a as $propagateTextAlignToBlockChildren, c as DOMImportExtension, d as sel, i as $isBlockLevel, l as defineImportRule, s as CoreImportExtension, u as isElementOfTag } from "./LexicalHtml.dev-5JfP1meg.js";
//#region node_modules/.pnpm/@lexical+list@0.49.0_typescript@6.0.3/node_modules/@lexical/list/dist/LexicalList.dev.mjs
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
/**
* Checks the depth of listNode from the root node.
* @param listNode - The ListNode to be checked.
* @returns The depth of the ListNode.
*/
function $getListDepth(listNode) {
	let depth = 1;
	let parent = listNode.getParent();
	while (parent != null) {
		if ($isListItemNode(parent)) {
			const parentList = parent.getParent();
			if ($isListNode(parentList)) {
				depth++;
				parent = parentList.getParent();
				continue;
			}
			formatDevErrorMessage(`A ListItemNode must have a ListNode for a parent.`);
		}
		return depth;
	}
	return depth;
}
/**
* Finds the nearest ancestral ListNode and returns it, throws an invariant if listItem is not a ListItemNode.
* @param listItem - The node to be checked.
* @returns The ListNode found.
*/
function $getTopListNode(listItem) {
	const parentList = listItem.getParent();
	if (!$isListNode(parentList)) formatDevErrorMessage(`A ListItemNode must have a ListNode for a parent.`);
	let list = parentList;
	let parent = parentList;
	while (parent !== null) {
		parent = parent.getParent();
		if ($isListNode(parent)) list = parent;
	}
	return list;
}
/**
* A recursive Depth-First Search (Postorder Traversal) that finds all of a node's children
* that are of type ListItemNode and returns them in an array.
* @param node - The ListNode to start the search.
* @returns An array containing all nodes of type ListItemNode found.
*/
function $getAllListItems(node) {
	let listItemNodes = [];
	const listChildren = node.getChildren().filter($isListItemNode);
	for (let i = 0; i < listChildren.length; i++) {
		const listItemNode = listChildren[i];
		const firstChild = listItemNode.getFirstChild();
		if ($isListNode(firstChild)) listItemNodes = listItemNodes.concat($getAllListItems(firstChild));
		else listItemNodes.push(listItemNode);
	}
	return listItemNodes;
}
/**
* Checks to see if the passed node is a ListItemNode and has a ListNode as a child.
* @param node - The node to be checked.
* @returns true if the node is a ListItemNode and has a ListNode child, false otherwise.
*/
function $isNestedListNode(node) {
	return $isListItemNode(node) && $isListNode(node.getFirstChild());
}
/**
* Takes a deeply nested ListNode or ListItemNode and traverses up the branch to delete the first
* ancestral ListNode (which could be the root ListNode) or ListItemNode with siblings, essentially
* bringing the deeply nested node up the branch once. Would remove sublist if it has siblings.
* Should not break ListItem -> List -> ListItem chain as empty List/ItemNodes should be removed on .remove().
* @param sublist - The nested ListNode or ListItemNode to be brought up the branch.
*/
function $removeHighestEmptyListParent(sublist) {
	let emptyListPtr = sublist;
	while (emptyListPtr.getNextSibling() == null && emptyListPtr.getPreviousSibling() == null) {
		const parent = emptyListPtr.getParent();
		if (parent == null || !($isListItemNode(parent) || $isListNode(parent))) break;
		emptyListPtr = parent;
	}
	emptyListPtr.remove();
}
/**
* Calculates the start value for a new list created by splitting an existing list.
*/
function $getNewListStart(list, listItem) {
	return list.getStart() + listItem.getIndexWithinParent();
}
function $isSelectingEmptyListItem(anchorNode, nodes) {
	return $isListItemNode(anchorNode) && (nodes.length === 0 || nodes.length === 1 && anchorNode.is(nodes[0]) && anchorNode.getChildrenSize() === 0);
}
/**
* Inserts a new ListNode. If the selection's anchor node is an empty ListItemNode and is a child of
* the root/shadow root, it will replace the ListItemNode with a ListNode and the old ListItemNode.
* Otherwise it will replace its parent with a new ListNode and re-insert the ListItemNode and any previous children.
* If the selection's anchor node is not an empty ListItemNode, it will add a new ListNode or merge an existing ListNode,
* unless the node is a leaf node, in which case it will attempt to find a ListNode up the branch and replace it with
* a new ListNode, or create a new ListNode at the nearest root/shadow root.
* @param listType - The type of list, "number" | "bullet" | "check".
*/
function $insertList(listType) {
	const selection = $getSelection();
	if (selection !== null) {
		let nodes = selection.getNodes();
		if ($isRangeSelection(selection)) {
			const [anchor] = selection.getStartEndPoints();
			const anchorNode = anchor.getNode();
			const anchorNodeParent = anchorNode.getParent();
			if ($isRootOrShadowRoot(anchorNode)) {
				const firstChild = anchorNode.getFirstChild();
				if (firstChild) nodes = firstChild.selectStart().getNodes();
				else {
					const paragraph = $createParagraphNode();
					anchorNode.append(paragraph);
					nodes = paragraph.select().getNodes();
				}
			} else if ($isSelectingEmptyListItem(anchorNode, nodes)) {
				const list = $createListNode(listType);
				if ($isRootOrShadowRoot(anchorNodeParent)) {
					anchorNode.replace(list);
					const listItem = $createListItemNode();
					if ($isElementNode(anchorNode)) {
						listItem.setFormat(anchorNode.getFormatType());
						listItem.setIndent(anchorNode.getIndent());
					}
					list.append(listItem);
				} else if ($isListItemNode(anchorNode)) {
					const parent = anchorNode.getParentOrThrow();
					append(list, parent.getChildren());
					parent.replace(list);
				}
				return;
			}
		}
		const handled = /* @__PURE__ */ new Set();
		for (let i = 0; i < nodes.length; i++) {
			const node = nodes[i];
			if ($isElementNode(node) && node.isEmpty() && !$isListItemNode(node) && !handled.has(node.getKey())) {
				$createListOrMerge(node, listType);
				continue;
			}
			let parent = $isLeafNode(node) ? node.getParent() : $isListItemNode(node) && node.isEmpty() ? node : null;
			while (parent != null) {
				const parentKey = parent.getKey();
				if ($isListNode(parent)) {
					if (!handled.has(parentKey)) {
						const newListNode = $createListNode(listType);
						append(newListNode, parent.getChildren());
						parent.replace(newListNode);
						handled.add(parentKey);
					}
					break;
				} else {
					const nextParent = parent.getParent();
					if ($isRootOrShadowRoot(nextParent) && !handled.has(parentKey)) {
						handled.add(parentKey);
						$createListOrMerge(parent, listType);
						break;
					}
					parent = nextParent;
				}
			}
		}
	}
}
function append(node, nodesToAppend) {
	node.splice(node.getChildrenSize(), 0, nodesToAppend);
}
function $createListOrMerge(node, listType) {
	if ($isListNode(node)) return node;
	const previousSibling = node.getPreviousSibling();
	const nextSibling = node.getNextSibling();
	const listItem = $createListItemNode();
	append(listItem, node.getChildren());
	let targetList;
	if ($isListNode(previousSibling) && listType === previousSibling.getListType()) {
		previousSibling.append(listItem);
		if ($isListNode(nextSibling) && listType === nextSibling.getListType()) {
			append(previousSibling, nextSibling.getChildren());
			nextSibling.remove();
		}
		targetList = previousSibling;
	} else if ($isListNode(nextSibling) && listType === nextSibling.getListType()) {
		nextSibling.getFirstChildOrThrow().insertBefore(listItem);
		targetList = nextSibling;
	} else {
		const list = $createListNode(listType);
		list.append(listItem);
		node.replace(list);
		targetList = list;
	}
	listItem.setFormat(node.getFormatType());
	listItem.setIndent(node.getIndent());
	const selection = $getSelection();
	if ($isRangeSelection(selection)) {
		if (targetList.getKey() === selection.anchor.key) selection.anchor.set(listItem.getKey(), selection.anchor.offset, "element");
		if (targetList.getKey() === selection.focus.key) selection.focus.set(listItem.getKey(), selection.focus.offset, "element");
	}
	node.remove();
	return targetList;
}
/**
* A recursive function that goes through each list and their children, including nested lists,
* appending list2 children after list1 children and updating ListItemNode values.
* @param list1 - The first list to be merged.
* @param list2 - The second list to be merged.
*/
function mergeLists(list1, list2) {
	const listItem1 = list1.getLastChild();
	const listItem2 = list2.getFirstChild();
	if (listItem1 && listItem2 && $isNestedListNode(listItem1) && $isNestedListNode(listItem2)) {
		mergeLists(listItem1.getFirstChild(), listItem2.getFirstChild());
		listItem2.remove();
	}
	const toMerge = list2.getChildren();
	if (toMerge.length > 0) list1.append(...toMerge);
	list2.remove();
}
/**
* Searches for the nearest ancestral ListNode and removes it. If selection is an empty ListItemNode
* it will remove the whole list, including the ListItemNode. For each ListItemNode in the ListNode,
* removeList will also generate new ParagraphNodes in the removed ListNode's place. Any child node
* inside a ListItemNode will be appended to the new ParagraphNodes.
*/
function $removeList() {
	const selection = $getSelection();
	if ($isRangeSelection(selection)) {
		const listNodes = /* @__PURE__ */ new Set();
		const nodes = selection.getNodes();
		const anchorNode = selection.anchor.getNode();
		if ($isSelectingEmptyListItem(anchorNode, nodes)) listNodes.add($getTopListNode(anchorNode));
		else for (let i = 0; i < nodes.length; i++) {
			const node = nodes[i];
			if ($isLeafNode(node)) {
				const listItemNode = $getNearestNodeOfType(node, ListItemNode);
				if (listItemNode != null) listNodes.add($getTopListNode(listItemNode));
			}
		}
		for (const listNode of listNodes) {
			let insertionPoint = listNode;
			const listItems = $getAllListItems(listNode);
			for (const listItemNode of listItems) {
				const paragraph = $createParagraphNode().setTextStyle(selection.style).setTextFormat(selection.format);
				append(paragraph, listItemNode.getChildren());
				insertionPoint.insertAfter(paragraph);
				insertionPoint = paragraph;
				if (listItemNode.__key === selection.anchor.key) $setPointFromCaret(selection.anchor, $normalizeCaret($getChildCaret(paragraph, "next")));
				if (listItemNode.__key === selection.focus.key) $setPointFromCaret(selection.focus, $normalizeCaret($getChildCaret(paragraph, "next")));
				listItemNode.remove();
			}
			listNode.remove();
		}
	}
}
/**
* Takes the value of a child ListItemNode and makes it the value the ListItemNode
* should be if it isn't already. Also ensures that checked is undefined if the
* parent does not have a list type of 'check'.
* @param list - The list whose children are updated.
*/
function updateChildrenListItemValue(list) {
	const isNotChecklist = list.getListType() !== "check";
	let value = list.getStart();
	for (const child of list.getChildren()) if ($isListItemNode(child)) {
		if (child.getValue() !== value) child.setValue(value);
		if (isNotChecklist && child.getLatest().__checked != null) child.setChecked(void 0);
		if (!$isListNode(child.getFirstChild())) value++;
	}
}
/**
* Merge the next sibling list if same type.
* <ul> will merge with <ul>, but NOT <ul> with <ol>.
* @param list - The list whose next sibling should be potentially merged
*/
function mergeNextSiblingListIfSameType(list) {
	const nextSibling = list.getNextSibling();
	if ($isListNode(nextSibling) && list.getListType() === nextSibling.getListType()) mergeLists(list, nextSibling);
}
/**
* Adds an empty ListNode/ListItemNode chain at listItemNode, so as to
* create an indent effect. Won't indent ListItemNodes that have a ListNode as
* a child, but does merge sibling ListItemNodes if one has a nested ListNode.
* @param listItemNode - The ListItemNode to be indented.
*/
function $handleIndent(listItemNode) {
	const removed = /* @__PURE__ */ new Set();
	if ($isNestedListNode(listItemNode) || removed.has(listItemNode.getKey())) return;
	const parent = listItemNode.getParent();
	const nextSibling = listItemNode.getNextSibling();
	const previousSibling = listItemNode.getPreviousSibling();
	if ($isNestedListNode(nextSibling) && $isNestedListNode(previousSibling)) {
		const innerList = previousSibling.getFirstChild();
		if ($isListNode(innerList)) {
			innerList.append(listItemNode);
			const nextInnerList = nextSibling.getFirstChild();
			if ($isListNode(nextInnerList)) {
				append(innerList, nextInnerList.getChildren());
				nextSibling.remove();
				removed.add(nextSibling.getKey());
			}
		}
	} else if ($isNestedListNode(nextSibling)) {
		const innerList = nextSibling.getFirstChild();
		if ($isListNode(innerList)) {
			const firstChild = innerList.getFirstChild();
			if (firstChild !== null) firstChild.insertBefore(listItemNode);
		}
	} else if ($isNestedListNode(previousSibling)) {
		const innerList = previousSibling.getFirstChild();
		if ($isListNode(innerList)) innerList.append(listItemNode);
	} else if ($isListNode(parent)) {
		const newListItem = $copyNode(listItemNode);
		const newList = $copyNode(parent);
		newListItem.append(newList);
		newList.append(listItemNode);
		if (previousSibling) previousSibling.insertAfter(newListItem);
		else if (nextSibling) nextSibling.insertBefore(newListItem);
		else parent.append(newListItem);
	}
}
/**
* Removes an indent by removing an empty ListNode/ListItemNode chain. An indented ListItemNode
* has a great grandparent node of type ListNode, which is where the ListItemNode will reside
* within as a child.
* @param listItemNode - The ListItemNode to remove the indent (outdent).
*/
function $handleOutdent(listItemNode) {
	if ($isNestedListNode(listItemNode)) return;
	const parentList = listItemNode.getParent();
	const grandparentListItem = parentList ? parentList.getParent() : void 0;
	if ($isListNode(grandparentListItem ? grandparentListItem.getParent() : void 0) && $isListItemNode(grandparentListItem) && $isListNode(parentList)) {
		const firstChild = parentList ? parentList.getFirstChild() : void 0;
		const lastChild = parentList ? parentList.getLastChild() : void 0;
		if (listItemNode.is(firstChild)) {
			grandparentListItem.insertBefore(listItemNode);
			if (parentList.isEmpty()) grandparentListItem.remove();
		} else if (listItemNode.is(lastChild)) {
			grandparentListItem.insertAfter(listItemNode);
			if (parentList.isEmpty()) grandparentListItem.remove();
		} else {
			const previousSiblingsListItem = $copyNode(listItemNode);
			const previousSiblingsList = $copyNode(parentList);
			previousSiblingsListItem.append(previousSiblingsList);
			listItemNode.getPreviousSiblings().forEach((sibling) => previousSiblingsList.append(sibling));
			const nextSiblingsListItem = $copyNode(listItemNode);
			const nextSiblingsList = $copyNode(parentList);
			nextSiblingsListItem.append(nextSiblingsList);
			append(nextSiblingsList, listItemNode.getNextSiblings());
			grandparentListItem.insertBefore(previousSiblingsListItem);
			grandparentListItem.insertAfter(nextSiblingsListItem);
			grandparentListItem.replace(listItemNode);
		}
	}
}
/**
* Attempts to insert a ParagraphNode at selection and selects the new node. The selection must contain a ListItemNode
* or a node that does not already contain text. If its grandparent is the root/shadow root, it will get the ListNode
* (which should be the parent node) and insert the ParagraphNode as a sibling to the ListNode. If the ListNode is
* nested in a ListItemNode instead, it will add the ParagraphNode after the grandparent ListItemNode.
* Throws an invariant if the selection is not a child of a ListNode.
* @returns true if a ParagraphNode was inserted successfully, false if there is no selection
* or the selection does not contain a ListItemNode or the node already holds text.
*/
function $handleListInsertParagraph(restoreNumbering = false) {
	const selection = $getSelection();
	if (!$isRangeSelection(selection) || !selection.isCollapsed()) return false;
	const anchor = selection.anchor.getNode();
	let listItem = null;
	if ($isListItemNode(anchor) && anchor.getChildrenSize() === 0) listItem = anchor;
	else if ($isTextNode(anchor)) {
		const parentListItem = anchor.getParent();
		if ($isListItemNode(parentListItem) && parentListItem.getChildren().every((node) => $isTextNode(node) && node.getTextContent().trim() === "")) listItem = parentListItem;
	}
	if (listItem === null) return false;
	const topListNode = $getTopListNode(listItem);
	const parent = listItem.getParent();
	if (!$isListNode(parent)) formatDevErrorMessage(`A ListItemNode must have a ListNode for a parent.`);
	const grandparent = parent.getParent();
	let replacementNode;
	if ($isRootOrShadowRoot(grandparent)) {
		replacementNode = $createParagraphNode();
		topListNode.insertAfter(replacementNode);
	} else if ($isListItemNode(grandparent)) {
		replacementNode = $copyNode(grandparent);
		grandparent.insertAfter(replacementNode);
	} else return false;
	replacementNode.setTextStyle(selection.style).setTextFormat(selection.format).select();
	const nextSiblings = listItem.getNextSiblings();
	if (nextSiblings.length > 0) {
		const newStart = restoreNumbering ? $getNewListStart(parent, listItem) : 1;
		const newList = $copyNode(parent).setStart(newStart);
		if ($isListItemNode(replacementNode)) {
			const newListItem = $copyNode(replacementNode);
			newListItem.append(newList);
			replacementNode.insertAfter(newListItem);
		} else replacementNode.insertAfter(newList);
		newList.append(...nextSiblings);
	}
	$removeHighestEmptyListParent(listItem);
	return true;
}
function applyMarkerStyles(dom, node, prevNode) {
	const nextTextStyle = node.__textStyle;
	const prevTextStyle = prevNode ? prevNode.__textStyle : "";
	if (prevNode !== null && prevTextStyle === nextTextStyle) return;
	const styles = getStyleObjectFromCSS(nextTextStyle);
	for (const k in styles) dom.style.setProperty(`--listitem-marker-${k}`, styles[k]);
	if (prevTextStyle !== "") {
		for (const k in getStyleObjectFromCSS(prevTextStyle)) if (!(k in styles)) dom.style.removeProperty(`--listitem-marker-${k}`);
	}
}
/** @noInheritDoc */
var ListItemNode = class extends ElementNode {
	/** @internal */
	__value;
	/** @internal */
	__checked;
	/** @internal */
	$config() {
		return this.config("listitem", {
			$transform: (node) => {
				const parent = node.getParent();
				if ($isListNode(parent)) {
					if (parent.getListType() !== "check" && node.getChecked() != null) node.setChecked(void 0);
				} else if (parent) {
					const newParent = node.createParentElementNode();
					if (!$isListNode(newParent)) formatDevErrorMessage(`ListItemNode.createParentElementNode() must return a ListNode`);
					const children = [node];
					for (const dir of ["previous", "next"]) {
						children.reverse();
						for (const { origin } of $getSiblingCaret(node, dir)) {
							if (!$isListItemNode(origin)) break;
							children.push(origin);
						}
					}
					node.insertBefore(newParent);
					newParent.splice(0, 0, children);
					if (!$isRootOrShadowRoot(parent)) {
						$insertNodeToNearestRootAtCaret(newParent, $rewindSiblingCaret($getSiblingCaret(newParent, "next")), {
							$shouldSplit: () => false,
							removeEmptyDestination: true
						});
						if (parent.isEmpty() && parent.isAttached()) parent.remove();
					}
				}
			},
			extends: ElementNode,
			importDOM: buildImportMap({ li: () => ({
				conversion: $convertListItemElement,
				priority: 0
			}) })
		});
	}
	constructor(value = 1, checked = void 0, key) {
		super(key);
		this.__value = value === void 0 ? 1 : value;
		this.__checked = checked;
	}
	afterCloneFrom(prevNode) {
		super.afterCloneFrom(prevNode);
		this.__value = prevNode.__value;
		this.__checked = prevNode.__checked;
	}
	createDOM(config) {
		const element = $getDocument().createElement("li");
		this.updateListItemDOM(null, element, config);
		return element;
	}
	updateListItemDOM(prevNode, dom, config) {
		updateListItemChecked(dom, this);
		dom.value = this.__value;
		$setListItemThemeClassNames(dom, config.theme, this);
		const prevStyle = prevNode ? prevNode.__style : "";
		const nextStyle = this.__style;
		if (prevStyle !== nextStyle) setDOMStyleFromCSS(dom.style, nextStyle, prevStyle);
		applyMarkerStyles(dom, this, prevNode);
	}
	updateDOM(prevNode, dom, config) {
		const element = dom;
		this.updateListItemDOM(prevNode, element, config);
		return false;
	}
	updateFromJSON(serializedNode) {
		return super.updateFromJSON(serializedNode).setValue(serializedNode.value).setChecked(serializedNode.checked);
	}
	exportDOM(editor) {
		const element = this.createDOM(editor._config);
		const formatType = this.getFormatType();
		if (formatType) element.style.textAlign = formatType;
		const direction = this.getDirection();
		if (direction) element.dir = direction;
		if ($isNestedListNode(this)) return {
			after(containerElement) {
				if (isHTMLElement(containerElement)) {
					const prevSibling = containerElement.previousElementSibling;
					if (isHTMLElement(prevSibling) && prevSibling.nodeName === "LI") {
						while (containerElement.firstChild) prevSibling.append(containerElement.firstChild);
						containerElement.remove();
					}
				}
				return containerElement;
			},
			element
		};
		return { element };
	}
	exportJSON() {
		return {
			...super.exportJSON(),
			checked: this.getChecked(),
			value: this.getValue()
		};
	}
	append(...nodes) {
		for (let i = 0; i < nodes.length; i++) {
			const node = nodes[i];
			if ($isElementNode(node) && this.canMergeWith(node)) {
				const children = node.getChildren();
				this.append(...children);
				node.remove();
			} else super.append(node);
		}
		return this;
	}
	replace(replaceWithNode, includeChildren) {
		if ($isListItemNode(replaceWithNode)) return super.replace(replaceWithNode);
		this.setIndent(0);
		const list = this.getParentOrThrow();
		if (!$isListNode(list)) return replaceWithNode;
		if (list.__first === this.getKey()) list.insertBefore(replaceWithNode);
		else if (list.__last === this.getKey()) list.insertAfter(replaceWithNode);
		else {
			const newList = $copyNode(list);
			let nextSibling = this.getNextSibling();
			while (nextSibling) {
				const nodeToAppend = nextSibling;
				nextSibling = nextSibling.getNextSibling();
				newList.append(nodeToAppend);
			}
			list.insertAfter(replaceWithNode);
			replaceWithNode.insertAfter(newList);
		}
		const toReplaceKey = this.__key;
		let prevSizeBeforeChildrenTransfer = 0;
		if (includeChildren) {
			if (!$isElementNode(replaceWithNode)) formatDevErrorMessage(`includeChildren should only be true for ElementNodes`);
			prevSizeBeforeChildrenTransfer = replaceWithNode.getChildrenSize();
			replaceWithNode.splice(prevSizeBeforeChildrenTransfer, 0, this.getChildren());
		}
		if (includeChildren && $isElementNode(replaceWithNode)) {
			const selection = $getSelection();
			if ($isRangeSelection(selection)) {
				for (const point of selection.getStartEndPoints()) if (point.key === toReplaceKey && point.type === "element") point.set(replaceWithNode.getKey(), prevSizeBeforeChildrenTransfer + point.offset, "element");
			}
		}
		this.remove();
		if (list.getChildrenSize() === 0) list.remove();
		return replaceWithNode;
	}
	insertAfter(node, restoreSelection = true) {
		const listNode = this.getParentOrThrow();
		if (!$isListNode(listNode)) formatDevErrorMessage(`insertAfter: list node is not parent of list item node`);
		if ($isListItemNode(node)) return super.insertAfter(node, restoreSelection);
		const siblings = this.getNextSiblings();
		listNode.insertAfter(node, restoreSelection);
		if (siblings.length !== 0) {
			const newListNode = $copyNode(listNode);
			siblings.forEach((sibling) => newListNode.append(sibling));
			node.insertAfter(newListNode, restoreSelection);
		}
		return node;
	}
	remove(preserveEmptyParent) {
		const prevSibling = this.getPreviousSibling();
		const nextSibling = this.getNextSibling();
		super.remove(preserveEmptyParent);
		if (prevSibling && nextSibling && $isNestedListNode(prevSibling) && $isNestedListNode(nextSibling)) {
			mergeLists(prevSibling.getFirstChild(), nextSibling.getFirstChild());
			nextSibling.remove();
		}
	}
	resetOnCopyNodeFrom(original) {
		super.resetOnCopyNodeFrom(original);
		if (original.getChecked()) this.setChecked(false);
	}
	insertNewAfter(_, restoreSelection = true) {
		const newElement = $copyNode(this);
		this.insertAfter(newElement, restoreSelection);
		return newElement;
	}
	collapseAtStart(selection) {
		if ($isNestedListNode(this)) return false;
		const listNode = this.getParentOrThrow();
		if ($isListItemNode(listNode.getParentOrThrow())) {
			$handleOutdent(this);
			return true;
		}
		const paragraph = $createParagraphNode().append(...this.getChildren());
		const nextSiblings = this.getNextSiblings();
		if (nextSiblings.length > 0) {
			const newList = $copyNode(listNode);
			newList.append(...nextSiblings);
			listNode.insertAfter(newList);
		}
		listNode.insertAfter(paragraph);
		this.remove();
		if (listNode.getChildrenSize() === 0) listNode.remove();
		paragraph.selectStart();
		return true;
	}
	getValue() {
		return this.getLatest().__value;
	}
	setValue(value) {
		const self = this.getWritable();
		self.__value = value;
		return self;
	}
	getChecked() {
		const self = this.getLatest();
		let listType;
		const parent = this.getParent();
		if ($isListNode(parent)) listType = parent.getListType();
		return listType === "check" ? Boolean(self.__checked) : void 0;
	}
	setChecked(checked) {
		const self = this.getWritable();
		self.__checked = checked;
		return self;
	}
	toggleChecked() {
		const self = this.getWritable();
		return self.setChecked(!self.__checked);
	}
	getIndent() {
		const parent = this.getParent();
		if (parent === null || !this.isAttached()) return this.getLatest().__indent;
		let listNodeParent = parent.getParentOrThrow();
		let indentLevel = 0;
		while ($isListItemNode(listNodeParent)) {
			listNodeParent = listNodeParent.getParentOrThrow().getParentOrThrow();
			indentLevel++;
		}
		return indentLevel;
	}
	setIndent(indent) {
		if (!(typeof indent === "number")) formatDevErrorMessage(`Invalid indent value.`);
		indent = Math.floor(indent);
		if (!(indent >= 0)) formatDevErrorMessage(`Indent value must be non-negative.`);
		let currentIndent = this.getIndent();
		while (currentIndent !== indent) if (currentIndent < indent) {
			$handleIndent(this);
			currentIndent++;
		} else {
			$handleOutdent(this);
			currentIndent--;
		}
		return this;
	}
	/** @deprecated @internal */
	canInsertAfter(node) {
		return $isListItemNode(node);
	}
	/** @deprecated @internal */
	canReplaceWith(replacement) {
		return $isListItemNode(replacement);
	}
	canMergeWith(node) {
		return $isListItemNode(node) || $isParagraphNode(node);
	}
	extractWithChild(child, selection) {
		if (!$isRangeSelection(selection)) return false;
		const anchorNode = selection.anchor.getNode();
		const focusNode = selection.focus.getNode();
		return this.isParentOf(anchorNode) && this.isParentOf(focusNode) && this.getTextContent().length === selection.getTextContent().length;
	}
	isParentRequired() {
		return true;
	}
	createParentElementNode() {
		return $createListNode("bullet");
	}
	canMergeWhenEmpty() {
		return true;
	}
};
function $setListItemThemeClassNames(dom, editorThemeClasses, node) {
	const listTheme = editorThemeClasses.list;
	if (!listTheme) return;
	const listItemClassName = listTheme.listitem;
	const nestedListItemClassName = listTheme.nested && listTheme.nested.listitem;
	const parentNode = node.getParent();
	const isCheckList = $isListNode(parentNode) && parentNode.getListType() === "check";
	const checked = node.getChecked();
	const isNested = node.getChildren().some((child) => $isListNode(child));
	const classesToRemove = [];
	if (listTheme.listitemChecked !== void 0) classesToRemove.push(listTheme.listitemChecked);
	if (listTheme.listitemUnchecked !== void 0) classesToRemove.push(listTheme.listitemUnchecked);
	if (nestedListItemClassName !== void 0) classesToRemove.push(...normalizeClassNames(nestedListItemClassName));
	if (classesToRemove.length > 0) removeClassNamesFromElement(dom, ...classesToRemove);
	const classesToAdd = [];
	if (listItemClassName !== void 0) classesToAdd.push(...normalizeClassNames(listItemClassName));
	if (isCheckList) {
		const checkClassName = checked ? listTheme.listitemChecked : listTheme.listitemUnchecked;
		if (checkClassName !== void 0) classesToAdd.push(checkClassName);
	}
	if (nestedListItemClassName !== void 0 && isNested) classesToAdd.push(...normalizeClassNames(nestedListItemClassName));
	if (classesToAdd.length > 0) addClassNamesToElement(dom, ...classesToAdd);
}
function updateListItemChecked(dom, listItemNode, prevListItemNode) {
	const parent = listItemNode.getParent();
	if (!($isListNode(parent) && parent.getListType() === "check" && !$isListNode(listItemNode.getFirstChild()))) {
		dom.removeAttribute("role");
		dom.removeAttribute("tabIndex");
		dom.removeAttribute("aria-checked");
	} else {
		dom.setAttribute("role", "checkbox");
		dom.setAttribute("tabIndex", "-1");
		dom.setAttribute("aria-checked", listItemNode.getChecked() ? "true" : "false");
	}
}
function $convertListItemElement(domNode) {
	if (domNode.classList.contains("task-list-item")) {
		for (const child of domNode.children) if (child.tagName === "INPUT") return $convertCheckboxInput(child);
	}
	if (domNode.classList.contains("joplin-checkbox")) {
		for (const child of domNode.children) if (child.classList.contains("checkbox-wrapper") && child.children.length > 0 && child.children[0].tagName === "INPUT") return $convertCheckboxInput(child.children[0]);
	}
	const ariaCheckedAttr = domNode.getAttribute("aria-checked");
	const node = $createListItemNode(ariaCheckedAttr === "true" ? true : ariaCheckedAttr === "false" ? false : void 0);
	$setFormatFromDOM(node, domNode);
	return {
		after: setFormatFromChildren.bind(null, node),
		node: $setDirectionFromDOM(node, domNode)
	};
}
function $convertCheckboxInput(domNode) {
	if (!(domNode.getAttribute("type") === "checkbox")) return { node: null };
	const node = $createListItemNode(domNode.hasAttribute("checked"));
	return {
		after: setFormatFromChildren.bind(null, node),
		node
	};
}
function setFormatFromChildren(listItemNode, children) {
	const firstChild = children[0];
	if (children.length === 1 && $isParagraphNode(firstChild) && !listItemNode.getFormatType() && firstChild.getFormatType()) {
		listItemNode.setFormat(firstChild.getFormatType());
		return firstChild.getChildren();
	}
	return children;
}
/**
* Creates a new List Item node, passing true/false will convert it to a checkbox input.
* @param checked - Is the List Item a checkbox and, if so, is it checked? undefined/null: not a checkbox, true/false is a checkbox and checked/unchecked, respectively.
* @returns The new List Item.
*/
function $createListItemNode(checked) {
	return $applyNodeReplacement(new ListItemNode(void 0, checked));
}
/**
* Checks to see if the node is a ListItemNode.
* @param node - The node to be checked.
* @returns true if the node is a ListItemNode, false otherwise.
*/
function $isListItemNode(node) {
	return node instanceof ListItemNode;
}
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/** @noInheritDoc */
var ListNode = class extends ElementNode {
	/** @internal */
	__tag;
	/** @internal */
	__start;
	/** @internal */
	__listType;
	/** @internal */
	$config() {
		return this.config("list", {
			$transform: (node) => {
				mergeNextSiblingListIfSameType(node);
				updateChildrenListItemValue(node);
			},
			extends: ElementNode,
			importDOM: buildImportMap({
				ol: () => ({
					conversion: $convertListNode,
					priority: 0
				}),
				ul: () => ({
					conversion: $convertListNode,
					priority: 0
				})
			})
		});
	}
	constructor(listType = "number", start = 1, key) {
		super(key);
		const _listType = TAG_TO_LIST_TYPE[listType] || listType;
		this.__listType = _listType;
		this.__tag = _listType === "number" ? "ol" : "ul";
		this.__start = start;
	}
	afterCloneFrom(prevNode) {
		super.afterCloneFrom(prevNode);
		this.__listType = prevNode.__listType;
		this.__tag = prevNode.__tag;
		this.__start = prevNode.__start;
	}
	getTag() {
		return this.getLatest().__tag;
	}
	setListType(type) {
		const writable = this.getWritable();
		writable.__listType = type;
		writable.__tag = type === "number" ? "ol" : "ul";
		return writable;
	}
	getListType() {
		return this.getLatest().__listType;
	}
	getStart() {
		return this.getLatest().__start;
	}
	setStart(start) {
		const self = this.getWritable();
		self.__start = start;
		return self;
	}
	createDOM(config, _editor) {
		const tag = this.__tag;
		const dom = $getDocument().createElement(tag);
		if (this.__start !== 1) dom.setAttribute("start", String(this.__start));
		dom.__lexicalListType = this.__listType;
		$setListThemeClassNames(dom, config.theme, this);
		return dom;
	}
	updateDOM(prevNode, dom, config) {
		if (prevNode.__tag !== this.__tag || prevNode.__listType !== this.__listType) return true;
		$setListThemeClassNames(dom, config.theme, this);
		if (prevNode.__start !== this.__start) dom.setAttribute("start", String(this.__start));
		return false;
	}
	updateFromJSON(serializedNode) {
		return super.updateFromJSON(serializedNode).setListType(serializedNode.listType).setStart(serializedNode.start);
	}
	exportDOM(editor) {
		const element = this.createDOM(editor._config, editor);
		if (isHTMLElement(element)) {
			if (this.__start !== 1) element.setAttribute("start", String(this.__start));
			if (this.__listType === "check") element.setAttribute("__lexicalListType", "check");
		}
		return { element };
	}
	exportJSON() {
		return {
			...super.exportJSON(),
			listType: this.getListType(),
			start: this.getStart(),
			tag: this.getTag()
		};
	}
	canBeEmpty() {
		return false;
	}
	canIndent() {
		return false;
	}
	splice(start, deleteCount, nodesToInsert) {
		let listItemNodesToInsert = nodesToInsert;
		for (let i = 0; i < nodesToInsert.length; i++) {
			const node = nodesToInsert[i];
			if (!$isListItemNode(node)) {
				if (listItemNodesToInsert === nodesToInsert) listItemNodesToInsert = [...nodesToInsert];
				listItemNodesToInsert[i] = this.createListItemNode().append($isElementNode(node) && !($isListNode(node) || node.isInline()) ? $createTextNode(node.getTextContent()) : node);
			}
		}
		return super.splice(start, deleteCount, listItemNodesToInsert);
	}
	extractWithChild(child) {
		return $isListItemNode(child);
	}
	/**
	* Create an appropriate ListItemNode to be a child of this ListNode,
	* {@link $createListItemNode} is the default implementation.
	*
	* @returns A new ListItemNode.
	*/
	createListItemNode() {
		return $createListItemNode();
	}
};
function $setListThemeClassNames(dom, editorThemeClasses, node) {
	const classesToAdd = [];
	const classesToRemove = [];
	const listTheme = editorThemeClasses.list;
	if (listTheme !== void 0) {
		const listLevelsClassNames = listTheme[`${node.__tag}Depth`] || [];
		const listDepth = $getListDepth(node) - 1;
		const normalizedListDepth = listDepth % listLevelsClassNames.length;
		const listLevelClassName = listLevelsClassNames[normalizedListDepth];
		const listClassName = listTheme[node.__tag];
		let nestedListClassName;
		const nestedListTheme = listTheme.nested;
		const checklistClassName = listTheme.checklist;
		if (nestedListTheme !== void 0 && nestedListTheme.list) nestedListClassName = nestedListTheme.list;
		if (listClassName !== void 0) classesToAdd.push(listClassName);
		if (checklistClassName !== void 0 && node.__listType === "check") classesToAdd.push(checklistClassName);
		if (listLevelClassName !== void 0) {
			classesToAdd.push(...normalizeClassNames(listLevelClassName));
			for (let i = 0; i < listLevelsClassNames.length; i++) if (i !== normalizedListDepth) classesToRemove.push(node.__tag + i);
		}
		if (nestedListClassName !== void 0) {
			const nestedListItemClasses = normalizeClassNames(nestedListClassName);
			if (listDepth > 1) classesToAdd.push(...nestedListItemClasses);
			else classesToRemove.push(...nestedListItemClasses);
		}
	}
	if (classesToRemove.length > 0) removeClassNamesFromElement(dom, ...classesToRemove);
	if (classesToAdd.length > 0) addClassNamesToElement(dom, ...classesToAdd);
}
function $normalizeChildren(nodes, listNode) {
	const $createWrapperItem = listNode.createListItemNode.bind(listNode);
	const normalizedListItems = [];
	for (let i = 0; i < nodes.length; i++) {
		const node = nodes[i];
		if ($isListItemNode(node)) {
			normalizedListItems.push(node);
			const children = node.getChildren();
			if (children.length > 1) children.forEach((child) => {
				if ($isListNode(child)) normalizedListItems.push($createWrapperItem().append(child));
			});
		} else normalizedListItems.push($createWrapperItem().append(node));
	}
	return normalizedListItems;
}
function isDomChecklist$1(domNode) {
	if (domNode.getAttribute("__lexicallisttype") === "check" || domNode.classList.contains("contains-task-list") || domNode.getAttribute("data-is-checklist") === "1") return true;
	for (const child of domNode.childNodes) if (isHTMLElement(child) && child.hasAttribute("aria-checked")) return true;
	return false;
}
function isHTMLOListElement(node) {
	return isHTMLElement(node) && node.nodeName.toLowerCase() === "ol";
}
function $convertListNode(domNode) {
	let node;
	if (isHTMLOListElement(domNode)) {
		const start = domNode.start;
		node = $createListNode("number", start);
	} else if (isDomChecklist$1(domNode)) node = $createListNode("check");
	else node = $createListNode("bullet");
	$setDirectionFromDOM(node, domNode);
	return {
		after: (children) => $normalizeChildren(children, node),
		node
	};
}
var TAG_TO_LIST_TYPE = {
	ol: "number",
	ul: "bullet"
};
/**
* Creates a ListNode of listType.
* @param listType - The type of list to be created. Can be 'number', 'bullet', or 'check'.
* @param start - Where an ordered list starts its count, start = 1 if left undefined.
* @returns The new ListNode
*/
function $createListNode(listType = "number", start = 1) {
	return $applyNodeReplacement(new ListNode(listType, start));
}
/**
* Checks to see if the node is a ListNode.
* @param node - The node to be checked.
* @returns true if the node is a ListNode, false otherwise.
*/
function $isListNode(node) {
	return node instanceof ListNode;
}
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
var INSERT_CHECK_LIST_COMMAND = /* @__PURE__ */ createCommand("INSERT_CHECK_LIST_COMMAND");
/**
* Registers the checklist plugin with the editor.
* @param editor The LexicalEditor instance.
* @param options Optional configuration.
*   - disableTakeFocusOnClick: If true, clicking a checklist item will not focus the editor (useful for mobile).
*/
function registerCheckList(editor, options) {
	const disableTakeFocusOnClick = options && options.disableTakeFocusOnClick || false;
	const peekDisableTakeFocusOnClick = typeof disableTakeFocusOnClick === "boolean" ? () => disableTakeFocusOnClick : disableTakeFocusOnClick.peek.bind(disableTakeFocusOnClick);
	const DEDUP_WINDOW_MS = 500;
	const isWithinDedupWindow = (event) => {
		const target = event.target;
		if (!isHTMLElement(target)) return false;
		const last = target.__lexicalCheckListLastHandled;
		return last !== void 0 && event.timeStamp - last < DEDUP_WINDOW_MS;
	};
	const recordHandled = (event) => {
		const target = event.target;
		if (isHTMLElement(target)) target.__lexicalCheckListLastHandled = event.timeStamp;
	};
	const configHandleClick = (event) => {
		if (isWithinDedupWindow(event)) return;
		recordHandled(event);
		handleClick(event, peekDisableTakeFocusOnClick());
	};
	const configHandlePointerUp = (event) => {
		if (event.pointerType !== "touch") return;
		if (isWithinDedupWindow(event)) return;
		recordHandled(event);
		handleClick(event, peekDisableTakeFocusOnClick());
	};
	const configHandleSelectDefaults = (event) => {
		handleSelectDefaults(event, peekDisableTakeFocusOnClick());
	};
	return mergeRegister(editor.registerCommand(INSERT_CHECK_LIST_COMMAND, () => {
		$insertList("check");
		return true;
	}, 1), editor.registerCommand(KEY_ARROW_DOWN_COMMAND, (event) => {
		return handleArrowUpOrDown(event, editor, false);
	}, 1), editor.registerCommand(KEY_ARROW_UP_COMMAND, (event) => {
		return handleArrowUpOrDown(event, editor, true);
	}, 1), editor.registerCommand(KEY_ESCAPE_COMMAND, () => {
		if (getActiveCheckListItem(editor) != null) {
			const rootElement = editor.getRootElement();
			if (rootElement != null) rootElement.focus();
			return true;
		}
		return false;
	}, 1), editor.registerCommand(KEY_SPACE_COMMAND, (event) => {
		const activeItem = getActiveCheckListItem(editor);
		if (activeItem != null && editor.isEditable()) {
			editor.update(() => {
				const listItemNode = $getNearestNodeFromDOMNode(activeItem);
				if ($isListItemNode(listItemNode)) {
					event.preventDefault();
					listItemNode.toggleChecked();
				}
			});
			return true;
		}
		return false;
	}, 1), editor.registerCommand(KEY_ARROW_LEFT_COMMAND, (event) => {
		return editor.read("latest", () => {
			const selection = $getSelection();
			if ($isRangeSelection(selection) && selection.isCollapsed()) {
				const { anchor } = selection;
				const isElement = anchor.type === "element";
				if (isElement || anchor.offset === 0) {
					const anchorNode = anchor.getNode();
					const elementNode = $findMatchingParent(anchorNode, (node) => $isElementNode(node) && !node.isInline());
					if ($isListItemNode(elementNode)) {
						const parent = elementNode.getParent();
						if ($isListNode(parent) && parent.getListType() === "check" && (isElement || elementNode.getFirstDescendant() === anchorNode)) {
							const domNode = editor.getElementByKey(elementNode.__key);
							if (domNode != null && getActiveElement(domNode) !== domNode) {
								domNode.focus();
								event.preventDefault();
								return true;
							}
						}
					}
				}
			}
			return false;
		});
	}, 1), editor.registerRootListener((rootElement) => {
		if (rootElement !== null) return mergeRegister(registerEventListeners(rootElement, {
			click: configHandleClick,
			pointerup: configHandlePointerUp
		}), registerEventListeners(rootElement, {
			mousedown: configHandleSelectDefaults,
			pointerdown: configHandleSelectDefaults
		}, { capture: true }), registerEventListener(rootElement, "touchstart", configHandleSelectDefaults, {
			capture: true,
			passive: false
		}));
	}));
}
function handleCheckItemEvent(event, callback) {
	const target = event.target;
	if (!isHTMLElement(target)) return;
	const firstChild = target.firstChild;
	if (isHTMLElement(firstChild) && (firstChild.tagName === "UL" || firstChild.tagName === "OL")) return;
	const parentNode = target.parentNode;
	if (!parentNode || parentNode.__lexicalListType !== "check") return;
	let clientX = null;
	let pointerType = null;
	if ("clientX" in event) clientX = event.clientX;
	else if ("touches" in event) {
		const touches = event.touches;
		if (touches.length > 0) {
			clientX = touches[0].clientX;
			pointerType = "touch";
		}
	}
	if (clientX == null) return;
	const rect = target.getBoundingClientRect();
	const zoom = calculateZoomLevel(target);
	const clientXInPixels = clientX / zoom;
	const targetView = target.ownerDocument.defaultView;
	const beforeStyles = targetView ? targetView.getComputedStyle(target, "::before") : { width: "0px" };
	const beforeWidthInPixels = parseFloat(beforeStyles.width);
	const clickAreaPadding = pointerType === "touch" || "pointerType" in event && event.pointerType === "touch" ? 32 : 0;
	if (target.dir === "rtl" ? clientXInPixels < rect.right + clickAreaPadding && clientXInPixels > rect.right - beforeWidthInPixels - clickAreaPadding : clientXInPixels > rect.left - clickAreaPadding && clientXInPixels < rect.left + beforeWidthInPixels + clickAreaPadding) callback();
}
function handleClick(event, disableFocusOnClick) {
	handleCheckItemEvent(event, () => {
		if (isHTMLElement(event.target)) {
			const domNode = event.target;
			const editor = getNearestEditorFromDOMNode(domNode);
			if (editor != null && editor.isEditable()) editor.update(() => {
				const node = $getNearestNodeFromDOMNode(domNode);
				if ($isListItemNode(node)) {
					if (disableFocusOnClick) {
						$addUpdateTag(SKIP_SELECTION_FOCUS_TAG);
						$addUpdateTag(SKIP_DOM_SELECTION_TAG);
					} else domNode.focus();
					node.toggleChecked();
				}
			});
		}
	});
}
/**
* Prevents default focus switch behavior
*
* @param event might be of type PointerEvent, MouseEvent, or TouchEvent, hence the generic Event type
*
*/
function handleSelectDefaults(event, disableTakeFocusOnClick) {
	handleCheckItemEvent(event, () => {
		event.preventDefault();
		if (disableTakeFocusOnClick) event.stopPropagation();
	});
}
function getActiveCheckListItem(editor) {
	const rootElement = editor.getRootElement();
	const activeElement = rootElement ? getActiveElement(rootElement) : null;
	return isHTMLElement(activeElement) && activeElement.tagName === "LI" && activeElement.parentNode != null && activeElement.parentNode.__lexicalListType === "check" ? activeElement : null;
}
function findCheckListItemSibling(node, backward) {
	let sibling = backward ? node.getPreviousSibling() : node.getNextSibling();
	let parent = node;
	while (sibling == null && $isListItemNode(parent)) {
		parent = parent.getParentOrThrow().getParent();
		if (parent != null) sibling = backward ? parent.getPreviousSibling() : parent.getNextSibling();
	}
	while ($isListItemNode(sibling)) {
		const firstChild = backward ? sibling.getLastChild() : sibling.getFirstChild();
		if (!$isListNode(firstChild)) return sibling;
		sibling = backward ? firstChild.getLastChild() : firstChild.getFirstChild();
	}
	return null;
}
function handleArrowUpOrDown(event, editor, backward) {
	const activeItem = getActiveCheckListItem(editor);
	if (activeItem != null) editor.update(() => {
		const listItem = $getNearestNodeFromDOMNode(activeItem);
		if (!$isListItemNode(listItem)) return;
		const nextListItem = findCheckListItemSibling(listItem, backward);
		if (nextListItem != null) {
			nextListItem.selectStart();
			const dom = editor.getElementByKey(nextListItem.__key);
			if (dom != null) {
				event.preventDefault();
				setTimeout(() => {
					dom.focus();
				}, 0);
			}
		}
	});
	return false;
}
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* Mirrors the legacy `isDomChecklist` heuristic from
* `@lexical/list`.
*/
function isDomChecklist(domNode) {
	return domNode.matches("[__lexicallisttype=\"check\"], .contains-task-list, [data-is-checklist=\"1\"]") || domNode.querySelector(":scope > [aria-checked]") !== null;
}
/**
* Lift nested `ListNode`s out of `ListItemNode`s into sibling
* `ListItemNode`s (the legacy `$normalizeChildren` shape). Also wraps any
* non-`ListItemNode` children in a new `ListItemNode`.
*/
function $normalizeListChildren(children) {
	const out = [];
	for (const child of children) if ($isListItemNode(child)) {
		out.push(child);
		const innerChildren = child.getChildren();
		if (innerChildren.length > 1) {
			for (const inner of innerChildren) if ($isListNode(inner)) out.push($createListItemNode().append(inner));
		}
	} else out.push($createListItemNode().append(child));
	return out;
}
var ListRule = /* @__PURE__ */ defineImportRule({
	$import: (ctx, el) => {
		let node;
		if (isElementOfTag(el, "ol")) node = $createListNode("number", el.start);
		else if (isDomChecklist(el)) node = $createListNode("check");
		else node = $createListNode("bullet");
		$setDirectionFromDOM(node, el);
		return [node.splice(0, 0, $propagateTextAlignToBlockChildren($normalizeListChildren(ctx.$importChildren(el)), el))];
	},
	match: sel.tag("ol", "ul"),
	name: "@lexical/list/list"
});
/**
* Apply formatting from the first child paragraph of `<li>` to the list
* item itself, then unwrap that paragraph (Google Docs sets the alignment
* of the `<p>` inside the `<li>`). Mirrors the legacy
* `setFormatFromChildren`.
*/
function $liftFormatFromSingleParagraph(listItemNode, children) {
	if (children.length !== 1) return children;
	const firstChild = children[0];
	if ($isParagraphNode(firstChild) && !listItemNode.getFormatType() && firstChild.getFormatType()) {
		listItemNode.setFormat(firstChild.getFormatType());
		return firstChild.getChildren();
	}
	return children;
}
/**
* Collapse block children of a `<li>` into inline-with-line-break form: a
* `ListItemNode` is an inline-level container, so any block child marks a
* boundary. Contiguous inline siblings are kept together as a single run and
* one {@link $createLineBreakNode} is inserted between runs — reproducing the
* legacy `wrapContinuousInlines` + `$unwrapArtificialNodes` shape
* (`<li>1<div>2</div>3</li>` → `1<br>2<br>3`) without the
* `ArtificialNode__DO_NOT_USE` marker.
*
* Boundaries are detected with {@link $isBlockLevel}, NOT `$isParagraphNode`:
* the `<div>`/`<section>`/… `TransparentBlockRule` happens to emit
* `ParagraphNode`s, but a `<blockquote>` (`QuoteNode`), heading
* (`HeadingNode`), or block decorator (`HorizontalRuleNode`, …) is just as
* much a block boundary and must not be silently spliced into the list item
* as-is. A nested `ListNode` is the one deliberate exception — it is a valid
* list-item child that {@link $normalizeListChildren} lifts into a sibling,
* so it is preserved here rather than unwrapped.
*/
function $flattenListItemBlocks(children) {
	const $isBoundary = (node) => $isBlockLevel(node) && !$isListNode(node);
	if (!children.some($isBoundary)) return children;
	const segments = [];
	let inlineRun = [];
	const flushInlineRun = () => {
		if (inlineRun.length > 0) {
			segments.push(inlineRun);
			inlineRun = [];
		}
	};
	for (const child of children) if ($isBoundary(child)) {
		flushInlineRun();
		segments.push($isElementNode(child) ? child.getChildren() : [child]);
	} else inlineRun.push(child);
	flushInlineRun();
	const out = [];
	for (const segment of segments) {
		if (out.length > 0) out.push($createLineBreakNode());
		out.push(...segment);
	}
	return out;
}
var ListItemRule = /* @__PURE__ */ defineImportRule({
	$import: (ctx, el) => {
		const ariaChecked = el.getAttribute("aria-checked");
		const node = $createListItemNode(ariaChecked === "true" ? true : ariaChecked === "false" ? false : void 0);
		$setFormatFromDOM(node, el);
		$setDirectionFromDOM(node, el);
		return [node.splice(0, 0, $flattenListItemBlocks($liftFormatFromSingleParagraph(node, ctx.$importChildren(el))))];
	},
	match: sel.tag("li"),
	name: "@lexical/list/li"
});
function $buildChecklistItem(ctx, el, checkboxOwner) {
	const checkboxInput = isElementOfTag(checkboxOwner, "input") ? checkboxOwner : checkboxOwner.querySelector("input[type=\"checkbox\"]");
	if (!checkboxInput || checkboxInput.getAttribute("type") !== "checkbox") return [];
	const node = $createListItemNode(checkboxInput.hasAttribute("checked"));
	$setFormatFromDOM(node, el);
	$setDirectionFromDOM(node, el);
	return [node.splice(0, 0, $flattenListItemBlocks($liftFormatFromSingleParagraph(node, ctx.$importChildren(el))))];
}
var TaskListItemRule = /* @__PURE__ */ defineImportRule({
	$import: (ctx, el, $next) => {
		const input = el.querySelector(":scope > input[type=\"checkbox\"]");
		if (!input) return $next();
		return $buildChecklistItem(ctx, el, input);
	},
	match: sel.tag("li").classAll("task-list-item"),
	name: "@lexical/list/li-task-list-item"
});
var JoplinChecklistItemRule = /* @__PURE__ */ defineImportRule({
	$import: (ctx, el, $next) => {
		const wrapper = el.querySelector(":scope > .checkbox-wrapper");
		if (!wrapper) return $next();
		const input = wrapper.querySelector(":scope > input[type=\"checkbox\"]");
		if (!input) return $next();
		return $buildChecklistItem(ctx, el, input);
	},
	match: sel.tag("li").classAll("joplin-checkbox"),
	name: "@lexical/list/li-joplin-checkbox"
});
/**
* A {@link ChildSchema} that enforces ListNode invariants: only
* `ListItemNode` and (immediately-nested) `ListNode` children are
* accepted; runs of other children get wrapped in a fresh
* `ListItemNode`.
*
* @experimental
*/
var ListSchema = {
	$accepts: (child) => $isListItemNode(child) || $isListNode(child),
	$packageRun: (run) => [$createListItemNode().splice(0, 0, run)],
	name: "ListSchema"
};
/**
* Import rules for {@link ListNode} and {@link ListItemNode}, including
* GitHub task-list and Joplin checkbox heuristics.
*
* Registered by {@link ListExtension} itself (together with
* `CoreImportExtension`), so any editor that uses the list extension can
* import these tags through the `DOMImportExtension` pipeline without
* further configuration.
*
* @experimental
*/
var ListImportRules = [
	TaskListItemRule,
	JoplinChecklistItemRule,
	ListRule,
	ListItemRule
];
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
var UPDATE_LIST_START_COMMAND = /* @__PURE__ */ createCommand("UPDATE_LIST_START_COMMAND");
var INSERT_UNORDERED_LIST_COMMAND = /* @__PURE__ */ createCommand("INSERT_UNORDERED_LIST_COMMAND");
var INSERT_ORDERED_LIST_COMMAND = /* @__PURE__ */ createCommand("INSERT_ORDERED_LIST_COMMAND");
var REMOVE_LIST_COMMAND = /* @__PURE__ */ createCommand("REMOVE_LIST_COMMAND");
function registerList(editor, options) {
	return mergeRegister(editor.registerCommand(INSERT_ORDERED_LIST_COMMAND, () => {
		$insertList("number");
		return true;
	}, 1), editor.registerCommand(UPDATE_LIST_START_COMMAND, (payload) => {
		const { listNodeKey, newStart } = payload;
		const listNode = $getNodeByKey(listNodeKey);
		if (!$isListNode(listNode)) return false;
		if (listNode.getListType() === "number") {
			listNode.setStart(newStart);
			updateChildrenListItemValue(listNode);
		}
		return true;
	}, 1), editor.registerCommand(INSERT_UNORDERED_LIST_COMMAND, () => {
		$insertList("bullet");
		return true;
	}, 1), editor.registerCommand(REMOVE_LIST_COMMAND, () => {
		$removeList();
		return true;
	}, 1), editor.registerCommand(INSERT_PARAGRAPH_COMMAND, () => {
		return $handleListInsertParagraph(!!(options && options.restoreNumbering));
	}, 1), editor.registerCommand(KEY_BACKSPACE_COMMAND, (event) => {
		const selection = $getSelection();
		if (!$isRangeSelection(selection) || !selection.isCollapsed()) return false;
		const { anchor } = selection;
		if (anchor.offset !== 0) return false;
		let current = anchor.getNode();
		while (!$isListItemNode(current)) {
			if (current.getPreviousSibling() !== null) return false;
			const parent = current.getParent();
			if (parent === null) return false;
			current = parent;
		}
		if ($isListItemNode(current) && current.collapseAtStart(selection)) {
			event.preventDefault();
			return true;
		}
		return false;
	}, -8), editor.registerNodeTransform(ListItemNode, (node) => {
		const firstChild = node.getFirstChild();
		if (firstChild) {
			if ($isTextNode(firstChild)) {
				const style = firstChild.getStyle();
				const format = firstChild.getFormat();
				if (node.getTextStyle() !== style) node.setTextStyle(style);
				if (node.getTextFormat() !== format) node.setTextFormat(format);
			}
		} else {
			const selection = $getSelection();
			if ($isRangeSelection(selection) && (selection.style !== node.getTextStyle() || selection.format !== node.getTextFormat()) && selection.isCollapsed() && node.is(selection.anchor.getNode())) node.setTextStyle(selection.style).setTextFormat(selection.format);
		}
	}), editor.registerNodeTransform(TextNode, (node) => {
		const listItemParentNode = node.getParent();
		if ($isListItemNode(listItemParentNode) && node.is(listItemParentNode.getFirstChild())) {
			const style = node.getStyle();
			const format = node.getFormat();
			if (style !== listItemParentNode.getTextStyle() || format !== listItemParentNode.getTextFormat()) listItemParentNode.setTextStyle(style).setTextFormat(format);
		}
	}));
}
function registerListStrictIndentTransform(editor) {
	const $formatListIndentStrict = (listItemNode) => {
		const listNode = listItemNode.getParent();
		if ($isListNode(listItemNode.getFirstChild()) || !$isListNode(listNode)) return;
		const startingListItemNode = $findMatchingParent(listItemNode, (node) => $isListItemNode(node) && $isListNode(node.getParent()) && $isListItemNode(node.getPreviousSibling()));
		if (startingListItemNode === null && listItemNode.getIndent() > 0) listItemNode.setIndent(0);
		else if ($isListItemNode(startingListItemNode)) {
			const prevListItemNode = startingListItemNode.getPreviousSibling();
			if ($isListItemNode(prevListItemNode)) {
				const endListNode = $findChildrenEndListItemNode(prevListItemNode).getParent();
				if ($isListNode(endListNode)) {
					const prevDepth = $getListDepth(endListNode);
					const depth = $getListDepth(listNode);
					if (prevDepth + 1 < depth) listItemNode.setIndent(prevDepth);
				}
			}
		}
	};
	const $processListWithStrictIndent = (listNode) => {
		const queue = [listNode];
		while (queue.length > 0) {
			const node = queue.shift();
			if (!$isListNode(node)) continue;
			for (const child of node.getChildren()) if ($isListItemNode(child)) {
				$formatListIndentStrict(child);
				const firstChild = child.getFirstChild();
				if ($isListNode(firstChild)) queue.push(firstChild);
			}
		}
	};
	return editor.registerNodeTransform(ListNode, $processListWithStrictIndent);
}
function $findChildrenEndListItemNode(listItemNode) {
	let current = listItemNode;
	let firstChild = current.getFirstChild();
	while ($isListNode(firstChild)) {
		const lastChild = firstChild.getLastChild();
		if ($isListItemNode(lastChild)) {
			current = lastChild;
			firstChild = current.getFirstChild();
		} else break;
	}
	return current;
}
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* Configures {@link ListNode}, {@link ListItemNode} and registers
* the strict indent transform if `hasStrictIndent` is true (default false).
*/
var ListExtension = /* @__PURE__ */ defineExtension({
	build(editor, config, state) {
		return namedSignals(config);
	},
	config: /* @__PURE__ */ safeCast({
		hasStrictIndent: false,
		shouldPreserveNumbering: false
	}),
	dependencies: [CoreImportExtension, /* @__PURE__ */ configExtension(DOMImportExtension, { rules: ListImportRules })],
	name: "@lexical/list/List",
	nodes: () => [ListNode, ListItemNode],
	register(editor, config, state) {
		const stores = state.getOutput();
		return mergeRegister(j(() => {
			return registerList(editor, { restoreNumbering: stores.shouldPreserveNumbering.value });
		}), j(() => stores.hasStrictIndent.value ? registerListStrictIndentTransform(editor) : void 0));
	}
});
/**
* Registers checklist functionality for {@link ListNode} and
* {@link ListItemNode} with a `INSERT_CHECK_LIST_COMMAND` listener and
* the expected keyboard and mouse interactions for checkboxes.
*/
var CheckListExtension = /* @__PURE__ */ defineExtension({
	build: (editor, config) => namedSignals(config),
	config: /* @__PURE__ */ safeCast({ disableTakeFocusOnClick: false }),
	dependencies: [ListExtension],
	name: "@lexical/list/CheckList",
	register: (editor, config, state) => registerCheckList(editor, state.getOutput())
});
/**
* Bundles {@link ListImportRules} together with the runtime
* {@link ListExtension}.
*
* @experimental
* @deprecated {@link ListExtension} now registers
* {@link ListImportRules} (and `CoreImportExtension`) itself — depend on
* it directly instead.
*/
var ListImportExtension = /* @__PURE__ */ defineExtension({
	dependencies: [ListExtension],
	name: "@lexical/list/Import"
});
//#endregion
export { $createListItemNode, $createListNode, $getListDepth, $handleListInsertParagraph, $insertList, $isListItemNode, $isListNode, $removeList, CheckListExtension, INSERT_CHECK_LIST_COMMAND, INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND, ListExtension, ListImportExtension, ListImportRules, ListItemNode, ListNode, ListSchema, REMOVE_LIST_COMMAND, UPDATE_LIST_START_COMMAND, registerCheckList, registerList, registerListStrictIndentTransform };
