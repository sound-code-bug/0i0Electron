# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

0i0 Studio users who build and operate AI agents and need to extend their local workspace with reusable skills and executable tools.

## Product Purpose

0i0 Studio provides a desktop workspace for conversations, agent creation, storytelling, image generation, and local capabilities. The extension center lets users discover, install, enable, disable, remove, and create those capabilities so agents can use the right method or tool in context.

## Positioning

Extensions are a working part of the local agent workspace, not decorative marketplace listings. Skills contribute reusable methods, while tools add executable capabilities; installation, local files, and model availability are represented together.

## Operating Context

Users browse a mixed catalog of skills and tools, search and filter it, install capabilities into their own workspace, review enabled or disabled items in a dedicated installed view, and create private skill extensions with descriptions, triggers, categories, and instructions.

## Capabilities and Constraints

- The catalog merges public extensions, user-created extensions, installed skills, and installed client tools.
- Skills can be installed, enabled, disabled, and removed from local skill storage.
- Client tools can be installed and uninstalled, then become available to the model.
- Users can create or edit private skill extensions and submit them for review.
- The desktop client runs against the local Vite app and the existing `/Api` backend.

## Brand Commitments

Use the existing 0i0 Studio name, Chinese product language, green capability accent, compact workbench typography, and the established light/dark theme tokens.

## Evidence on Hand

Current extension catalog, installation, local-skill sync, tool registry, and extension creation flows are implemented in `src/pages/extensions`, `src/pages/characters/skill.tsx`, and `src/services/api/client-characters.ts`.

## Product Principles

- Make capability state legible before asking the user to act.
- Keep discovery, installation, and ongoing management in one coherent path.
- Preserve local-workspace truth when highlighting remote catalog content.
- Favor scannable density over decorative marketplace chrome.

## Accessibility & Inclusion

Interactive filters and state controls must retain keyboard focus, visible focus treatment, labels, and equivalent text for icon-only cues. Loading, error, empty, busy, enabled, and disabled states must not rely on color alone.
