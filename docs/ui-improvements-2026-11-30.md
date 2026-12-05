# Case workflow UI improvements

The case dashboard now supports title search and completion filters, includes the matching case count, and shows a next action for each saved case. Empty search results provide a recovery hint.

The workspace shows four workflow stages and state-specific guidance, including failed research/report recovery. Raw enum labels have been replaced with readable status text. The existing green and paper palette is retained, and the stage list adapts to small screens.

Report citations open the referenced source's disclosure before navigating to it. Source targets are highlighted and offset from the viewport edge. Stale reports explain how to obtain an updated version.

Validation: 364 tests passed, 18 skipped; typecheck, lint and production build passed. No rendered-browser visual review was performed.
