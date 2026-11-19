import { r as __toESM } from "./rolldown-runtime-B-1-B7_t.js";
import { t as require_react } from "./react.js";
import { t as require_jsx_runtime } from "./react_jsx-runtime.js";
import { CAN_USE_DOM, mergeRegister } from "./lexical.js";
import { useLexicalComposerContext } from "./@lexical_react_LexicalComposerContext.js";
import { t as $canShowPlaceholderCurry } from "./LexicalText.dev-BznuC30y.js";
//#region node_modules/.pnpm/@lexical+react@0.49.0_react_6c76314a202be2b0a7861b96164301fd/node_modules/@lexical/react/dist/LexicalContentEditable.dev.mjs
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
function mergeRefs(...refs) {
	return (value) => {
		for (const ref of refs) if (typeof ref === "function") ref(value);
		else if (ref != null) ref.current = value;
	};
}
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
function ContentEditableElementImpl({ editor, ariaActiveDescendant, ariaAutoComplete, ariaControls, ariaDescribedBy, ariaErrorMessage, ariaExpanded, ariaInvalid, ariaLabel, ariaLabelledBy, ariaMultiline, ariaOwns, ariaRequired, autoCapitalize, className, id, role = "textbox", spellCheck = true, style, tabIndex, "data-testid": testid, ...rest }, ref) {
	const [isEditable, setEditable] = (0, import_react.useState)(editor.isEditable());
	const handleRef = (0, import_react.useCallback)((rootElement) => {
		if (rootElement && rootElement.ownerDocument && rootElement.ownerDocument.defaultView) editor.setRootElement(rootElement);
		else editor.setRootElement(null);
	}, [editor]);
	const mergedRefs = (0, import_react.useMemo)(() => mergeRefs(ref, handleRef), [handleRef, ref]);
	useLayoutEffectImpl(() => {
		setEditable(editor.isEditable());
		return editor.registerEditableListener((currentIsEditable) => {
			setEditable(currentIsEditable);
		});
	}, [editor]);
	return /*#__PURE__*/ (0, import_jsx_runtime.jsx)("div", {
		"aria-activedescendant": isEditable ? ariaActiveDescendant : void 0,
		"aria-autocomplete": isEditable ? ariaAutoComplete : "none",
		"aria-controls": isEditable ? ariaControls : void 0,
		"aria-describedby": ariaDescribedBy,
		...ariaErrorMessage != null ? { "aria-errormessage": ariaErrorMessage } : {},
		"aria-expanded": isEditable && role === "combobox" ? !!ariaExpanded : void 0,
		...ariaInvalid != null ? { "aria-invalid": ariaInvalid } : {},
		"aria-label": ariaLabel,
		"aria-labelledby": ariaLabelledBy,
		"aria-multiline": ariaMultiline,
		"aria-owns": isEditable ? ariaOwns : void 0,
		"aria-readonly": isEditable ? void 0 : true,
		"aria-required": ariaRequired,
		autoCapitalize,
		className,
		contentEditable: isEditable,
		"data-testid": testid,
		id,
		ref: mergedRefs,
		role,
		spellCheck,
		style,
		tabIndex: tabIndex ?? (isEditable ? void 0 : -1),
		...rest
	});
}
/**
* A lower-level building block for the editor's editable `<div>`. It binds the
* given `editor` to the rendered element via
* {@link LexicalEditor.setRootElement}, reflects the editor's editable state on
* the `contentEditable` attribute, and applies the provided ARIA and HTML
* attributes. Prefer {@link ContentEditable}, which reads the editor from
* context and adds placeholder support, unless you need this extra control.
*/
var ContentEditableElement = /*#__PURE__*/ (0, import_react.forwardRef)(ContentEditableElementImpl);
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
function canShowPlaceholderFromCurrentEditorState(editor) {
	return editor.read("latest", $canShowPlaceholderCurry(editor.isComposing()));
}
function useCanShowPlaceholder(editor) {
	const [canShowPlaceholder, setCanShowPlaceholder] = (0, import_react.useState)(() => canShowPlaceholderFromCurrentEditorState(editor));
	useLayoutEffectImpl(() => {
		function resetCanShowPlaceholder() {
			const currentCanShowPlaceholder = canShowPlaceholderFromCurrentEditorState(editor);
			setCanShowPlaceholder(currentCanShowPlaceholder);
		}
		resetCanShowPlaceholder();
		return mergeRegister(editor.registerUpdateListener(() => {
			resetCanShowPlaceholder();
		}), editor.registerEditableListener(() => {
			resetCanShowPlaceholder();
		}));
	}, [editor]);
	return canShowPlaceholder;
}
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* Props for the {@link ContentEditable} component. These are the
* {@link ContentEditableElementProps} (minus `editor`, which is read from
* context) plus an optional `placeholder`; when a `placeholder` is provided an
* `aria-placeholder` string is also required for accessibility.
*/
/**
* The editable surface of a Lexical editor: the `contentEditable` element that
* users type into. Render it inside a {@link LexicalComposer} (it reads the
* editor from context) and pass it to {@link RichTextPlugin} or
* {@link PlainTextPlugin}. An optional `placeholder` is shown while the editor
* is empty. The `ref` is forwarded to the underlying `<div>`.
*/
var ContentEditable = /*#__PURE__*/ (0, import_react.forwardRef)(ContentEditableImpl);
function ContentEditableImpl(props, ref) {
	const { placeholder, ...rest } = props;
	const [editor] = useLexicalComposerContext();
	return /*#__PURE__*/ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/*#__PURE__*/ (0, import_jsx_runtime.jsx)(ContentEditableElement, {
		editor,
		...rest,
		ref
	}), placeholder != null && /*#__PURE__*/ (0, import_jsx_runtime.jsx)(Placeholder, {
		editor,
		content: placeholder
	})] });
}
function Placeholder({ content, editor }) {
	const showPlaceholder = useCanShowPlaceholder(editor);
	const [isEditable, setEditable] = (0, import_react.useState)(editor.isEditable());
	(0, import_react.useLayoutEffect)(() => {
		setEditable(editor.isEditable());
		return editor.registerEditableListener((currentIsEditable) => {
			setEditable(currentIsEditable);
		});
	}, [editor]);
	if (!showPlaceholder) return null;
	let placeholder = null;
	if (typeof content === "function") placeholder = content(isEditable);
	else if (content !== null) placeholder = content;
	if (placeholder === null) return null;
	return /*#__PURE__*/ (0, import_jsx_runtime.jsx)("div", {
		"aria-hidden": true,
		children: placeholder
	});
}
//#endregion
export { ContentEditable, ContentEditableElement };
