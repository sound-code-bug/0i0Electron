import { $caretFromPoint, $caretRangeFromSelection, $cloneWithPropertiesEphemeral, $create, $createParagraphNode, $extendCaretToRange, $findMatchingParent, $getCaretRange, $getCaretRangeInDirection, $getCharacterOffsets, $getChildCaret, $getDocument, $getEditor, $getPreviousSelection, $getRoot, $getSelection, $getSiblingCaret, $isChildCaret, $isDecoratorNode, $isEditorState, $isElementNode, $isExtendableTextPointCaret, $isLineBreakNode, $isRangeSelection, $isRootNode, $isSiblingCaret, $isTabNode, $isTextNode, $isTextPointCaret, $isTokenOrSegmented, $normalizeCaret, $rewindSiblingCaret, $setSelectionFromCaretRange, $updateDOMSelection, CAN_USE_DOM, DecoratorNode, ElementNode, HISTORY_MERGE_TAG, IS_FIREFOX, LineBreakNode, ParagraphNode, RootNode, SELECTION_CHANGE_COMMAND, SKIP_SCROLL_INTO_VIEW_TAG, SKIP_SELECTION_FOCUS_TAG, TabNode, TextNode, addClassNamesToElement, createEditor, defineExtension, getDOMSelection, getParentElement, mergeRegister, registerEventListeners, safeCast, shallowMergeConfig } from "./lexical.js";
/**
* Gets the computed DOM styles of the element.
* @param element - The node to check the styles for.
* @returns the computed styles of the element or null if there is no DOM element or no default view for the document.
*/
function $getComputedStyleForElement(element) {
	const domElement = $getEditor().getElementByKey(element.getKey());
	if (domElement === null) return null;
	const view = domElement.ownerDocument.defaultView;
	if (view === null) return null;
	return view.getComputedStyle(domElement);
}
/**
* Gets the computed DOM styles of the parent of the node.
* @param node - The node to check its parent's styles for.
* @returns the computed styles of the node or null if there is no DOM element or no default view for the document.
*/
function $getComputedStyleForParent(node) {
	return $getComputedStyleForElement($isRootNode(node) ? node : node.getParentOrThrow());
}
/**
* Determines whether a node's parent is RTL.
* @param node - The node to check whether it is RTL.
* @returns whether the node is RTL.
*/
function $isParentRTL(node) {
	const styles = $getComputedStyleForParent(node);
	return styles !== null && styles.direction === "rtl";
}
/**
* Generally used to append text content to HTML and JSON. Grabs the text content and "slices"
* it to be generated into the new TextNode.
* @param selection - The selection containing the node whose TextNode is to be edited.
* @param textNode - The TextNode to be edited.
* @param mutates - 'clone' to return a clone before mutating, 'self' to update in-place
* @returns The updated TextNode or clone.
*/
function $sliceSelectedTextNodeContent(selection, textNode, mutates = "self") {
	const anchorAndFocus = selection.getStartEndPoints();
	if (textNode.isSelected(selection) && !$isTokenOrSegmented(textNode) && anchorAndFocus !== null) {
		const [anchor, focus] = anchorAndFocus;
		const isBackward = selection.isBackward();
		const anchorNode = anchor.getNode();
		const focusNode = focus.getNode();
		const isAnchor = textNode.is(anchorNode);
		const isFocus = textNode.is(focusNode);
		if (isAnchor || isFocus) {
			const [anchorOffset, focusOffset] = $getCharacterOffsets(selection);
			const isSame = anchorNode.is(focusNode);
			const isFirst = textNode.is(isBackward ? focusNode : anchorNode);
			const isLast = textNode.is(isBackward ? anchorNode : focusNode);
			let startOffset = 0;
			let endOffset = void 0;
			if (isSame) {
				startOffset = anchorOffset > focusOffset ? focusOffset : anchorOffset;
				endOffset = anchorOffset > focusOffset ? anchorOffset : focusOffset;
			} else if (isFirst) {
				startOffset = isBackward ? focusOffset : anchorOffset;
				endOffset = void 0;
			} else if (isLast) {
				const offset = isBackward ? anchorOffset : focusOffset;
				startOffset = 0;
				endOffset = offset;
			}
			const text = textNode.__text.slice(startOffset, endOffset);
			if (text !== textNode.__text) {
				if (mutates === "clone") textNode = $cloneWithPropertiesEphemeral(textNode);
				textNode.__text = text;
			}
		}
	}
	return textNode;
}
/**
* Tests if the selection's parent element has vertical writing mode.
* @param selection - The selection whose parent to test.
* @returns true if the selection's parent has vertical writing mode (writing-mode: vertical-rl), false otherwise.
*/
function $isEditorVerticalOrientation(selection) {
	const computedStyle = $getComputedStyle(selection);
	return computedStyle !== null && computedStyle.writingMode === "vertical-rl";
}
/**
* Gets the computed DOM styles of the parent of the selection's anchor node.
* @param selection - The selection to check the styles for.
* @returns the computed styles of the node or null if there is no DOM element or no default view for the document.
*/
function $getComputedStyle(selection) {
	const anchorNode = selection.anchor.getNode();
	if ($isElementNode(anchorNode)) return $getComputedStyleForElement(anchorNode);
	return $getComputedStyleForParent(anchorNode);
}
/**
* Determines if the default character selection should be overridden. Used with DecoratorNodes
* @param selection - The selection whose default character selection may need to be overridden.
* @param isBackward - Is the selection backwards (the focus comes before the anchor)?
* @returns true if it should be overridden, false if not.
*/
function $shouldOverrideDefaultCharacterSelection(selection, isBackward) {
	let adjustedIsBackward = $isEditorVerticalOrientation(selection) ? !isBackward : isBackward;
	if ($isParentElementRTL(selection)) adjustedIsBackward = !adjustedIsBackward;
	const focusCaret = $caretFromPoint(selection.focus, adjustedIsBackward ? "previous" : "next");
	if ($isExtendableTextPointCaret(focusCaret)) return false;
	if ($isTextPointCaret(focusCaret) && !$isTabNode(focusCaret.origin) && focusCaret.origin.isUnmergeable()) {
		const sibling = focusCaret.getNodeAtCaret();
		if ($isTextNode(sibling) && !$isTabNode(sibling)) return true;
	}
	for (const nextCaret of $extendCaretToRange(focusCaret)) {
		if ($isChildCaret(nextCaret)) return !nextCaret.origin.isInline();
		else if ($isElementNode(nextCaret.origin)) continue;
		else if ($isDecoratorNode(nextCaret.origin)) return true;
		break;
	}
	return false;
}
/**
* Moves the selection according to the arguments.
* @param selection - The selected text or nodes.
* @param isHoldingShift - Is the shift key being held down during the operation.
* @param isBackward - Is the selection selected backwards (the focus comes before the anchor)?
* @param granularity - The distance to adjust the current selection.
*/
function $moveCaretSelection(selection, isHoldingShift, isBackward, granularity) {
	selection.modify(isHoldingShift ? "extend" : "move", isBackward, granularity);
}
/**
* Tests a parent element for right to left direction.
* @param selection - The selection whose parent is to be tested.
* @returns true if the selections' parent element has a direction of 'rtl' (right to left), false otherwise.
*/
function $isParentElementRTL(selection) {
	const computedStyle = $getComputedStyle(selection);
	return computedStyle !== null && computedStyle.direction === "rtl";
}
/**
* Moves selection by character according to arguments.
* @param selection - The selection of the characters to move.
* @param isHoldingShift - Is the shift key being held down during the operation.
* @param isBackward - Is the selection backward (the focus comes before the anchor)?
*/
function $moveCharacter(selection, isHoldingShift, isBackward) {
	const isRTL = $isParentElementRTL(selection);
	const isVertical = $isEditorVerticalOrientation(selection);
	let adjustedIsBackward;
	if (isVertical) adjustedIsBackward = !isBackward;
	else if (isRTL) adjustedIsBackward = !isBackward;
	else adjustedIsBackward = isBackward;
	$moveCaretSelection(selection, isHoldingShift, adjustedIsBackward, "character");
}
//#endregion
//#region node_modules/.pnpm/@lexical+utils@0.49.0_typescript@6.0.3/node_modules/@lexical/utils/dist/LexicalUtils.dev.mjs
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
function formatDevErrorMessage$1(message) {
	throw new Error(message);
}
/**
* Takes a node and traverses up its ancestors (toward the root node)
* in order to find a specific type of node.
* @param node - the node to begin searching.
* @param klass - an instance of the type of node to look for.
* @returns the node of type klass that was passed, or null if none exist.
*/
function $getNearestNodeOfType(node, klass) {
	let parent = node;
	while (parent != null) {
		if (parent instanceof klass) return parent;
		parent = parent.getParent();
	}
	return null;
}
/**
* Returns the element node of the nearest ancestor, otherwise throws an error.
* @param startNode - The starting node of the search
* @returns The ancestor node found
*/
function $getNearestBlockElementAncestorOrThrow(startNode) {
	const blockNode = $findMatchingParent(startNode, (node) => $isElementNode(node) && !node.isInline());
	if (!$isElementNode(blockNode)) formatDevErrorMessage$1(`Expected node ${startNode.__key} to have closest block element node.`);
	return blockNode;
}
/**
* @param object = The instance of the type
* @param objectClass = The class of the type
* @returns Whether the object is has the same Klass of the objectClass, ignoring the difference across window (e.g. different iframes)
*/
function objectKlassEquals(object, objectClass) {
	return object !== null ? Object.getPrototypeOf(object).constructor.name === objectClass.name : false;
}
function eventFiles(event) {
	let dataTransfer = null;
	if (objectKlassEquals(event, DragEvent)) dataTransfer = event.dataTransfer;
	else if (objectKlassEquals(event, ClipboardEvent)) dataTransfer = event.clipboardData;
	if (dataTransfer === null) return [
		false,
		[],
		false
	];
	const types = dataTransfer.types;
	const hasFiles = types.includes("Files");
	const hasContent = types.includes("text/html") || types.includes("text/plain");
	return [
		hasFiles,
		Array.from(dataTransfer.files),
		hasContent
	];
}
/**
* Applies the provided callback to each indentable block element in the Selection
*
* @param indentOrOutdent callback for performing the indent or outdent action
* on a given block element.
* @returns true if at least one block was handled, false otherwise.
*/
function $handleIndentAndOutdent(indentOrOutdent) {
	const selection = $getSelection();
	if (!$isRangeSelection(selection)) return false;
	const alreadyHandled = /* @__PURE__ */ new Set();
	const nodes = selection.getNodes();
	for (let i = 0; i < nodes.length; i++) {
		const node = nodes[i];
		const key = node.getKey();
		if (alreadyHandled.has(key)) continue;
		const parentBlock = $findMatchingParent(node, (parentNode) => $isElementNode(parentNode) && !parentNode.isInline());
		if (parentBlock === null) continue;
		const parentKey = parentBlock.getKey();
		if (parentBlock.canIndent() && !alreadyHandled.has(parentKey)) {
			alreadyHandled.add(parentKey);
			indentOrOutdent(parentBlock);
		}
	}
	return alreadyHandled.size > 0;
}
var NEEDS_MANUAL_ZOOM = IS_FIREFOX || !CAN_USE_DOM ? false : void 0;
function needsManualZoom() {
	if (NEEDS_MANUAL_ZOOM === void 0) {
		const div = document.createElement("div");
		div.style.position = "absolute";
		div.style.opacity = "0";
		div.style.width = "100px";
		div.style.left = "-1000px";
		document.body.appendChild(div);
		const noZoom = div.getBoundingClientRect();
		div.style.setProperty("zoom", "2");
		NEEDS_MANUAL_ZOOM = div.getBoundingClientRect().width === noZoom.width;
		document.body.removeChild(div);
	}
	return NEEDS_MANUAL_ZOOM;
}
/**
* Calculates the zoom level of an element as a result of using
* css zoom property. For browsers that implement standardized CSS
* zoom (Firefox, Chrome >= 128), this will always return 1.
* @param element
* @param useManualZoom - If true, always use zoom level will be calculated manually, otherwise it will be calculated on as needed basis.
*/
function calculateZoomLevel(element, useManualZoom = false) {
	let zoom = 1;
	if (needsManualZoom() || useManualZoom) {
		const win = element && element.ownerDocument.defaultView || window;
		while (element) {
			zoom *= Number(win.getComputedStyle(element).getPropertyValue("zoom"));
			element = getParentElement(element);
		}
	}
	return zoom;
}
//#endregion
//#region node_modules/.pnpm/@lexical+extension@0.49.0_typescript@6.0.3/node_modules/@lexical/extension/dist/LexicalExtension.dev.mjs
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
var i = Symbol.for("preact-signals");
function t() {
	if (e > 1) {
		e--;
		return;
	}
	let i, t = false;
	(function() {
		let i = r;
		r = void 0;
		while (void 0 !== i) {
			if (i.S.v === i.v) i.S.i = i.i;
			i = i.o;
		}
	})();
	while (void 0 !== s) {
		let n = s;
		s = void 0;
		u++;
		while (void 0 !== n) {
			const o = n.u;
			n.u = void 0;
			n.f &= -3;
			if (!(8 & n.f) && w(n)) try {
				n.c();
			} catch (n) {
				if (!t) {
					i = n;
					t = true;
				}
			}
			n = o;
		}
	}
	u = 0;
	e--;
	if (t) throw i;
}
function n(i) {
	if (e > 0) return i();
	d = ++c;
	e++;
	try {
		return i();
	} finally {
		t();
	}
}
var o;
var s;
function h(i) {
	const t = o;
	o = void 0;
	try {
		return i();
	} finally {
		o = t;
	}
}
var r;
var e = 0;
var u = 0;
var c = 0;
var d = 0;
var v = 0;
function l(i) {
	if (void 0 === o) return;
	let t = i.n;
	if (void 0 === t || t.t !== o) {
		t = {
			i: 0,
			S: i,
			p: o.s,
			n: void 0,
			t: o,
			e: void 0,
			x: void 0,
			r: t
		};
		if (void 0 !== o.s) o.s.n = t;
		o.s = t;
		i.n = t;
		if (32 & o.f) i.S(t);
		return t;
	} else if (-1 === t.i) {
		t.i = 0;
		if (void 0 !== t.n) {
			t.n.p = t.p;
			if (void 0 !== t.p) t.p.n = t.n;
			t.p = o.s;
			t.n = void 0;
			o.s.n = t;
			o.s = t;
		}
		return t;
	}
}
function y(i, t) {
	this.v = i;
	this.i = 0;
	this.n = void 0;
	this.t = void 0;
	this.l = 0;
	this.W = null == t ? void 0 : t.watched;
	this.Z = null == t ? void 0 : t.unwatched;
	this.name = null == t ? void 0 : t.name;
}
y.prototype.brand = i;
y.prototype.h = function() {
	return true;
};
y.prototype.S = function(i) {
	const t = this.t;
	if (t !== i && void 0 === i.e) {
		i.x = t;
		this.t = i;
		if (void 0 !== t) t.e = i;
		else h(() => {
			var i;
			null == (i = this.W) || i.call(this);
		});
	}
};
y.prototype.U = function(i) {
	if (void 0 !== this.t) {
		const t = i.e, n = i.x;
		if (void 0 !== t) {
			t.x = n;
			i.e = void 0;
		}
		if (void 0 !== n) {
			n.e = t;
			i.x = void 0;
		}
		if (i === this.t) {
			this.t = n;
			if (void 0 === n) h(() => {
				var i;
				null == (i = this.Z) || i.call(this);
			});
		}
	}
};
y.prototype.subscribe = function(i) {
	return j(() => {
		const t = this.value, n = o;
		o = void 0;
		try {
			i(t);
		} finally {
			o = n;
		}
	}, { name: "sub" });
};
y.prototype.valueOf = function() {
	return this.value;
};
y.prototype.toString = function() {
	return this.value + "";
};
y.prototype.toJSON = function() {
	return this.value;
};
y.prototype.peek = function() {
	const i = o;
	o = void 0;
	try {
		return this.value;
	} finally {
		o = i;
	}
};
Object.defineProperty(y.prototype, "value", {
	get() {
		const i = l(this);
		if (void 0 !== i) i.i = this.i;
		return this.v;
	},
	set(i) {
		if (i !== this.v) {
			if (u > 100) throw new Error("Cycle detected");
			(function(i) {
				if (0 !== e && 0 === u) {
					if (i.l !== d) {
						i.l = d;
						r = {
							S: i,
							v: i.v,
							i: i.i,
							o: r
						};
					}
				}
			})(this);
			this.v = i;
			this.i++;
			v++;
			e++;
			try {
				for (let i = this.t; void 0 !== i; i = i.x) i.t.N();
			} finally {
				t();
			}
		}
	}
});
function a(i, t) {
	return new y(i, t);
}
function w(i) {
	for (let t = i.s; void 0 !== t; t = t.n) if (t.S.i !== t.i || !t.S.h() || t.S.i !== t.i) return true;
	return false;
}
function _(i) {
	for (let t = i.s; void 0 !== t; t = t.n) {
		const n = t.S.n;
		if (void 0 !== n) t.r = n;
		t.S.n = t;
		t.i = -1;
		if (void 0 === t.n) {
			i.s = t;
			break;
		}
	}
}
function b(i) {
	let t, n = i.s;
	while (void 0 !== n) {
		const i = n.p;
		if (-1 === n.i) {
			n.S.U(n);
			if (void 0 !== i) i.n = n.n;
			if (void 0 !== n.n) n.n.p = i;
		} else t = n;
		n.S.n = n.r;
		if (void 0 !== n.r) n.r = void 0;
		n = i;
	}
	i.s = t;
}
function p(i, t) {
	y.call(this, void 0);
	this.x = i;
	this.s = void 0;
	this.g = v - 1;
	this.f = 4;
	this.W = null == t ? void 0 : t.watched;
	this.Z = null == t ? void 0 : t.unwatched;
	this.name = null == t ? void 0 : t.name;
}
p.prototype = new y();
p.prototype.h = function() {
	this.f &= -3;
	if (1 & this.f) return false;
	if (32 == (36 & this.f)) return true;
	this.f &= -5;
	if (this.g === v) return true;
	this.g = v;
	this.f |= 1;
	if (this.i > 0 && !w(this)) {
		this.f &= -2;
		return true;
	}
	const i = o;
	try {
		_(this);
		o = this;
		const i = this.x();
		if (16 & this.f || this.v !== i || 0 === this.i) {
			this.v = i;
			this.f &= -17;
			this.i++;
		}
	} catch (i) {
		this.v = i;
		this.f |= 16;
		this.i++;
	}
	o = i;
	b(this);
	this.f &= -2;
	return true;
};
p.prototype.S = function(i) {
	if (void 0 === this.t) {
		this.f |= 36;
		for (let i = this.s; void 0 !== i; i = i.n) i.S.S(i);
	}
	y.prototype.S.call(this, i);
};
p.prototype.U = function(i) {
	if (void 0 !== this.t) {
		y.prototype.U.call(this, i);
		if (void 0 === this.t) {
			this.f &= -33;
			for (let i = this.s; void 0 !== i; i = i.n) i.S.U(i);
		}
	}
};
p.prototype.N = function() {
	if (!(2 & this.f)) {
		this.f |= 6;
		for (let i = this.t; void 0 !== i; i = i.x) i.t.N();
	}
};
Object.defineProperty(p.prototype, "value", { get() {
	if (1 & this.f) throw new Error("Cycle detected");
	const i = l(this);
	this.h();
	if (void 0 !== i) i.i = this.i;
	if (16 & this.f) throw this.v;
	return this.v;
} });
function S(i) {
	const n = i.m;
	i.m = void 0;
	if ("function" == typeof n) {
		e++;
		const s = o;
		o = void 0;
		try {
			n();
		} catch (t) {
			i.f &= -2;
			i.f |= 8;
			m(i);
			throw t;
		} finally {
			o = s;
			t();
		}
	}
}
function m(i) {
	for (let t = i.s; void 0 !== t; t = t.n) t.S.U(t);
	i.x = void 0;
	i.s = void 0;
	S(i);
}
function x(i) {
	if (o !== this) throw new Error("Out-of-order effect");
	b(this);
	o = i;
	this.f &= -2;
	if (8 & this.f) m(this);
	t();
}
function E(i, t) {
	this.x = i;
	this.m = void 0;
	this.s = void 0;
	this.u = void 0;
	this.f = 32;
	this.name = null == t ? void 0 : t.name;
}
E.prototype.c = function() {
	const i = this.S();
	try {
		if (8 & this.f) return;
		if (void 0 === this.x) return;
		const t = this.x();
		if ("function" == typeof t) this.m = t;
	} finally {
		i();
	}
};
E.prototype.S = function() {
	if (1 & this.f) throw new Error("Cycle detected");
	this.f |= 1;
	this.f &= -9;
	S(this);
	_(this);
	e++;
	const i = o;
	o = this;
	return x.bind(this, i);
};
E.prototype.N = function() {
	if (!(2 & this.f)) {
		this.f |= 2;
		this.u = s;
		s = this;
	}
};
E.prototype.d = function() {
	this.f |= 8;
	if (!(1 & this.f)) m(this);
};
E.prototype.dispose = function() {
	this.d();
};
function j(i, t) {
	const n = new E(i, t);
	try {
		n.c();
	} catch (i) {
		n.d();
		throw i;
	}
	const o = n.d.bind(n);
	o[Symbol.dispose] = o;
	return o;
}
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* Return an object with the same shape as `defaults` with a {@link Signal}
* for each value. If specified, the second `opts` argument is a partial
* of overrides to the defaults and will be used as the initial value.
*
* Typically used to make a reactive version of some subset of the
* configuration of an extension, so it can be reconfigured at runtime.
*
* @param defaults The object with default values
* @param opts Overrides to those default values
* @returns An object with signals initialized with the default values
*/
function namedSignals(defaults, opts = {}) {
	const initial = {};
	for (const k in defaults) {
		const v = opts[k];
		initial[k] = a(v === void 0 ? defaults[k] : v);
	}
	return initial;
}
function getNodeConfig(config) {
	return (typeof config.nodes === "function" ? config.nodes() : config.nodes) || [];
}
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* Create a Signal that will subscribe to a value from an external store when watched, similar to
* React's [useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore).
*
* @param getSnapshot Used to get the initial value of the signal when created and when first watched.
* @param register A callback that will subscribe to some external store and update the signal, must return a dispose function.
* @returns The signal
*/
function watchedSignal(getSnapshot, register) {
	let dispose;
	return a(getSnapshot(), {
		unwatched() {
			if (dispose) {
				dispose();
				dispose = void 0;
			}
		},
		watched() {
			this.value = getSnapshot();
			dispose = register(this);
		}
	});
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
var envLexicalVersion;
try {
	envLexicalVersion = "0.49.0+dev.esm";
} catch (_unused) {}
var LEXICAL_VERSION = envLexicalVersion ?? "\"<unknown>+source\"";
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* Recursively merge the given theme configuration in-place.
*
* @returns If `a` and `b` are both objects (and `b` is not an Array) then
* all keys in `b` are merged into `a` then `a` is returned.
* Otherwise `b` is returned.
*
* @example
* ```ts
* const a = { a: "a", nested: { a: 1 } };
* const b = { b: "b", nested: { b: 2 } };
* const rval = deepThemeMergeInPlace(a, b);
* expect(a).toBe(rval);
* expect(a).toEqual({ a: "a", b: "b", nested: { a: 1, b: 2 } });
* ```
*/
var UNSAFE_KEYS = /* @__PURE__ */ new Set([
	"__proto__",
	"constructor",
	"prototype"
]);
function deepThemeMergeInPlace(a, b) {
	if (a && b && !Array.isArray(b) && typeof a === "object" && typeof b === "object") {
		const aObj = a;
		const bObj = b;
		for (const k in bObj) {
			if (UNSAFE_KEYS.has(k) || !Object.prototype.hasOwnProperty.call(bObj, k)) continue;
			aObj[k] = deepThemeMergeInPlace(aObj[k], bObj[k]);
		}
		return a;
	}
	return b;
}
var ExtensionRepStateIds = {
	unmarked: 0,
	temporary: 1,
	permanent: 2,
	configured: 3,
	initialized: 4,
	built: 5,
	registered: 6,
	afterRegistration: 7
};
function isExactlyUnmarkedExtensionRepState(state) {
	return state.id === ExtensionRepStateIds.unmarked;
}
function isExactlyTemporaryExtensionRepState(state) {
	return state.id === ExtensionRepStateIds.temporary;
}
function isExactlyPermanentExtensionRepState(state) {
	return state.id === ExtensionRepStateIds.permanent;
}
function isConfiguredExtensionRepState(state) {
	return state.id >= ExtensionRepStateIds.configured;
}
function isInitializedExtensionRepState(state) {
	return state.id >= ExtensionRepStateIds.initialized;
}
function isBuiltExtensionRepState(state) {
	return state.id >= ExtensionRepStateIds.built;
}
function isAfterRegistrationState(state) {
	return state.id >= ExtensionRepStateIds.afterRegistration;
}
function applyTemporaryMark(state) {
	if (!isExactlyUnmarkedExtensionRepState(state)) formatDevErrorMessage(`LexicalBuilder: Can not apply a temporary mark from state id ${String(state.id)} (expected ${String(ExtensionRepStateIds.unmarked)} unmarked)`);
	return Object.assign(state, { id: ExtensionRepStateIds.temporary });
}
function applyPermanentMark(state) {
	if (!isExactlyTemporaryExtensionRepState(state)) formatDevErrorMessage(`LexicalBuilder: Can not apply a permanent mark from state id ${String(state.id)} (expected ${String(ExtensionRepStateIds.temporary)} temporary)`);
	return Object.assign(state, { id: ExtensionRepStateIds.permanent });
}
function applyConfiguredState(state, config, registerState) {
	return Object.assign(state, {
		config,
		id: ExtensionRepStateIds.configured,
		registerState
	});
}
function applyInitializedState(state, initResult, registerState) {
	return Object.assign(state, {
		id: ExtensionRepStateIds.initialized,
		initResult,
		registerState
	});
}
function applyBuiltState(state, output, registerState) {
	return Object.assign(state, {
		id: ExtensionRepStateIds.built,
		output,
		registerState
	});
}
function applyRegisteredState(state) {
	return Object.assign(state, { id: ExtensionRepStateIds.registered });
}
function applyAfterRegistrationState(state) {
	return Object.assign(state, { id: ExtensionRepStateIds.afterRegistration });
}
function rollbackToBuiltState(state) {
	return Object.assign(state, { id: ExtensionRepStateIds.built });
}
var emptySet = /* @__PURE__ */ new Set();
/**
* @internal
*/
var ExtensionRep = class {
	builder;
	configs;
	_dependency;
	_peerNameSet;
	extension;
	state;
	_signal;
	constructor(builder, extension) {
		this.builder = builder;
		this.extension = extension;
		this.configs = /* @__PURE__ */ new Set();
		this.state = { id: ExtensionRepStateIds.unmarked };
	}
	mergeConfigs() {
		let config = this.extension.config || {};
		const mergeConfig = this.extension.mergeConfig ? this.extension.mergeConfig.bind(this.extension) : shallowMergeConfig;
		for (const cfg of this.configs) config = mergeConfig(config, cfg);
		return config;
	}
	init(editorConfig) {
		const initialState = this.state;
		if (!isExactlyPermanentExtensionRepState(initialState)) formatDevErrorMessage(`ExtensionRep: Can not configure from state id ${String(initialState.id)}`);
		const initState = {
			getDependency: this.getInitDependency.bind(this),
			getDirectDependentNames: this.getDirectDependentNames.bind(this),
			getPeer: this.getInitPeer.bind(this),
			getPeerNameSet: this.getPeerNameSet.bind(this)
		};
		const buildState = {
			...initState,
			getDependency: this.getDependency.bind(this),
			getInitResult: this.getInitResult.bind(this),
			getPeer: this.getPeer.bind(this)
		};
		const state = applyConfiguredState(initialState, this.mergeConfigs(), initState);
		this.state = state;
		let initResult;
		if (this.extension.init) initResult = this.extension.init(editorConfig, state.config, initState);
		this.state = applyInitializedState(state, initResult, buildState);
	}
	build(editor) {
		const state = this.state;
		if (!(state.id === ExtensionRepStateIds.initialized)) formatDevErrorMessage(`ExtensionRep: register called in state id ${String(state.id)} (expected ${String(ExtensionRepStateIds.built)} initialized)`);
		let output;
		if (this.extension.build) output = this.extension.build(editor, state.config, state.registerState);
		const registerState = {
			...state.registerState,
			getOutput: () => output,
			getSignal: this.getSignal.bind(this)
		};
		this.state = applyBuiltState(state, output, registerState);
	}
	register(editor, signal) {
		this._signal = signal;
		const state = this.state;
		if (!(state.id === ExtensionRepStateIds.built)) formatDevErrorMessage(`ExtensionRep: register called in state id ${String(state.id)} (expected ${String(ExtensionRepStateIds.built)} built)`);
		const cleanup = this.extension.register && this.extension.register(editor, state.config, state.registerState);
		this.state = applyRegisteredState(state);
		return () => {
			const afterRegistrationState = this.state;
			if (!(afterRegistrationState.id === ExtensionRepStateIds.afterRegistration)) formatDevErrorMessage(`ExtensionRep: rollbackToBuiltState called in state id ${String(state.id)} (expected ${String(ExtensionRepStateIds.afterRegistration)} afterRegistration)`);
			this.state = rollbackToBuiltState(afterRegistrationState);
			if (cleanup) cleanup();
		};
	}
	afterRegistration(editor) {
		const state = this.state;
		if (!(state.id === ExtensionRepStateIds.registered)) formatDevErrorMessage(`ExtensionRep: afterRegistration called in state id ${String(state.id)} (expected ${String(ExtensionRepStateIds.registered)} registered)`);
		let rval;
		if (this.extension.afterRegistration) rval = this.extension.afterRegistration(editor, state.config, state.registerState);
		this.state = applyAfterRegistrationState(state);
		return rval;
	}
	getSignal() {
		if (!(this._signal !== void 0)) formatDevErrorMessage(`ExtensionRep.getSignal() called before register`);
		return this._signal;
	}
	getInitResult() {
		if (!(this.extension.init !== void 0)) formatDevErrorMessage(`ExtensionRep: getInitResult() called for Extension ${this.extension.name} that does not define init`);
		const state = this.state;
		if (!isInitializedExtensionRepState(state)) formatDevErrorMessage(`ExtensionRep: getInitResult() called for ExtensionRep in state id ${String(state.id)} < ${String(ExtensionRepStateIds.initialized)} (initialized)`);
		return state.initResult;
	}
	getInitPeer(name) {
		const rep = this.builder.extensionNameMap.get(name);
		return rep ? rep.getExtensionInitDependency() : void 0;
	}
	getExtensionInitDependency() {
		const state = this.state;
		if (!isConfiguredExtensionRepState(state)) formatDevErrorMessage(`ExtensionRep: getExtensionInitDependency called in state id ${String(state.id)} (expected >= ${String(ExtensionRepStateIds.configured)} configured)`);
		return { config: state.config };
	}
	getPeer(name) {
		const rep = this.builder.extensionNameMap.get(name);
		return rep ? rep.getExtensionDependency() : void 0;
	}
	getInitDependency(dep) {
		const rep = this.builder.getExtensionRep(dep);
		if (!(rep !== void 0)) formatDevErrorMessage(`LexicalExtensionBuilder: Extension ${this.extension.name} missing dependency extension ${dep.name} to be in registry`);
		return rep.getExtensionInitDependency();
	}
	getDependency(dep) {
		const rep = this.builder.getExtensionRep(dep);
		if (!(rep !== void 0)) formatDevErrorMessage(`LexicalExtensionBuilder: Extension ${this.extension.name} missing dependency extension ${dep.name} to be in registry`);
		return rep.getExtensionDependency();
	}
	getState() {
		const state = this.state;
		if (!isAfterRegistrationState(state)) formatDevErrorMessage(`ExtensionRep getState called in state id ${String(state.id)} (expected ${String(ExtensionRepStateIds.afterRegistration)} afterRegistration)`);
		return state;
	}
	getDirectDependentNames() {
		return this.builder.incomingEdges.get(this.extension.name) || emptySet;
	}
	getPeerNameSet() {
		let s = this._peerNameSet;
		if (!s) {
			s = new Set((this.extension.peerDependencies || []).map(([name]) => name));
			this._peerNameSet = s;
		}
		return s;
	}
	getExtensionDependency() {
		if (!this._dependency) {
			const state = this.state;
			if (!isBuiltExtensionRepState(state)) formatDevErrorMessage(`Extension ${this.extension.name} used as a dependency before build`);
			this._dependency = {
				config: state.config,
				init: state.initResult,
				output: state.output
			};
		}
		return this._dependency;
	}
};
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
var HISTORY_MERGE_OPTIONS = { tag: HISTORY_MERGE_TAG };
function $defaultInitializer() {
	const root = $getRoot();
	if (root.isEmpty()) root.append($createParagraphNode());
}
/**
* An extension to set the initial state of the editor from
* a function or serialized JSON EditorState. This is
* implicitly included with all editors built with
* Lexical Extension. This happens in the `afterRegistration`
* phase so your initial state may depend on registered commands,
* but you should not call `editor.setRootElement` earlier than
* this phase to avoid rendering an empty editor first.
*/
var InitialStateExtension = /* @__PURE__ */ defineExtension({
	config: /* @__PURE__ */ safeCast({
		setOptions: HISTORY_MERGE_OPTIONS,
		updateOptions: HISTORY_MERGE_OPTIONS
	}),
	init({ $initialEditorState = $defaultInitializer }) {
		return {
			$initialEditorState,
			initialized: false
		};
	},
	afterRegistration(editor, { updateOptions, setOptions }, state) {
		const initResult = state.getInitResult();
		if (!initResult.initialized) {
			initResult.initialized = true;
			const { $initialEditorState } = initResult;
			if ($isEditorState($initialEditorState)) editor.setEditorState($initialEditorState, setOptions);
			else if (typeof $initialEditorState === "function") editor.update(() => {
				$initialEditorState(editor);
			}, updateOptions);
			else if ($initialEditorState && (typeof $initialEditorState === "string" || typeof $initialEditorState === "object")) {
				const parsedEditorState = editor.parseEditorState($initialEditorState);
				editor.setEditorState(parsedEditorState, setOptions);
			}
		}
		return () => {};
	},
	name: "@lexical/extension/InitialState",
	nodes: [
		RootNode,
		TextNode,
		LineBreakNode,
		TabNode,
		ParagraphNode
	]
});
/** @internal Use a well-known symbol for dev tools purposes */
var builderSymbol = Symbol.for("@lexical/extension/LexicalBuilder");
/** @internal */
function noop() {}
/** Throw the given Error */
function defaultOnError(err) {
	throw err;
}
/** @internal */
function maybeWithBuilder(editor) {
	return editor;
}
function normalizeExtensionArgument(arg) {
	return Array.isArray(arg) ? arg : [arg];
}
var PACKAGE_VERSION = LEXICAL_VERSION;
/** @internal */
var LexicalBuilder = class LexicalBuilder {
	roots;
	extensionNameMap;
	outgoingConfigEdges;
	incomingEdges;
	conflicts;
	_sortedExtensionReps;
	PACKAGE_VERSION;
	constructor(roots) {
		this.outgoingConfigEdges = /* @__PURE__ */ new Map();
		this.incomingEdges = /* @__PURE__ */ new Map();
		this.extensionNameMap = /* @__PURE__ */ new Map();
		this.conflicts = /* @__PURE__ */ new Map();
		this.PACKAGE_VERSION = PACKAGE_VERSION;
		this.roots = roots;
		for (const extension of roots) this.addExtension(extension);
	}
	static fromExtensions(extensions) {
		const roots = [normalizeExtensionArgument(InitialStateExtension)];
		for (const extension of extensions) roots.push(normalizeExtensionArgument(extension));
		return new LexicalBuilder(roots);
	}
	static maybeFromEditor(editor) {
		const builder = maybeWithBuilder(editor)[builderSymbol];
		if (builder) {
			if (!(builder.PACKAGE_VERSION === PACKAGE_VERSION)) formatDevErrorMessage(`LexicalBuilder.fromEditor: The given editor was created with LexicalBuilder ${builder.PACKAGE_VERSION} but this version is ${PACKAGE_VERSION}. A project should have exactly one copy of LexicalBuilder`);
			if (!(builder instanceof LexicalBuilder)) formatDevErrorMessage(`LexicalBuilder.fromEditor: There are multiple copies of the same version of LexicalBuilder in your project, and this editor was created with another one. Your project, or one of its dependencies, has its package.json and/or bundler configured incorrectly.`);
		}
		return builder;
	}
	/** Look up the editor that was created by this LexicalBuilder or throw */
	static fromEditor(editor) {
		const builder = LexicalBuilder.maybeFromEditor(editor);
		if (!(builder !== void 0)) formatDevErrorMessage(`LexicalBuilder.fromEditor: The given editor was not created with LexicalBuilder`);
		return builder;
	}
	constructEditor() {
		const { $initialEditorState: _$initialEditorState, onError, onWarn, ...editorConfig } = this.buildCreateEditorArgs();
		const editor = Object.assign(createEditor({
			...editorConfig,
			...onError ? { onError: (err) => {
				onError(err, editor);
			} } : {},
			...onWarn ? { onWarn: (err) => {
				onWarn(err, editor);
			} } : {}
		}), { [builderSymbol]: this });
		for (const extensionRep of this.sortedExtensionReps()) extensionRep.build(editor);
		return editor;
	}
	buildEditor() {
		let disposeOnce = noop;
		function dispose() {
			try {
				disposeOnce();
			} finally {
				disposeOnce = noop;
			}
		}
		const editor = Object.assign(this.constructEditor(), {
			dispose,
			[Symbol.dispose]: dispose
		});
		disposeOnce = mergeRegister(this.registerEditor(editor), () => editor.setRootElement(null));
		return editor;
	}
	hasExtensionByName(name) {
		return this.extensionNameMap.has(name);
	}
	getExtensionRep(extension) {
		const rep = this.extensionNameMap.get(extension.name);
		if (rep) {
			if (!(rep.extension === extension)) formatDevErrorMessage(`LexicalBuilder: A registered extension with name ${extension.name} exists but does not match the given extension`);
			return rep;
		}
	}
	addEdge(fromExtensionName, toExtensionName, configs) {
		const outgoing = this.outgoingConfigEdges.get(fromExtensionName);
		if (outgoing) outgoing.set(toExtensionName, configs);
		else this.outgoingConfigEdges.set(fromExtensionName, /* @__PURE__ */ new Map([[toExtensionName, configs]]));
		const incoming = this.incomingEdges.get(toExtensionName);
		if (incoming) incoming.add(fromExtensionName);
		else this.incomingEdges.set(toExtensionName, /* @__PURE__ */ new Set([fromExtensionName]));
	}
	addExtension(arg) {
		if (!(this._sortedExtensionReps === void 0)) formatDevErrorMessage(`LexicalBuilder: addExtension called after finalization`);
		const [extension] = normalizeExtensionArgument(arg);
		if (!(typeof extension.name === "string")) formatDevErrorMessage(`LexicalBuilder: extension name must be string, not ${typeof extension.name}`);
		let extensionRep = this.extensionNameMap.get(extension.name);
		if (!(extensionRep === void 0 || extensionRep.extension === extension)) formatDevErrorMessage(`LexicalBuilder: Multiple extensions registered with name ${extension.name}, names must be unique`);
		if (!extensionRep) {
			extensionRep = new ExtensionRep(this, extension);
			this.extensionNameMap.set(extension.name, extensionRep);
			const hasConflict = this.conflicts.get(extension.name);
			if (typeof hasConflict === "string") formatDevErrorMessage(`LexicalBuilder: extension ${extension.name} conflicts with ${hasConflict}`);
			for (const name of extension.conflictsWith || []) {
				if (!!this.extensionNameMap.has(name)) formatDevErrorMessage(`LexicalBuilder: extension ${extension.name} conflicts with ${name}`);
				this.conflicts.set(name, extension.name);
			}
			for (const dep of extension.dependencies || []) {
				const normDep = normalizeExtensionArgument(dep);
				this.addEdge(extension.name, normDep[0].name, normDep.slice(1));
				this.addExtension(normDep);
			}
			for (const [depName, config] of extension.peerDependencies || []) this.addEdge(extension.name, depName, config ? [config] : []);
		}
	}
	sortedExtensionReps() {
		if (this._sortedExtensionReps) return this._sortedExtensionReps;
		const sortedExtensionReps = [];
		const visit = (rep, fromExtensionName) => {
			let mark = rep.state;
			if (isExactlyPermanentExtensionRepState(mark)) return;
			const extensionName = rep.extension.name;
			if (!isExactlyUnmarkedExtensionRepState(mark)) formatDevErrorMessage(`LexicalBuilder: Circular dependency detected for Extension ${extensionName} from ${fromExtensionName || "[unknown]"}`);
			mark = applyTemporaryMark(mark);
			rep.state = mark;
			const outgoingConfigEdges = this.outgoingConfigEdges.get(extensionName);
			if (outgoingConfigEdges) for (const toExtensionName of outgoingConfigEdges.keys()) {
				const toRep = this.extensionNameMap.get(toExtensionName);
				if (toRep) visit(toRep, extensionName);
			}
			mark = applyPermanentMark(mark);
			rep.state = mark;
			sortedExtensionReps.push(rep);
		};
		for (const rep of this.extensionNameMap.values()) if (isExactlyUnmarkedExtensionRepState(rep.state)) visit(rep);
		for (const rep of sortedExtensionReps) for (const [toExtensionName, configs] of this.outgoingConfigEdges.get(rep.extension.name) || []) if (configs.length > 0) {
			const toRep = this.extensionNameMap.get(toExtensionName);
			if (toRep) for (const config of configs) toRep.configs.add(config);
		}
		for (const [extension, ...configs] of this.roots) if (configs.length > 0) {
			const toRep = this.extensionNameMap.get(extension.name);
			if (!(toRep !== void 0)) formatDevErrorMessage(`LexicalBuilder: Expecting existing ExtensionRep for ${extension.name}`);
			for (const config of configs) toRep.configs.add(config);
		}
		this._sortedExtensionReps = sortedExtensionReps;
		return this._sortedExtensionReps;
	}
	registerEditor(editor) {
		const extensionReps = this.sortedExtensionReps();
		const controller = new AbortController();
		const cleanups = [() => controller.abort()];
		const signal = controller.signal;
		for (const extensionRep of extensionReps) {
			const cleanup = extensionRep.register(editor, signal);
			if (cleanup) cleanups.push(cleanup);
		}
		for (const extensionRep of extensionReps) {
			const cleanup = extensionRep.afterRegistration(editor);
			if (cleanup) cleanups.push(cleanup);
		}
		return mergeRegister(...cleanups);
	}
	buildCreateEditorArgs() {
		const config = {};
		const nodes = /* @__PURE__ */ new Set();
		const replacedNodes = /* @__PURE__ */ new Map();
		const htmlExport = /* @__PURE__ */ new Map();
		const htmlImport = {};
		const theme = {};
		const extensionReps = this.sortedExtensionReps();
		for (const extensionRep of extensionReps) {
			const { extension } = extensionRep;
			if (extension.onError !== void 0) config.onError = extension.onError;
			if (extension.onWarn !== void 0) config.onWarn = extension.onWarn;
			if (extension.disableEvents !== void 0) config.disableEvents = extension.disableEvents;
			if (extension.parentEditor !== void 0) config.parentEditor = extension.parentEditor;
			if (extension.editable !== void 0) config.editable = extension.editable;
			if (extension.namespace !== void 0) config.namespace = extension.namespace;
			if (extension.$initialEditorState !== void 0) config.$initialEditorState = extension.$initialEditorState;
			if (extension.nodes) for (const node of getNodeConfig(extension)) {
				if (typeof node !== "function") {
					const conflictExtension = replacedNodes.get(node.replace);
					if (conflictExtension) formatDevErrorMessage(`LexicalBuilder: Extension ${extension.name} can not register replacement for node ${node.replace.name} because ${conflictExtension.extension.name} already did`);
					replacedNodes.set(node.replace, extensionRep);
				}
				nodes.add(node);
			}
			if (extension.html) {
				if (extension.html.export) for (const [k, v] of extension.html.export.entries()) htmlExport.set(k, v);
				if (extension.html.import) Object.assign(htmlImport, extension.html.import);
			}
			if (extension.theme) deepThemeMergeInPlace(theme, extension.theme);
		}
		if (Object.keys(theme).length > 0) config.theme = theme;
		if (nodes.size) config.nodes = [...nodes];
		const hasImport = Object.keys(htmlImport).length > 0;
		const hasExport = htmlExport.size > 0;
		if (hasImport || hasExport) {
			config.html = {};
			if (hasImport) config.html.import = htmlImport;
			if (hasExport) config.html.export = htmlExport;
		}
		for (const extensionRep of extensionReps) extensionRep.init(config);
		if (!config.onError) config.onError = defaultOnError;
		return config;
	}
};
/**
* Get the finalized config and output of an Extension that was used to build the
* editor by name.
*
* This can be used from the implementation of a LexicalNode or in other
* situation where you have an editor reference but it's not easy to pass the
* config around. Use this version if you do not have a concrete reference to
* the Extension for some reason (e.g. it is an optional peer dependency, or you
* are avoiding a circular import).
*
* Both the explicit Extension type and the name are required.
*
* Inside an editor read/update, prefer {@link $getPeerDependency} — it
* resolves the editor via `$getEditor()` so you don't have to thread it
* through.
*
*  @example
* ```tsx
* import type { HistoryExtension } from "@lexical/history";
* getPeerDependencyFromEditor<typeof HistoryExtension>(editor, "@lexical/history/History");
* ```

* @param editor - The editor that may have been built using extension
* @param extensionName - The name of the Extension
* @returns The config and output of the Extension or undefined
*/
function getPeerDependencyFromEditor(editor, extensionName) {
	const builder = LexicalBuilder.maybeFromEditor(editor);
	if (!builder) return void 0;
	const peer = builder.extensionNameMap.get(extensionName);
	return peer ? peer.getExtensionDependency() : void 0;
}
/**
* Get the finalized config and output for an optional peer extension by
* name, from the editor currently in scope. A `$`-flavored shorthand for
* `getPeerDependencyFromEditor($getEditor(), extensionName)`.
*
* Returns `undefined` if the editor was not built with the named
* extension. Both the explicit `Extension` type and the name are
* required so the returned `config` / `output` types are correct.
*
* @example
* ```ts
* import {$getPeerDependency} from '@lexical/extension';
* import type {HistoryExtension} from '@lexical/history';
*
* const dep = $getPeerDependency<typeof HistoryExtension>(
*   '@lexical/history/History',
* );
* if (dep) {
*   // …read dep.config / dep.output…
* }
* ```
*
* @see {@link getPeerDependencyFromEditor} when you have an explicit
*   editor reference.
*/
function $getPeerDependency(extensionName) {
	return getPeerDependencyFromEditor($getEditor(), extensionName);
}
var HorizontalRuleNode = class extends DecoratorNode {
	$config() {
		return this.config("horizontalrule", { importDOM: { hr: () => ({
			conversion: $convertHorizontalRuleElement,
			priority: 0
		}) } });
	}
	exportDOM() {
		return { element: $getDocument().createElement("hr") };
	}
	createDOM(config) {
		const element = $getDocument().createElement("hr");
		addClassNamesToElement(element, config.theme.hr);
		return element;
	}
	getTextContent() {
		return "\n";
	}
	isInline() {
		return false;
	}
	updateDOM() {
		return false;
	}
};
function $convertHorizontalRuleElement() {
	return { node: $createHorizontalRuleNode() };
}
function $createHorizontalRuleNode() {
	return $create(HorizontalRuleNode);
}
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
function deleteEmptyInline(node) {
	if ($isElementNode(node) && node.isInline() && node.isEmpty()) {
		node.remove();
		if (node.canBeEmpty()) console.warn(`Empty inline elements are removed from the EditorState, so returning 'true' from ${node.constructor.name}.canBeEmpty() is not allowed`);
	}
}
/**
* This extension removes empty inline nodes from the EditorState.
* This extension is designed to facilitate a smooth migration from
* the plugin API with the option to disable it, but it may be removed
* in the future and integrated into the core
*/
var NormalizeInlineElementsExtension = /* @__PURE__ */ defineExtension({
	build: (editor, config, state) => namedSignals(config),
	config: /* @__PURE__ */ safeCast({ disabled: false }),
	name: "@lexical/NormalizeInlineElements",
	register: (editor, config, state) => {
		const stores = state.getOutput();
		return j(() => {
			if (!stores.disabled.value) {
				const disposeTransformers = [];
				for (const { klass, transforms } of editor._nodes.values()) if (klass.prototype instanceof ElementNode && klass.prototype.isInline !== ElementNode.prototype.isInline) {
					transforms.add(deleteEmptyInline);
					disposeTransformers.push(() => transforms.delete(deleteEmptyInline));
				}
				return () => disposeTransformers.forEach((fn) => fn());
			}
		});
	}
});
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
var SKIP_TAGS = /* @__PURE__ */ new Set([SKIP_SELECTION_FOCUS_TAG, SKIP_SCROLL_INTO_VIEW_TAG]);
function $fixFocusOverselection() {
	const selection = $getSelection();
	if (!$isRangeSelection(selection)) return;
	if (!selection.isCollapsed()) {
		const range = $getCaretRangeInDirection($caretRangeFromSelection(selection), "next");
		let focusCaret = range.focus;
		if ($isTextPointCaret(focusCaret) && range.anchor.origin !== focusCaret.origin && focusCaret.offset === 0) focusCaret = $rewindSiblingCaret(focusCaret.getSiblingCaret());
		if ($isSiblingCaret(focusCaret) && range.anchor.origin !== focusCaret.origin && $isLineBreakNode(focusCaret.origin)) focusCaret = $rewindSiblingCaret(focusCaret);
		while ($isChildCaret(focusCaret) && range.anchor.origin !== focusCaret.origin) focusCaret = $rewindSiblingCaret($getSiblingCaret(focusCaret.origin, "next"));
		if ($isSiblingCaret(focusCaret) && $isElementNode(focusCaret.origin)) focusCaret = $normalizeCaret($getChildCaret(focusCaret.origin, "previous")).getFlipped();
		focusCaret = $normalizeCaret(focusCaret);
		if (!focusCaret.isSamePointCaret(range.focus)) {
			const sel = $setSelectionFromCaretRange($getCaretRange(range.anchor, focusCaret));
			const rootElement = $getEditor().getRootElement();
			const domSelection = rootElement && getDOMSelection(rootElement.ownerDocument.defaultView);
			if (domSelection) $updateDOMSelection($getPreviousSelection(), sel, $getEditor(), domSelection, SKIP_TAGS, rootElement);
		}
	}
}
/**
* This extension handles triple-click events and will move the focus
* towards the anchor in certain conditions to meet expectations.
* Simply speaking, the focus should prefer to land at the end of a node
* rather than the beginning of its next sibling, and it should not skip
* over a LineBreakNode.
*
* In order to fix the result visually and avoid a flash of over-selection
* it will also eagerly manipulate the DOM selection directly.
*
* It is conservative in that it only fires this
* `$fixFocusOverselection` callback when it has detected a triple click,
* but it provides the function as an output signal so that it can both
* be called from other places and it can be replaced or wrapped with
* different functionality.
*/
var NormalizeTripleClickSelectionExtension = /* @__PURE__ */ defineExtension({
	build: (editor, config, state) => namedSignals(config),
	config: /* @__PURE__ */ safeCast({
		$fixFocusOverselection,
		dateNow: Date.now,
		disabled: false,
		thresholdMsec: 100
	}),
	name: "@lexical/NormalizeTripleClickSelection",
	register: (editor, config, state) => j(() => {
		const stores = state.getOutput();
		if (stores.disabled.value) return;
		return editor.registerRootListener((rootElement) => {
			if (!rootElement) return;
			let lastTripleClick = 0;
			const refreshTripleClick = (event) => {
				if (event ? event.detail === 3 : lastTripleClick > 0) {
					const now = stores.dateNow.peek()();
					lastTripleClick = event && event.type === "mousedown" || now - lastTripleClick <= stores.thresholdMsec.peek() ? now : 0;
				}
				return lastTripleClick;
			};
			return mergeRegister(editor.registerCommand(SELECTION_CHANGE_COMMAND, () => {
				if (refreshTripleClick(null)) {
					lastTripleClick = 0;
					stores.$fixFocusOverselection.peek()();
				}
				return false;
			}, -4), registerEventListeners(rootElement, {
				mousedown: refreshTripleClick,
				mouseup: refreshTripleClick
			}, true));
		});
	})
});
//#endregion
export { $sliceSelectedTextNodeContent as S, eventFiles as _, NormalizeInlineElementsExtension as a, $moveCharacter as b, getPeerDependencyFromEditor as c, namedSignals as d, watchedSignal as f, calculateZoomLevel as g, $handleIndentAndOutdent as h, LexicalBuilder as i, j as l, $getNearestNodeOfType as m, $getPeerDependency as n, NormalizeTripleClickSelectionExtension as o, $getNearestBlockElementAncestorOrThrow as p, HorizontalRuleNode as r, a as s, $createHorizontalRuleNode as t, n as u, objectKlassEquals as v, $shouldOverrideDefaultCharacterSelection as x, $isParentRTL as y };
