# Changelog

All notable changes to this project will be documented in this file.

## [2.0.0] - 2026-12-10
### Fixed
- Extension stopped working after ChatGPT's 2026 UI update (messages are no longer `<article>` elements and the old theme CSS variables were removed). Collapse buttons now appear again on every message.

### Changed
- Rewrote message detection to use stable data attributes instead of brittle `div > div > div` paths. Supports the current logged-in layout (`data-content-search-unit-key`, `data-response-body`, `data-user-message-bubble`), the logged-out layout (`data-message-role`, `data-assistant-markdown-root`) and the older `article` layout.
- State is stored in data attributes rather than classes, because ChatGPT's React re-renders overwrite `class` and made the buttons stop working.
- "Collapse all" keeps your reading position inside ChatGPT's own scroll container.
- Fade effect now uses a CSS mask, so it matches light and dark themes automatically.
- Button colours follow the page background instead of ChatGPT's removed CSS variables.
- Per-message button stays below ChatGPT's top bar while scrolling, and moves inside the message when there is no room beside it (narrow windows, open sidebar).
- Short messages that don't need collapsing no longer show a button.
- Global "collapse/expand all" button is hidden on pages without messages and keeps your reading position.
- Styles are injected once as a stylesheet instead of inline styles.
- Removed the unneeded `host_permissions` entry from the manifest.

### Added
- Keyboard focus styles and accessible labels (`aria-label`, `aria-expanded`) for all buttons.
- Respects the "reduce motion" system setting.

## [1.7] - 2025-03-20
### Fixed
- Prevented scroll jumps when collapsing/expanding all messages
- Removed debug console.log statements from production code

### Added
- Optional scroll control parameter for toggleCollapseExpandState
- Comprehensive JSDoc documentation for all major functions

### Changed
- Improved toggle behavior with scroll suppression for global operations
- Enhanced code organization and readability

## [1.6] - 2025-03-15
### Added
- Collapse the target element (`collapseEl`) instead of the entire article element, ensuring action buttons remain visible in the collapsed state.

## [1.5] - 2025-03-09
### Added
- Feature of collapseExpandBtn stays in top-right corner during scrolling

### Fixed
- Place the global button next to the question button on the bottom right corner of the page.
- Fixed issue where the global collapse/expand button did not properly handle new messages (articles).

## [1.4] - 2025-03-01
### Fixed
- Ensured the global button dynamically applies to all articles, including newly added ones.
- Resolved the need for double-clicking individual collapse/expand buttons after using the global button.

## [1.3] - 2025-02-25
### Added
- Dynamic theme color support using CSS variables (--text-primary, --main-surface-primary, --message-surface).
- Centralized color definitions and constants for better maintainability.

### Changed
- Optimized fade effect and button creation logic for improved performance.

## [1.2] - 2025-02-22
### Changed
- Increased the max height of collapsed messages.

## [1.1] - 2025-02-18
### Fixed
- Fixed issue where default Copy and Edit buttons of code blocks did not stick to the top on scrolling.

## [1.0] - 2025-02-17
### Initial Release
- Added content script to collapse/expand each ChatGPT message by its button.
- Implemented a global button to collapse/expand all ChatGPT messages.