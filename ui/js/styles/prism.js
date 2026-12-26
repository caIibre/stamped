import { createLineStack } from './stack.js';

// Prism: the shared three-line stack. The chromatic fringe is drawn in CSS
// on the active word (see .style-prism .hw::before / ::after).
export function mountPrism(root, ctx) {
  const stack = createLineStack(root, ctx, {});
  return {
    update(t) {
      stack.update(t);
    },
    remount() {
      stack.remount();
    },
    destroy() {},
  };
}
