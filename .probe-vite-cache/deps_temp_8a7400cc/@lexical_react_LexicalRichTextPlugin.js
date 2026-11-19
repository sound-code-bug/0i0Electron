import { r as __toESM } from "./rolldown-runtime-B-1-B7_t.js";
import { CAN_USE_DOM, defineExtension, mergeRegister } from "./lexical.js";
import { i as LexicalBuilder } from "./LexicalExtension.dev-CUZLn9vj.js";
import { m as registerDragonSupport, p as registerRichText } from "./LexicalRichText.dev-BD8nz76V.js";
import { t as require_react } from "./react.js";
import { useLexicalComposerContext } from "./@lexical_react_LexicalComposerContext.js";
import { t as require_jsx_runtime } from "./react_jsx-runtime.js";
import { t as $canShowPlaceholderCurry } from "./LexicalText.dev-BznuC30y.js";
import { t as require_react_dom } from "./react-dom.js";
//#region node_modules/.pnpm/@lexical+react@0.49.0_react_6c76314a202be2b0a7861b96164301fd/node_modules/@lexical/react/dist/useLexicalEditable.dev.mjs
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
var useLayoutEffectImpl$1 = CAN_USE_DOM ? import_react.useLayoutEffect : import_react.useEffect;
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
/**
* Describes how {@link useLexicalSubscription} reads a value from the editor: an
* `initialValueFn` that computes the current value, and a `subscribe` function
* that registers a listener for changes and returns an unsubscribe callback.
*/
/**
* Shortcut to Lexical subscriptions when values are used for render.
* @param subscription - The function to create the {@link LexicalSubscription}. This function's identity must be stable (e.g. defined at module scope or with useCallback).
*/
function useLexicalSubscription(subscription) {
	const [editor] = useLexicalComposerContext();
	const initializedSubscription = (0, import_react.useMemo)(() => subscription(editor), [editor, subscription]);
	const [value, setValue] = (0, import_react.useState)(() => initializedSubscription.initialValueFn());
	const valueRef = (0, import_react.useRef)(value);
	useLayoutEffectImpl$1(() => {
		const { initialValueFn, subscribe } = initializedSubscription;
		const currentValue = initialValueFn();
		if (valueRef.current !== currentValue) {
			valueRef.current = currentValue;
			setValue(currentValue);
		}
		return subscribe((newValue) => {
			valueRef.current = newValue;
			setValue(newValue);
		});
	}, [initializedSubscription, subscription]);
	return value;
}
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
function subscription(editor) {
	return {
		initialValueFn: () => editor.isEditable(),
		subscribe: (callback) => {
			return editor.registerEditableListener(callback);
		}
	};
}
/**
* Get the current value for {@link LexicalEditor.isEditable}
* using {@link useLexicalSubscription}.
* You should prefer this over manually observing the value with
* {@link LexicalEditor.registerEditableListener},
* which is a bit tricky to do correctly, particularly when using
* React StrictMode (the default for development) or concurrency.
*/
function useLexicalEditable() {
	return useLexicalSubscription(subscription);
}
//#endregion
//#region node_modules/.pnpm/@lexical+react@0.49.0_react_6c76314a202be2b0a7861b96164301fd/node_modules/@lexical/react/dist/LexicalReactProviderExtension.dev.mjs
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
* An extension used to declare that there is a LexicalExtensionComposer or
* ReactPluginHostExtension available so that we can issue runtime warnings
* when plugins that depend on React are hosted in an environment
* where it is not ever going to be rendered.
*
* It is a separate extension so it can be used as a peer dependency.
*/
var ReactProviderExtension = /* @__PURE__ */ defineExtension({ name: "@lexical/react/ReactProvider" });
//#endregion
//#region node_modules/.pnpm/@lexical+react@0.49.0_react_6c76314a202be2b0a7861b96164301fd/node_modules/@lexical/react/dist/LexicalRichTextPlugin.dev.mjs
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
var import_react_dom = /* @__PURE__ */ __toESM(require_react_dom(), 1);
var import_jsx_runtime = require_jsx_runtime();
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
var useLayoutEffectImpl = CAN_USE_DOM ? import_react.useLayoutEffect : import_react.useEffect;
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
function useDecorators(editor, ErrorBoundary) {
	const [decorators, setDecorators] = (0, import_react.useState)(() => editor.getDecorators());
	useLayoutEffectImpl(() => {
		return editor.registerDecoratorListener((nextDecorators) => {
			(0, import_react_dom.flushSync)(() => {
				setDecorators(nextDecorators);
			});
		});
	}, [editor]);
	(0, import_react.useEffect)(() => {
		setDecorators(editor.getDecorators());
	}, [editor]);
	return (0, import_react.useMemo)(() => {
		const decoratedPortals = [];
		const decoratorKeys = Object.keys(decorators);
		for (let i = 0; i < decoratorKeys.length; i++) {
			const nodeKey = decoratorKeys[i];
			const reactDecorator = /*#__PURE__*/ (0, import_jsx_runtime.jsx)(ErrorBoundary, {
				onError: (e) => editor._onError(e),
				children: /*#__PURE__*/ (0, import_jsx_runtime.jsx)(import_react.Suspense, {
					fallback: null,
					children: decorators[nodeKey]
				})
			});
			const element = editor.getElementByKey(nodeKey);
			if (element !== null) decoratedPortals.push(/*#__PURE__*/ (0, import_react_dom.createPortal)(reactDecorator, element, nodeKey));
		}
		return decoratedPortals;
	}, [
		ErrorBoundary,
		decorators,
		editor
	]);
}
function isUsingReactExtension(editor) {
	const builder = LexicalBuilder.maybeFromEditor(editor);
	if (builder && builder.hasExtensionByName(ReactProviderExtension.name)) {
		for (const name of ["@lexical/plain-text", "@lexical/rich-text"]) if (!!builder.hasExtensionByName(name)) formatDevErrorMessage(`LexicalBuilder: @lexical/react legacy text plugins conflict with the ${name} extension. Remove the legacy <RichTextPlugin/> or <PlainTextPlugin/> component.`);
		return true;
	}
	return false;
}
function Decorators({ editor, ErrorBoundary }) {
	return useDecorators(editor, ErrorBoundary);
}
/**
* @internal
*
* When using @lexical/extension, the ReactProvider is expected to handle
* rendering decorators. This component allows RichTextPlugin and
* PlainTextPlugin to be used in extension projects that have not yet
* migrated to use RichTextExtension or PlainTextExtension.
**/
function LegacyDecorators({ editor, ErrorBoundary }) {
	return isUsingReactExtension(editor) ? null : /*#__PURE__*/ (0, import_jsx_runtime.jsx)(Decorators, {
		editor,
		ErrorBoundary
	});
}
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
function useRichTextSetup(editor) {
	useLayoutEffectImpl(() => {
		return mergeRegister(registerRichText(editor), registerDragonSupport(editor));
	}, [editor]);
}
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
*/
function RichTextPlugin({ contentEditable, placeholder = null, ErrorBoundary }) {
	const [editor] = useLexicalComposerContext();
	useRichTextSetup(editor);
	return /*#__PURE__*/ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		contentEditable,
		/*#__PURE__*/ (0, import_jsx_runtime.jsx)(Placeholder, { content: placeholder }),
		/*#__PURE__*/ (0, import_jsx_runtime.jsx)(LegacyDecorators, {
			editor,
			ErrorBoundary
		})
	] });
}
function Placeholder({ content }) {
	const [editor] = useLexicalComposerContext();
	const showPlaceholder = useCanShowPlaceholder(editor);
	const editable = useLexicalEditable();
	if (!showPlaceholder) return null;
	if (typeof content === "function") return content(editable);
	else return content;
}
//#endregion
export { RichTextPlugin };
